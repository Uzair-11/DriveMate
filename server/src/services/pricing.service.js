const mongoose = require('mongoose');
const { BillingSetting } = require('../models');

const LEGACY_ADDON_MAP = {
  addon_helmet: { add_on_id: 'addon-helmet', item_name: 'Riding Helmet & Armor', unit_price: 200 },
  addon_action_cam: { add_on_id: 'addon-action-cam', item_name: 'GoPro 4K Action Camera', unit_price: 450 },
  addon_child_seat: { add_on_id: 'addon-child-seat', item_name: 'Child Safety Booster Seat', unit_price: 300 },
  addon_roof_tent: { add_on_id: 'addon-roof-tent', item_name: 'Roof-Top Expedition Tent', unit_price: 700 }
};

const ZERO_DEP_DAILY_RATE = 499;
const GST_RATE = 0.18;

const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET = '+05:30';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_ONLY_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

const istPartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function getIstNowParts(nowInput = new Date()) {
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
  const parts = {};
  for (const p of istPartsFormatter.formatToParts(now)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    timeStr: `${hour}:${parts.minute}`
  };
}

function normalizeIstDateString(dateInput) {
  if (!dateInput) return null;
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    const match = DATE_ONLY_REGEX.exec(trimmed);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const utcCheck = new Date(Date.UTC(year, month - 1, day));
      if (
        utcCheck.getUTCFullYear() !== year ||
        utcCheck.getUTCMonth() !== month - 1 ||
        utcCheck.getUTCDate() !== day
      ) {
        return null;
      }
      return trimmed;
    }
  }

  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(parsed.getTime())) return null;
  return getIstNowParts(parsed).dateStr;
}

function parseIstDate(dateStr) {
  return new Date(`${dateStr}T00:00:00${IST_OFFSET}`);
}

function parseIstDateTime(dateInput, timeInput = '10:00') {
  const dateStr = normalizeIstDateString(dateInput);
  const timeMatch = TIME_ONLY_REGEX.exec(String(timeInput || '').trim());
  if (!dateStr || !timeMatch) return new Date(NaN);
  const hhmmss = `${timeMatch[1]}:${timeMatch[2]}:${timeMatch[3] || '00'}`;
  return new Date(`${dateStr}T${hhmmss}${IST_OFFSET}`);
}

function addDaysToIstDate(dateStr, days) {
  const baseMs = parseIstDate(dateStr).getTime();
  return normalizeIstDateString(new Date(baseMs + days * MS_PER_DAY));
}

function isBillingModelReady() {
  return Boolean(
    BillingSetting &&
    typeof BillingSetting.findOne === 'function' &&
    (mongoose.connection.readyState === 1 || BillingSetting.findOne._isMockFunction || BillingSetting.findOne.mock)
  );
}

async function getBillingGraceMinutes() {
  try {
    if (!isBillingModelReady()) return 60;
    const setting = await BillingSetting.findOne({ id: 'global' }).lean();
    if (!setting || setting.grace_minutes === undefined || setting.grace_minutes === null) return 60;
    const val = Number(setting.grace_minutes);
    if (!Number.isFinite(val) || val < 0) return 60;
    return Math.min(360, Math.round(val));
  } catch {
    return 60;
  }
}

function formatDurationPart(minutes) {
  const clean = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(clean / 60);
  const mins = clean % 60;
  const parts = [];
  if (hrs > 0) parts.push(`${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`);
  if (mins > 0) parts.push(`${mins} ${mins === 1 ? 'min' : 'mins'}`);
  return parts.join(' ') || '0 mins';
}

