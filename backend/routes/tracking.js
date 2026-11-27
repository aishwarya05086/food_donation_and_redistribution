const express = require('express');
const router = express.Router();
const { all, get, run } = require('../db/database');
const { calculateHaversineDistance, estimateTravelMinutes } = require('../utils/geo');
const { calculateOSRMRouting } = require('../utils/geo');
const { calculateFreshness } = require('../utils/expiry');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// 1. Get Live Tracking Details for an Assignment or Request
router.get('/:id', authenticateToken, authorizeRoles('DONOR', 'RECEIVER', 'NGO', 'VOLUNTEER', 'ADMIN'), async (req, res) => {
  try {
    const id = req.params.id;

    // Search by assignment_id OR request_id
    const assignment = get(`
      SELECT 
        va.id as assignment_id,
        va.assignment_code,
        va.status as assignment_status,
        va.assigned_at,
        va.accepted_at,
        va.picked_up_at,
        va.delivered_at,
        va.pickup_notes,
        va.delivery_notes,
        va.pickup_photo,
        va.delivery_photo,
        r.id as request_id,
        r.receiver_id,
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
        d.donor_id,
        d.donation_code,
        d.food_name,
        d.food_category,
        d.prep_date,
        d.prep_time,
        d.consume_before_time,
        d.pickup_address,
        d.pickup_lat,
        d.pickup_lng,
        d.donor_phone,
        dn.organization_name as donor_name,
        dn.donor_type,
        v.id as volunteer_id,
        v.vehicle_type,
        vu.full_name as volunteer_name,
        vu.phone as volunteer_phone,
        vu.email as volunteer_email,
        lt.current_lat as live_lat,
        lt.current_lng as live_lng,
        lt.speed_kmh,
        lt.distance_remaining_km,
        lt.eta_minutes,
        lt.status_label,
        lt.updated_at as last_tracked_at
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      JOIN Volunteers v ON va.volunteer_id = v.id
      JOIN Users vu ON v.user_id = vu.id
      LEFT JOIN Location_Tracking lt ON va.id = lt.assignment_id
      WHERE va.id = ? OR r.id = ? OR r.request_code = ?
      ORDER BY lt.id DESC
      LIMIT 1
    `, [id, id, id]);

    if (!assignment) {
      return res.status(404).json({ error: 'Active delivery tracking record not found' });
    }

    const isParticipant =
      req.user.role === 'ADMIN' ||
      (req.user.role === 'NGO' && req.ngo) ||
      (req.user.role === 'DONOR' && req.donor && assignment.donor_id === req.donor.id) ||
      (req.user.role === 'RECEIVER' && req.receiver && assignment.receiver_id === req.receiver.id) ||
      (req.user.role === 'VOLUNTEER' && req.volunteer && assignment.volunteer_id === req.volunteer.id);
    if (!isParticipant) {
      return res.status(403).json({ error: 'You are not authorized to view this delivery tracking record.' });
    }

    const freshness = calculateFreshness(assignment.prep_date, assignment.prep_time, assignment.consume_before_time);

    // Active tracking status
    const isCompleted = assignment.assignment_status === 'DELIVERED' || assignment.assignment_status === 'CANCELLED';

    // Route coordinates
    const donorCoords = [assignment.pickup_lat, assignment.pickup_lng];
    const receiverCoords = [assignment.receiver_lat, assignment.receiver_lng];
    const volunteerCoords = [
      assignment.live_lat ?? assignment.pickup_lat,
      assignment.live_lng ?? assignment.pickup_lng
    ];

    // Distance and travel calculations
    const fullRouteDistKm = calculateHaversineDistance(
      assignment.pickup_lat,
      assignment.pickup_lng,
      assignment.receiver_lat,
      assignment.receiver_lng
    );
    const fullRoadRoute = await calculateOSRMRouting(
      { lat: assignment.pickup_lat, lng: assignment.pickup_lng },
      { lat: assignment.receiver_lat, lng: assignment.receiver_lng }
    );

    const distToDestinationKm = calculateHaversineDistance(
      volunteerCoords[0],
      volunteerCoords[1],
      assignment.receiver_lat,
      assignment.receiver_lng
    );

    const roadRoute = await calculateOSRMRouting(
      { lat: volunteerCoords[0], lng: volunteerCoords[1] },
      { lat: receiverCoords[0], lng: receiverCoords[1] }
    );
    const etaMin = roadRoute ? roadRoute.durationMinutes : estimateTravelMinutes(distToDestinationKm, assignment.vehicle_type);
    const distanceRemaining = roadRoute ? roadRoute.roadDistanceKm : distToDestinationKm;
    const etaSource = roadRoute ? 'OSRM road route' : 'FALLBACK estimated straight-line route';

    return res.json({
      ...assignment,
      isCompleted,
      freshness,
      fullRouteDistKm,
      fullRoadRouteKm: fullRoadRoute ? fullRoadRoute.roadDistanceKm : null,
      fullRouteSource: fullRoadRoute ? 'OSRM road route' : 'FALLBACK straight-line estimate',
      distToDestinationKm,
      roadDistanceRemainingKm: distanceRemaining,
      etaSource,
      calculatedEtaMinutes: etaMin,
      coordinates: {
        donor: donorCoords,
        receiver: receiverCoords,
        volunteer: volunteerCoords
      }
    });
  } catch (err) {
    console.error('Error fetching tracking info:', err);
    return res.status(500).json({ error: 'Failed to fetch tracking data: ' + err.message });
  }
});

