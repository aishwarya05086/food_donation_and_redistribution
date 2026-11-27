const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { calculateFreshness } = require('../utils/expiry');
const { isValidCoordinates, calculateHaversineDistance, evaluateDeliveryFeasibility } = require('../utils/geo');
const { createNotification } = require('../utils/notifications');
const { sendSms } = require('../utils/sms');

// 1. NGO Dashboard Statistics & Overview
router.get('/dashboard', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const totalDonors = get('SELECT COUNT(*) as count FROM Donors').count;
    const totalDonations = get('SELECT COUNT(*) as count FROM Food_Donations').count;
    const availableFood = get("SELECT COUNT(*) as count FROM Food_Donations WHERE status IN ('AVAILABLE', 'PARTIALLY_CLAIMED')").count;
    const pendingRequests = get("SELECT COUNT(*) as count FROM Food_Requests WHERE status IN ('REQUESTED', 'APPROVED')").count;
    const activeVolunteers = get('SELECT COUNT(*) as count FROM Volunteers WHERE is_available = 1').count;
    const completedDistributions = get("SELECT COUNT(*) as count FROM Food_Requests WHERE status = 'DELIVERED'").count;
    const expiredDonations = get("SELECT COUNT(*) as count FROM Food_Donations WHERE status = 'EXPIRED'").count;

    const totalKgSaved = get(`
      SELECT SUM(requested_quantity) as total 
      FROM Food_Requests 
      WHERE status = 'DELIVERED'
    `).total || 0;

    return res.json({
      stats: {
        totalDonors,
        totalDonations,
        availableFood,
        pendingRequests,
        activeVolunteers,
        completedDistributions,
        expiredDonations,
        totalKgSaved: Math.round(totalKgSaved * 10) / 10,
        totalMealsDistributed: Math.round(totalKgSaved * 2.5)
      }
    });
  } catch (err) {
    console.error('Error fetching NGO stats:', err);
    return res.status(500).json({ error: 'Failed to fetch NGO dashboard statistics' });
  }
});

// 2. Centralized Redistribution Overview (Food + Donor + Requester + Assigned Volunteer in one view)
router.get('/central-redistribution', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const items = all(`
      SELECT 
        r.id as request_id,
        r.request_code,
        r.requested_quantity,
        r.unit,
        r.status as request_status,
        r.created_at as requested_at,
        d.id as donation_id,
        d.donation_code,
        d.food_name,
        d.food_category,
        d.initial_quantity,
        d.available_quantity,
        d.prep_date,
        d.prep_time,
        d.consume_before_time,
        d.pickup_address,
        d.pickup_lat,
        d.pickup_lng,
        dn.organization_name as donor_name,
        dn.donor_type,
        rc.organization_name as receiver_name,
        rc.receiver_type,
        r.receiver_address,
        r.receiver_lat,
        r.receiver_lng,
        va.id as assignment_id,
        va.assignment_code,
        va.status as volunteer_assignment_status,
        vu.full_name as volunteer_name,
        vu.phone as volunteer_phone,
        v.vehicle_type as volunteer_vehicle,
        lt.current_lat as live_vol_lat,
        lt.current_lng as live_vol_lng,
        lt.distance_remaining_km,
        lt.eta_minutes
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      LEFT JOIN Volunteer_Assignments va ON r.id = va.request_id
      LEFT JOIN Volunteers v ON va.volunteer_id = v.id
      LEFT JOIN Users vu ON v.user_id = vu.id
      LEFT JOIN Location_Tracking lt ON va.id = lt.assignment_id
      ORDER BY r.id DESC
    `);

    const processed = items.map(item => ({
      ...item,
      freshness: calculateFreshness(item.prep_date, item.prep_time, item.consume_before_time),
      routeDistanceKm: calculateHaversineDistance(item.pickup_lat, item.pickup_lng, item.receiver_lat, item.receiver_lng)
    }));

    return res.json(processed);
  } catch (err) {
    console.error('Error fetching central redistribution:', err);
    return res.status(500).json({ error: 'Failed to fetch redistribution data' });
  }
});

