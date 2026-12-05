const mongoose = require('mongoose');
const {
  ProtectionPlan,
  PackageGearAddOn,
  PackageBookingAddOn,
  PackageBooking,
  PackageDepartureSlot,
  BranchAddOnStock,
  BookingProtection,
  PricingAuditLog
} = require('../models');

function isModelReady(model, method = 'findOne') {
  return Boolean(
    model &&
    typeof model[method] === 'function' &&
    (mongoose.connection.readyState === 1 || model[method]._isMockFunction)
  );
}

const LEGACY_BOOLEAN_ADDON_IDS = {
  addon_helmet: 'addon-helmet',
  addon_action_cam: 'addon-action-cam',
  addon_child_seat: 'addon-child-seat',
  addon_roof_tent: 'addon-roof-tent'
};

const DEFAULT_FALLBACK_PLANS = [
  {
    id: 'plan-standard',
    code: 'basic',
    name: 'Standard Cover',
    short_description: 'Included statutory third-party & basic damage cover.',
    description: 'Third-party liability & standard comprehensive protection included.',
    coverage_bullets: [
      'Statutory third-party liability cover',
      'Standard accidental damage cover (excess ₹5,000)',
      '24×7 roadside highway assistance'
    ],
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
    short_description: '₹0 deductible for bodywork, glass & expedition trails.',
    description: 'Zero deductible for minor body, windshield, and trail scratches.',
    coverage_bullets: [
      '₹0 deductible on minor body, alloy & windshield claims',
      'Full underbody & trail-splash stone chip cover',
      'Priority flatbed recovery & replacement vehicle'
    ],
    price_per_day: 499,
    is_default: false,
    is_popular: true,
    is_active: true,
    sort_order: 2
  }
];

function normalizeAddonSelections(body = {}) {
  const rawList = Array.isArray(body.addons)
    ? body.addons
    : (Array.isArray(body.selected_addons) ? body.selected_addons : []);

  const merged = new Map();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const addonId = String(item.addon_id || item.add_on_id || item.id || '').trim();
    if (!addonId) continue;
    const rawQty = item.quantity === undefined ? 1 : Number(item.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1) {
      const err = new Error(`Invalid quantity for add-on '${addonId}'. Quantity must be a positive whole number.`);
      err.statusCode = 400;
      throw err;
    }
    merged.set(addonId, (merged.get(addonId) || 0) + rawQty);
  }

  for (const [flag, legacyId] of Object.entries(LEGACY_BOOLEAN_ADDON_IDS)) {
    if (body[flag] && !merged.has(legacyId)) {
      merged.set(legacyId, 1);
    }
  }

  return Array.from(merged.entries()).map(([id, quantity]) => ({ id, addon_id: id, quantity }));
}

async function resolveSelectedProtectionPlan({ planId = null, protectionTier = null } = {}) {
  if (!isModelReady(ProtectionPlan, 'findOne')) {
    const code = protectionTier === 'zero_dep' || planId === 'plan-zero-dep' ? 'zero_dep' : 'basic';
    return DEFAULT_FALLBACK_PLANS.find(p => p.code === code) || DEFAULT_FALLBACK_PLANS[0];
  }

  const rawPlanId = typeof planId === 'string' ? planId.trim() : '';
  if (rawPlanId) {
    const matched = await ProtectionPlan.findOne({ id: rawPlanId }).lean();
    if (!matched || matched.is_active === false) {
      const err = new Error('Selected protection plan does not exist or is currently inactive.');
      err.statusCode = 400;
      throw err;
    }
    return matched;
  }

  const rawTier = typeof protectionTier === 'string' ? protectionTier.trim().toLowerCase() : '';
  if (rawTier) {
    const byCode = await ProtectionPlan.findOne({ code: rawTier }).lean();
    if (byCode) {
      if (byCode.is_active === false) {
        const err = new Error(`Protection plan '${byCode.name}' is currently inactive.`);
        err.statusCode = 400;
        throw err;
      }
      return byCode;
    }
    if (rawTier === 'zero_dep' || rawTier === 'basic') {
      return DEFAULT_FALLBACK_PLANS.find(p => p.code === rawTier);
    }
    const err = new Error('Selected protection plan is invalid.');
    err.statusCode = 400;
    throw err;
  }

  const defaultPlan = await ProtectionPlan.findOne({ is_default: true, is_active: true }).lean();
  if (defaultPlan) return defaultPlan;

  const firstActive = await ProtectionPlan.findOne({ is_active: true }).sort({ sort_order: 1 }).lean();
  if (firstActive) return firstActive;

  return DEFAULT_FALLBACK_PLANS[0];
}

