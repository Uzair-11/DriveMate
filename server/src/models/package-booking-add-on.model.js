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
