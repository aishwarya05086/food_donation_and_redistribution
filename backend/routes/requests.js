const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { calculateFreshness } = require('../utils/expiry');
const { isValidCoordinates, evaluateDeliveryFeasibility, calculateHaversineDistance } = require('../utils/geo');
const { createNotification, notifyRole } = require('../utils/notifications');
const { sendSms } = require('../utils/sms');
const { calculateOSRMRouting } = require('../utils/geo');

// Helper to fetch full donation
function getFullDonation(id) {
  return get(`
    SELECT 
      d.*,
      c.name as category_name,
      dn.organization_name as donor_name,
      dn.donor_type,
      dn.contact_person as donor_contact_person,
      u.address as donor_address,
      u.phone as donor_phone_user
    FROM Food_Donations d
    LEFT JOIN Food_Categories c ON d.category_id = c.id
    JOIN Donors dn ON d.donor_id = dn.id
    JOIN Users u ON dn.user_id = u.id
    WHERE d.id = ?
  `, [id]);
}

// 1. Submit food request (Receiver only)
router.post('/', authenticateToken, authorizeRoles('RECEIVER'), (req, res) => {
  try {
    const {
      donation_id,
      requested_quantity,
      receiver_address,
      receiver_lat,
      receiver_lng,
      receiver_phone,
      remarks
    } = req.body;

    if (!donation_id || !requested_quantity || parseFloat(requested_quantity) <= 0) {
      return res.status(400).json({ error: 'Valid donation ID and requested quantity are required' });
    }

    const receiver = req.receiver;
    if (!receiver) {
      return res.status(403).json({ error: 'Receiver profile not found' });
    }

    // 1. Fetch donation and lock verification
    const donation = get('SELECT * FROM Food_Donations WHERE id = ?', [donation_id]);
    if (!donation) {
      return res.status(404).json({ error: 'Food donation not found' });
    }
    if (!isValidCoordinates(donation.pickup_lat, donation.pickup_lng) || !donation.pickup_address?.trim()) {
      return res.status(400).json({ error: 'This donation has no valid pickup location. The donor must update its address before it can be requested.' });
    }

    // Check status
    if (donation.status === 'COMPLETED' || donation.status === 'CANCELLED' || donation.status === 'EXPIRED' || donation.status === 'FULLY_ALLOCATED') {
      return res.status(400).json({ error: `This food donation is no longer available (${donation.status})` });
    }

    // 2. Check safe consumption time
    const freshness = calculateFreshness(donation.prep_date, donation.prep_time, donation.consume_before_time);
    if (freshness.isExpired) {
      // Auto update to EXPIRED
      run("UPDATE Food_Donations SET status = 'EXPIRED', updated_at = datetime('now', 'localtime') WHERE id = ?", [donation.id]);
      const updatedDonation = getFullDonation(donation.id);
      const io = req.app.get('io');
      if (io) {
        const donorUser = get('SELECT user_id FROM Donors WHERE id = ?', [donation.donor_id]);
        io.to('role_RECEIVER')
          .to('role_NGO')
          .to(`user_${donorUser.user_id}`)
          .emit('donation:expired', { donationId: donation.id, donationCode: donation.donation_code, foodName: donation.food_name });
        io.to('role_RECEIVER')
          .to('role_NGO')
          .to(`user_${donorUser.user_id}`)
          .emit('donation:updated', updatedDonation);
      }
      return res.status(400).json({ error: 'Food has reached or passed its safe consumption deadline. Request cannot be accepted for health safety.' });
    }

    // 3. Check requested quantity
    const reqQty = parseFloat(requested_quantity);
    if (reqQty > donation.available_quantity) {
      return res.status(400).json({
        error: `Requested quantity (${reqQty} ${donation.unit}) exceeds currently available quantity (${donation.available_quantity} ${donation.unit}).`
      });
    }

    // Coordinates
    const recLat = receiver_lat != null ? parseFloat(receiver_lat) : (req.user.latitude != null ? parseFloat(req.user.latitude) : null);
    const recLng = receiver_lng != null ? parseFloat(receiver_lng) : (req.user.longitude != null ? parseFloat(req.user.longitude) : null);
    const recAddress = typeof receiver_address === 'string' ? receiver_address.trim() : '';
    if (!isValidCoordinates(recLat, recLng) || !recAddress) {
      return res.status(400).json({ error: 'A valid receiver latitude and longitude are required. Detect or select your location first.' });
    }
    const recPhone = receiver_phone || req.user.phone;

    // 4. Check Smart Feasibility (Travel time + buffer vs Safe consumption time)
    const feasibility = evaluateDeliveryFeasibility({
      donorLat: donation.pickup_lat,
      donorLng: donation.pickup_lng,
      receiverLat: recLat,
      receiverLng: recLng,
      remainingSafeHours: freshness.remainingHours,
      vehicleType: 'Bike'
    });

    if (!feasibility.isSafe) {
      return res.status(400).json({
        error: `Cannot request this food: Estimated delivery time exceeds safe consumption deadline. ${feasibility.warningMessage}`
      });
    }

    // 5. ATOMIC QUANTITY DEDUCTION (PART 7 REQUIREMENT)
    // Decrement available quantity immediately so other receivers cannot double-claim
    const updateResult = run(`
      UPDATE Food_Donations
      SET 
        available_quantity = available_quantity - ?,
        status = CASE 
          WHEN (available_quantity - ?) <= 0.001 THEN 'FULLY_ALLOCATED' 
          ELSE 'PARTIALLY_CLAIMED' 
        END,
        updated_at = datetime('now', 'localtime')
      WHERE id = ? AND available_quantity >= ?
    `, [reqQty, reqQty, donation.id, reqQty]);

    if (updateResult.changes === 0) {
      return res.status(400).json({
        error: 'The requested quantity was just claimed by another receiver. Please check current available quantity.'
      });
    }

    // 6. Generate Request Code
    const requestCode = 'REQ-' + Math.floor(100000 + Math.random() * 900000);

    // Pick first active NGO as coordinator if available
    const defaultNgo = get('SELECT id, user_id FROM NGOs LIMIT 1');
    const ngoId = defaultNgo ? defaultNgo.id : null;

    const reqResult = run(`
      INSERT INTO Food_Requests (
        request_code, donation_id, receiver_id, requested_quantity, unit,
        receiver_address, receiver_lat, receiver_lng, receiver_phone,
        status, remarks, ngo_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?)
    `, [
      requestCode,
      donation.id,
      receiver.id,
      reqQty,
      donation.unit,
      recAddress,
      recLat,
      recLng,
      recPhone,
      remarks || 'Surplus food request for beneficiaries',
      ngoId
    ]);

    const requestId = reqResult.lastInsertRowid;

    // Log history
    const updatedDonation = getFullDonation(donation.id);
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'REQUESTED', ?, ?, 'RECEIVER')
    `, [
      donation.id,
      `Request ${requestCode} placed for ${reqQty} ${donation.unit} by ${receiver.organization_name}. Remaining available: ${updatedDonation.available_quantity} ${donation.unit}`,
      req.user.full_name
    ]);

    // 7. Notify Donor
    const donorUser = get('SELECT user_id FROM Donors WHERE id = ?', [donation.donor_id]);
    if (donorUser) {
      createNotification(req.app.get('io'), {
        userId: donorUser.user_id,
        role: 'DONOR',
        title: 'New Food Request Received',
        message: `${receiver.organization_name} requested ${reqQty} ${donation.unit} of "${donation.food_name}". Remaining: ${updatedDonation.available_quantity} ${donation.unit}.`,
        type: 'INFO',
        relatedEntityType: 'REQUEST',
        relatedEntityId: requestId
      });
    }

    // 8. Notify NGO Coordinators
    notifyRole(req.app.get('io'), 'NGO', {
      title: 'Action Needed: New Food Request',
      message: `${receiver.organization_name} requested ${reqQty} ${donation.unit} from "${donation.food_name}". Please verify and assign volunteer.`,
      type: 'WARNING',
      relatedEntityType: 'REQUEST',
      relatedEntityId: requestId
    });

    // 9. Notify Receiver confirmation
    createNotification(req.app.get('io'), {
      userId: req.user.id,
      role: 'RECEIVER',
      title: 'Food Request Placed',
      message: `Your request (${requestCode}) for ${reqQty} ${donation.unit} has been placed. NGO coordinator will assign a volunteer.`,
      type: 'SUCCESS',
      relatedEntityType: 'REQUEST',
      relatedEntityId: requestId
    });

    // 10. Real-time Broadcast: Update all dashboards immediately!
    const io = req.app.get('io');
    const fullRequestPayload = {
      id: requestId,
      request_code: requestCode,
      donation_id: donation.id,
      food_name: donation.food_name,
      food_category: donation.food_category,
      requested_quantity: reqQty,
      unit: donation.unit,
      receiver_name: receiver.organization_name,
      receiver_address: recAddress,
      receiver_lat: recLat,
      receiver_lng: recLng,
      donor_name: updatedDonation.donor_name,
      pickup_address: updatedDonation.pickup_address,
      pickup_lat: updatedDonation.pickup_lat,
      pickup_lng: updatedDonation.pickup_lng,
      status: 'REQUESTED',
      created_at: new Date().toISOString()
    };

    if (io) {
      io.to('role_NGO')
        .to(`user_${donorUser.user_id}`)
        .to(`user_${req.user.id}`)
        .emit('request:created', fullRequestPayload);
      io.to('role_RECEIVER')
        .to('role_NGO')
        .to(`user_${donorUser.user_id}`)
        .emit('donation:updated', {
          ...updatedDonation,
          freshness: calculateFreshness(updatedDonation.prep_date, updatedDonation.prep_time, updatedDonation.consume_before_time)
        });
    }

    return res.status(201).json({
      message: 'Food request created successfully! Remaining quantity updated.',
      request: {
        id: requestId,
        request_code: requestCode,
        requested_quantity: reqQty,
        unit: donation.unit,
        remaining_quantity: updatedDonation.available_quantity,
        donation_status: updatedDonation.status,
        feasibility
      }
    });
  } catch (err) {
    console.error('Error submitting food request:', err);
    return res.status(500).json({ error: 'Server error while requesting food: ' + err.message });
  }
});

// Receiver acceptance (separate from volunteer acceptance)
router.post('/:id/accept', authenticateToken, authorizeRoles('RECEIVER'), async (req, res) => {
  try {
    const requestId = req.params.id;
    const request = get(`
      SELECT r.*, d.food_name, d.donor_id, d.donor_phone, d.pickup_lat, d.pickup_lng,
             dn.organization_name as donor_name, dn.user_id as donor_user_id,
             rc.organization_name as receiver_name
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      WHERE r.id = ? AND r.receiver_id = ?
    `, [requestId, req.receiver.id]);

    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.status !== 'REQUESTED') {
      return res.status(409).json({ error: `Request is already ${request.status}` });
    }

    const route = await calculateOSRMRouting(
      { lat: request.pickup_lat, lng: request.pickup_lng },
      { lat: request.receiver_lat, lng: request.receiver_lng }
    );
    const straightDistance = calculateHaversineDistance(
      request.pickup_lat, request.pickup_lng, request.receiver_lat, request.receiver_lng
    );
    const roadDistance = route ? route.roadDistanceKm : straightDistance;
    const duration = route ? route.durationMinutes : evaluateDeliveryFeasibility({
      donorLat: request.pickup_lat,
      donorLng: request.pickup_lng,
      receiverLat: request.receiver_lat,
      receiverLng: request.receiver_lng,
      remainingSafeHours: 24,
      vehicleType: 'Bike'
    }).deliveryEtaMinutes;
    const etaSource = route ? 'OSRM road route' : 'FALLBACK estimated straight-line route';

    run(`
      UPDATE Food_Requests
      SET status='APPROVED',
          road_distance_km=?,
          route_duration_minutes=?,
          eta_minutes=?,
          eta_source=?,
          eta_updated_at=datetime('now','localtime'),
          updated_at=datetime('now','localtime')
      WHERE id=?
    `, [roadDistance, duration, duration, etaSource, requestId]);

    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'RECEIVER_ACCEPTED', ?, ?, 'RECEIVER')
    `, [
      request.donation_id,
      `${request.receiver_name} accepted ${request.requested_quantity} ${request.unit} of ${request.food_name}`,
      req.user.full_name
    ]);

    const smsMessage = `ZERO HUNGER HUB: Good news! Your food donation of ${request.requested_quantity} ${request.unit} ${request.food_name} has been accepted by ${request.receiver_name}. Thank you for helping reduce food wastage!`;
    const smsResult = await sendSms({
      userId: request.donor_user_id,
      phone: request.donor_phone,
      eventType: 'RECEIVER_ACCEPTED',
      entityType: 'REQUEST',
      entityId: requestId,
      message: smsMessage
    });

    createNotification(req.app.get('io'), {
      userId: request.donor_user_id,
      role: 'DONOR',
      title: 'Receiver Accepted Your Donation',
      message: `${request.receiver_name} accepted ${request.requested_quantity} ${request.unit} of ${request.food_name}.`,
      type: 'SUCCESS',
      relatedEntityType: 'REQUEST',
      relatedEntityId: requestId
    });

    notifyRole(req.app.get('io'), 'NGO', {
      title: 'Receiver Accepted Food',
      message: `${request.receiver_name} accepted ${request.requested_quantity} ${request.unit} of ${request.food_name}. Assign a volunteer.`,
      type: 'SUCCESS',
      relatedEntityType: 'REQUEST',
      relatedEntityId: requestId
    });

    const io = req.app.get('io');
    if (io) io.emit('request:updated', { requestId, status: 'APPROVED', roadDistanceKm: roadDistance, etaMinutes: duration, etaSource });

    return res.json({
      message: 'Request accepted successfully',
      status: 'APPROVED',
      roadDistanceKm: roadDistance,
      estimatedTravelMinutes: duration,
      etaSource,
      sms: smsResult
    });
  } catch (err) {
    console.error('Receiver acceptance error:', err);
    return res.status(500).json({ error: 'Failed to accept food request' });
  }
});