async function getBranchOverlappingBookedQuantities({
  branchId,
  addonIds = [],
  requestedStart = null,
  requestedEnd = null,
  excludeBookingId = null,
  session = null
}) {
  const counts = new Map();
  if (!branchId || !Array.isArray(addonIds) || addonIds.length === 0) return counts;
  if (!isModelReady(PackageBooking, 'find')) return counts;

  const now = new Date();
  const bookingQuery = PackageBooking.find({
    ...(excludeBookingId ? { id: { $ne: excludeBookingId } } : {}),
    origin_branch_id: branchId,
    booking_status: { $in: ['pending', 'confirmed', 'in_progress'] }
  });
  if (session && typeof bookingQuery.session === 'function') bookingQuery.session(session);
  const branchBookings = await bookingQuery
    .select('id slot_id booking_status hold_expires_at')
    .lean();

  const validBookings = (branchBookings || []).filter(b => {
    if (b.booking_status === 'pending' && b.hold_expires_at && new Date(b.hold_expires_at) <= now) {
      return false;
    }
    return true;
  });

  if (validBookings.length === 0) return counts;

  let overlappingBookingIds = validBookings.map(b => b.id);
  if (requestedStart && requestedEnd && isModelReady(PackageDepartureSlot, 'find')) {
    const slotIds = validBookings.map(b => b.slot_id).filter(Boolean);
    const slotQuery = PackageDepartureSlot.find({ id: { $in: slotIds } });
    if (session && typeof slotQuery.session === 'function') slotQuery.session(session);
    const slots = await slotQuery.select('id start_date end_date').lean();

    overlappingBookingIds = validBookings
      .filter(b => {
        if (!b.slot_id) return b.booking_status === 'in_progress';
        const slot = (slots || []).find(s => s.id === b.slot_id);
        if (!slot || !slot.start_date || !slot.end_date) return true;
        return new Date(slot.start_date) < requestedEnd && new Date(slot.end_date) > requestedStart;
      })
      .map(b => b.id);
  }

  if (overlappingBookingIds.length === 0 || !isModelReady(PackageBookingAddOn, 'find')) {
    return counts;
  }

  const bookingAddonQuery = PackageBookingAddOn.find({
    package_booking_id: { $in: overlappingBookingIds },
    add_on_id: { $in: addonIds },
    stock_released_at: null
  });
  if (session && typeof bookingAddonQuery.session === 'function') bookingAddonQuery.session(session);
  const usedRows = await bookingAddonQuery.lean();

  for (const row of usedRows || []) {
    counts.set(row.add_on_id, (counts.get(row.add_on_id) || 0) + (Number(row.quantity) || 1));
  }
  return counts;
}

function addonAppliesToVehicleType(addon, vehicleType) {
  const allowed = Array.isArray(addon.applicable_vehicle_types) ? addon.applicable_vehicle_types.filter(Boolean) : [];
  if (allowed.length === 0 || !vehicleType) return true;
  const target = String(vehicleType).trim().toLowerCase();
  return allowed.some(t => String(t).trim().toLowerCase() === target);
}

