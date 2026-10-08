const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleInspectionSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  vehicle_id: {
    type: String,
    ref: 'Vehicle',
    required: [true, 'Vehicle ID is required'],
    index: true
  },
  booking_id: {
    type: String,
    default: null,
    index: true
  },
  staff_user_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  inspection_type: {
    type: String,
    enum: [
      'pre_rental',
      'post_rental',
      'routine',
      'damage',
      'maintenance',
      'return'
    ],
    required: [true, 'Inspection type is required'],
    default: 'pre_rental',
    index: true
  },
  odometer_reading: {
    type: Number,
    required: [true, 'Odometer reading is required'],
    min: 0
  },
  fuel_level_percentage: {
    type: Number,
    required: [true, 'Fuel level percentage is required'],
    min: 0,
    max: 100
  },
  exterior_cleanliness_rating: {
    type: Number,
    min: 1,
    max: 5,
    default: 5
  },
  interior_cleanliness_rating: {
    type: Number,
    min: 1,
    max: 5,
    default: 5
  },
  has_scratches_or_damage: {
    type: Boolean,
    default: false
  },
  notes: {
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

module.exports = mongoose.model('VehicleInspection', vehicleInspectionSchema, 'vehicle_inspections');
