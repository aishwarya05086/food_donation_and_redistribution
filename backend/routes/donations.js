const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { all, get, run } = require('../db/database');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { isValidCoordinates, calculateHaversineDistance, evaluateDeliveryFeasibility } = require('../utils/geo');
const { calculateFreshness } = require('../utils/expiry');
const { createNotification, notifyRole } = require('../utils/notifications');

// Multer storage for uploaded food photos
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `food-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Helper to fetch full formatted donation record
function getFullDonation(id) {
  return get(`
    SELECT 
      d.*,
      c.name as category_name,
      c.recommended_shelf_life_hours,
      dn.organization_name as donor_name,
      dn.donor_type,
      dn.contact_person as donor_contact_person,
      dn.fssai_number,
      u.address as donor_address,
      u.phone as donor_phone_user,
      u.email as donor_email
    FROM Food_Donations d
    LEFT JOIN Food_Categories c ON d.category_id = c.id
    JOIN Donors dn ON d.donor_id = dn.id
    JOIN Users u ON dn.user_id = u.id
    WHERE d.id = ?
  `, [id]);
}

// 1. Get all available donations (with GPS discovery, filters, and freshness)
router.get('/', authenticateToken, authorizeRoles('RECEIVER', 'NGO', 'ADMIN'), (req, res) => {
  try {
    const {
      lat,
      lng,
      radius = 'all', // '2', '5', '10', '20', '50', or 'all'
      category, // 'Veg' or 'Non-Veg'
      food_type,
      status = 'AVAILABLE',
      available_only = 'true',
      sort_by = 'distance' // 'distance', 'urgency', 'newest'
    } = req.query;

    const userLat = lat != null && lat !== '' && !isNaN(parseFloat(lat)) ? parseFloat(lat) : null;
    const userLng = lng != null && lng !== '' && !isNaN(parseFloat(lng)) ? parseFloat(lng) : null;

    let query = `
      SELECT 
        d.*,
        c.name as category_name,
        c.recommended_shelf_life_hours,
        dn.organization_name as donor_name,
        dn.donor_type,
        dn.contact_person as donor_contact_person,
        u.address as donor_address,
        u.phone as donor_phone_user
      FROM Food_Donations d
      LEFT JOIN Food_Categories c ON d.category_id = c.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Users u ON dn.user_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (available_only === 'true') {
      query += ` AND d.status IN ('AVAILABLE', 'PARTIALLY_CLAIMED') AND d.available_quantity > 0`;
    } else if (status && status !== 'ALL') {
      query += ` AND d.status = ?`;
      params.push(status);
    }

    if (category && category !== 'All') {
      query += ` AND d.food_category = ?`;
      params.push(category);
    }

    if (food_type && food_type !== 'All') {
      query += ` AND d.food_type = ?`;
      params.push(food_type);
    }

    const rows = all(query, params);

    // Process each donation: calculate freshness, distance, feasibility
    const processed = rows
      .map(row => {
        const freshness = calculateFreshness(row.prep_date, row.prep_time, row.consume_before_time);

        // Distance from user / receiver if coordinates provided
        let distanceKm = null;
        if (userLat != null && userLng != null && row.pickup_lat != null && row.pickup_lng != null) {
          distanceKm = calculateHaversineDistance(userLat, userLng, row.pickup_lat, row.pickup_lng);
        }

        // Delivery feasibility
        const feasibility = evaluateDeliveryFeasibility({
          donorLat: row.pickup_lat,
          donorLng: row.pickup_lng,
          receiverLat: userLat,
          receiverLng: userLng,
          remainingSafeHours: freshness.remainingHours,
          vehicleType: 'Bike'
        });

        return {
          ...row,
          freshness,
          distanceKm,
          feasibility
        };
      })
      // Filter out strictly expired food from available listings
      .filter(item => {
        if (available_only === 'true' && item.freshness.isExpired) {
          return false;
        }
        // If radius is a number and not 'all', filter by distance
        if (radius && radius !== 'all' && !isNaN(parseFloat(radius)) && userLat != null && userLng != null && item.distanceKm != null) {
          return item.distanceKm <= parseFloat(radius);
        }
        return true;
      });

    // Sort
    processed.sort((a, b) => {
      if (sort_by === 'distance' && a.distanceKm != null && b.distanceKm != null) {
        return a.distanceKm - b.distanceKm;
      } else if (sort_by === 'urgency') {
        return a.freshness.remainingMinutes - b.freshness.remainingMinutes;
      } else {
        return b.id - a.id;
      }
    });

    return res.json(processed);
  } catch (err) {
    console.error('Error fetching donations:', err);
    return res.status(500).json({ error: 'Failed to fetch donations: ' + err.message });
  }
});

