const mongoose = require('mongoose');
const crypto = require('crypto');

const bookingProtectionSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  booking_id: {
    type: String,
    ref: 'PackageBooking',
    required: [true, 'Booking ID is required'],
    unique: true,
    index: true
  },
  plan_id: {
    type: String,
    ref: 'ProtectionPlan',
    required: [true, 'Protection plan ID is required'],
    index: true
  },
  name_snapshot: {
    type: String,
    required: [true, 'Plan name snapshot is required'],
    trim: true
  },
  description_snapshot: {
    type: String,
    trim: true,
    default: ''
  },
  price_per_day_snapshot: {
    type: Number,
    required: [true, 'Price per day snapshot is required'],
    min: 0
  },
  days: {
    type: Number,
    required: [true, 'Rental days count is required'],
    min: 1
  },
  line_total: {
    type: Number,
    required: [true, 'Protection line total is required'],
    min: 0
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

module.exports = mongoose.model('BookingProtection', bookingProtectionSchema, 'booking_protections');
