const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { all, get, run } = require('../db/database');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');
const { createNotification } = require('../utils/notifications');
const { isValidCoordinates } = require('../utils/geo');

// Register new user with specific role
router.post('/register', (req, res) => {
  try {
    const {
      email,
      password,
      full_name,
      phone,
      role,
      address,
      latitude,
      longitude,
      // Donor specific
      organization_name,
      donor_type,
      license_or_reg_number,
      fssai_number,
      // Receiver specific
      receiver_type,
      beneficiary_count,
      contact_person,
      // NGO specific
      ngo_name,
      registration_number,
      darpan_id,
      mission_statement,
      operating_areas,
      // Volunteer specific
      vehicle_available,
      vehicle_type,
      service_radius_km
    } = req.body;

    if (!email || !password || !full_name || !phone || !role) {
      return res.status(400).json({ error: 'Email, password, full name, phone, and role are required.' });
    }

    if (role === 'ADMIN') {
      return res.status(403).json({ error: 'Public registration cannot create administrator accounts.' });
    }

    const validRoles = ['DONOR', 'RECEIVER', 'NGO', 'VOLUNTEER'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: `Invalid role. Must be one of: ${validRoles.join(', ')}` });
    }

    // Check existing email
    const existing = get('SELECT id FROM Users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email address already exists.' });
    }

    const password_hash = bcrypt.hashSync(password, 10);
    const hasLatitude = latitude != null && latitude !== '';
    const hasLongitude = longitude != null && longitude !== '';
    if (hasLatitude !== hasLongitude) {
      return res.status(400).json({ error: 'Latitude and longitude must be provided together.' });
    }

    const lat = hasLatitude ? Number(latitude) : null;
    const lng = hasLongitude ? Number(longitude) : null;
    if (lat != null && !isValidCoordinates(lat, lng)) {
      return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
    }
    if (role === 'RECEIVER' && (
      lat == null ||
      lng == null ||
      typeof address !== 'string' ||
      !address.trim()
    )) {
      return res.status(400).json({ error: 'A receiver address and valid coordinates are required. Detect or geocode a location first.' });
    }

    const userRes = run(`
      INSERT INTO Users (email, password_hash, full_name, phone, role, address, latitude, longitude, is_verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `, [email.toLowerCase().trim(), password_hash, full_name, phone, role, address || '', lat, lng]);

    const userId = userRes.lastInsertRowid;

    // Role specific profile creation
    if (role === 'DONOR') {
      run(`
        INSERT INTO Donors (user_id, organization_name, donor_type, license_or_reg_number, contact_person, fssai_number)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [userId, organization_name || full_name, donor_type || 'Restaurant', license_or_reg_number || '', contact_person || full_name, fssai_number || '']);
    } else if (role === 'RECEIVER') {
      run(`
        INSERT INTO Receivers (user_id, organization_name, receiver_type, beneficiary_count, contact_person, verification_status)
        VALUES (?, ?, ?, ?, ?, 'VERIFIED')
      `, [userId, organization_name || full_name, receiver_type || 'Orphanage', parseInt(beneficiary_count) || 20, contact_person || full_name]);
    } else if (role === 'NGO') {
      run(`
        INSERT INTO NGOs (user_id, ngo_name, registration_number, darpan_id, mission_statement, operating_areas, verification_status, contact_person)
        VALUES (?, ?, ?, ?, ?, ?, 'VERIFIED', ?)
      `, [userId, ngo_name || full_name, registration_number || '', darpan_id || '', mission_statement || '', operating_areas || address || '', contact_person || full_name]);
    } else if (role === 'VOLUNTEER') {
      run(`
        INSERT INTO Volunteers (user_id, vehicle_available, vehicle_type, service_radius_km, is_available, current_lat, current_lng)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `, [userId, vehicle_available ? 1 : 0, vehicle_type || 'Bike', parseFloat(service_radius_km) || 15.0, lat, lng]);
    }

    // Welcome notification
    createNotification(req.app.get('io'), {
      userId,
      role,
      title: 'Welcome to ZERO HUNGER HUB',
      message: `Your account as ${role} has been registered successfully. Share food, spread happiness, save lives!`,
      type: 'SUCCESS'
    });

    const token = jwt.sign({ id: userId, email, role }, JWT_SECRET, { expiresIn: '7d' });

    const user = get('SELECT id, email, full_name, phone, role, address, latitude, longitude, is_verified, avatar_url FROM Users WHERE id = ?', [userId]);

    return res.status(201).json({
      message: 'Account registered successfully',
      token,
      user
    });
  } catch (err) {
    console.error('Registration error:', err);
    return res.status(500).json({ error: 'Server error during registration: ' + err.message });
  }
});

// User login
router.post('/login', (req, res) => {
  try {
    const { email, password, role } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = get('SELECT * FROM Users WHERE email = ?', [email.toLowerCase().trim()]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // If role specified, verify it matches
    if (role && user.role !== role) {
      return res.status(403).json({ error: `Account is registered as ${user.role}, not ${role}. Please select the ${user.role} role.` });
    }

    const isValid = bcrypt.compareSync(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    // Role profile data
    let profile = null;
    if (user.role === 'DONOR') {
      profile = get('SELECT * FROM Donors WHERE user_id = ?', [user.id]);
    } else if (user.role === 'RECEIVER') {
      profile = get('SELECT * FROM Receivers WHERE user_id = ?', [user.id]);
    } else if (user.role === 'NGO') {
      profile = get('SELECT * FROM NGOs WHERE user_id = ?', [user.id]);
    } else if (user.role === 'VOLUNTEER') {
      profile = get('SELECT * FROM Volunteers WHERE user_id = ?', [user.id]);
    }

    const safeUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      role: user.role,
      address: user.address,
      latitude: user.latitude,
      longitude: user.longitude,
      is_verified: user.is_verified,
      avatar_url: user.avatar_url,
      profile
    };

    return res.json({
      message: 'Login successful',
      token,
      user: safeUser
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Server error during login: ' + err.message });
  }
});

// Get current user profile
router.get('/me', authenticateToken, (req, res) => {
  let profile = null;
  if (req.user.role === 'DONOR') {
    profile = get('SELECT * FROM Donors WHERE user_id = ?', [req.user.id]);
  } else if (req.user.role === 'RECEIVER') {
    profile = get('SELECT * FROM Receivers WHERE user_id = ?', [req.user.id]);
  } else if (req.user.role === 'NGO') {
    profile = get('SELECT * FROM NGOs WHERE user_id = ?', [req.user.id]);
  } else if (req.user.role === 'VOLUNTEER') {
    profile = get('SELECT * FROM Volunteers WHERE user_id = ?', [req.user.id]);
  }

  return res.json({
    user: {
      ...req.user,
      profile
    }
  });
});

// Update profile / GPS location
router.put('/update-location', authenticateToken, (req, res) => {
  const { latitude, longitude, address } = req.body;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
  }

  run(`
    UPDATE Users
    SET latitude = ?, longitude = ?, address = COALESCE(?, address), updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `, [lat, lng, address || null, req.user.id]);

  if (req.user.role === 'VOLUNTEER') {
    run(`
      UPDATE Volunteers
      SET current_lat = ?, current_lng = ?
      WHERE user_id = ?
    `, [lat, lng, req.user.id]);
  }

  return res.json({ message: 'Location updated successfully', latitude: lat, longitude: lng });
});

// Demo accounts for quick one-click testing
router.get('/demo-users', (req, res) => {
  const demoAccounts = [
    {
      role: 'DONOR',
      title: 'Donor (Marriage Hall)',
      email: 'donor@zerohunger.org',
      password: 'password123',
      name: 'Royal Grand Convention & Marriage Hall',
      badge: '30 kg Surplus Feast Available'
    },
    {
      role: 'RECEIVER',
      title: 'Receiver (Orphanage)',
      email: 'receiver@zerohunger.org',
      password: 'password123',
      name: 'Hope Haven Children Orphanage',
      badge: 'Needs 10-20 kg food'
    },
    {
      role: 'NGO',
      title: 'NGO Coordinator',
      email: 'ngo@zerohunger.org',
      password: 'password123',
      name: 'Feeding Hands Relief Foundation',
      badge: 'Coordinates & Assigns'
    },
    {
      role: 'VOLUNTEER',
      title: 'Pickup & Delivery Volunteer',
      email: 'volunteer@zerohunger.org',
      password: 'password123',
      name: 'Rahul Sharma (Bike)',
      badge: 'Active GPS Delivery'
    },
  ];

  return res.json(demoAccounts);
});

module.exports = router;