async function listCustomerAddOnsWithAvailability({
  branchId = null,
  fromDate = null,
  toDate = null,
  vehicleType = null
} = {}) {
  const addons = await PackageGearAddOn.find({ is_available: true })
    .sort({ sort_order: 1, created_at: 1 })
    .lean();

  const filteredAddons = (addons || []).filter(a => addonAppliesToVehicleType(a, vehicleType));
  if (!branchId || filteredAddons.length === 0 || !isModelReady(BranchAddOnStock, 'find')) {
    return filteredAddons.map(a => ({
      ...a,
      name: a.item_name,
      icon: a.icon_name || '⛺',
      price: a.daily_rental_rate,
      short_description: a.short_description || '',
      image_url: a.image_url || null,
      low_stock_threshold: Number(a.low_stock_threshold ?? 2),
      pricing_type: a.pricing_type || 'per_day',
      max_quantity_per_booking: a.max_quantity_per_booking || 5,
      is_active: a.is_available !== false
    }));
  }

  const addonIds = filteredAddons.map(a => a.id);
  const stockDocs = await BranchAddOnStock.find({
    branch_id: branchId,
    addon_id: { $in: addonIds }
  }).lean();
  const stockMap = new Map((stockDocs || []).map(s => [s.addon_id, Number(s.total_quantity) || 0]));

  const requestedStart = fromDate ? new Date(fromDate) : null;
  const requestedEnd = toDate ? new Date(toDate) : null;
  const validRange = requestedStart && requestedEnd && !isNaN(requestedStart.getTime()) && !isNaN(requestedEnd.getTime());

  const bookedMap = await getBranchOverlappingBookedQuantities({
    branchId,
    addonIds,
    requestedStart: validRange ? requestedStart : null,
    requestedEnd: validRange ? requestedEnd : null
  });

  return filteredAddons.map(a => {
    const totalQty = stockMap.has(a.id) ? stockMap.get(a.id) : 0;
    const bookedQty = bookedMap.get(a.id) || 0;
    const availableQty = Math.max(0, totalQty - bookedQty);
    const lowStockThreshold = Math.max(0, Number(a.low_stock_threshold ?? 2));
    return {
      ...a,
      name: a.item_name,
      icon: a.icon_name || '⛺',
      price: a.daily_rental_rate,
      short_description: a.short_description || '',
      image_url: a.image_url || null,
      low_stock_threshold: lowStockThreshold,
      is_low_stock: availableQty > 0 && availableQty <= lowStockThreshold,
      pricing_type: a.pricing_type || 'per_day',
      max_quantity_per_booking: a.max_quantity_per_booking || 5,
      is_active: a.is_available !== false,
      total_quantity: totalQty,
      booked_quantity: bookedQty,
      available_quantity: availableQty
    };
  });
}

async function validateAddOnsAndAcquireLocks({
  normalizedSelections = [],
  branchId,
  vehicleType = null,
  requestedStart = null,
  requestedEnd = null,
  enforceBranchStock = true,
  acquireLocks = false,
  session = null
}) {
  if (!Array.isArray(normalizedSelections) || normalizedSelections.length === 0) {
    return { dbAddons: [], acquiredLocks: [] };
  }
  if (!isModelReady(PackageGearAddOn, 'find')) {
    return { dbAddons: [], acquiredLocks: [] };
  }

  const addonIds = normalizedSelections.map(s => s.id);
  const addonQuery = PackageGearAddOn.find({ id: { $in: addonIds } });
  if (session && typeof addonQuery.session === 'function') addonQuery.session(session);
  const allFound = await addonQuery.lean();

  const dbAddons = [];
  for (const sel of normalizedSelections) {
    const doc = (allFound || []).find(a => a.id === sel.id);
    if (!doc || doc.is_available === false) {
      const err = new Error(
        doc
          ? `Add-on '${doc.item_name}' is currently inactive and cannot be booked.`
          : `Requested add-on '${sel.id}' does not exist.`
      );
      err.statusCode = 400;
      throw err;
    }

    if (!addonAppliesToVehicleType(doc, vehicleType)) {
      const err = new Error(`Add-on '${doc.item_name}' is not compatible with vehicle type '${vehicleType}'.`);
      err.statusCode = 400;
      throw err;
    }

    const maxPerBooking = Number(doc.max_quantity_per_booking) || 5;
    if (sel.quantity > maxPerBooking) {
      const err = new Error(
        `Requested quantity (${sel.quantity}) for '${doc.item_name}' exceeds maximum of ${maxPerBooking} per booking.`
      );
      err.statusCode = 400;
      throw err;
    }

    dbAddons.push(doc);
  }

  const acquiredLocks = [];
  if (!enforceBranchStock || !branchId || !isModelReady(BranchAddOnStock, 'findOne')) {
    return { dbAddons, acquiredLocks };
  }

  const now = new Date();
  const lockLeaseUntil = new Date(now.getTime() + 10000);

  if (acquireLocks && isModelReady(BranchAddOnStock, 'findOneAndUpdate')) {
    const sortedSelections = [...normalizedSelections].sort((a, b) => a.id.localeCompare(b.id));
    for (const sel of sortedSelections) {
      const lockFilter = {
        branch_id: branchId,
        addon_id: sel.id,
        total_quantity: { $gte: sel.quantity },
        $or: [
          { lock_expires_at: null },
          { lock_expires_at: { $lte: now } }
        ]
      };

      const lockedStock = await BranchAddOnStock.findOneAndUpdate(
        lockFilter,
        { $set: { lock_expires_at: lockLeaseUntil } },
        { session: session || undefined, new: true }
      );

      if (!lockedStock) {
        await releaseAddOnStockLocks(acquiredLocks, session);
        const existingStock = await BranchAddOnStock.findOne({ branch_id: branchId, addon_id: sel.id }).lean();
        const addonName = dbAddons.find(a => a.id === sel.id)?.item_name || sel.id;
        const avail = existingStock ? Number(existingStock.total_quantity) || 0 : 0;
        const err = new Error(
          avail < sel.quantity
            ? `Insufficient stock for '${addonName}' at this pick-up hub. Available: ${avail}, Requested: ${sel.quantity}.`
            : `'${addonName}' is currently being reserved by another customer. Please retry.`
        );
        err.statusCode = 409;
        throw err;
      }

      acquiredLocks.push(lockedStock);
    }
  }

  const bookedMap = await getBranchOverlappingBookedQuantities({
    branchId,
    addonIds,
    requestedStart,
    requestedEnd,
    session
  });

  for (const sel of normalizedSelections) {
    const stockDoc = acquiredLocks.find(l => l.addon_id === sel.id) ||
      await BranchAddOnStock.findOne({ branch_id: branchId, addon_id: sel.id }).lean();
    const totalQty = stockDoc ? (Number(stockDoc.total_quantity) || 0) : 0;
    const bookedQty = bookedMap.get(sel.id) || 0;
    const availableQty = Math.max(0, totalQty - bookedQty);

    if (sel.quantity > availableQty) {
      await releaseAddOnStockLocks(acquiredLocks, session);
      const addonName = dbAddons.find(a => a.id === sel.id)?.item_name || sel.id;
      const err = new Error(
        `Insufficient stock for '${addonName}' at this pick-up hub for your selected dates. Available: ${availableQty}, Requested: ${sel.quantity}.`
      );
      err.statusCode = 409;
      throw err;
    }
  }

  return { dbAddons, acquiredLocks };
}