// 2. Get current receiver's requests and delivery history
router.get('/receiver/my', authenticateToken, authorizeRoles('RECEIVER'), (req, res) => {
  try {
    const receiverId = req.receiver.id;

    const requests = all(`
      SELECT 
        r.*,
        d.donation_code,
        d.food_name,
        d.food_category,
        d.food_type,
        d.prep_date,
        d.prep_time,
        d.consume_before_time,
        d.pickup_address,
        d.pickup_lat,
        d.pickup_lng,
        d.donor_phone,
        dn.organization_name as donor_name,
        dn.donor_type,
        va.id as assignment_id,
        va.status as volunteer_status,
        v.user_id as volunteer_user_id,
        vu.full_name as volunteer_name,
        vu.phone as volunteer_phone,
        v.vehicle_type as volunteer_vehicle,
        lt.current_lat as volunteer_lat,
        lt.current_lng as volunteer_lng,
        lt.distance_remaining_km,
        lt.eta_minutes
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      LEFT JOIN Volunteer_Assignments va ON r.id = va.request_id
      LEFT JOIN Volunteers v ON va.volunteer_id = v.id
      LEFT JOIN Users vu ON v.user_id = vu.id
      LEFT JOIN Location_Tracking lt ON va.id = lt.assignment_id
        AND lt.status_label LIKE 'Live GPS:%'
        AND lt.id = (
          SELECT MAX(id) FROM Location_Tracking
          WHERE assignment_id = va.id AND status_label LIKE 'Live GPS:%'
        )
      WHERE r.receiver_id = ?
      ORDER BY r.id DESC
    `, [receiverId]);

    const processed = requests.map(item => ({
      ...item,
      freshness: calculateFreshness(item.prep_date, item.prep_time, item.consume_before_time),
      distanceKm: calculateHaversineDistance(item.receiver_lat, item.receiver_lng, item.pickup_lat, item.pickup_lng)
    }));

    return res.json(processed);
  } catch (err) {
    console.error('Error fetching receiver requests:', err);
    return res.status(500).json({ error: 'Failed to fetch food requests' });
  }
});

