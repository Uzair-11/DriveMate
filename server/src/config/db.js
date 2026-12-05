const mongoose = require('mongoose');
const dns = require('dns');
const { isProduction, isInMemoryFallbackAllowed } = require('./env');

// Configure public DNS resolvers to handle SRV lookups reliably on all networks
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {
  // Ignore if not permitted
}

const connectDB = async () => {
  const mongoUri = (process.env.MONGODB_URI && process.env.MONGODB_URI.trim()) ||
    (!isProduction() ? 'mongodb://127.0.0.1:27017/drivemate' : '');

  if (!mongoUri) {
    console.error('[DriveMate] Fatal: MONGODB_URI is required in production.');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 15000
    });
    console.log(`[DriveMate] MongoDB Connected successfully: ${conn.connection.host} (DB: ${conn.connection.name})`);
  } catch (error) {
    if (isProduction() || !isInMemoryFallbackAllowed()) {
      console.error(`[DriveMate] Fatal: MongoDB connection failed: ${error.message}`);
      process.exit(1);
    }
    console.warn(`[DriveMate] MongoDB connection note: ${error.message} (Development in-memory fallback enabled)`);
  }
};

module.exports = connectDB;