async function releaseAddOnStockLocks(acquiredLocks = [], session = null) {
  if (!Array.isArray(acquiredLocks) || acquiredLocks.length === 0) return;
  if (!isModelReady(BranchAddOnStock, 'updateOne')) return;
  for (const lockDoc of acquiredLocks) {
    await BranchAddOnStock.updateOne(
      { branch_id: lockDoc.branch_id, addon_id: lockDoc.addon_id },
      { $set: { lock_expires_at: null } },
      { session: session || undefined }
    ).catch(() => {});
  }
}

async function releaseBookingAddOnStock(bookingId, session = null) {
  if (!bookingId || !isModelReady(PackageBookingAddOn, 'updateMany')) return;
  await PackageBookingAddOn.updateMany(
    { package_booking_id: bookingId, stock_released_at: null },
    { $set: { stock_released_at: new Date() } },
    { session: session || undefined }
  ).catch(() => {});
}

async function recordPricingAudit({
  entityType,
  entityId,
  branchId = null,
  action,
  user = null,
  fieldChanged,
  oldValue,
  newValue,
  reason = ''
}) {
  if (!isModelReady(PricingAuditLog, 'create')) return null;
  if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return null;
  return PricingAuditLog.create({
    entity_type: entityType,
    entity_id: entityId,
    branch_id: branchId,
    action,
    reason: typeof reason === 'string' ? reason.trim() : '',
    changed_by_id: user?.id || null,
    changed_by_email: user?.email || '',
    changed_by_role: user?.role || '',
    field_changed: fieldChanged,
    old_value: oldValue !== undefined ? oldValue : null,
    new_value: newValue !== undefined ? newValue : null,
    changed_at: new Date()
  }).catch(() => null);
}

module.exports = {
  isModelReady,
  DEFAULT_FALLBACK_PLANS,
  normalizeAddonSelections,
  resolveSelectedProtectionPlan,
  getBranchOverlappingBookedQuantities,
  listCustomerAddOnsWithAvailability,
  validateAddOnsAndAcquireLocks,
  releaseAddOnStockLocks,
  releaseBookingAddOnStock,
  recordPricingAudit
};
