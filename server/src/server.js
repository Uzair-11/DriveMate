const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const {
  loadEnv,
  isProduction,
  getClientUrls,
  validateEnv
} = require('./config/env');
const connectDB = require('./config/db');

loadEnv();

function createApp() {
  const app = express();

  app.use(helmet());

  const allowedOrigins = getClientUrls();
  app.use(cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl requests with no Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin '${origin}' not allowed by CORS policy.`));
    },
    credentials: true
  }));

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  // API Routes
  app.use('/api/auth', require('./routes/auth.routes'));
  app.use('/api/about', require('./routes/about.routes'));
  app.use('/api/fleet', require('./routes/fleet.routes'));
  app.use('/api/branches', require('./routes/branch.routes'));
  app.use('/api/packages', require('./routes/package.routes'));
  app.use('/api/support', require('./routes/support.routes'));
  app.use('/api/owner', require('./routes/owner.routes'));
  app.use('/api/admin', require('./routes/owner.routes'));
  app.use('/api/upload', require('./routes/upload.routes'));
  app.use('/api/digilocker', require('./routes/digilocker.routes'));
  app.use('/api/payments', require('./routes/payment.routes'));
  app.use('/api/sos', require('./routes/sos.routes'));
  app.use('/api/staff', require('./routes/staff.routes'));

  // Direct alias for /api/routes and /api/bookings/quote
  app.get('/api/routes', (req, res) => {
    const fleetController = require('./controllers/fleet.controller');
    return fleetController.getRoutes(req, res);
  });
  app.post('/api/bookings/quote', (req, res) => {
    const fleetController = require('./controllers/fleet.controller');
    return fleetController.quoteRentalBooking(req, res);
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
    if (err.type === 'entity.too.large') {
      return res.status(413).json({
        success: false,
        message: 'Request payload exceeds the 1MB size limit.'
      });
    }
    if (err.message && err.message.includes('not allowed by CORS')) {
      return res.status(403).json({
        success: false,
        message: 'CORS origin not permitted.'
      });
    }
    const status = err.status || err.statusCode || 500;
    return res.status(status).json({
      success: false,
      message: isProduction() ? 'Internal server error occurred.' : (err.message || 'Internal server error.')
    });
  });

  return app;
}

async function startServer() {
  validateEnv({ exitOnError: true });
  await connectDB();

  const app = createApp();
  const port = parseInt(process.env.PORT, 10) || 5000;

  const server = app.listen(port, () => {
    console.log(`[DriveMate] Backend API server running on http://localhost:${port}`);

    // Background hold cleanup sweep (runs every 60 seconds)
    const { releaseExpiredHolds } = require('./services/booking.service');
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
      console.error(`[DriveMate] Port ${port} is already in use. Another instance might already be running.`);
    } else {
      console.error('[DriveMate] Server error:', err);
    }
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