function calculateRentalDurationDays(pickupDate, dropoffDate, pickupTime = '10:00', dropoffTime = '18:00', graceMinutes = 60) {
  const requestedStart = parseIstDateTime(pickupDate, pickupTime);
  const requestedEnd = parseIstDateTime(dropoffDate, dropoffTime);
  const grace = Math.max(0, Number.isFinite(Number(graceMinutes)) ? Number(graceMinutes) : 60);

  if (isNaN(requestedStart.getTime()) || isNaN(requestedEnd.getTime())) {
    const err = new Error('Invalid pickup or return date/time.');
    err.statusCode = 400;
    throw err;
  }

  const diffMs = requestedEnd.getTime() - requestedStart.getTime();
  if (diffMs <= 0) {
    const err = new Error('Return date and time must be strictly after the pick-up date and time.');
    err.statusCode = 400;
    throw err;
  }

  const diffMinutes = Math.round(diffMs / 60000);
  const actualHours = Math.round((diffMs / 3600000) * 100) / 100;
  const rawWholeDays = Math.floor(diffMinutes / 1440);
  const overrunMinutes = diffMinutes % 1440;

  let rentalDays = 1;
  let billingReason = '';

  if (rawWholeDays < 1) {
    rentalDays = 1;
    billingReason = `${formatDurationPart(diffMinutes)} -> billed as 1 day (minimum 1-day rental)`;
  } else if (overrunMinutes === 0) {
    rentalDays = Math.min(90, Math.max(1, rawWholeDays));
    billingReason = `${rawWholeDays} ${rawWholeDays === 1 ? 'day' : 'days'} -> billed as ${rentalDays} ${rentalDays === 1 ? 'day' : 'days'}`;
  } else if (overrunMinutes <= grace) {
    rentalDays = Math.min(90, Math.max(1, rawWholeDays));
    billingReason = `${rawWholeDays} ${rawWholeDays === 1 ? 'day' : 'days'} ${formatDurationPart(overrunMinutes)} -> billed as ${rentalDays} ${rentalDays === 1 ? 'day' : 'days'} (within ${grace}-min grace period)`;
  } else {
    rentalDays = Math.min(90, Math.max(1, rawWholeDays + 1));
    billingReason = `${rawWholeDays} ${rawWholeDays === 1 ? 'day' : 'days'} ${formatDurationPart(overrunMinutes)} -> billed as ${rentalDays} ${rentalDays === 1 ? 'day' : 'days'} (+1 day after ${grace}-min grace)`;
  }

  return {
    requestedStart,
    requestedEnd,
    rentalDays,
    billable_days: rentalDays,
    actual_hours: actualHours,
    grace_minutes: grace,
    billing_reason: billingReason
  };
}

function validateBookingSchedule({
  pickupDate,
  dropoffDate,
  pickupTime = '10:00',
  dropoffTime = '18:00',
  now = new Date()
}) {
  const pDateStr = normalizeIstDateString(pickupDate);
  const dDateStr = normalizeIstDateString(dropoffDate);
  if (!pDateStr || !dDateStr) {
    return { valid: false, message: 'Invalid pick-up or return date.' };
  }

  const istNow = getIstNowParts(now);
  const todayStr = istNow.dateStr;
  const maxPickupStr = addDaysToIstDate(todayStr, 30);
  const maxDropoffStr = addDaysToIstDate(pDateStr, 90);

  if (pDateStr < todayStr) {
    return { valid: false, message: 'Pick-up date cannot be in the past.' };
  }
  if (pDateStr > maxPickupStr) {
    return { valid: false, message: 'Bookings are permitted only up to 30 days in advance.' };
  }
  if (dDateStr <= pDateStr) {
    return { valid: false, message: 'Return date must be strictly after the pick-up date.' };
  }
  if (dDateStr > maxDropoffStr) {
    return { valid: false, message: 'Maximum rental duration cannot exceed 3 months (90 days).' };
  }

  const pTimeStr = String(pickupTime || '').trim().slice(0, 5);
  const dTimeStr = String(dropoffTime || '').trim().slice(0, 5);
  if (!TIME_ONLY_REGEX.test(String(pickupTime || '').trim()) || pTimeStr < '08:00' || pTimeStr > '23:00') {
    return { valid: false, message: 'Pick-up time must be within shop operating hours: 08:00 AM to 11:00 PM.' };
  }
  if (!TIME_ONLY_REGEX.test(String(dropoffTime || '').trim()) || dTimeStr < '08:00' || dTimeStr > '23:00') {
    return { valid: false, message: 'Return time must be within shop operating hours: 08:00 AM to 11:00 PM.' };
  }

  if (pDateStr === todayStr && pTimeStr <= istNow.timeStr) {
    return {
      valid: false,
      message: `Pick-up time (${pTimeStr}) cannot be in the past for today's reservation (IST). Current time is ${istNow.timeStr} IST. Please choose an upcoming slot.`
    };
  }

  return { valid: true };
}

function computeAddonLineTotal({ rate = 0, quantity = 1, rentalDays = 1, pricingType = 'per_day' }) {
  const cleanRate = Math.max(0, Number(rate) || 0);
  const cleanQty = Math.max(1, parseInt(quantity, 10) || 1);
  const cleanDays = Math.max(1, parseInt(rentalDays, 10) || 1);
  const type = pricingType === 'flat' ? 'flat' : 'per_day';
  const lineTotal = type === 'flat' ? cleanRate * cleanQty : cleanRate * cleanQty * cleanDays;
  return {
    unit_price_snapshot: cleanRate,
    pricing_type: type,
    quantity: cleanQty,
    days: cleanDays,
    line_total: lineTotal
  };
}

