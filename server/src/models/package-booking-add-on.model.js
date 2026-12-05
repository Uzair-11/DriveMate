const mongoose = require('mongoose');
const crypto = require('crypto');

const packageBookingAddOnSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  package_booking_id: {
    type: String,
    ref: 'PackageBooking',
    required: [true, 'Package Booking ID is required'],
    index: true
  },
  add_on_id: {
    type: String,
    ref: 'PackageGearAddOn',
    required: [true, 'Add-on ID is required'],
    index: true
  },
  quantity: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: 1,
    default: 1
  },
  unit_price: {
    type: Number,
    required: [true, 'Unit price is required'],
    min: 0
  },
  name_snapshot: {
    type: String,
    trim: true,
    default: ''
  },
  unit_price_snapshot: {
    type: Number,
    min: 0,
    default: null
  },
  pricing_type: {
    type: String,
    enum: ['per_day', 'flat'],
    default: 'per_day'
  },
  days: {
    type: Number,
    min: 1,
    default: 1
  },
  line_total: {
    type: Number,
    min: 0,
    default: 0
  },
  branch_id: {
    type: String,
    ref: 'Branch',
    default: null,
    index: true
  },
  stock_released_at: {
    type: Date,
    default: null
  },
  created_at: {
    type: Date,
    default: Date.now
  }
}, {
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

module.exports = mongoose.model('PackageBookingAddOn', packageBookingAddOnSchema, 'package_booking_add_ons');
