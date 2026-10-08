/**
 * DriveMate India - Seed Owner Account
 * Email: owner@drivemate.com
 * Password: Owner@123
 * Role: owner (Executive Full Access)
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const { User } = require('../models');

dotenv.config();

const seedOwner = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('MONGODB_URI environment variable is missing.');
      process.exit(1);
    }

    console.log('[Seed] Connecting to MongoDB Atlas...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('[Seed] Connected successfully.');

    const ownerEmail = 'owner@drivemate.com';
    const rawPassword = 'Owner@123';
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(rawPassword, salt);

    let owner = await User.findOne({ email: ownerEmail });

    if (owner) {
      owner.role = 'owner';
      owner.password_hash = password_hash;
      owner.account_status = 'active';
      owner.kyc_status = 'verified';
      owner.is_email_verified = true;
      owner.is_phone_verified = true;
      await owner.save();
      console.log(`[Seed] Owner user '${ownerEmail}' successfully updated with role 'owner'.`);
    } else {
      owner = await User.create({
        first_name: 'Uzer',
        last_name: 'Shaikh (Owner)',
        email: ownerEmail,
        password_hash,
        phone_number: '+917984622267',
        role: 'owner',
        kyc_status: 'verified',
        account_status: 'active',
        is_email_verified: true,
        is_phone_verified: true,
        country: 'India'
      });
      console.log(`[Seed] Created new Owner user '${ownerEmail}' with role 'owner'.`);
    }

    console.log('----------------------------------------------------');
    console.log(`OWNER CREDENTIALS:`);
    console.log(`Email:    ${ownerEmail}`);
    console.log(`Password: ${rawPassword}`);
    console.log(`Role:     owner (Executive Full Access)`);
    console.log('----------------------------------------------------');

    process.exit(0);
  } catch (error) {
    console.error('[Seed Error]:', error);
    process.exit(1);
  }
};

seedOwner();
