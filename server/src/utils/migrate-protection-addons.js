/**
 * Phase 7 Idempotent Data Migration:
 * - Seeds default Protection Plans ('Standard Cover' ₹0 default, 'Zero-Dep Adventure' ₹499/day popular)
 * - Ensures existing Gear Add-ons have pricing_type, max_quantity_per_booking, sort_order, and upserts missing standard add-ons
 * - Seeds BranchAddOnStock across every active hub (5 Roof-Top Tents, 10 Helmet Packs, 6 GoPros, 4 Booster Seats)
 * - Backfills BookingProtection & PackageBookingAddOn snapshot columns for any pre-existing bookings
 */
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const {
  Branch,
  ProtectionPlan,
  PackageGearAddOn,
  BranchAddOnStock,
  PackageBooking,
  PackageBookingAddOn,
  BookingProtection
} = require('../models');

const SEED_PLANS = [
  {
    id: 'plan-standard',
    code: 'basic',
    name: 'Standard Cover',
    description: 'Third-party liability & standard comprehensive protection included.',
    price_per_day: 0,
    is_default: true,
    is_popular: false,
    is_active: true,
    sort_order: 1
  },
  {
    id: 'plan-zero-dep',
    code: 'zero_dep',
    name: 'Zero-Dep Adventure',
    description: 'Zero deductible for minor body, windshield, and trail scratches.',
    price_per_day: 499,
    is_default: false,
    is_popular: true,
    is_active: true,
    sort_order: 2
  }
];

const SEED_ADDONS = [
  {
    id: 'addon-roof-tent',
    item_name: 'Roof-Top Expedition Tent',
    matchKeywords: ['roof-top', 'rooftop', 'tent'],
    category: 'camping',
    pricing_type: 'per_day',
    daily_rental_rate: 700,
    max_quantity_per_booking: 5,
    description: 'Weatherproof 2-person hardshell roof tent mounting',
    icon_name: '⛺',
    is_available: true,
    sort_order: 1,
    defaultStock: 5
  },
  {
    id: 'addon-helmet',
    item_name: 'Riding Helmet & Armor Pack',
    matchKeywords: ['helmet'],
    category: 'safety',
    pricing_type: 'per_day',
    daily_rental_rate: 200,
    max_quantity_per_booking: 5,
    description: 'ECE certified full-face safety helmet and protective armor',
    icon_name: '🪖',
    is_available: true,
    sort_order: 2,
    defaultStock: 10
  },
  {
    id: 'addon-action-cam',
    item_name: 'GoPro 4K Action Camera Kit',
    matchKeywords: ['gopro', 'camera'],
    category: 'outdoor',
    pricing_type: 'per_day',
    daily_rental_rate: 450,
    max_quantity_per_booking: 5,
    description: 'Dashboard/roll-cage mount + 128GB SD card kit',
    icon_name: '📷',
    is_available: true,
    sort_order: 3,
    defaultStock: 6
  },
  {
    id: 'addon-child-seat',
    item_name: 'Child Safety Booster Seat',
    matchKeywords: ['child', 'booster'],
    category: 'safety',
    pricing_type: 'per_day',
    daily_rental_rate: 300,
    max_quantity_per_booking: 5,
    description: 'ISOFIX crash-tested child booster seat',
    icon_name: '💺',
    is_available: true,
    sort_order: 4,
    defaultStock: 4
  }
];