function computeRentalPricing({
  model,
  selectedAddons = [],
  dbAddons = [],
  legacyAddons = {},
  selectedPlan = null,
  protectionTier = 'basic',
  depositOption = 'standard',
  rentalDays = 1,
  deliveryFee = 0,
  actualHours = null,
  graceMinutes = 60,
  billingReason = ''
}) {
  const cleanDays = Math.max(1, parseInt(rentalDays, 10) || 1);
  const dailyRate = model ? (model.base_daily_rate || 2899) : 2899;
  const modelDeposit = model && model.security_deposit_amount !== undefined ? model.security_deposit_amount : 5000;
  const baseRentalTotal = dailyRate * cleanDays;

  let addonsTotal = 0;
  const resolvedAddOns = [];

  if (Array.isArray(selectedAddons) && selectedAddons.length > 0) {
    for (const sa of selectedAddons) {
      const targetId = sa.addon_id || sa.add_on_id || sa.id;
      const dbA = dbAddons.find(a => a.id === targetId);
      if (dbA) {
        const line = computeAddonLineTotal({
          rate: dbA.daily_rental_rate !== undefined ? dbA.daily_rental_rate : dbA.price,
          quantity: sa.quantity,
          rentalDays: cleanDays,
          pricingType: dbA.pricing_type || 'per_day'
        });
        addonsTotal += line.line_total;
        resolvedAddOns.push({
          add_on_id: dbA.id,
          addon_id: dbA.id,
          item_name: dbA.item_name || dbA.name,
          name_snapshot: dbA.item_name || dbA.name,
          icon_name: dbA.icon_name || dbA.icon || '⛺',
          quantity: line.quantity,
          unit_price: line.unit_price_snapshot,
          unit_price_snapshot: line.unit_price_snapshot,
          pricing_type: line.pricing_type,
          days: line.days,
          line_total: line.line_total
        });
      }
    }
  } else {
    for (const [flag, info] of Object.entries(LEGACY_ADDON_MAP)) {
      if (legacyAddons[flag]) {
        const lineTotal = info.unit_price * cleanDays;
        addonsTotal += lineTotal;
        resolvedAddOns.push({
          add_on_id: info.add_on_id,
          addon_id: info.add_on_id,
          item_name: info.item_name,
          name_snapshot: info.item_name,
          quantity: 1,
          unit_price: info.unit_price,
          unit_price_snapshot: info.unit_price,
          pricing_type: 'per_day',
          days: cleanDays,
          line_total: lineTotal
        });
      }
    }
  }

  let resolvedProtection = null;
  let protectionTotal = 0;
  if (selectedPlan) {
    const planRate = Math.max(0, Number(selectedPlan.price_per_day) || 0);
    protectionTotal = planRate * cleanDays;
    resolvedProtection = {
      plan_id: selectedPlan.id,
      name_snapshot: selectedPlan.name,
      description_snapshot: selectedPlan.description || '',
      price_per_day_snapshot: planRate,
      days: cleanDays,
      line_total: protectionTotal
    };
  } else {
    const fallbackRate = protectionTier === 'zero_dep' ? ZERO_DEP_DAILY_RATE : 0;
    protectionTotal = fallbackRate * cleanDays;
    resolvedProtection = {
      plan_id: protectionTier === 'zero_dep' ? 'plan-zero-dep' : 'plan-standard',
      name_snapshot: protectionTier === 'zero_dep' ? 'Zero-Dep Adventure' : 'Standard Cover',
      description_snapshot: protectionTier === 'zero_dep'
        ? 'Zero deductible for minor body and glass scratches.'
        : 'Third-party liability and standard comprehensive protection.',
      price_per_day_snapshot: fallbackRate,
      days: cleanDays,
      line_total: protectionTotal
    };
  }

  const cleanDeliveryFee = Math.max(0, Number(deliveryFee) || 0);
  const taxableAmount = baseRentalTotal + addonsTotal + protectionTotal + cleanDeliveryFee;
  const gstAmount = Math.round(taxableAmount * GST_RATE);
  const securityDeposit = depositOption === 'zero' ? 0 : modelDeposit;
  const grandTotal = taxableAmount + gstAmount + securityDeposit;

  const lineItems = [
    {
      key: 'base_rental',
      label: `Base Vehicle Rental (${cleanDays} ${cleanDays === 1 ? 'Day' : 'Days'} × ₹${dailyRate.toLocaleString('en-IN')})`,
      amount: baseRentalTotal,
      taxable: true
    }
  ];
  if (resolvedProtection) {
    lineItems.push({
      key: 'protection_plan',
      label: resolvedProtection.price_per_day_snapshot > 0
        ? `${resolvedProtection.name_snapshot} (${cleanDays} ${cleanDays === 1 ? 'Day' : 'Days'} × ₹${resolvedProtection.price_per_day_snapshot.toLocaleString('en-IN')})`
        : `${resolvedProtection.name_snapshot} (Included)`,
      amount: protectionTotal,
      taxable: true
    });
  }
  for (const addon of resolvedAddOns) {
    const qtyLabel = addon.quantity > 1 ? `${addon.quantity} × ` : '';
    const unitLabel = addon.pricing_type === 'flat' ? 'flat fee' : `${cleanDays} ${cleanDays === 1 ? 'Day' : 'Days'}`;
    lineItems.push({
      key: `addon:${addon.addon_id}`,
      label: `${addon.name_snapshot} (${qtyLabel}${unitLabel})`,
      amount: addon.line_total,
      taxable: true
    });
  }
  if (cleanDeliveryFee > 0) {
    lineItems.push({
      key: 'delivery_fee',
      label: 'Doorstep Delivery Fee',
      amount: cleanDeliveryFee,
      taxable: true
    });
  }
  lineItems.push({
    key: 'gst',
    label: 'GST (18% Statutory Tax)',
    amount: gstAmount,
    taxable: false
  });
  if (securityDeposit > 0) {
    lineItems.push({
      key: 'security_deposit',
      label: 'Refundable Security Deposit',
      amount: securityDeposit,
      refundable: true,
      taxable: false
    });
  }

  return {
    rental_days: cleanDays,
    billable_days: cleanDays,
    actual_hours: actualHours,
    grace_minutes: graceMinutes,
    billing_reason: billingReason,
    daily_rate: dailyRate,
    base_rental_total: baseRentalTotal,
    addons_total: addonsTotal,
    protection_total: protectionTotal,
    delivery_fee: cleanDeliveryFee,
    resolved_protection: resolvedProtection,
    taxable_amount: taxableAmount,
    gst_amount: gstAmount,
    security_deposit: securityDeposit,
    grand_total: grandTotal,
    resolved_addons: resolvedAddOns,
    line_items: lineItems
  };
}

