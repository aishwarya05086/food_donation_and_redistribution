const { run, get } = require('../db/database');

function normalizeIndianPhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^\d]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return null;
}

async function sendSms({ userId, phone, eventType, entityType, entityId, message }) {
  const normalizedPhone = normalizeIndianPhone(phone);
  if (!normalizedPhone) {
    return { status: 'FAILED', configuration: false, error: 'Invalid Indian mobile number' };
  }

  const dedupKey = get(
    'SELECT id FROM SmsNotifications WHERE event_type = ? AND entity_type = ? AND entity_id = ? AND phone = ?',
    [eventType, entityType, entityId, normalizedPhone]
  );
  if (dedupKey) {
    return { status: 'DUPLICATE', notificationId: dedupKey.id };
  }

  const provider = (process.env.SMS_PROVIDER || '').toLowerCase();
  const apiKey = process.env.SMS_API_KEY;
  const senderId = process.env.SMS_SENDER_ID;

  const insert = run(`
    INSERT INTO SmsNotifications
      (user_id, phone, event_type, entity_type, entity_id, message, status, provider)
    VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
  `, [userId || null, normalizedPhone, eventType, entityType, entityId, message, provider || null]);
  const notificationId = insert.lastInsertRowid;

  if (!provider || !apiKey) {
    const error = 'SMS gateway is not configured. Set SMS_PROVIDER and SMS_API_KEY.';
    run(`UPDATE SmsNotifications SET status='FAILED', error_message=?, updated_at=datetime('now','localtime') WHERE id=?`,
      [error, notificationId]);
    return { status: 'FAILED', configuration: false, error, notificationId };
  }

  try {
    let providerResponse;
    if (provider === 'twilio') {
      const accountSid = process.env.SMS_ACCOUNT_SID;
      if (!accountSid || !senderId) throw new Error('Twilio requires SMS_ACCOUNT_SID and SMS_SENDER_ID');
      const body = new URLSearchParams({ To: normalizedPhone, From: senderId, Body: message });
      const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(`${accountSid}:${apiKey}`).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body
      });
      providerResponse = await response.json();
      if (!response.ok) throw new Error(providerResponse.message || `Twilio HTTP ${response.status}`);
      run(`UPDATE SmsNotifications SET status='SENT', provider_message_id=?, updated_at=datetime('now','localtime') WHERE id=?`,
        [providerResponse.sid || null, notificationId]);
    } else if (provider === 'msg91') {
      const templateId = process.env.SMS_TEMPLATE_ID;
      if (!templateId) throw new Error('MSG91 requires SMS_TEMPLATE_ID');
      const response = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: { authkey: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: templateId,
          sender: senderId,
          mobiles: normalizedPhone.replace('+91', '91'),
          message
        })
      });
      providerResponse = await response.json();
      if (!response.ok) throw new Error(providerResponse.message || `MSG91 HTTP ${response.status}`);
      run(`UPDATE SmsNotifications SET status='SENT', provider_message_id=?, updated_at=datetime('now','localtime') WHERE id=?`,
        [providerResponse.request_id || providerResponse.message || null, notificationId]);
    } else {
      throw new Error(`Unsupported SMS_PROVIDER: ${provider}`);
    }
    return { status: 'SENT', provider, notificationId };
  } catch (error) {
    run(`UPDATE SmsNotifications SET status='FAILED', error_message=?, updated_at=datetime('now','localtime') WHERE id=?`,
      [error.message, notificationId]);
    return { status: 'FAILED', provider, error: error.message, notificationId };
  }
}

module.exports = { normalizeIndianPhone, sendSms };