async function runMigration() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured in server/.env');
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[MigrateProtectionAddons] Connected to MongoDB:', mongoose.connection.name);

  let plansInserted = 0;
  for (const plan of SEED_PLANS) {
    const existing = await ProtectionPlan.findOne({ $or: [{ id: plan.id }, { name: plan.name }] }).lean();
    if (!existing) {
      await ProtectionPlan.create(plan);
      plansInserted++;
    }
  }

  const allBranches = await Branch.find({ is_active: { $ne: false } }).lean();
  const existingAddons = await PackageGearAddOn.find().lean();
  let addonsCreated = 0;
  let addonsNormalized = 0;
  let stockRowsSeeded = 0;

  const resolvedAddonStockTargets = [];

  for (const seed of SEED_ADDONS) {
    let matched = existingAddons.find(
      a => a.id === seed.id || seed.matchKeywords.some(kw => String(a.item_name || '').toLowerCase().includes(kw))
    );

    if (!matched) {
      const { matchKeywords, defaultStock, ...addonDoc } = seed;
      const created = await PackageGearAddOn.create(addonDoc);
      matched = created.toObject();
      addonsCreated++;
    } else {
      const patch = {};
      if (!matched.pricing_type) patch.pricing_type = seed.pricing_type;
      if (!matched.max_quantity_per_booking) patch.max_quantity_per_booking = seed.max_quantity_per_booking;
      if (matched.sort_order === undefined || matched.sort_order === null) patch.sort_order = seed.sort_order;
      if (Object.keys(patch).length > 0) {
        await PackageGearAddOn.updateOne({ _id: matched._id }, { $set: patch });
        addonsNormalized++;
      }
    }

    resolvedAddonStockTargets.push({ addonId: matched.id, defaultStock: seed.defaultStock });
  }

  for (const addon of existingAddons) {
    if (!resolvedAddonStockTargets.some(t => t.addonId === addon.id)) {
      const patch = {};
      if (!addon.pricing_type) patch.pricing_type = 'per_day';
      if (!addon.max_quantity_per_booking) patch.max_quantity_per_booking = 5;
      if (Object.keys(patch).length > 0) {
        await PackageGearAddOn.updateOne({ _id: addon._id }, { $set: patch });
        addonsNormalized++;
      }
      resolvedAddonStockTargets.push({ addonId: addon.id, defaultStock: 5 });
    }
  }

  for (const branch of allBranches) {
    for (const target of resolvedAddonStockTargets) {
      const res = await BranchAddOnStock.updateOne(
        { branch_id: branch.id, addon_id: target.addonId },
        {
          $setOnInsert: {
            branch_id: branch.id,
            addon_id: target.addonId,
            total_quantity: target.defaultStock,
            lock_expires_at: null
          }
        },
        { upsert: true }
      );
      if (res.upsertedCount > 0) {
        stockRowsSeeded++;
      }
    }
  }

  const allBookings = await PackageBooking.find().select('id booking_status').lean();
  const existingProtections = await BookingProtection.find().select('booking_id').lean();
  const protectedBookingIds = new Set(existingProtections.map(p => p.booking_id));
  const allBookingAddons = await PackageBookingAddOn.find().lean();
  const allCatalogAddons = await PackageGearAddOn.find().lean();

  let protectionsBackfilled = 0;
  let bookingAddonSnapshotsBackfilled = 0;

  for (const booking of allBookings) {
    const relatedAddons = allBookingAddons.filter(a => a.package_booking_id === booking.id);
    if (!protectedBookingIds.has(booking.id)) {
      const zeroDepRow = relatedAddons.find(a => a.add_on_id === 'addon-zero-dep');
      if (zeroDepRow) {
        const rate = Number(zeroDepRow.unit_price_snapshot ?? zeroDepRow.unit_price) || 499;
        await BookingProtection.create({
          booking_id: booking.id,
          plan_id: 'plan-zero-dep',
          name_snapshot: 'Zero-Dep Adventure',
          description_snapshot: 'Zero deductible protection (migrated snapshot)',
          price_per_day_snapshot: rate,
          days: Number(zeroDepRow.days) || 1,
          line_total: zeroDepRow.line_total != null ? Number(zeroDepRow.line_total) : rate
        });
      } else {
        await BookingProtection.create({
          booking_id: booking.id,
          plan_id: 'plan-standard',
          name_snapshot: 'Standard Cover',
          description_snapshot: 'Included third-party & standard comprehensive protection (migrated)',
          price_per_day_snapshot: 0,
          days: 1,
          line_total: 0
        });
      }
      protectionsBackfilled++;
    }

    for (const bao of relatedAddons) {
      if (!bao.name_snapshot || bao.unit_price_snapshot === undefined || bao.unit_price_snapshot === null) {
        const cat = allCatalogAddons.find(c => c.id === bao.add_on_id);
        const unitPrice = Number(bao.unit_price) || (cat ? Number(cat.daily_rental_rate) : 0);
        await PackageBookingAddOn.updateOne(
          { _id: bao._id },
          {
            $set: {
              name_snapshot: bao.name_snapshot || (cat ? cat.item_name : 'Expedition Gear'),
              unit_price_snapshot: bao.unit_price_snapshot != null ? bao.unit_price_snapshot : unitPrice,
              pricing_type: bao.pricing_type || (cat ? cat.pricing_type : 'per_day') || 'per_day',
              days: bao.days || 1,
              line_total: bao.line_total != null ? bao.line_total : unitPrice * (bao.quantity || 1)
            }
          }
        );
        bookingAddonSnapshotsBackfilled++;
      }
    }
  }

  console.log('[MigrateProtectionAddons] Complete:', {
    activeBranches: allBranches.length,
    plansInserted,
    addonsCreated,
    addonsNormalized,
    stockRowsSeeded,
    protectionsBackfilled,
    bookingAddonSnapshotsBackfilled
  });

  await mongoose.disconnect();
}

if (require.main === module) {
  runMigration()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[MigrateProtectionAddons] Failed:', err);
      process.exit(1);
    });
}

module.exports = { runMigration };
