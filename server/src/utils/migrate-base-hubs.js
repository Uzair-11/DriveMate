/**
 * Phase 7 Idempotent Data Migration:
 * - Ensures every Branch has is_active boolean set.
 * - Maps any Vehicle missing/having invalid branch_id using current_yard_location or RTO plate prefix to an active Branch.
 * - Backfills drop_branch_id = origin_branch_id on existing PackageBooking records (or marks truly orphaned bookings as legacy).
 */
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const { Branch, Vehicle, PackageBooking } = require('../models');

const PLATE_PREFIX_CITY = [
  { prefix: 'GJ', city: 'Ahmedabad' },
  { prefix: 'MH01', city: 'Mumbai' },
  { prefix: 'MH02', city: 'Mumbai' },
  { prefix: 'MH03', city: 'Mumbai' },
  { prefix: 'MH12', city: 'Pune' },
  { prefix: 'MH14', city: 'Pune' },
  { prefix: 'DL', city: 'New Delhi' },
  { prefix: 'GA', city: 'Panjim' }
];

function matchBranchFromText(branches, text) {
  const lower = String(text || '').toLowerCase().trim();
  if (!lower) return null;
  return (
    branches.find(b => b.id === text) ||
    branches.find(b => lower.includes(String(b.city || '').toLowerCase())) ||
    branches.find(b => lower.includes(String(b.branch_name || '').toLowerCase())) ||
    branches.find(b => lower === String(b.branch_code || '').toLowerCase()) ||
    null
  );
}

async function runMigration() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[MigrateBaseHubs] Connected to MongoDB:', mongoose.connection.name);

  const branches = await Branch.find().lean();
  const activeBranches = branches.filter(b => b.is_active !== false);
  const activeBranchMap = new Map(activeBranches.map(b => [b.id, b]));

  let branchesNormalized = 0;
  for (const b of branches) {
    if (b.is_active === undefined || b.is_active === null) {
      await Branch.updateOne({ _id: b._id }, { $set: { is_active: true } });
      branchesNormalized++;
    }
  }

  const vehicles = await Vehicle.find().lean();
  let vehiclesMigrated = 0;
  let vehiclesVerified = 0;

  for (const v of vehicles) {
    if (v.branch_id && activeBranchMap.has(v.branch_id)) {
      vehiclesVerified++;
      continue;
    }

    let matchedBranch =
      matchBranchFromText(activeBranches, v.current_yard_location) ||
      null;

    if (!matchedBranch && v.license_plate_number) {
      const upperPlate = String(v.license_plate_number).toUpperCase();
      const rule = PLATE_PREFIX_CITY.find(r => upperPlate.startsWith(r.prefix));
      if (rule) {
        matchedBranch = matchBranchFromText(activeBranches, rule.city);
      }
    }

    if (!matchedBranch && activeBranches.length > 0) {
      matchedBranch = activeBranches[0];
    }

    if (matchedBranch) {
      await Vehicle.updateOne(
        { _id: v._id },
        { $set: { branch_id: matchedBranch.id } }
      );
      vehiclesMigrated++;
    }
  }

  const refreshedVehicles = await Vehicle.find().lean();
  const vehicleBranchMap = new Map(refreshedVehicles.map(v => [v.id, v.branch_id]));

  const bookings = await PackageBooking.find().lean();
  let bookingsBackfilled = 0;
  let bookingsMarkedLegacy = 0;

  for (const b of bookings) {
    const vehicleBranchId = b.assigned_vehicle_id ? vehicleBranchMap.get(b.assigned_vehicle_id) : null;
    const setFields = {};

    if (!b.origin_branch_id) {
      if (vehicleBranchId) {
        setFields.origin_branch_id = vehicleBranchId;
        setFields.drop_branch_id = b.drop_branch_id || vehicleBranchId;
        setFields.legacy_hub_status = 'backfilled';
        bookingsBackfilled++;
      } else {
        setFields.legacy_hub_status = 'legacy';
        bookingsMarkedLegacy++;
      }
    } else if (!b.drop_branch_id) {
      setFields.drop_branch_id = b.origin_branch_id;
      if (!b.legacy_hub_status) setFields.legacy_hub_status = 'backfilled';
      bookingsBackfilled++;
    } else if (!b.legacy_hub_status) {
      setFields.legacy_hub_status = 'verified';
    }

    if (Object.keys(setFields).length > 0) {
      await PackageBooking.collection.updateOne(
        { _id: b._id },
        { $set: setFields }
      );
    }
  }

  console.log('[MigrateBaseHubs] Summary:', JSON.stringify({
    branchesTotal: branches.length,
    branchesNormalized,
    vehiclesTotal: refreshedVehicles.length,
    vehiclesVerified,
    vehiclesMigrated,
    bookingsTotal: bookings.length,
    bookingsBackfilled,
    bookingsMarkedLegacy
  }));

  await mongoose.disconnect();
}

runMigration().catch(async (err) => {
  console.error('[MigrateBaseHubs] Failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
