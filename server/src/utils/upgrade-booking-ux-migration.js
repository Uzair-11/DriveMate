const crypto = require('crypto');
const dns = require('dns');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}
const {
  BillingSetting,
  Branch,
  ProtectionPlan,
  PackageGearAddOn,
  VehicleModel,
  VehicleImage
} = require('../models');

async function runMigration() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in server/.env');
  }

  await mongoose.connect(uri);

  // 1. Ensure BillingSetting global document (default 60-min grace period)
  await BillingSetting.findOneAndUpdate(
    { id: 'global' },
    { $setOnInsert: { id: 'global', grace_minutes: 60, updated_at: new Date() } },
    { upsert: true, new: true }
  );

  // 2. Backfill Branches with open_time, close_time, delivery_fee, maps_url
  const branches = await Branch.find().lean();
  let updatedBranches = 0;
  for (const br of branches) {
    const patch = {};
    if (!br.open_time) patch.open_time = '08:00';
    if (!br.close_time) patch.close_time = '23:00';
    if (br.delivery_fee === undefined || br.delivery_fee === null) patch.delivery_fee = 0;
    if (!br.maps_url) {
      if (br.latitude && br.longitude) {
        patch.maps_url = `https://www.google.com/maps/search/?api=1&query=${br.latitude},${br.longitude}`;
      } else {
        const q = encodeURIComponent(`${br.branch_name || ''} ${br.street_address || ''} ${br.city || ''} India`.trim());
        patch.maps_url = `https://www.google.com/maps/search/?api=1&query=${q}`;
      }
    }
    if (Object.keys(patch).length > 0) {
      await Branch.updateOne({ id: br.id }, { $set: patch });
      updatedBranches++;
    }
  }

  // 3. Backfill ProtectionPlans with short_description & coverage_bullets
  const plans = await ProtectionPlan.find().lean();
  let updatedPlans = 0;
  for (const plan of plans) {
    const patch = {};
    const lower = String(plan.name || '').toLowerCase();
    const isZeroDep = lower.includes('zero') || plan.code === 'zero_dep' || Number(plan.price_per_day) > 0;
    if (!plan.short_description) {
      patch.short_description = isZeroDep
        ? '₹0 deductible for bodywork, windshield, alloy & trail claims.'
        : 'Statutory third-party cover with standard accidental protection.';
    }
    if (!Array.isArray(plan.coverage_bullets) || plan.coverage_bullets.length === 0) {
      patch.coverage_bullets = isZeroDep
        ? [
            '₹0 deductible on minor bodywork, alloy & glass damage',
            'Underbody & rough-road gravel shield included',
            'Priority 24×7 flatbed recovery across highways'
          ]
        : [
            'Statutory third-party liability cover included',
            'Standard accidental cover (excess ₹5,000 cap)',
            '24×7 roadside highway assistance'
          ];
    }
    if (Object.keys(patch).length > 0) {
      await ProtectionPlan.updateOne({ id: plan.id }, { $set: patch });
      updatedPlans++;
    }
  }

  // 4. Backfill Add-ons with short_description & low_stock_threshold
  const addons = await PackageGearAddOn.find().lean();
  let updatedAddons = 0;
  for (const addon of addons) {
    const patch = {};
    if (addon.low_stock_threshold === undefined || addon.low_stock_threshold === null) {
      patch.low_stock_threshold = 2;
    }
    if (!addon.short_description && addon.description) {
      patch.short_description = String(addon.description).slice(0, 120);
    }
    if (Object.keys(patch).length > 0) {
      await PackageGearAddOn.updateOne({ id: addon.id }, { $set: patch });
      updatedAddons++;
    }
  }

  // 5. Inspect & deduplicate identical VehicleImage URLs per model and fill missing alt_text
  const models = await VehicleModel.find().lean();
  const modelMap = new Map(models.map(m => [m.id, m]));
  const allImages = await VehicleImage.find().sort({ vehicle_model_id: 1, is_primary: -1, display_order: 1 }).lean();

  const seenByModel = new Map();
  const duplicateIds = [];
  let altBackfilled = 0;

  for (const img of allImages) {
    const mId = img.vehicle_model_id;
    const url = String(img.image_url || '').trim();
    if (!seenByModel.has(mId)) seenByModel.set(mId, new Set());
    const set = seenByModel.get(mId);

    if (set.has(url)) {
      duplicateIds.push(img._id);
      continue;
    }
    set.add(url);

    if (!img.alt_text) {
      const m = modelMap.get(mId);
      const label = m ? `${m.brand} ${m.model_name}` : 'DriveMate Vehicle';
      await VehicleImage.updateOne(
        { _id: img._id },
        { $set: { alt_text: `${label} - View ${set.size}` } }
      );
      altBackfilled++;
    }
  }

  if (duplicateIds.length > 0) {
    await VehicleImage.deleteMany({ _id: { $in: duplicateIds } });
  }

  // Also ensure every model has a primary VehicleImage row matching its thumbnail_url if gallery was empty
  let createdThumbRows = 0;
  for (const m of models) {
    const set = seenByModel.get(m.id);
    if ((!set || set.size === 0) && m.thumbnail_url) {
      await VehicleImage.create({
        id: crypto.randomUUID(),
        vehicle_model_id: m.id,
        image_url: m.thumbnail_url,
        is_primary: true,
        display_order: 1,
        alt_text: `${m.brand} ${m.model_name} - Primary exterior view`
      });
      createdThumbRows++;
    }
  }

  console.log('[BookingUXMigration] Complete:', {
    graceMinutesEnsured: true,
    branchesUpdated: updatedBranches,
    plansUpdated: updatedPlans,
    addonsUpdated: updatedAddons,
    duplicateGalleryImagesRemoved: duplicateIds.length,
    altTextBackfilled: altBackfilled,
    missingPrimaryGalleryCreated: createdThumbRows,
    totalModelsChecked: models.length
  });

  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error('[BookingUXMigration] Error:', err.message);
  process.exit(1);
});