// 2. Get single donation details with complete history & active assignment tracking
router.get('/:id', authenticateToken, authorizeRoles('DONOR', 'ADMIN'), (req, res) => {
  try {
    const donation = getFullDonation(req.params.id) || get(`
      SELECT d.*, dn.organization_name as donor_name, dn.donor_type, dn.contact_person as donor_contact_person, dn.fssai_number, u.email as donor_email
      FROM Food_Donations d
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Users u ON dn.user_id = u.id
      WHERE d.donation_code = ?
    `, [req.params.id]);

    if (!donation) {
      return res.status(404).json({ error: 'Food donation not found' });
    }
    if (req.user.role === 'DONOR' && donation.donor_id !== req.donor.id) {
      return res.status(403).json({ error: 'You are not authorized to view this donation.' });
    }

    const freshness = calculateFreshness(donation.prep_date, donation.prep_time, donation.consume_before_time);

    // Donation history log
    const history = all(`
      SELECT * FROM Donation_History
      WHERE donation_id = ?
      ORDER BY id DESC
    `, [donation.id]);

    // Active requests on this donation
    const requests = all(`
      SELECT r.*, rc.organization_name as receiver_name, rc.receiver_type
      FROM Food_Requests r
      JOIN Receivers rc ON r.receiver_id = rc.id
      WHERE r.donation_id = ?
      ORDER BY r.id DESC
    `, [donation.id]);

    return res.json({
      ...donation,
      freshness,
      history,
      requests
    });
  } catch (err) {
    console.error('Error fetching donation details:', err);
    return res.status(500).json({ error: 'Failed to fetch donation details' });
  }
});

