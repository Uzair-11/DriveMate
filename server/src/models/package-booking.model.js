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
      'no_show'
    ],
    default: 'pending',
    index: true
  },
  payment_id: {
    type: String,
    trim: true,
    default: null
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

module.exports = mongoose.model('PackageBooking', packageBookingSchema, 'package_bookings');
