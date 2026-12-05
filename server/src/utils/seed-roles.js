/**
 * Idempotently seed privileged roles (2: staff, 3: admin, 4: owner)
 * with emails `<role>@drivemate.com` and passwords `<role>@123`.
 */
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User, Branch } = require('../models');

const ROLE_SEEDS = [
  {
    role: 'staff',
    first_name: 'DriveMate',
    last_name: 'Staff',
    email: 'staff@drivemate.com',
    password: 'staff@123',
    phone_number: '+919820011002'
  },
  {
    role: 'admin',
    first_name: 'DriveMate',
    last_name: 'Admin',
    email: 'admin@drivemate.com',
    password: 'admin@123',
    phone_number: '+919999900001'
  },
  {
    role: 'owner',
    first_name: 'DriveMate',
    last_name: 'Owner',
    email: 'owner@drivemate.com',
    password: 'owner@123',
    phone_number: '+917984622267'
  }
];

async function seedRoles() {
  try {
    const mongoUri = (process.env.MONGODB_URI && process.env.MONGODB_URI.trim()) ||
      'mongodb://127.0.0.1:27017/drivemate';

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log(`[SeedRoles] Connected to DB: ${mongoose.connection.name}`);

    const defaultBranch = await Branch.findOne({ is_active: true }).lean();
    const results = [];

    for (const item of ROLE_SEEDS) {
      const salt = await bcrypt.genSalt(10);
      const password_hash = await bcrypt.hash(item.password, salt);

      const updateFields = {
        role: item.role,
        first_name: item.first_name,
        last_name: item.last_name,
        email: item.email,
        phone_number: item.phone_number,
        password_hash,
        account_status: 'active',
        is_email_verified: true,
        is_phone_verified: true,
        kyc_status: 'verified',
        country: 'India',
        ...(item.role === 'staff' && defaultBranch ? { assigned_branch_id: defaultBranch.id } : {})
      };

      const user = await User.findOneAndUpdate(
        { email: item.email },
        {
          $set: updateFields,
          $setOnInsert: { id: crypto.randomUUID() }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      results.push({
        id: user.id,
        role: user.role,
        email: user.email,
        account_status: user.account_status,
        assigned_branch_id: user.assigned_branch_id || null
      });
    }

    console.log('[SeedRoles] Seeded accounts:');
    console.table(results);
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[SeedRoles] Failed:', error.message);
    process.exit(1);
  }
}

seedRoles();