// 3. Create new food donation (Donor only)
router.post('/', authenticateToken, authorizeRoles('DONOR'), upload.single('food_image'), (req, res) => {
  try {
    const {
      food_name,
      category_id,
      food_category, // 'Veg' or 'Non-Veg'
      food_type, // 'Cooked Meals', 'Raw Groceries', etc.
      available_quantity,
      unit = 'kg',
      prep_date,
      prep_time,
      available_time,
      consume_before_time,
      people_served,
      description,
      pickup_address,
      pickup_lat,
      pickup_lng,
      donor_phone,
      storage_instructions,
      safety_confirmed
    } = req.body;

    if (!food_name || !food_category || !food_type || !available_quantity || !prep_date || !prep_time || !consume_before_time || !pickup_address) {
      return res.status(400).json({ error: 'Missing mandatory food donation details. Please check all required fields.' });
    }

    const donor = req.donor;
    if (!donor) {
      return res.status(403).json({ error: 'Donor profile record not found' });
    }

    const lat = pickup_lat != null ? parseFloat(pickup_lat) : (req.user.latitude != null ? parseFloat(req.user.latitude) : null);
    const lng = pickup_lng != null ? parseFloat(pickup_lng) : (req.user.longitude != null ? parseFloat(req.user.longitude) : null);
    if (!isValidCoordinates(lat, lng) || typeof pickup_address !== 'string' || !pickup_address.trim()) {
      return res.status(400).json({ error: 'A valid pickup latitude and longitude are required. Detect or select your location first.' });
    }
    const quantity = parseFloat(available_quantity);
    const servings = people_served ? parseInt(people_served) : Math.round(quantity * 2.5);

    // Image URL if uploaded
    let imageUrl = null;
    if (req.file) {
      imageUrl = `/uploads/${req.file.filename}`;
    }

    // Generate unique donation code: DON-XXXXXX
    const donationCode = 'DON-' + Math.floor(100000 + Math.random() * 900000);

    const result = run(`
      INSERT INTO Food_Donations (
        donation_code, donor_id, food_name, category_id, food_category, food_type,
        initial_quantity, available_quantity, unit, prep_date, prep_time, available_time,
        consume_before_time, people_served, description, image_url, pickup_address,
        pickup_lat, pickup_lng, donor_phone, storage_instructions, safety_confirmed,
        status, verification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', 'APPROVED')
    `, [
      donationCode,
      donor.id,
      food_name,
      category_id ? parseInt(category_id) : 1,
      food_category,
      food_type,
      quantity,
      quantity,
      unit,
      prep_date,
      prep_time,
      available_time || prep_time,
      consume_before_time,
      servings,
      description || '',
      imageUrl,
      pickup_address,
      lat,
      lng,
      donor_phone || req.user.phone,
      storage_instructions || 'Store in clean covered container.',
      safety_confirmed ? 1 : 1
    ]);

    const donationId = result.lastInsertRowid;

    // Log history
    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'CREATED', ?, ?, 'DONOR')
    `, [
      donationId,
      `Food donation created: ${quantity} ${unit} of ${food_name} by ${donor.organization_name}`,
      req.user.full_name
    ]);

    // Fetch full donation record
    const createdDonation = getFullDonation(donationId);
    const freshness = calculateFreshness(createdDonation.prep_date, createdDonation.prep_time, createdDonation.consume_before_time);
    const fullDonationPayload = {
      ...createdDonation,
      freshness
    };

    // Create notification for donor
    createNotification(req.app.get('io'), {
      userId: req.user.id,
      role: 'DONOR',
      title: 'Donation Listed Successfully',
      message: `Your donation of ${quantity} ${unit} ${food_name} is now visible to nearby NGOs and receivers.`,
      type: 'SUCCESS',
      relatedEntityType: 'DONATION',
      relatedEntityId: donationId
    });

    // Notify NGOs about new surplus food
    notifyRole(req.app.get('io'), 'NGO', {
      title: 'New Surplus Food Available',
      message: `${donor.organization_name} just listed ${quantity} ${unit} of ${food_name}.`,
      type: 'INFO',
      relatedEntityType: 'DONATION',
      relatedEntityId: donationId
    });

    // Notify Receivers nearby
    notifyRole(req.app.get('io'), 'RECEIVER', {
      title: 'Surplus Food Available Nearby',
      message: `New surplus food: ${quantity} ${unit} of ${food_name} available nearby.`,
      type: 'SUCCESS',
      relatedEntityType: 'DONATION',
      relatedEntityId: donationId
    });

    // Broadcast Socket.io event for real-time live updates across all dashboards!
    const io = req.app.get('io');
    if (io) {
      io.to('role_RECEIVER')
        .to('role_NGO')
        .to(`user_${req.user.id}`)
        .emit('donation:created', fullDonationPayload);
    }

    return res.status(201).json({
      message: 'Food donation submitted successfully',
      donation: fullDonationPayload
    });
  } catch (err) {
    console.error('Error creating donation:', err);
    return res.status(500).json({ error: 'Server error while submitting donation: ' + err.message });
  }
});

// 4. Update available donation details (Donor or Admin)
router.put('/:id', authenticateToken, authorizeRoles('DONOR', 'ADMIN'), (req, res) => {
  try {
    const donation = get('SELECT * FROM Food_Donations WHERE id = ?', [req.params.id]);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    if (req.user.role === 'DONOR' && donation.donor_id !== req.donor.id) {
      return res.status(403).json({ error: 'Unauthorized to modify this donation' });
    }

    if (donation.status === 'COMPLETED' || donation.status === 'EXPIRED') {
      return res.status(400).json({ error: `Cannot modify a donation with status '${donation.status}'` });
    }

    const {
      food_name,
      available_quantity,
      initial_quantity,
      consume_before_time,
      storage_instructions,
      description
    } = req.body;

    const newAvailQty = available_quantity != null ? parseFloat(available_quantity) : donation.available_quantity;
    
    // Status adjustment if quantity becomes 0
    let newStatus = donation.status;
    if (newAvailQty <= 0) {
      newStatus = 'FULLY_ALLOCATED';
    } else if (donation.status === 'FULLY_ALLOCATED') {
      newStatus = 'AVAILABLE';
    }

    run(`
      UPDATE Food_Donations
      SET 
        food_name = COALESCE(?, food_name),
        available_quantity = ?,
        initial_quantity = COALESCE(?, initial_quantity),
        consume_before_time = COALESCE(?, consume_before_time),
        storage_instructions = COALESCE(?, storage_instructions),
        description = COALESCE(?, description),
        status = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `, [
      food_name || null,
      newAvailQty,
      initial_quantity ? parseFloat(initial_quantity) : null,
      consume_before_time || null,
      storage_instructions || null,
      description || null,
      newStatus,
      donation.id
    ]);

    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'UPDATED', ?, ?, ?)
    `, [
      donation.id,
      `Donation updated: Quantity changed to ${newAvailQty} ${donation.unit}, Status: ${newStatus}`,
      req.user.full_name,
      req.user.role
    ]);

    const updatedDonation = getFullDonation(donation.id);
    const freshness = calculateFreshness(updatedDonation.prep_date, updatedDonation.prep_time, updatedDonation.consume_before_time);
    const fullPayload = {
      ...updatedDonation,
      freshness
    };

    // Broadcast Socket.io event in real time!
    const io = req.app.get('io');
    if (io) {
      const donorUser = get('SELECT user_id FROM Donors WHERE id = ?', [donation.donor_id]);
      io.to('role_RECEIVER')
        .to('role_NGO')
        .to(`user_${donorUser.user_id}`)
        .emit('donation:updated', fullPayload);
    }

    return res.json({
      message: 'Donation updated successfully',
      donation: fullPayload
    });
  } catch (err) {
    console.error('Error updating donation:', err);
    return res.status(500).json({ error: 'Failed to update donation: ' + err.message });
  }
});

