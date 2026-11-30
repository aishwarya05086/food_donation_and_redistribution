// Food expiry, safety window and freshness calculation engine
const { all, run, get } = require('../db/database');

/**
 * Calculates remaining safe consumption time given preparation date/time and consume-before time
 * @param {string} prepDate YYYY-MM-DD
 * @param {string} prepTime HH:MM (24h)
 * @param {string} consumeBeforeTime HH:MM (24h)
 * @returns {object} { remainingHours, remainingMinutes, status, color, label, isExpired }
 */
function calculateFreshness(prepDate, prepTime, consumeBeforeTime) {
  try {
    const now = new Date();
    
    // Parse target consume-before deadline
    if (!consumeBeforeTime) {
      consumeBeforeTime = '23:59';
    }
    const [cHours, cMinutes] = consumeBeforeTime.split(':').map(Number);
    
    // Extract year, month, day safely from prepDate string
    let year = now.getFullYear();
    let month = now.getMonth();
    let day = now.getDate();

    if (prepDate && prepDate.includes('-')) {
      const parts = prepDate.split('-').map(Number);
      if (parts.length === 3) {
        year = parts[0];
        month = parts[1] - 1; // 0-indexed
        day = parts[2];
      }
    }

    const deadline = new Date(year, month, day, cHours || 0, cMinutes || 0, 0, 0);

    // If prepTime provided, check if consumeBefore wraps around past midnight
    if (prepTime && prepTime.includes(':')) {
      const [pHours] = prepTime.split(':').map(Number);
      if (cHours < pHours) {
        deadline.setDate(deadline.getDate() + 1);
      }
    }

    const diffMs = deadline.getTime() - now.getTime();
    const remainingMinutes = Math.floor(diffMs / (1000 * 60));
    const remainingHours = Math.round((remainingMinutes / 60) * 10) / 10;

    if (remainingMinutes <= 0) {
      return {
        remainingHours: 0,
        remainingMinutes: 0,
        status: 'EXPIRED',
        color: 'red',
        badgeColor: 'bg-red-600 text-white',
        label: 'EXPIRED - UNSAFE',
        isExpired: true,
        isBlocked: true,
        deadlineStr: `${String(cHours).padStart(2, '0')}:${String(cMinutes || 0).padStart(2, '0')}`
      };
    }

    // Critical threshold: under 45 minutes
    if (remainingMinutes <= 45) {
      return {
        remainingHours,
        remainingMinutes,
        status: 'CRITICAL',
        color: 'red',
        badgeColor: 'bg-red-500 text-white animate-pulse',
        label: `${remainingMinutes}m REMAINING (CRITICAL)`,
        isExpired: false,
        isBlocked: true,
        deadlineStr: `${String(cHours).padStart(2, '0')}:${String(cMinutes || 0).padStart(2, '0')}`
      };
    }

    // Approaching deadline: between 45 min and 2.5 hours (150 min)
    if (remainingMinutes <= 150) {
      const hrs = Math.floor(remainingMinutes / 60);
      const mins = remainingMinutes % 60;
      const text = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
      return {
        remainingHours,
        remainingMinutes,
        status: 'APPROACHING_DEADLINE',
        color: 'yellow',
        badgeColor: 'bg-amber-500 text-white',
        label: `${text} REMAINING (URGENT)`,
        isExpired: false,
        isBlocked: false,
        deadlineStr: `${String(cHours).padStart(2, '0')}:${String(cMinutes || 0).padStart(2, '0')}`
      };
    }

    // Green: safe consumption time available (> 2.5 hours)
    const hrs = Math.floor(remainingMinutes / 60);
    const mins = remainingMinutes % 60;
    return {
      remainingHours,
      remainingMinutes,
      status: 'FRESH_SAFE',
      color: 'green',
      badgeColor: 'bg-emerald-600 text-white',
      label: `${hrs}h ${mins}m REMAINING (SAFE)`,
      isExpired: false,
      isBlocked: false,
      deadlineStr: `${String(cHours).padStart(2, '0')}:${String(cMinutes || 0).padStart(2, '0')}`
    };
  } catch (err) {
    console.error('Freshness calculation error:', err);
    return {
      remainingHours: 3.0,
      remainingMinutes: 180,
      status: 'FRESH_SAFE',
      color: 'green',
      badgeColor: 'bg-emerald-600 text-white',
      label: '3h REMAINING (SAFE)',
      isExpired: false,
      isBlocked: false,
      deadlineStr: 'Safe'
    };
  }
}

/**
 * Periodically check and auto-expire donations whose safe consumption time has passed
 */
function scanAndExpireDonations(io) {
  try {
    const activeDonations = all(`
      SELECT id, donation_code, food_name, prep_date, prep_time, consume_before_time, donor_id, status
      FROM Food_Donations
      WHERE status IN ('AVAILABLE', 'PARTIALLY_CLAIMED', 'PENDING_PICKUP')
    `);

    for (const don of activeDonations) {
      const freshness = calculateFreshness(don.prep_date, don.prep_time, don.consume_before_time);
      if (freshness.isExpired) {
        console.log(`Donation ${don.donation_code} (${don.food_name}) has expired. Updating status to EXPIRED.`);
        
        run(`
          UPDATE Food_Donations 
          SET status = 'EXPIRED', updated_at = datetime('now', 'localtime') 
          WHERE id = ?
        `, [don.id]);

        // Add history entry
        run(`
          INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
          VALUES (?, 'EXPIRED', 'Food safe consumption deadline passed. Automatically marked EXPIRED.', 'System Expiry Engine', 'SYSTEM')
        `, [don.id]);

        const updatedDon = get('SELECT * FROM Food_Donations WHERE id = ?', [don.id]);

        // Notify donor and NGOs
        if (io) {
          const donorUser = get('SELECT user_id FROM Donors WHERE id = ?', [don.donor_id]);
          io.to('role_RECEIVER')
            .to('role_NGO')
            .to(`user_${donorUser.user_id}`)
            .emit('donation:expired', {
            donationId: don.id,
            donationCode: don.donation_code,
            foodName: don.food_name
          });
          io.to('role_RECEIVER')
            .to('role_NGO')
            .to(`user_${donorUser.user_id}`)
            .emit('donation:updated', updatedDon);
        }
      }
    }
  } catch (err) {
    console.error('Error during auto-expiry check:', err.message);
  }
}

module.exports = {
  calculateFreshness,
  scanAndExpireDonations
};
