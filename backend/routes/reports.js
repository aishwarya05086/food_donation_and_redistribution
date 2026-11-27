const express = require('express');
const router = express.Router();
const { all, get } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// 1. Comprehensive Analytics & Metrics for Dashboards & Reports
router.get('/analytics', (req, res) => {
  try {
    // 1. Daily donation trend (last 7 days)
    const dailyDonations = all(`
      SELECT 
        DATE(created_at) as date,
        COUNT(*) as donations_count,
        SUM(initial_quantity) as total_kg
      FROM Food_Donations
      GROUP BY DATE(created_at)
      ORDER BY DATE(created_at) DESC
      LIMIT 7
    `);

    // 2. Food category distribution
    const categoryStats = all(`
      SELECT 
        food_category,
        food_type,
        COUNT(*) as count,
        SUM(initial_quantity) as total_kg
      FROM Food_Donations
      GROUP BY food_category, food_type
    `);

    // 3. Top Donor Contributions
    const donorLeaderboard = all(`
      SELECT 
        dn.organization_name,
        dn.donor_type,
        COUNT(d.id) as total_donations,
        SUM(d.initial_quantity) as total_kg_donated,
        SUM(CASE WHEN d.status = 'COMPLETED' OR d.status = 'PARTIALLY_CLAIMED' THEN (d.initial_quantity - d.available_quantity) ELSE 0 END) as total_kg_distributed
      FROM Donors dn
      LEFT JOIN Food_Donations d ON dn.id = d.donor_id
      GROUP BY dn.id
      ORDER BY total_kg_donated DESC
    `);

    // 4. Volunteer Performance Report
    const volunteerPerformance = all(`
      SELECT 
        u.full_name as volunteer_name,
        u.phone,
        v.vehicle_type,
        v.rating,
        v.total_deliveries,
        COUNT(va.id) as current_tasks,
        SUM(CASE WHEN va.status = 'DELIVERED' THEN 1 ELSE 0 END) as completed_missions
      FROM Volunteers v
      JOIN Users u ON v.user_id = u.id
      LEFT JOIN Volunteer_Assignments va ON v.id = va.volunteer_id
      GROUP BY v.id
      ORDER BY completed_missions DESC, v.total_deliveries DESC
    `);

    // 5. NGO Activity Report
    const ngoActivity = all(`
      SELECT 
        n.ngo_name,
        n.registration_number,
        COUNT(DISTINCT r.id) as coordinated_requests,
        COUNT(DISTINCT va.id) as assigned_volunteers
      FROM NGOs n
      LEFT JOIN Food_Requests r ON n.id = r.ngo_id
      LEFT JOIN Volunteer_Assignments va ON n.id = va.assigned_by_ngo_id
      GROUP BY n.id
    `);

    // 6. Food Wastage Reduction & CO2 Impact
    // Scientific metric: 1 kg food waste prevented saves ~2.5 kg CO2 equivalent and provides ~2.5 meals
    const totals = get(`
      SELECT 
        COALESCE(SUM(initial_quantity), 0) as total_donated_kg,
        COALESCE(SUM(initial_quantity - available_quantity), 0) as total_distributed_kg
      FROM Food_Donations
    `);

    const expired = get(`
      SELECT 
        COUNT(*) as count,
        COALESCE(SUM(available_quantity), 0) as expired_kg
      FROM Food_Donations
      WHERE status = 'EXPIRED'
    `);

    const kgDistributed = totals.total_distributed_kg || 0;
    const co2SavedKg = Math.round(kgDistributed * 2.5 * 10) / 10;
    const mealsServed = Math.round(kgDistributed * 2.5);

    return res.json({
      summary: {
        totalDonatedKg: Math.round(totals.total_donated_kg * 10) / 10,
        totalDistributedKg: Math.round(kgDistributed * 10) / 10,
        expiredCount: expired.count,
        expiredKg: Math.round(expired.expired_kg * 10) / 10,
        co2SavedKg,
        mealsServed
      },
      dailyDonations,
      categoryStats,
      donorLeaderboard,
      volunteerPerformance,
      ngoActivity
    });
  } catch (err) {
    console.error('Error fetching analytics:', err);
    return res.status(500).json({ error: 'Failed to generate reports' });
  }
});

