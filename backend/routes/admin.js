const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// 1. Admin Global Overview
router.get('/overview', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  try {
    const totalUsers = get('SELECT COUNT(*) as count FROM Users').count;
    const totalDonors = get('SELECT COUNT(*) as count FROM Donors').count;
    const totalReceivers = get('SELECT COUNT(*) as count FROM Receivers').count;
    const totalNGOs = get('SELECT COUNT(*) as count FROM NGOs').count;
    const totalVolunteers = get('SELECT COUNT(*) as count FROM Volunteers').count;
    const totalDonations = get('SELECT COUNT(*) as count FROM Food_Donations').count;
    const activeDonations = get("SELECT COUNT(*) as count FROM Food_Donations WHERE status IN ('AVAILABLE', 'PARTIALLY_CLAIMED')").count;
    const completedDeliveries = get("SELECT COUNT(*) as count FROM Food_Requests WHERE status = 'DELIVERED'").count;
    const activeDeliveries = get("SELECT COUNT(*) as count FROM Volunteer_Assignments WHERE status IN ('ASSIGNED', 'ACCEPTED', 'EN_ROUTE_PICKUP', 'PICKED_UP', 'EN_ROUTE_DELIVERY')").count;
    const expiredDonations = get("SELECT COUNT(*) as count FROM Food_Donations WHERE status = 'EXPIRED'").count;
    const pendingRequests = get("SELECT COUNT(*) as count FROM Food_Requests WHERE status IN ('REQUESTED','APPROVED')").count;
    const activeVolunteerAssignments = get("SELECT COUNT(*) as count FROM Volunteer_Assignments WHERE status IN ('ASSIGNED','ACCEPTED','EN_ROUTE_PICKUP','PICKED_UP','EN_ROUTE_DELIVERY')").count;

    const totals = get(`
      SELECT 
        COALESCE(SUM(initial_quantity), 0) as total_kg_donated,
        COALESCE(SUM(initial_quantity - available_quantity), 0) as total_kg_distributed
      FROM Food_Donations
    `);

    return res.json({
      metrics: {
        totalUsers,
        totalDonors,
        totalReceivers,
        totalNGOs,
        totalVolunteers,
        totalDonations,
        activeDonations,
        completedDeliveries,
        activeDeliveries,
        expiredDonations,
        pendingRequests,
        activeVolunteerAssignments,
        totalKgDonated: Math.round(totals.total_kg_donated * 10) / 10,
        totalKgDistributed: Math.round(totals.total_kg_distributed * 10) / 10,
        mealsSaved: Math.round(totals.total_kg_distributed * 2.5)
      }
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    return res.status(500).json({ error: 'Failed to fetch admin overview' });
  }
});

// 2. User Management (List all users with roles and status)
router.get('/users', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  try {
    const users = all(`
      SELECT 
        u.id, u.email, u.full_name, u.phone, u.role, u.address, u.is_verified, u.created_at,
        CASE 
          WHEN u.role = 'DONOR' THEN (SELECT organization_name FROM Donors WHERE user_id = u.id)
          WHEN u.role = 'RECEIVER' THEN (SELECT organization_name FROM Receivers WHERE user_id = u.id)
          WHEN u.role = 'NGO' THEN (SELECT ngo_name FROM NGOs WHERE user_id = u.id)
          WHEN u.role = 'VOLUNTEER' THEN (SELECT vehicle_type FROM Volunteers WHERE user_id = u.id)
          ELSE 'Admin Staff'
        END as org_or_vehicle
      FROM Users u
      ORDER BY u.id DESC
    `);
    return res.json(users);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// 3. Verify or Toggle User Status
router.put('/users/:id/toggle-verify', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  try {
    const user = get('SELECT id, is_verified FROM Users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const newStatus = user.is_verified === 1 ? 0 : 1;
    run('UPDATE Users SET is_verified = ? WHERE id = ?', [newStatus, user.id]);

    return res.json({ message: 'User verification updated', is_verified: newStatus });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update user verification' });
  }
});

// 4. Manage Complaints
router.get('/complaints', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  try {
    const complaints = all(`
      SELECT c.*, u.full_name, u.email, u.role
      FROM Complaints c
      LEFT JOIN Users u ON c.user_id = u.id
      ORDER BY c.id DESC
    `);
    return res.json(complaints);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch complaints' });
  }
});

// Resolve Complaint
router.put('/complaints/:id/resolve', authenticateToken, authorizeRoles('ADMIN'), (req, res) => {
  try {
    run("UPDATE Complaints SET status = 'RESOLVED' WHERE id = ?", [req.params.id]);
    return res.json({ message: 'Complaint marked as resolved' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to resolve complaint' });
  }
});

module.exports = router;
