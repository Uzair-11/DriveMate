const mongoose = require('mongoose');
const crypto = require('crypto');

const packageBookingSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  booking_reference_code: {
    type: String,
    required: [true, 'Booking reference code is required'],
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },
  package_id: {
    type: String,
    ref: 'Package',
    required: [true, 'Package ID is required'],
    index: true
  },
  slot_id: {
    type: String,
    ref: 'PackageDepartureSlot',
    required: [true, 'Slot ID is required'],
    index: true
  },
  user_id: {
    type: String,
    ref: 'User',
    required: [true, 'User ID is required'],
    index: true
  },
  origin_branch_id: {
    type: String,
    ref: 'Branch',
    required: [true, 'Origin Branch ID is required'],
    immutable: true,
    index: true
  },
  drop_branch_id: {
    type: String,
    ref: 'Branch',
    immutable: true,
    default: null,
    index: true
  },
  delivery_city: {
    type: String,
    trim: true,
    default: null
  },
  delivery_pincode: {
    type: String,
    trim: true,
    default: ''
  },
  delivery_address: {
    type: String,
    trim: true,
    default: ''
  },
  legacy_hub_status: {
    type: String,
    enum: ['verified', 'backfilled', 'legacy'],
    default: 'verified',
    index: true
  },
  assigned_vehicle_id: {
    type: String,
    ref: 'Vehicle',
    default: null,
    index: true
  },
  number_of_travelers: {
    type: Number,
    required: [true, 'Number of travelers is required'],
    min: 1,
    default: 1
  },
  total_package_amount: {
    type: Number,
    required: [true, 'Total package amount is required'],
    min: 0
  },
  security_deposit_amount: {
    type: Number,
    default: 0,
    min: 0
  },
  payment_status: {
    type: String,
    enum: [
      'pending',
      'partially_paid',
      'paid',
      'failed',
      'refunded',
      'partially_refunded'
    ],
    default: 'pending',
    index: true
  },
  booking_status: {
    type: String,
    enum: [
      'pending',
      'confirmed',
      'in_progress',
      'completed',
      'cancelled',
      'no_show',
      'pending_reconciliation'
    ],
    default: 'pending',
    index: true
  },
  payment_id: {
    type: String,
    trim: true,
    default: null,
    set: (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  },
  razorpay_order_id: {
    type: String,
    trim: true,
    default: null
  },
  razorpay_signature: {
    type: String,
    trim: true,
    default: null
  },
  hold_expires_at: {
    type: Date,
    default: null,
    index: true
  },
  special_requests: {
    type: String,
    trim: true,
    default: ''
  },
  co_driver_name: {
    type: String,
    trim: true,
    default: ''
  },
  co_driver_phone: {
    type: String,
    trim: true,
    default: ''
  },
  delivery_fee: {
    type: Number,
    min: 0,
    default: 0
  },
  actual_hours: {
    type: Number,
    default: null
  },
  billable_days: {
    type: Number,
    default: null
  },
  grace_minutes: {
    type: Number,
    default: null
  },
  billing_reason: {
    type: String,
    trim: true,
    default: ''
  },
  // --- 1. Pre-Trip Dispatch Lifecycle ---
  dispatch_at: {
    type: Date,
    default: null
  },
  dispatch_odometer: {
    type: Number,
    default: null
  },
  dispatch_fuel_percentage: {
    type: Number,
    default: null
  },
  dispatch_remarks: {
    type: String,
    trim: true,
    default: ''
  },
  // --- 2. Post-Trip Return & Check-In Lifecycle ---
  returned_at: {
    type: Date,
    default: null
  },
  return_odometer: {
    type: Number,
    default: null
  },
  return_fuel_percentage: {
    type: Number,
    default: null
  },
  return_remarks: {
    type: String,
    trim: true,
    default: ''
  },
  excess_km_travelled: {
    type: Number,
    default: 0
  },
  excess_km_charge_amount: {
    type: Number,
    default: 0
  },
  late_return_hours: {
    type: Number,
    default: 0
  },
  late_return_fee_amount: {
    type: Number,
    default: 0
  },
  damage_deduction_amount: {
    type: Number,
    default: 0
  },
  damage_deduction_notes: {
    type: String,
    trim: true,
    default: ''
  },
  // --- 3. Security Deposit Settlement & Refunds ---
  refund_amount: {
    type: Number,
    default: 0
  },
  refund_status: {
    type: String,
    enum: ['none', 'pending', 'processed', 'rejected'],
    default: 'none',
    index: true
  },
  refund_notes: {
    type: String,
    trim: true,
    default: ''
  },
  refund_processed_at: {
    type: Date,
    default: null
  },
  deposit_settlement_status: {
    type: String,
    enum: ['held', 'refunded_full', 'partially_refunded', 'forfeited'],
    default: 'held',
    index: true
  },
  operator_notes: {
    type: String,
    trim: true,
    default: ''
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

packageBookingSchema.index(
  { payment_id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      payment_id: { $type: 'string', $gt: '' }
    }
  }
);

packageBookingSchema.pre(['findOneAndUpdate', 'updateOne', 'updateMany'], function enforceImmutablePickupHub(next) {
  const update = this.getUpdate() || {};
  const setObj = update.$set || {};
  const hasOriginBranchUpdate =
    Object.prototype.hasOwnProperty.call(update, 'origin_branch_id') ||
    Object.prototype.hasOwnProperty.call(setObj, 'origin_branch_id');

  if (hasOriginBranchUpdate) {
    const err = new Error('Pick-up hub (origin_branch_id) is immutable once a booking is created.');
    err.statusCode = 400;
    return next(err);
  }
  return next();
});

module.exports = mongoose.model('PackageBooking', packageBookingSchema, 'package_bookings');
