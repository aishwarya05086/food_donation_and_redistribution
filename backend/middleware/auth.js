const jwt = require('jsonwebtoken');
const { get } = require('../db/database');

const JWT_SECRET = process.env.JWT_SECRET || 'development-only-zero-hunger-hub-secret';
if (!process.env.JWT_SECRET) {
  console.warn('JWT_SECRET is not configured. Set it before production deployment.');
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Authentication token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    // Fetch user details with role profile
    const user = get('SELECT id, email, full_name, phone, role, address, latitude, longitude, is_verified, avatar_url FROM Users WHERE id = ?', [decoded.id]);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    req.user = user;

    // Attach role-specific profile ID
    if (user.role === 'DONOR') {
      const donor = get('SELECT id, organization_name, donor_type, license_or_reg_number, fssai_number FROM Donors WHERE user_id = ?', [user.id]);
      req.donor = donor;
    } else if (user.role === 'RECEIVER') {
      const receiver = get('SELECT id, organization_name, receiver_type, beneficiary_count, verification_status FROM Receivers WHERE user_id = ?', [user.id]);
      req.receiver = receiver;
    } else if (user.role === 'NGO') {
      const ngo = get('SELECT id, ngo_name, registration_number, darpan_id, verification_status FROM NGOs WHERE user_id = ?', [user.id]);
      req.ngo = ngo;
    } else if (user.role === 'VOLUNTEER') {
      const volunteer = get('SELECT id, vehicle_available, vehicle_type, service_radius_km, is_available, current_lat, current_lng, total_deliveries, rating FROM Volunteers WHERE user_id = ?', [user.id]);
      req.volunteer = volunteer;
    }

    next();
  });
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Access denied. Authorized roles: ${allowedRoles.join(', ')}` });
    }
    next();
  };
}

module.exports = {
  JWT_SECRET,
  authenticateToken,
  authorizeRoles
};
