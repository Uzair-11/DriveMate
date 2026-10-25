/**
 * DriveMate India - Full Database Reset Script
 * Clears all collections completely, preserving ONLY the root Owner account.
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4']);
} catch (e) {}

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

dotenv.config();

const resetDatabase = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('MONGODB_URI environment variable is missing.');
      process.exit(1);
    }

    console.log('[Reset] Connecting to MongoDB Atlas...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log(`[Reset] Connected successfully to ${mongoose.connection.name}.`);

    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();
    console.log(`[Reset] Found ${collections.length} collections. Clearing all non-owner data...`);

    for (const col of collections) {
      if (col.name === 'users') {
        // Delete all users except owner
        const result = await db.collection('users').deleteMany({ email: { $ne: 'owner@drivemate.com' } });
        console.log(`[Reset] users: Deleted ${result.deletedCount} non-owner records.`);
      } else {
        const result = await db.collection(col.name).deleteMany({});
        console.log(`[Reset] ${col.name}: Deleted ${result.deletedCount} records.`);
      }
    }

    // Ensure the single Owner user exists and is up to date
    const ownerEmail = 'owner@drivemate.com';
    const rawPassword = 'Owner@123';
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(rawPassword, salt);

    const existingOwner = await db.collection('users').findOne({ email: ownerEmail });

    if (existingOwner) {
      await db.collection('users').updateOne(
        { email: ownerEmail },
        {
          $set: {
            first_name: 'Uzer',
            last_name: 'Shaikh (Owner)',
            role: 'owner',
            password_hash,
            kyc_status: 'verified',
            account_status: 'active',
            is_email_verified: true,
            is_phone_verified: true,
            updated_at: new Date()
          }
        }
      );
      console.log('[Reset] Owner account refreshed and verified.');
    } else {
      const crypto = require('crypto');
      await db.collection('users').insertOne({
        id: crypto.randomUUID(),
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
        country: 'India',
        created_at: new Date(),
        updated_at: new Date()
      });
      console.log('[Reset] New Owner account inserted.');
    }

    // Final verification summary
    console.log('\n================ DATABASE STATUS AFTER FULL RESET ================');
    const updatedCollections = await db.listCollections().toArray();
    for (const c of updatedCollections) {
      const count = await db.collection(c.name).countDocuments();
      console.log(`${c.name.padEnd(35)} : ${count} document(s)`);
    }
    console.log('==================================================================\n');

    console.log('OWNER CREDENTIALS PRESERVED:');
    console.log(`Email:    ${ownerEmail}`);
    console.log(`Password: ${rawPassword}`);
    console.log(`Role:     owner (Root Executive Access)`);

    process.exit(0);
  } catch (error) {
    console.error('[Reset Error]:', error);
    process.exit(1);
  }
};

resetDatabase();
