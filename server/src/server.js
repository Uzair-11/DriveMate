const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const dotenv = require('dotenv');
const connectDB = require('./config/db');

dotenv.config();

const app = express();
let PORT = parseInt(process.env.PORT, 10) || 5000;

// Connect to MongoDB
connectDB();

// Middleware
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// API Routes
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/about', require('./routes/about.routes'));
app.use('/api/fleet', require('./routes/fleet.routes'));
app.use('/api/branches', require('./routes/branch.routes'));
app.use('/api/packages', require('./routes/package.routes'));
app.use('/api/support', require('./routes/support.routes'));
app.use('/api/owner', require('./routes/owner.routes'));
app.use('/api/upload', require('./routes/upload.routes'));
app.use('/api/digilocker', require('./routes/digilocker.routes'));
app.use('/api/payments', require('./routes/payment.routes'));
app.use('/api/sos', require('./routes/sos.routes'));
app.use('/api/staff', require('./routes/staff.routes'));

// Direct alias for /api/routes
app.get('/api/routes', (req, res) => {
  const fleetController = require('./controllers/fleet.controller');
  return fleetController.getRoutes(req, res);
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    brand: 'DriveMate',
    timestamp: new Date().toISOString()
  });
});

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint '${req.method} ${req.originalUrl}' not found on DriveMate server.`
  });
});

// Centralized Global Error Handler
app.use((err, req, res, next) => {
  console.error('[DriveMate API Server Error]:', err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    success: false,
    message: process.env.NODE_ENV === 'production' ? 'Internal server error occurred.' : (err.message || 'Internal server error.')
  });
});

const server = app.listen(PORT, () => {
  console.log(`[DriveMate] Backend API server running on http://localhost:${PORT}`);
  
  // Background hold cleanup sweep (runs every 60 seconds)
  const { releaseExpiredHolds } = require('./controllers/fleet.controller');
  if (typeof releaseExpiredHolds === 'function') {
    setInterval(() => {
      releaseExpiredHolds().catch(err => {
        console.error('[DriveMate Hold Sweep] Error:', err.message);
      });
    }, 60000);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[DriveMate] Port ${PORT} is already in use. Another instance might already be running.`);
  } else {
    console.error(`[DriveMate] Server error:`, err);
  }
});