// 5. Cancel donation
router.delete('/:id', authenticateToken, authorizeRoles('DONOR', 'ADMIN'), (req, res) => {
  try {
    const donation = get('SELECT * FROM Food_Donations WHERE id = ?', [req.params.id]);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    if (req.user.role === 'DONOR' && donation.donor_id !== req.donor.id) {
      return res.status(403).json({ error: 'Unauthorized to cancel this donation' });
    }

    if (donation.status === 'COMPLETED') {
      return res.status(400).json({ error: 'Cannot cancel an already completed donation' });
    }

    run(`
      UPDATE Food_Donations
      SET status = 'CANCELLED', updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `, [donation.id]);

    run(`
      INSERT INTO Donation_History (donation_id, event_type, description, actor_name, actor_role)
      VALUES (?, 'CANCELLED', 'Donation cancelled by donor', ?, 'DONOR')
    `, [donation.id, req.user.full_name]);

    const cancelledDonation = getFullDonation(donation.id);

    // Broadcast cancellation in real-time to all dashboards!
    const io = req.app.get('io');
    if (io) {
      const donorUser = get('SELECT user_id FROM Donors WHERE id = ?', [donation.donor_id]);
      io.to('role_RECEIVER')
        .to('role_NGO')
        .to(`user_${donorUser.user_id}`)
        .emit('donation:cancelled', { id: donation.id, donation_code: donation.donation_code });
      io.to('role_RECEIVER')
        .to('role_NGO')
        .to(`user_${donorUser.user_id}`)
        .emit('donation:updated', cancelledDonation);
    }

    return res.json({ message: 'Donation has been cancelled', donation: cancelledDonation });
  } catch (err) {
    console.error('Error cancelling donation:', err);
    return res.status(500).json({ error: 'Failed to cancel donation' });
  }
});

// 6. Donor's own dashboard metrics and donation list
router.get('/donor/my', authenticateToken, authorizeRoles('DONOR'), (req, res) => {
  try {
    const donorId = req.donor.id;

    const donations = all(`
      SELECT 
        d.*,
        c.name as category_name
      FROM Food_Donations d
      LEFT JOIN Food_Categories c ON d.category_id = c.id
      WHERE d.donor_id = ?
      ORDER BY d.id DESC
    `, [donorId]);

    const processed = donations.map(d => ({
      ...d,
      freshness: calculateFreshness(d.prep_date, d.prep_time, d.consume_before_time)
    }));

    // Stats
    const totalDonations = donations.length;
    const availableFood = donations.filter(d => d.status === 'AVAILABLE' || d.status === 'PARTIALLY_CLAIMED').length;
    const completedDonations = donations.filter(d => d.status === 'COMPLETED').length;
    const pendingPickups = donations.filter(d => d.status === 'PENDING_PICKUP').length;
    const expiredOrCancelled = donations.filter(d => d.status === 'EXPIRED' || d.status === 'CANCELLED' || d.status === 'FULLY_ALLOCATED').length;
    const totalKgDonated = donations.reduce((sum, d) => sum + (d.initial_quantity || 0), 0);
    const totalKgDistributed = donations.reduce((sum, d) => sum + ((d.initial_quantity || 0) - (d.available_quantity || 0)), 0);

    return res.json({
      stats: {
        totalDonations,
        availableFood,
        completedDonations,
        pendingPickups,
        expiredOrCancelled,
        totalKgDonated: Math.round(totalKgDonated * 10) / 10,
        totalKgDistributed: Math.round(totalKgDistributed * 10) / 10
      },
      donations: processed
    });
  } catch (err) {
    console.error('Error fetching donor donations:', err);
    return res.status(500).json({ error: 'Failed to load donor dashboard data' });
  }
});

module.exports = router;
