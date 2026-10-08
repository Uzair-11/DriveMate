const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const dns = require('dns');

dotenv.config({ path: require('path').resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const { User } = require('../models');

const seedAdmin = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[SeedAdmin] MONGODB_URI not defined in .env');
      process.exit(1);
    }

    console.log('[SeedAdmin] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('[SeedAdmin] Connected to DB:', mongoose.connection.name);

    const adminEmail = 'admin@drivemate.com';
    const plainPassword = 'Admin@123';
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(plainPassword, salt);

    let admin = await User.findOne({ email: adminEmail });

    if (admin) {
      admin.password_hash = passwordHash;
      admin.role = 'admin';
      admin.account_status = 'active';
      admin.is_email_verified = true;
      admin.kyc_status = 'verified';
      admin.first_name = 'DriveMate';
      admin.last_name = 'Admin';
      await admin.save();
      console.log('[SeedAdmin] Existing admin account updated successfully:');
    } else {
      admin = await User.create({
        email: adminEmail,
        password_hash: passwordHash,
        first_name: 'DriveMate',
        last_name: 'Admin',
        phone_number: '+919999900001',
        role: 'admin',
        account_status: 'active',
        is_email_verified: true,
        kyc_status: 'verified'
      });
      console.log('[SeedAdmin] New admin account created successfully:');
    }

    console.log({
      id: admin.id,
      email: admin.email,
      role: admin.role,
      account_status: admin.account_status,
      is_email_verified: admin.is_email_verified,
      kyc_status: admin.kyc_status
    });

    console.log('[SeedAdmin] ========================================');
    console.log(`[SeedAdmin] ADMIN READY: ${adminEmail} / ${plainPassword}`);
    console.log('[SeedAdmin] ========================================');
    process.exit(0);
  } catch (error) {
    console.error('[SeedAdmin] Error seeding admin user:', error);
    process.exit(1);
  }
};

seedAdmin();