// 3. Confirm delivery receipt (Receiver confirmation - Section 6 & 18 Step 14)
router.post('/:id/confirm-receipt', authenticateToken, authorizeRoles('RECEIVER'), (req, res) => {
  try {
    const requestId = req.params.id;
    const { feedback, notes } = req.body;

    const request = get(`
      SELECT r.*, d.initial_quantity, d.available_quantity, d.id as donation_id, d.food_name, va.id as assignment_id, va.volunteer_id
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      LEFT JOIN Volunteer_Assignments va ON r.id = va.request_id
      WHERE r.id = ? AND r.receiver_id = ?
    `, [requestId, req.receiver.id]);

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    // Update request status to DELIVERED
    run(`UPDATE Food_Requests SET status = 'DELIVERED', updated_at = datetime('now', 'localtime') WHERE id = ?`, [requestId]);

    // Update assignment status
    if (request.assignment_id) {
      run(`
        UPDATE Volunteer_Assignments
        SET status = 'DELIVERED', delivered_at = datetime('now', 'localtime'), delivery_notes = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `, [notes || 'Received safely and verified by receiver', request.assignment_id]);
    }

    // Update donation status if all distributed or remaining available
    const donation = get('SELECT * FROM Food_Donations WHERE id = ?', [request.donation_id]);
    let newStatus = donation.status;
    if (donation.available_quantity <= 0.001) {
      newStatus = 'COMPLETED';
      run(`UPDATE Food_Donations SET status = 'COMPLETED', updated_at = datetime('now', 'localtime') WHERE id = ?`, [donation.id]);
    }

    // Update volunteer total deliveries count
    if (request.volunteer_id) {
      run(`UPDATE Volunteers SET total_deliveries = total_deliveries + 1, is_available = 1 WHERE id = ?`, [request.volunteer_id]);
    }

    // Log Delivery Confirmation record
    const confCode = 'CONF-' + Math.floor(100000 + Math.random() * 900000);
    run(`
      INSERT INTO Delivery_Confirmation (
        assignment_id, request_id, receiver_id, volunteer_id, confirmation_code, receiver_notes
      ) VALUES (?, ?, ?, ?, ?, ?)
    `, [
      request.assignment_id || 0,
      requestId,
      req.receiver.id,
      request.volunteer_id || 0,
      confCode,
      notes || feedback || 'Food received fresh and distributed to beneficiaries'
    ]);

    // Log History
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'DELIVERED', ?, ?, 'RECEIVER')
    `, [
      request.donation_id,
      `Delivery confirmed: ${request.requested_quantity} ${request.unit} received by ${req.receiver.organization_name}. Remaining quantity: ${donation.available_quantity} ${request.unit}.`,
      req.user.full_name
    ]);

    // Notify Donor
    const donorUser = get('SELECT u.id FROM Donors dn JOIN Users u ON dn.user_id = u.id JOIN Food_Donations d ON d.donor_id = dn.id WHERE d.id = ?', [request.donation_id]);
    if (donorUser) {
      createNotification(req.app.get('io'), {
        userId: donorUser.id,
        role: 'DONOR',
        title: 'Donation Distributed Successfully! 🎉',
        message: `${request.requested_quantity} ${request.unit} was delivered to ${req.receiver.organization_name}. Thank you for saving food!`,
        type: 'SUCCESS',
        relatedEntityType: 'DONATION',
        relatedEntityId: request.donation_id
      });
    }

    // Notify NGO
    notifyRole(req.app.get('io'), 'NGO', {
      title: 'Delivery Completed',
      message: `Request ${request.request_code} for ${request.food_name} delivered successfully.`,
      type: 'SUCCESS'
    });

    const updatedDonation = getFullDonation(request.donation_id);

    // Broadcast real-time delivery completion to all dashboards!
    const io = req.app.get('io');
    if (io) {
      io.emit('delivery:completed', {
        requestId,
        requestCode: request.request_code,
        donationId: request.donation_id,
        assignmentId: request.assignment_id,
        status: 'DELIVERED'
      });
      io.emit('assignment:status_change', {
        assignmentId: request.assignment_id,
        requestId,
        status: 'DELIVERED'
      });
      io.to('role_NGO')
        .to(`user_${donorUser.id}`)
        .to(`user_${req.user.id}`)
        .emit('donation:updated', {
          ...updatedDonation,
          freshness: calculateFreshness(updatedDonation.prep_date, updatedDonation.prep_time, updatedDonation.consume_before_time)
        });
      if (request.assignment_id) {
        io.to(`tracking_${request.assignment_id}`).emit('tracking:stopped', {
          assignmentId: Number(request.assignment_id),
          status: 'DELIVERED'
        });
      }
    }

    return res.json({
      message: 'Delivery confirmed successfully! Food quantity and distribution logs updated.',
      newAvailableQuantity: donation.available_quantity,
      donationStatus: newStatus
    });
  } catch (err) {
    console.error('Error confirming delivery:', err);
    return res.status(500).json({ error: 'Failed to confirm receipt: ' + err.message });
  }
});

module.exports = router;
