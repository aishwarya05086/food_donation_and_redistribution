const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const { scanAndExpireDonations } = require('./utils/expiry');

const authRoutes = require('./routes/auth');
const donationRoutes = require('./routes/donations');
const requestRoutes = require('./routes/requests');
const ngoRoutes = require('./routes/ngo');
const volunteerRoutes = require('./routes/volunteers');
const trackingRoutes = require('./routes/tracking');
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

  // User room subscription
  socket.on('join:user', (userId) => {
    if (userId) socket.join(`user_${userId}`);
  });

  // Role room subscription
  socket.on('join:role', (role) => {
    if (role) socket.join(`role_${role}`);
  });

  // Tracking room subscription
  socket.on('join:tracking', (assignmentId) => {
    if (assignmentId) socket.join(`tracking_${assignmentId}`);
  });

  // Volunteer live GPS broadcast
  socket.on('volunteer:location_update', (data) => {
    if (data && data.assignmentId) {
      io.to(`tracking_${data.assignmentId}`).emit('tracking:live', data);
    }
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
