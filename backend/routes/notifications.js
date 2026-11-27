const express = require('express');
const router = express.Router();
const { all, run } = require('../db/database');
const { authenticateToken } = require('../middleware/auth');

// Get notifications for current user
router.get('/', authenticateToken, (req, res) => {
  try {
    const notifications = all(`
      SELECT * FROM Notifications
      WHERE user_id = ? OR role = ?
      ORDER BY id DESC
      LIMIT 50
    `, [req.user.id, req.user.role]);

    const unreadCount = notifications.filter(n => n.is_read === 0).length;

    return res.json({
      unreadCount,
      notifications
    });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    return res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Mark single notification as read
router.put('/:id/read', authenticateToken, (req, res) => {
  try {
    run(`UPDATE Notifications SET is_read = 1 WHERE id = ?`, [req.params.id]);
    return res.json({ message: 'Notification marked as read' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

// Mark all as read
router.put('/read-all', authenticateToken, (req, res) => {
  try {
    run(`UPDATE Notifications SET is_read = 1 WHERE user_id = ? OR role = ?`, [req.user.id, req.user.role]);
    return res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to mark all notifications as read' });
  }
});

// SMS delivery history for the current donor
router.get('/sms-history', authenticateToken, (req, res) => {
  try {
    const history = all(`
      SELECT id, phone, event_type, entity_type, entity_id, message, status,
             provider, provider_message_id, error_message, created_at, updated_at
      FROM SmsNotifications
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 100
    `, [req.user.id]);
    return res.json(history);
  } catch (err) {
    console.error('SMS history error:', err);
    return res.status(500).json({ error: 'Failed to fetch SMS history' });
  }
});

module.exports = router;
