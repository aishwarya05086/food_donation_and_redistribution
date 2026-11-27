const { run, get } = require('../db/database');

/**
 * Creates an in-app notification and broadcasts it via Socket.IO
 */
function createNotification(io, {
  userId,
  role,
  title,
  message,
  type = 'INFO',
  relatedEntityType = null,
  relatedEntityId = null
}) {
  try {
    const res = run(`
      INSERT INTO Notifications (user_id, role, title, message, type, related_entity_type, related_entity_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [userId, role, title, message, type, relatedEntityType, relatedEntityId]);

    const notif = get('SELECT * FROM Notifications WHERE id = ?', [res.lastInsertRowid]);

    if (io) {
      // Send to specific user room if connected
      io.to(`user_${userId}`).emit('notification:new', notif);
      // Also broadcast to role room
      io.to(`role_${role}`).emit('notification:new', notif);
    }

    return notif;
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

/**
 * Broadcast notification to all users of a specific role (e.g. all NGOs, all VOLUNTEERs)
 */
function notifyRole(io, role, { title, message, type = 'INFO', relatedEntityType = null, relatedEntityId = null }) {
  try {
    const { all } = require('../db/database');
    const users = all('SELECT id FROM Users WHERE role = ?', [role]);
    for (const u of users) {
      createNotification(io, {
        userId: u.id,
        role,
        title,
        message,
        type,
        relatedEntityType,
        relatedEntityId
      });
    }
  } catch (err) {
    console.error(`Failed to notify role ${role}:`, err.message);
  }
}

module.exports = {
  createNotification,
  notifyRole
};