// 3. Approve or Reject donation (Section 5 Step 4)
router.put('/donations/:id/verify', authenticateToken, authorizeRoles('NGO', 'ADMIN'), async (req, res) => {
  try {
    const { status, rejection_reason } = req.body; // 'APPROVED' or 'REJECTED'
    const donationId = req.params.id;

    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ error: 'Status must be APPROVED or REJECTED' });
    }

    const donation = get(`
      SELECT d.*, dn.user_id as donor_user_id, u.phone as donor_phone
      FROM Food_Donations d
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Users u ON dn.user_id=u.id
      WHERE d.id=?
    `, [donationId]);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    const ngoId = req.ngo ? req.ngo.id : null;

    run(`
      UPDATE Food_Donations
      SET 
        verification_status = ?,
        verified_by_ngo_id = ?,
        rejection_reason = ?,
        status = CASE WHEN ? = 'REJECTED' THEN 'CANCELLED' ELSE status END,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `, [status, ngoId, rejection_reason || null, status, donationId]);

    // History log
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, ?, ?, ?, 'NGO')
    `, [
      donationId,
      status === 'APPROVED' ? 'NGO_APPROVED' : 'NGO_REJECTED',
      status === 'APPROVED' 
        ? `Food verified safe and approved for distribution by NGO` 
        : `Donation rejected by NGO. Reason: ${rejection_reason || 'Unspecified'}`,
      req.user.full_name
    ]);

    // Notify donor
    createNotification(req.app.get('io'), {
      userId: donation.donor_user_id,
      role: 'DONOR',
      title: status === 'APPROVED' ? 'Donation Approved by NGO' : 'Donation Rejected by NGO',
      message: status === 'APPROVED'
        ? `Your donation of "${donation.food_name}" has been approved for redistribution.`
        : `Your donation could not be approved. Reason: ${rejection_reason || 'Safety/inspection criteria not met'}`,
      type: status === 'APPROVED' ? 'SUCCESS' : 'WARNING',
      relatedEntityType: 'DONATION',
      relatedEntityId: donationId
    });

    const smsResult = await sendSms({
      userId: donation.donor_user_id,
      phone: donation.donor_phone,
      eventType: status === 'APPROVED' ? 'NGO_APPROVED' : 'NGO_REJECTED',
      entityType: 'DONATION',
      entityId: donationId,
      message: status === 'APPROVED'
        ? `ZERO HUNGER HUB: NGO approval confirmed for ${donation.food_name}. The donation is approved for redistribution.`
        : `ZERO HUNGER HUB: Your donation ${donation.food_name} was not approved. Reason: ${rejection_reason || 'Not specified'}`
    });

    const updatedDonation = get('SELECT * FROM Food_Donations WHERE id = ?', [donationId]);

    const io = req.app.get('io');
    if (io) {
      io.emit('donation:updated', updatedDonation);
    }

    return res.json({ message: `Donation ${status.toLowerCase()} successfully.`, donation: updatedDonation, sms: smsResult });
  } catch (err) {
    console.error('Error verifying donation:', err);
    return res.status(500).json({ error: 'Failed to update donation verification status' });
  }
});

// 4. Find nearby available volunteers (Part 5 requirement: default 5 KM, configurable radius)
router.get('/volunteers/nearby', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const { pickup_lat, pickup_lng, radius = 5 } = req.query;
    const pLat = pickup_lat != null && pickup_lat !== '' ? parseFloat(pickup_lat) : req.user.latitude;
    const pLng = pickup_lng != null && pickup_lng !== '' ? parseFloat(pickup_lng) : req.user.longitude;
    const maxRadius = parseFloat(radius) || 5.0;

    const allVols = all(`
      SELECT 
        v.*,
        u.full_name,
        u.email,
        u.phone,
        u.address,
        u.latitude as user_latitude,
        u.longitude as user_longitude
      FROM Volunteers v
      JOIN Users u ON v.user_id = u.id
      WHERE v.is_available = 1
    `);

    const processed = allVols.map((v) => {
      let distanceToPickupKm = null;
      const volunteerLat = v.current_lat != null ? v.current_lat : v.user_latitude;
      const volunteerLng = v.current_lng != null ? v.current_lng : v.user_longitude;
      if (pLat != null && pLng != null && volunteerLat != null && volunteerLng != null) {
        distanceToPickupKm = calculateHaversineDistance(pLat, pLng, volunteerLat, volunteerLng);
      }
      return {
        ...v,
        distanceToPickupKm
      };
    });

    // Filter within radius if pickup coords provided, else return all
    const filtered = processed.filter((v) => {
      if (v.distanceToPickupKm != null && maxRadius > 0 && maxRadius !== 999) {
        return v.distanceToPickupKm <= maxRadius;
      }
      return true;
    });

    // Sort by distance to pickup point
    filtered.sort((a, b) => {
      if (a.distanceToPickupKm != null && b.distanceToPickupKm != null) {
        return a.distanceToPickupKm - b.distanceToPickupKm;
      }
      return 0;
    });

    return res.json(filtered);
  } catch (err) {
    console.error('Error fetching nearby volunteers:', err);
    return res.status(500).json({ error: 'Failed to fetch nearby volunteers' });
  }
});

// 5. Assign Volunteer to Food Request (Section 5 & Part 5 Requirement)
router.post('/requests/:id/assign-volunteer', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const requestId = req.params.id;
    let { volunteer_id } = req.body;

    const request = get(`
      SELECT r.*, d.food_name, d.food_category, d.pickup_lat, d.pickup_lng, d.pickup_address, d.consume_before_time, d.prep_date, d.prep_time,
             dn.organization_name as donor_name, rc.organization_name as receiver_name, rc.user_id as receiver_user_id
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      WHERE r.id = ?
    `, [requestId]);

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    // If auto-assign requested (volunteer_id not supplied), find the nearest available volunteer
    if (!volunteer_id) {
      const availableVolunteers = all(`
        SELECT v.*, u.full_name, u.phone, u.latitude as user_latitude, u.longitude as user_longitude
        FROM Volunteers v
        JOIN Users u ON v.user_id = u.id
        WHERE v.is_available = 1
      `);

      if (availableVolunteers.length === 0) {
        return res.status(400).json({ error: 'No active volunteers currently available. Please try again shortly or invite more volunteers.' });
      }

      // Sort by distance to donor pickup location
      availableVolunteers.sort((a, b) => {
        const volunteerALat = a.current_lat != null ? a.current_lat : a.user_latitude;
        const volunteerALng = a.current_lng != null ? a.current_lng : a.user_longitude;
        const volunteerBLat = b.current_lat != null ? b.current_lat : b.user_latitude;
        const volunteerBLng = b.current_lng != null ? b.current_lng : b.user_longitude;
        const distA = calculateHaversineDistance(
          request.pickup_lat,
          request.pickup_lng,
          volunteerALat,
          volunteerALng
        );
        const distB = calculateHaversineDistance(
          request.pickup_lat,
          request.pickup_lng,
          volunteerBLat,
          volunteerBLng
        );
        if (distA == null) return distB == null ? 0 : 1;
        if (distB == null) return -1;
        return distA - distB;
      });

      volunteer_id = availableVolunteers[0].id;
    }

    const volunteer = get(`
      SELECT v.*, u.full_name, u.phone, u.id as user_id, u.latitude as user_latitude, u.longitude as user_longitude
      FROM Volunteers v
      JOIN Users u ON v.user_id = u.id
      WHERE v.id = ?
    `, [volunteer_id]);

    if (!volunteer) {
      return res.status(404).json({ error: 'Selected volunteer not found' });
    }
    const initVolLat = volunteer.current_lat != null ? volunteer.current_lat : volunteer.user_latitude;
    const initVolLng = volunteer.current_lng != null ? volunteer.current_lng : volunteer.user_longitude;
    if (!isValidCoordinates(initVolLat, initVolLng)) {
      return res.status(409).json({ error: 'The selected volunteer has no current GPS location. Ask them to enable location access before assigning this delivery.' });
    }

    const assignmentCode = 'ASN-' + Math.floor(100000 + Math.random() * 900000);
    const ngoId = req.ngo ? req.ngo.id : null;

    // Check if existing assignment
    const existingAsn = get('SELECT id, volunteer_id FROM Volunteer_Assignments WHERE request_id = ?', [requestId]);
    if (!volunteer.is_available && (!existingAsn || existingAsn.volunteer_id !== volunteer.id)) {
      return res.status(409).json({ error: 'The selected volunteer is not available for assignment.' });
    }
    const activeAssignment = get(`
      SELECT id FROM Volunteer_Assignments
      WHERE volunteer_id = ? AND status NOT IN ('DELIVERED', 'CANCELLED') AND id != ?
    `, [volunteer.id, existingAsn ? existingAsn.id : -1]);
    if (activeAssignment) {
      return res.status(409).json({ error: 'The selected volunteer already has an active assignment.' });
    }
    let assignmentId;

    if (existingAsn) {
      run(`
        UPDATE Volunteer_Assignments
        SET volunteer_id = ?, status = 'ASSIGNED', assigned_by_ngo_id = ?, assigned_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `, [volunteer.id, ngoId, existingAsn.id]);
      assignmentId = existingAsn.id;
    } else {
      const asnRes = run(`
        INSERT INTO Volunteer_Assignments (
          assignment_code, request_id, donation_id, volunteer_id, assigned_by_ngo_id, status
        ) VALUES (?, ?, ?, ?, ?, 'ASSIGNED')
      `, [assignmentCode, requestId, request.donation_id, volunteer.id, ngoId]);
      assignmentId = asnRes.lastInsertRowid;
    }

    run(`UPDATE Volunteers SET is_available = 0 WHERE id = ?`, [volunteer.id]);

    // Update request status to VOLUNTEER_ASSIGNED
    run(`
      UPDATE Food_Requests
      SET status = 'VOLUNTEER_ASSIGNED', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `, [requestId]);

    // Initial Location Tracking record
    const distRem = calculateHaversineDistance(initVolLat, initVolLng, request.pickup_lat, request.pickup_lng);

    const existingTrack = get('SELECT id FROM Location_Tracking WHERE assignment_id = ?', [assignmentId]);
    if (existingTrack) {
      run(`
        UPDATE Location_Tracking
        SET volunteer_id = ?, current_lat = ?, current_lng = ?, distance_remaining_km = ?, eta_minutes = ?, status_label = 'Volunteer Assigned'
        WHERE id = ?
      `, [volunteer.id, initVolLat, initVolLng, distRem, Math.round(distRem * 3), existingTrack.id]);
    } else {
      run(`
        INSERT INTO Location_Tracking (
          assignment_id, volunteer_id, current_lat, current_lng, speed_kmh, distance_remaining_km, eta_minutes, status_label
        ) VALUES (?, ?, ?, ?, 25.0, ?, ?, 'Volunteer Assigned')
      `, [assignmentId, volunteer.id, initVolLat, initVolLng, distRem, Math.round(distRem * 3)]);
    }

    // History log
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'VOLUNTEER_ASSIGNED', ?, ?, 'NGO')
    `, [
      request.donation_id,
      `Volunteer ${volunteer.full_name} (${volunteer.vehicle_type}) assigned to collect ${request.requested_quantity} ${request.unit} for ${request.receiver_name}`,
      req.user.full_name
    ]);

    // Notify Volunteer
    createNotification(req.app.get('io'), {
      userId: volunteer.user_id,
      role: 'VOLUNTEER',
      title: 'New Food Rescue Task Assigned! 🛵',
      message: `Pickup ${request.requested_quantity} ${request.unit} from ${request.donor_name} and deliver to ${request.receiver_name}.`,
      type: 'WARNING',
      relatedEntityType: 'ASSIGNMENT',
      relatedEntityId: assignmentId
    });

    // Notify Receiver
    createNotification(req.app.get('io'), {
      userId: request.receiver_user_id,
      role: 'RECEIVER',
      title: 'Volunteer Assigned to Your Order',
      message: `${volunteer.full_name} (${volunteer.phone}) has been assigned to deliver your food order.`,
      type: 'INFO',
      relatedEntityType: 'REQUEST',
      relatedEntityId: requestId
    });

    const fullAssignmentPayload = {
      assignmentId,
      assignment_code: assignmentCode,
      requestId,
      request_code: request.request_code,
      donationId: request.donation_id,
      food_name: request.food_name,
      food_category: request.food_category,
      requested_quantity: request.requested_quantity,
      unit: request.unit,
      donor_name: request.donor_name,
      pickup_address: request.pickup_address,
      pickup_lat: request.pickup_lat,
      pickup_lng: request.pickup_lng,
      receiver_name: request.receiver_name,
      receiver_address: request.receiver_address,
      receiver_lat: request.receiver_lat,
      receiver_lng: request.receiver_lng,
      volunteerId: volunteer.id,
      volunteer_user_id: volunteer.user_id,
      volunteerName: volunteer.full_name,
      volunteerPhone: volunteer.phone,
      volunteerVehicle: volunteer.vehicle_type,
      currentLat: initVolLat,
      currentLng: initVolLng,
      status: 'ASSIGNED',
      assigned_at: new Date().toISOString()
    };

    // Broadcast socket event in real time!
    const io = req.app.get('io');
    if (io) {
      io.emit('assignment:created', fullAssignmentPayload);
      io.emit('request:updated', {
        requestId,
        status: 'VOLUNTEER_ASSIGNED',
        assignmentId,
        volunteerName: volunteer.full_name,
        volunteerPhone: volunteer.phone
      });
    }

    return res.json({
      message: `Volunteer ${volunteer.full_name} assigned successfully`,
      assignment: fullAssignmentPayload
    });
  } catch (err) {
    console.error('Error assigning volunteer:', err);
    return res.status(500).json({ error: 'Failed to assign volunteer: ' + err.message });
  }
});

// 6. List all registered volunteers
router.get('/volunteers', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const list = all(`
      SELECT 
        v.*,
        u.full_name,
        u.email,
        u.phone,
        u.address
      FROM Volunteers v
      JOIN Users u ON v.user_id = u.id
      ORDER BY v.is_available DESC, v.total_deliveries DESC
    `);
    return res.json(list);
  } catch (err) {
    console.error('Error fetching volunteers:', err);
    return res.status(500).json({ error: 'Failed to fetch volunteers' });
  }
});

// 7. List all registered receivers
router.get('/receivers', authenticateToken, authorizeRoles('NGO', 'ADMIN'), (req, res) => {
  try {
    const list = all(`
      SELECT 
        r.*,
        u.full_name,
        u.email,
        u.phone,
        u.address,
        u.latitude,
        u.longitude
      FROM Receivers r
      JOIN Users u ON r.user_id = u.id
      ORDER BY r.id DESC
    `);
    return res.json(list);
  } catch (err) {
    console.error('Error fetching receivers:', err);
    return res.status(500).json({ error: 'Failed to fetch receivers' });
  }
});

module.exports = router;
