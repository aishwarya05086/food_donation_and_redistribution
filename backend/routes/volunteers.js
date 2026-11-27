const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { all, get, run } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { isValidCoordinates, calculateHaversineDistance, estimateTravelMinutes } = require('../utils/geo');
const { calculateFreshness } = require('../utils/expiry');
const { createNotification } = require('../utils/notifications');
const { sendSms } = require('../utils/sms');
const { calculateOSRMRouting } = require('../utils/geo');

const uploadsDir = path.join(__dirname, '..', 'uploads');
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `proof-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// 1. Volunteer Dashboard Overview & stats
router.get('/dashboard', authenticateToken, authorizeRoles('VOLUNTEER'), (req, res) => {
  try {
    const volId = req.volunteer.id;

    const myAssignments = all(`
      SELECT 
        va.*,
        r.request_code,
        r.requested_quantity,
        r.unit,
        r.receiver_address,
        r.receiver_lat,
        r.receiver_lng,
        r.receiver_phone,
        rc.organization_name as receiver_name,
        rc.receiver_type,
        d.id as donation_id,
        d.donation_code,
        d.food_name,
        d.food_category,
        d.pickup_address,
        d.pickup_lat,
        d.pickup_lng,
        d.donor_phone,
        d.prep_date,
        d.prep_time,
        d.consume_before_time,
        d.storage_instructions,
        dn.organization_name as donor_name,
        dn.donor_type,
        lt.current_lat as live_lat,
        lt.current_lng as live_lng,
        lt.distance_remaining_km,
        lt.eta_minutes
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      LEFT JOIN Location_Tracking lt ON va.id = lt.assignment_id
      WHERE va.volunteer_id = ?
      ORDER BY va.id DESC
    `, [volId]);

    const processed = myAssignments.map(a => ({
      ...a,
      freshness: calculateFreshness(a.prep_date, a.prep_time, a.consume_before_time),
      distPickupToDeliveryKm: calculateHaversineDistance(a.pickup_lat, a.pickup_lng, a.receiver_lat, a.receiver_lng)
    }));

    const assignedTasks = processed.filter(a => a.status === 'ASSIGNED' || a.status === 'ACCEPTED');
    const pendingDeliveries = processed.filter(a => a.status === 'EN_ROUTE_PICKUP' || a.status === 'PICKED_UP' || a.status === 'EN_ROUTE_DELIVERY');
    const completedDeliveries = processed.filter(a => a.status === 'DELIVERED');

    return res.json({
      stats: {
        totalAssignments: processed.length,
        pendingTasks: assignedTasks.length + pendingDeliveries.length,
        completedDeliveries: completedDeliveries.length,
        isAvailable: req.volunteer.is_available === 1,
        vehicleType: req.volunteer.vehicle_type
      },
      assignments: processed
    });
  } catch (err) {
    console.error('Error fetching volunteer dashboard:', err);
    return res.status(500).json({ error: 'Failed to fetch volunteer data' });
  }
});

// 2. Available Tasks waiting for acceptance
router.get('/tasks/available', authenticateToken, authorizeRoles('VOLUNTEER'), (req, res) => {
  try {
    const vol = req.volunteer;
    const volLat = vol.current_lat != null ? parseFloat(vol.current_lat) : (req.user.latitude != null ? parseFloat(req.user.latitude) : null);
    const volLng = vol.current_lng != null ? parseFloat(vol.current_lng) : (req.user.longitude != null ? parseFloat(req.user.longitude) : null);
    if (volLat == null || volLng == null || !Number.isFinite(volLat) || !Number.isFinite(volLng)) {
      return res.json([]);
    }

    // Food requests that are APPROVED or REQUESTED without accepted volunteer assignment
    const available = all(`
      SELECT 
        r.id as request_id,
        r.request_code,
        r.requested_quantity,
        r.unit,
        r.receiver_address,
        r.receiver_lat,
        r.receiver_lng,
        rc.organization_name as receiver_name,
        d.id as donation_id,
        d.food_name,
        d.food_category,
        d.pickup_address,
        d.pickup_lat,
        d.pickup_lng,
        d.prep_date,
        d.prep_time,
        d.consume_before_time,
        dn.organization_name as donor_name,
        va.id as assignment_id,
        va.volunteer_id as assigned_volunteer_id,
        va.status as assignment_status
      FROM Food_Requests r
      JOIN Food_Donations d ON r.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      LEFT JOIN Volunteer_Assignments va ON r.id = va.request_id
      WHERE r.status IN ('REQUESTED', 'APPROVED', 'VOLUNTEER_ASSIGNED')
        AND (va.id IS NULL OR va.volunteer_id = ? OR va.status = 'ASSIGNED')
      ORDER BY r.id DESC
    `, [vol.id]);

    const processed = available.map(task => {
      const distToDonor = calculateHaversineDistance(volLat, volLng, task.pickup_lat, task.pickup_lng);
      const distDonorToRec = calculateHaversineDistance(task.pickup_lat, task.pickup_lng, task.receiver_lat, task.receiver_lng);
      return {
        ...task,
        distanceToPickupKm: distToDonor,
        routeDistanceKm: distDonorToRec,
        freshness: calculateFreshness(task.prep_date, task.prep_time, task.consume_before_time)
      };
    });

    return res.json(processed);
  } catch (err) {
    console.error('Error fetching available volunteer tasks:', err);
    return res.status(500).json({ error: 'Failed to fetch available tasks' });
  }
});

// 3. Accept Task (Section 6 Step 2)
router.post('/assignments/:id/accept', authenticateToken, authorizeRoles('VOLUNTEER'), async (req, res) => {
  try {
    const assignmentId = req.params.id;
    const volId = req.volunteer.id;

    const assignment = get(`
      SELECT va.*, r.request_code, r.requested_quantity, r.unit, r.receiver_lat, r.receiver_lng,
             r.receiver_id, d.food_name, d.donor_id, d.donor_phone, d.pickup_lat, d.pickup_lng,
             rc.user_id as receiver_user_id, dn.user_id as donor_user_id
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      JOIN Donors dn ON d.donor_id = dn.id
      WHERE va.id = ? AND va.volunteer_id = ?
    `, [assignmentId, volId]);

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    run(`
      UPDATE Volunteer_Assignments
      SET status = 'ACCEPTED', accepted_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `, [assignmentId]);

    run(`
      UPDATE Location_Tracking
      SET status_label = 'Task Accepted - Heading to Pickup', updated_at = datetime('now', 'localtime')
      WHERE assignment_id = ?
    `, [assignmentId]);

    // History log
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'VOLUNTEER_ACCEPTED', ?, ?, 'VOLUNTEER')
    `, [
      assignment.donation_id,
      `Volunteer ${req.user.full_name} accepted the pickup & delivery task`,
      req.user.full_name
    ]);

    const volunteerLat = req.volunteer.current_lat != null ? req.volunteer.current_lat : req.user.latitude;
    const volunteerLng = req.volunteer.current_lng != null ? req.volunteer.current_lng : req.user.longitude;
    let pickupEta = 10;
    let routeSource = 'FALLBACK estimated route';
    if (isValidCoordinates(volunteerLat, volunteerLng)) {
      const pickupRoute = await calculateOSRMRouting(
        { lat: volunteerLat, lng: volunteerLng },
        { lat: assignment.pickup_lat, lng: assignment.pickup_lng }
      );
      if (pickupRoute) {
        pickupEta = pickupRoute.durationMinutes;
        routeSource = 'OSRM road route';
      } else {
        const pickupDistance = calculateHaversineDistance(volunteerLat, volunteerLng, assignment.pickup_lat, assignment.pickup_lng);
        pickupEta = estimateTravelMinutes(pickupDistance, req.volunteer.vehicle_type);
      }
    }

    run(`
      UPDATE Volunteer_Assignments
      SET pickup_eta_minutes=?, route_source=?, route_updated_at=datetime('now','localtime'),
          updated_at=datetime('now','localtime')
      WHERE id=?
    `, [pickupEta, routeSource, assignmentId]);

    const smsMessage = `ZERO HUNGER HUB: A volunteer has accepted your food pickup task for ${assignment.requested_quantity} ${assignment.unit} ${assignment.food_name}. Volunteer Name: ${req.user.full_name}. Estimated pickup time: ${pickupEta} minutes. Task status: ACCEPTED.`;
    const smsResult = await sendSms({
      userId: assignment.donor_user_id,
      phone: assignment.donor_phone,
      eventType: 'VOLUNTEER_ACCEPTED',
      entityType: 'ASSIGNMENT',
      entityId: assignmentId,
      message: smsMessage
    });

    // Notify Donor
    createNotification(req.app.get('io'), {
      userId: assignment.donor_user_id,
      role: 'DONOR',
      title: 'Volunteer On The Way for Pickup',
      message: `${req.user.full_name} has accepted the food pickup for "${assignment.food_name}".`,
      type: 'INFO',
      relatedEntityType: 'ASSIGNMENT',
      relatedEntityId: assignmentId
    });

    // Notify Receiver
    createNotification(req.app.get('io'), {
      userId: assignment.receiver_user_id,
      role: 'RECEIVER',
      title: 'Food Rescue Task Accepted',
      message: `${req.user.full_name} has accepted your food delivery and is heading for pickup.`,
      type: 'INFO',
      relatedEntityType: 'ASSIGNMENT',
      relatedEntityId: assignmentId
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('assignment:status_change', {
        assignmentId,
        requestId: assignment.request_id,
        status: 'ACCEPTED',
        volunteerName: req.user.full_name,
        volunteerPhone: req.user.phone
      });
      io.emit('assignment:accepted', {
        assignmentId,
        requestId: assignment.request_id,
        volunteerId: volId,
        volunteerName: req.user.full_name
      });
    }

    return res.json({
      message: 'Task accepted successfully! Live GPS tracking is now active.',
      estimatedPickupMinutes: pickupEta,
      routeSource,
      sms: smsResult
    });
  } catch (err) {
    console.error('Error accepting task:', err);
    return res.status(500).json({ error: 'Failed to accept task: ' + err.message });
  }
});