// 2. Live Simulation Step Generator (Enables interactive demonstration of moving delivery truck/bike)
router.post('/:assignmentId/simulate-step', (req, res) => {
  try {
    const assignmentId = req.params.assignmentId;
    const { progressPercent = 50 } = req.body; // 0 to 100%

    const assignment = get(`
      SELECT va.*, r.receiver_lat, r.receiver_lng, d.pickup_lat, d.pickup_lng, vu.full_name as volunteer_name, vu.phone as volunteer_phone, v.id as vol_id
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Volunteers v ON va.volunteer_id = v.id
      JOIN Users vu ON v.user_id = vu.id
      WHERE va.id = ?
    `, [assignmentId]);

    if (!assignment) {
      return res.status(404).json({ error: 'Assignment not found' });
    }

    const ratio = Math.min(1.0, Math.max(0.0, parseFloat(progressPercent) / 100));

    // Linear interpolation with slight curve for realism
    const lat = assignment.pickup_lat + (assignment.receiver_lat - assignment.pickup_lat) * ratio;
    const lng = assignment.pickup_lng + (assignment.receiver_lng - assignment.pickup_lng) * ratio;

    const distRem = calculateHaversineDistance(lat, lng, assignment.receiver_lat, assignment.receiver_lng);
    const etaMin = Math.round(distRem * 2.5);

    run(`
      INSERT INTO Location_Tracking (
        assignment_id, volunteer_id, current_lat, current_lng, speed_kmh, distance_remaining_km, eta_minutes, status_label
      ) VALUES (?, ?, ?, ?, 28.0, ?, ?, ?)
    `, [
      assignmentId,
      assignment.vol_id,
      lat,
      lng,
      distRem,
      etaMin,
      `Simulated In-Transit (${Math.round(ratio * 100)}%)`
    ]);

    const io = req.app.get('io');
    if (io) {
      io.to(`tracking_${assignmentId}`).emit('tracking:live', {
        assignmentId,
        volunteerId: assignment.vol_id,
        volunteerName: assignment.volunteer_name,
        volunteerPhone: assignment.volunteer_phone,
        lat,
        lng,
        speed: 28.0,
        distanceRemainingKm: distRem,
        etaMinutes: etaMin,
        statusLabel: `In Transit (${Math.round(ratio * 100)}%)`,
        updatedAt: new Date().toISOString()
      });
    }

    return res.json({
      message: 'Simulation step applied',
      lat,
      lng,
      distanceRemainingKm: distRem,
      etaMinutes: etaMin,
      progressPercent: Math.round(ratio * 100)
    });
  } catch (err) {
    console.error('Error during simulation step:', err);
    return res.status(500).json({ error: 'Failed to run simulation step' });
  }
});

module.exports = router;
