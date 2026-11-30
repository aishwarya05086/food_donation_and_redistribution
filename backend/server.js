const fs = require('node:fs');
const path = require('node:path');
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
require('./config/security').validateSecurityEnvironment();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { get } = require('./db/database');
const { JWT_SECRET } = require('./middleware/auth');

const { scanAndExpireDonations } = require('./utils/expiry');

const authRoutes = require('./routes/auth');
const donationRoutes = require('./routes/donations');
const requestRoutes = require('./routes/requests');
const ngoRoutes = require('./routes/ngo');
const volunteerRoutes = require('./routes/volunteers');
const trackingRoutes = require('./routes/tracking');
const locationRoutes = require('./routes/location');
const notificationRoutes = require('./routes/notifications');
const reportRoutes = require('./routes/reports');
const adminRoutes = require('./routes/admin');

const app = express();
const server = http.createServer(app);

// Setup Socket.IO with CORS
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

app.set('io', io);

io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) {
    next(new Error('Authentication token required'));
    return;
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    next(new Error('Invalid or expired authentication token'));
    return;
  }

  const user = get('SELECT id, role FROM Users WHERE id = ?', [decoded.id]);
  if (!user || user.role !== decoded.role) {
    next(new Error('Authenticated user not found'));
    return;
  }
  socket.data.user = user;
  socket.data.ngo = user.role === 'NGO'
    ? get('SELECT id FROM NGOs WHERE user_id = ?', [user.id])
    : null;
  socket.data.donor = user.role === 'DONOR'
    ? get('SELECT id FROM Donors WHERE user_id = ?', [user.id])
    : null;
  socket.data.receiver = user.role === 'RECEIVER'
    ? get('SELECT id FROM Receivers WHERE user_id = ?', [user.id])
    : null;
  socket.data.volunteer = user.role === 'VOLUNTEER'
    ? get('SELECT id FROM Volunteers WHERE user_id = ?', [user.id])
    : null;
  next();
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve frontend build if exists
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendDist));

// Mount API Routes
app.use('/api/auth', authRoutes);
app.use('/api/donations', donationRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/ngo', ngoRoutes);
app.use('/api/volunteers', volunteerRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// System Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    system: 'ZERO HUNGER HUB – Smart Food Donation and Redistribution System',
    timestamp: new Date().toISOString()
  });
});

// Fallback to React index.html for client-side routing
app.get('*', (req, res, next) => {
  if (req.url.startsWith('/api') || req.url.startsWith('/uploads')) {
    return next();
  }
  const indexPath = path.join(frontendDist, 'index.html');
  res.sendFile(indexPath, (err) => {
    if (err) {
      console.error('Frontend build is unavailable. Run "npm run build" before serving the production app.', err);
      if (!res.headersSent) {
        res.status(503).type('text').send('Frontend build is unavailable. Run "npm run build" and restart the server.');
      }
    }
  });
});

// Socket.IO event handling
io.on('connection', (socket) => {
  // console.log('Socket client connected:', socket.id);

  socket.on('join:user', (userId) => {
    if (Number(userId) === socket.data.user.id) {
      socket.join(`user_${socket.data.user.id}`);
    }
  });

  socket.on('join:role', (role) => {
    if (role && String(role).toUpperCase() === socket.data.user.role) {
      socket.join(`role_${socket.data.user.role}`);
    }
  });

  socket.on('join:tracking', (assignmentId) => {
    const assignment = get(`
      SELECT va.id, va.assigned_by_ngo_id, r.ngo_id,
             du.id as donor_user_id, ru.id as receiver_user_id, vu.id as volunteer_user_id
      FROM Volunteer_Assignments va
      JOIN Food_Requests r ON va.request_id = r.id
      JOIN Food_Donations d ON va.donation_id = d.id
      JOIN Donors dn ON d.donor_id = dn.id
      JOIN Users du ON dn.user_id = du.id
      JOIN Receivers rc ON r.receiver_id = rc.id
      JOIN Users ru ON rc.user_id = ru.id
      JOIN Volunteers v ON va.volunteer_id = v.id
      JOIN Users vu ON v.user_id = vu.id
      WHERE va.id = ?
    `, [assignmentId]);
    if (!assignment) {
      socket.emit('tracking:access_denied', { assignmentId });
      return;
    }

    const user = socket.data.user;
    const isAuthorized =
      user.role === 'ADMIN' ||
      (user.role === 'DONOR' && assignment.donor_user_id === user.id) ||
      (user.role === 'RECEIVER' && assignment.receiver_user_id === user.id) ||
      (user.role === 'VOLUNTEER' && assignment.volunteer_user_id === user.id) ||
      (user.role === 'NGO' && socket.data.ngo &&
        (assignment.ngo_id === socket.data.ngo.id || assignment.assigned_by_ngo_id === socket.data.ngo.id));
    if (!isAuthorized) {
      socket.emit('tracking:access_denied', { assignmentId });
      return;
    }
    socket.join(`tracking_${assignment.id}`);
  });

  socket.on('disconnect', () => {
    // console.log('Socket client disconnected:', socket.id);
  });
});

// Periodic Smart Food Expiry Scanner (runs every 60 seconds)
const expiryScanner = setInterval(() => {
  scanAndExpireDonations(io);
}, 60 * 1000);

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

if (!server.listening) {
  server.listen(PORT, HOST, () => {
    console.log(`=======================================================`);
    console.log(`🚀 ZERO HUNGER HUB Server running on port ${PORT}`);
    console.log(`📍 URL: http://localhost:${PORT}`);
    console.log(`💡 Socket.IO ready for real-time live GPS & notifications`);
    console.log(`=======================================================`);
  });
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Stop the existing server or choose another port with PORT=<port>.`);
  } else {
    console.error('Backend server failed to start:', err);
  }
  clearInterval(expiryScanner);
  process.exitCode = 1;
});

module.exports = { app, server, io };