// 4. Update Delivery Status (EN_ROUTE_PICKUP -> PICKED_UP -> EN_ROUTE_DELIVERY -> DELIVERED)
router.put('/assignments/:id/status', authenticateToken, authorizeRoles('VOLUNTEER'), upload.single('proof_photo'), async (req, res) => {
  try {
    const assignmentId = req.params.id;
    const { status, notes, current_lat, current_lng } = req.body;
    const volId = req.volunteer.id;

    const validStatuses = ['EN_ROUTE_PICKUP', 'PICKED_UP', 'EN_ROUTE_DELIVERY', 'DELIVERED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const hasCurrentLat = current_lat != null && current_lat !== '';
    const hasCurrentLng = current_lng != null && current_lng !== '';
    if (hasCurrentLat !== hasCurrentLng) {
      return res.status(400).json({ error: 'Current latitude and longitude must be provided together.' });
    }
    const currentLatitude = hasCurrentLat ? Number(current_lat) : null;
    const currentLongitude = hasCurrentLng ? Number(current_lng) : null;
    if (hasCurrentLat && !isValidCoordinates(currentLatitude, currentLongitude)) {
      return res.status(400).json({ error: 'A valid current latitude and longitude are required.' });
    }

    const assignment = get(`
      SELECT va.*, r.request_code, r.requested_quantity, r.unit, d.food_name, d.id as donation_id, d.available_quantity, d.donor_phone,
             dn.user_id as donor_user_id, dn.organization_name as donor_name,
             rc.user_id as receiver_user_id, rc.organization_name as receiver_name
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      WHERE va.id = ? AND va.volunteer_id = ?
    `, [assignmentId, volId]);

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    let photoUrl = null;
    if (req.file) {
      photoUrl = `/uploads/${req.file.filename}`;
    }

    let updateSql = `UPDATE Volunteer_Assignments SET status = ?, updated_at = datetime('now', 'localtime')`;
    const params = [status];

    if (status === 'PICKED_UP') {
      updateSql += `, picked_up_at = datetime('now', 'localtime'), pickup_notes = COALESCE(?, pickup_notes), pickup_photo = COALESCE(?, pickup_photo)`;
      params.push(notes || 'Food collected safely and inspected for freshness', photoUrl);
    } else if (status === 'DELIVERED') {
      updateSql += `, delivered_at = datetime('now', 'localtime'), delivery_notes = COALESCE(?, delivery_notes), delivery_photo = COALESCE(?, delivery_photo)`;
      params.push(notes || 'Food handed over to receiver team', photoUrl);
    }

    updateSql += ` WHERE id = ?`;
    params.push(assignmentId);

    run(updateSql, params);

    // Update Food_Request status
    run(`UPDATE Food_Requests SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`, [status, assignment.request_id]);
    if (status === 'DELIVERED') {
      run(`UPDATE Volunteers SET is_available = 1 WHERE id = ?`, [volId]);
    }

    // Update Volunteer location if provided
    if (hasCurrentLat) {
      run(`
        UPDATE Location_Tracking
        SET current_lat = ?, current_lng = ?, status_label = ?, updated_at = datetime('now', 'localtime')
        WHERE assignment_id = ?
      `, [currentLatitude, currentLongitude, `Status: ${status}`, assignmentId]);
      
      run(`
        UPDATE Volunteers
        SET current_lat = ?, current_lng = ?
        WHERE id = ?
      `, [currentLatitude, currentLongitude, volId]);
    }

    // Add History
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, ?, ?, ?, 'VOLUNTEER')
    `, [
      assignment.donation_id,
      status,
      `Volunteer ${req.user.full_name} updated status to ${status}. ${notes || ''}`,
      req.user.full_name
    ]);

    // Notifications
    const io = req.app.get('io');
    if (status === 'PICKED_UP') {
      // Notify Receiver that food is on the way
      createNotification(io, {
        userId: assignment.receiver_user_id,
        role: 'RECEIVER',
        title: 'Food Picked Up! On The Way 🛵',
        message: `${req.user.full_name} picked up ${assignment.requested_quantity} ${assignment.unit} from ${assignment.donor_name} and is heading towards your location.`,
        type: 'SUCCESS',
        relatedEntityType: 'ASSIGNMENT',
        relatedEntityId: assignmentId
      });

      // Notify Donor
      createNotification(io, {
        userId: assignment.donor_user_id,
        role: 'DONOR',
        title: 'Food Successfully Collected',
        message: `${req.user.full_name} collected the surplus food for ${assignment.receiver_name}.`,
        type: 'SUCCESS',
        relatedEntityType: 'DONATION',
        relatedEntityId: assignment.donation_id
      });
      await sendSms({
        userId: assignment.donor_user_id,
        phone: assignment.donor_phone,
        eventType: 'FOOD_COLLECTED',
        entityType: 'ASSIGNMENT',
        entityId: assignmentId,
        message: `ZERO HUNGER HUB: Volunteer ${req.user.full_name} has collected ${assignment.requested_quantity} ${assignment.unit} ${assignment.food_name}. Status: PICKED UP.`
      });
    } else if (status === 'DELIVERED') {
      createNotification(io, {
        userId: assignment.receiver_user_id,
        role: 'RECEIVER',
        title: 'Food Arrived at Destination! 📦',
        message: `Volunteer has arrived and delivered the food. Please tap "Confirm Delivery Receipt" to complete distribution.`,
        type: 'SUCCESS',
        relatedEntityType: 'REQUEST',
        relatedEntityId: assignment.request_id
      });
      await sendSms({
        userId: assignment.donor_user_id,
        phone: assignment.donor_phone,
        eventType: 'FOOD_DELIVERED',
        entityType: 'ASSIGNMENT',
        entityId: assignmentId,
        message: `ZERO HUNGER HUB: Your donation ${assignment.requested_quantity} ${assignment.unit} ${assignment.food_name} has been delivered to ${assignment.receiver_name}.`
      });
    }

    if (io) {
      io.emit('assignment:status_change', {
        assignmentId,
        requestId: assignment.request_id,
        status,
        volunteerName: req.user.full_name,
        volunteerPhone: req.user.phone,
        notes,
        current_lat: currentLatitude,
        current_lng: currentLongitude
      });
      io.emit('request:updated', {
        requestId: assignment.request_id,
        status
      });
    }

    return res.json({
      message: `Status updated to ${status}`,
      status
    });
  } catch (err) {
    console.error('Error updating status:', err);
    return res.status(500).json({ error: 'Failed to update assignment status: ' + err.message });
  }
});

// 5. Update Live Volunteer Location (Periodic GPS broadcast)
router.post('/location', authenticateToken, authorizeRoles('VOLUNTEER'), async (req, res) => {
  try {
    const { assignment_id, latitude, longitude, speed = 25.0 } = req.body;
    const volId = req.volunteer.id;

    if (latitude == null || longitude == null) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!isValidCoordinates(lat, lng)) {
      return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
    }

    // Update volunteer table
    run(`UPDATE Volunteers SET current_lat = ?, current_lng = ? WHERE id = ?`, [lat, lng, volId]);

    let distRem = 0;
    let etaMin = 0;

    if (assignment_id) {
      const assignment = get(`
        SELECT va.*, r.receiver_lat, r.receiver_lng, d.pickup_lat, d.pickup_lng
        FROM Volunteer_Assignments va
        JOIN Food_Requests r ON va.request_id = r.id
        JOIN Food_Donations d ON va.donation_id = d.id
        WHERE va.id = ?
      `, [assignment_id]);

      if (assignment) {
        // Target is donor if before pickup, or receiver if after pickup
        const targetLat = assignment.status === 'EN_ROUTE_PICKUP' || assignment.status === 'ASSIGNED' || assignment.status === 'ACCEPTED'
          ? assignment.pickup_lat
          : assignment.receiver_lat;
        const targetLng = assignment.status === 'EN_ROUTE_PICKUP' || assignment.status === 'ASSIGNED' || assignment.status === 'ACCEPTED'
          ? assignment.pickup_lng
          : assignment.receiver_lng;

        const route = await calculateOSRMRouting(
          { lat, lng },
          { lat: targetLat, lng: targetLng }
        );
        if (route) {
          distRem = route.roadDistanceKm;
          etaMin = route.durationMinutes;
        } else {
          distRem = calculateHaversineDistance(lat, lng, targetLat, targetLng) || 0;
          etaMin = estimateTravelMinutes(distRem, req.volunteer.vehicle_type);
        }

        const existingTrack = get('SELECT id FROM Location_Tracking WHERE assignment_id = ?', [assignment_id]);
        if (existingTrack) {
          run(`
            UPDATE Location_Tracking
            SET current_lat = ?, current_lng = ?, speed_kmh = ?, distance_remaining_km = ?, eta_minutes = ?, status_label = ?, updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `, [lat, lng, parseFloat(speed), distRem, etaMin, `Live GPS: ${assignment.status}`, existingTrack.id]);
        } else {
          run(`
            INSERT INTO Location_Tracking (
              assignment_id, volunteer_id, current_lat, current_lng, speed_kmh, distance_remaining_km, eta_minutes, status_label
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            assignment_id,
            volId,
            lat,
            lng,
            parseFloat(speed),
            distRem,
            etaMin,
            `Live GPS: ${assignment.status}`
          ]);
        }
      }
    }

    const trackingPayload = {
      assignmentId: assignment_id,
      volunteerId: volId,
      volunteerName: req.user.full_name,
      volunteerPhone: req.user.phone,
      lat,
      lng,
      speed: parseFloat(speed),
      distanceRemainingKm: distRem,
      etaMinutes: etaMin,
      updatedAt: new Date().toISOString()
    };

    const io = req.app.get('io');
    if (io) {
      io.to(`tracking_${assignment_id}`).emit('tracking:live', trackingPayload);
    }

    return res.json({
      message: 'Location tracked successfully',
      ...trackingPayload
    });
  } catch (err) {
    console.error('Error tracking location:', err);
    return res.status(500).json({ error: 'Failed to update live location' });
  }
});

// Toggle Volunteer Availability
router.put('/toggle-availability', authenticateToken, authorizeRoles('VOLUNTEER'), (req, res) => {
  try {
    const volId = req.volunteer.id;
    const newStatus = req.volunteer.is_available === 1 ? 0 : 1;

    run(`UPDATE Volunteers SET is_available = ? WHERE id = ?`, [newStatus, volId]);
    return res.json({ message: 'Availability status updated', is_available: newStatus === 1 });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to toggle availability' });
  }
});

module.exports = router;