function computePackagePricing({
  pkg,
  originBranch = null,
  numberOfTravelers = 1,
  gearAddOns = [],
  dbGearItems = [],
  depositOption = 'standard'
}) {
  const travelers = Math.max(1, parseInt(numberOfTravelers, 10) || 1);
  const basePrice = originBranch && originBranch.custom_base_price != null
    ? Number(originBranch.custom_base_price)
    : Number(pkg.base_price_per_person);
  const packageTotal = basePrice * travelers;

  let gearTotal = 0;
  const resolvedAddOns = [];

  if (Array.isArray(gearAddOns) && gearAddOns.length > 0) {
    const pkgDays = Math.max(1, parseInt(pkg.duration_days, 10) || 1);
    for (const item of gearAddOns) {
      const targetId = item.add_on_id || item.id;
      const gearDoc = dbGearItems.find(g => g.id === targetId);
      if (gearDoc) {
        const line = computeAddonLineTotal({
          rate: gearDoc.daily_rental_rate !== undefined ? gearDoc.daily_rental_rate : gearDoc.price,
          quantity: item.quantity,
          rentalDays: pkgDays,
          pricingType: gearDoc.pricing_type || 'per_day'
        });
        gearTotal += line.line_total;
        resolvedAddOns.push({
          add_on_id: gearDoc.id,
          name_snapshot: gearDoc.item_name || gearDoc.name || 'Expedition Gear',
          quantity: line.quantity,
          unit_price: line.unit_price_snapshot,
          unit_price_snapshot: line.unit_price_snapshot,
          pricing_type: line.pricing_type,
          days: line.days,
          line_total: line.line_total
        });
      }
    }
  }

  const defaultDeposit = pkg.security_deposit_amount !== undefined ? Number(pkg.security_deposit_amount) : 5000;
  const depositAmount = depositOption === 'zero' ? 0 : defaultDeposit;
  const taxableAmount = packageTotal + gearTotal;
  const gstAmount = Math.round(taxableAmount * GST_RATE);
  const grandTotal = taxableAmount + gstAmount + depositAmount;

  return {
    travelers,
    base_price: basePrice,
    package_total: packageTotal,
    gear_total: gearTotal,
    resolved_addons: resolvedAddOns,
    security_deposit: depositAmount,
    taxable_amount: taxableAmount,
    gst_amount: gstAmount,
    grand_total: grandTotal
  };
}

module.exports = {
  IST_TIMEZONE,
  ZERO_DEP_DAILY_RATE,
  GST_RATE,
  getIstNowParts,
  getBillingGraceMinutes,
  normalizeIstDateString,
  calculateRentalDurationDays,
  validateBookingSchedule,
  computeAddonLineTotal,
  computeRentalPricing,
  computePackagePricing
};
