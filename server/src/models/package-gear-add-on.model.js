const mongoose = require('mongoose');
const crypto = require('crypto');

const packageGearAddOnSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  item_name: {
    type: String,
    required: [true, 'Item name is required'],
    unique: true,
    trim: true,
    maxlength: 150
  },
  category: {
    type: String,
    enum: ['camping', 'safety', 'navigation', 'comfort', 'outdoor', 'other'],
    default: 'outdoor',
    required: true,
    index: true
  },
  daily_rental_rate: {
    type: Number,
    required: [true, 'Daily rental rate is required'],
    min: 0
  },
  description: {
    type: String,
    trim: true,
    maxlength: 255,
    default: ''
  },
  icon_name: {
    type: String,
    trim: true,
    default: '⛺'
  },
  is_available: {
    type: Boolean,
    default: true,
    index: true
  },
  pricing_type: {
    type: String,
    enum: ['per_day', 'flat'],
    default: 'per_day',
    index: true
  },
  max_quantity_per_booking: {
    type: Number,
    default: 5,
    min: 1
  },
  applicable_vehicle_types: {
    type: [String],
    default: []
  },
  short_description: {
    type: String,
    trim: true,
    maxlength: 200,
    default: ''
  },
  image_url: {
    type: String,
    trim: true,
    default: null
  },
  low_stock_threshold: {
    type: Number,
    min: 0,
    default: 2
  },
  sort_order: {
    type: Number,
    default: 0,
    index: true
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

module.exports = mongoose.model('PackageGearAddOn', packageGearAddOnSchema, 'package_gear_add_ons');
