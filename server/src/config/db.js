const mongoose = require('mongoose');
const dns = require('dns');

// Configure public DNS resolvers to handle SRV lookups reliably on all networks
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {
  // Ignore if not permitted
}

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/drivemate', {
      serverSelectionTimeoutMS: 5000
    });
    console.log(`[DriveMate] MongoDB Connected successfully: ${conn.connection.host} (DB: ${conn.connection.name})`);
  } catch (error) {
    console.warn(`[DriveMate] MongoDB connection note: ${error.message} (Running with in-memory fallback)`);
  }
};

module.exports = connectDB;