// 2. Export CSV for Excel download
router.get('/export/:reportType', (req, res) => {
  try {
    const type = req.params.reportType; // 'donations' | 'distributions' | 'donors' | 'volunteers' | 'expired'

    let headers = [];
    let rows = [];
    let filename = `zerohungerhub-${type}-${Date.now()}.csv`;

    if (type === 'donations') {
      headers = ['Donation Code', 'Food Name', 'Category', 'Donor', 'Initial Qty (kg)', 'Available Qty (kg)', 'Prep Date', 'Status', 'Date Listed'];
      const data = all(`
        SELECT d.donation_code, d.food_name, d.food_category, dn.organization_name, d.initial_quantity, d.available_quantity, d.prep_date, d.status, d.created_at
        FROM Food_Donations d
        JOIN Donors dn ON d.donor_id = dn.id
        ORDER BY d.id DESC
      `);
      rows = data.map(r => [
        r.donation_code,
        `"${r.food_name.replace(/"/g, '""')}"`,
        r.food_category,
        `"${r.organization_name.replace(/"/g, '""')}"`,
        r.initial_quantity,
        r.available_quantity,
        r.prep_date,
        r.status,
        r.created_at
      ]);
    } else if (type === 'distributions') {
      headers = ['Request Code', 'Food Item', 'Donor', 'Receiver', 'Delivered Qty (kg)', 'Status', 'Requested At'];
      const data = all(`
        SELECT r.request_code, d.food_name, dn.organization_name as donor_name, rc.organization_name as receiver_name, r.requested_quantity, r.status, r.created_at
        FROM Food_Requests r
        JOIN Food_Donations d ON r.donation_id = d.id
        JOIN Donors dn ON d.donor_id = dn.id
        JOIN Receivers rc ON r.receiver_id = rc.id
        ORDER BY r.id DESC
      `);
      rows = data.map(r => [
        r.request_code,
        `"${r.food_name.replace(/"/g, '""')}"`,
        `"${r.donor_name.replace(/"/g, '""')}"`,
        `"${r.receiver_name.replace(/"/g, '""')}"`,
        r.requested_quantity,
        r.status,
        r.created_at
      ]);
    } else if (type === 'donors') {
      headers = ['Organization Name', 'Type', 'Contact Person', 'FSSAI Number', 'Total Donations (kg)', 'Date Registered'];
      const data = all(`
        SELECT dn.organization_name, dn.donor_type, dn.contact_person, dn.fssai_number, COALESCE(SUM(d.initial_quantity), 0) as total_kg, dn.created_at
        FROM Donors dn
        LEFT JOIN Food_Donations d ON dn.id = d.donor_id
        GROUP BY dn.id
      `);
      rows = data.map(r => [
        `"${r.organization_name.replace(/"/g, '""')}"`,
        r.donor_type,
        `"${(r.contact_person || '').replace(/"/g, '""')}"`,
        r.fssai_number || 'N/A',
        r.total_kg,
        r.created_at
      ]);
    } else if (type === 'volunteers') {
      headers = ['Volunteer Name', 'Phone', 'Vehicle', 'Deliveries Completed', 'Rating', 'Service Radius (km)'];
      const data = all(`
        SELECT u.full_name, u.phone, v.vehicle_type, v.total_deliveries, v.rating, v.service_radius_km
        FROM Volunteers v
        JOIN Users u ON v.user_id = u.id
      `);
      rows = data.map(r => [
        `"${r.full_name.replace(/"/g, '""')}"`,
        r.phone,
        r.vehicle_type,
        r.total_deliveries,
        r.rating,
        r.service_radius_km
      ]);
    } else {
      headers = ['Code', 'Food Item', 'Category', 'Donor', 'Waste Qty (kg)', 'Status'];
      const data = all(`
        SELECT d.donation_code, d.food_name, d.food_category, dn.organization_name, d.available_quantity, d.status
        FROM Food_Donations d
        JOIN Donors dn ON d.donor_id = dn.id
        WHERE d.status = 'EXPIRED'
      `);
      rows = data.map(r => [
        r.donation_code,
        `"${r.food_name.replace(/"/g, '""')}"`,
        r.food_category,
        `"${r.organization_name.replace(/"/g, '""')}"`,
        r.available_quantity,
        r.status
      ]);
    }

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csvContent);
  } catch (err) {
    console.error('CSV export error:', err);
    return res.status(500).json({ error: 'Failed to export CSV report' });
  }
});

module.exports = router;
