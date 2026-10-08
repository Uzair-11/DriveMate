const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleModelSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  category_id: {
    type: String,
    ref: 'VehicleCategory',
    required: [true, 'Category ID is required'],
    index: true
  },
  brand: {
    type: String,
    required: [true, 'Brand is required'],
    trim: true,
    maxlength: 100
  },
  model_name: {
    type: String,
    required: [true, 'Model name is required'],
    trim: true,
    maxlength: 150
  },
  model_year: {
    type: Number,
    required: [true, 'Model year is required'],
    min: 2000,
    max: 2030
  },
  transmission_type: {
    type: String,
    enum: ['manual', 'automatic', 'imt', 'dct', 'cvt'],
    default: 'manual',
    required: true
  },
  fuel_type: {
    type: String,
    enum: ['petrol', 'diesel', 'electric', 'hybrid', 'cng'],
    default: 'petrol',
    required: true
  },
  drivetrain: {
    type: String,
    trim: true,
    default: '2WD'
  },
  seating_capacity: {
    type: Number,
    required: [true, 'Seating capacity is required'],
    min: 1,
    max: 20,
    default: 5
  },
  luggage_capacity: {
    type: String,
    trim: true,
    default: '2 Large Bags'
  },
  engine_capacity_cc: {
    type: Number,
    default: null
  },
  base_daily_rate: {
    type: Number,
    required: [true, 'Base daily rental rate is required'],
    min: 0
  },
  security_deposit_amount: {
    type: Number,
    default: 0,
    min: 0
  },
  thumbnail_url: {
    type: String,
    trim: true,
    default: ''
  },
  daily_km_limit: {
    type: Number,
    default: 300,
    min: 0
  },
  excess_km_charge: {
    type: Number,
    default: 12,
    min: 0
  },
  late_return_fee_hourly: {
    type: Number,
    default: 250,
    min: 0
  },
  fuel_policy: {
    type: String,
    enum: ['same_to_same', 'full_to_full', 'free_fuel'],
    default: 'same_to_same'
  },
  speed_governor_limit_kmh: {
    type: Number,
    default: 80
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

module.exports = mongoose.model('VehicleModel', vehicleModelSchema, 'vehicle_models');
