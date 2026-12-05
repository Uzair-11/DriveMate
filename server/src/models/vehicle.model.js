const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  model_id: {
    type: String,
    ref: 'VehicleModel',
    required: [true, 'Vehicle Model ID is required'],
    index: true
  },
  branch_id: {
    type: String,
    ref: 'Branch',
    required: [true, 'Assigned Indian Hub / Base Yard (branch_id) is required'],
    index: true
  },
  license_plate_number: {
    type: String,
    required: [true, 'License plate number is required'],
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },
  vin_number: {
    type: String,
    required: [true, 'VIN number is required'],
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },
  color: {
    type: String,
    trim: true,
    default: 'White'
  },
  current_odometer_reading: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  fuel_level_percentage: {
    type: Number,
    required: true,
    default: 100,
    min: 0,
    max: 100
  },
  operational_status: {
    type: String,
    enum: [
      'available',
      'reserved',
      'rented',
      'maintenance',
      'inspection',
      'inactive',
      'retired'
    ],
    default: 'available',
    index: true
  },
  booking_lock_expires_at: {
    type: Date,
    default: null
  },
  current_yard_location: {
    type: String,
    trim: true,
    default: 'Main Hub'
  },
  // --- 1. Regulatory & Compliance Documents (India-Specific) ---
  insurance_policy_number: {
    type: String,
    trim: true,
    default: ''
  },
  insurance_expiry_date: {
    type: Date,
    default: null
  },
  insurance_doc_url: {
    type: String,
    trim: true,
    default: ''
  },
  permit_type: {
    type: String,
    enum: [
      'AITP (All-India Tourist Permit)',
      'State Tourist Permit',
      'National Goods/Cab Permit',
      'Local Commercial Permit',
      'Pending Verification'
    ],
    default: 'AITP (All-India Tourist Permit)'
  },
  permit_number: {
    type: String,
    trim: true,
    default: ''
  },
  permit_expiry_date: {
    type: Date,
    default: null
  },
  permit_doc_url: {
    type: String,
    trim: true,
    default: ''
  },
  fitness_cert_expiry_date: {
    type: Date,
    default: null
  },
  fitness_doc_url: {
    type: String,
    trim: true,
    default: ''
  },
  pollution_cert_expiry_date: {
    type: Date,
    default: null
  },
  puc_doc_url: {
    type: String,
    trim: true,
    default: ''
  },
  rc_doc_url: {
    type: String,
    trim: true,
    default: ''
  },

  // --- 2. Telematics & Hardware Tracking ---
  gps_device_imei: {
    type: String,
    trim: true,
    default: ''
  },
  gps_vendor: {
    type: String,
    trim: true,
    default: 'Airtel IoT'
  },
  fastag_tag_id: {
    type: String,
    trim: true,
    default: ''
  },
  fastag_bank: {
    type: String,
    trim: true,
    default: 'ICICI Bank FASTag'
  },
  speed_governor_limit_kmh: {
    type: Number,
    default: 80,
    min: 40,
    max: 180
  },

  // --- 3. Rental Pricing & Usage Constraints ---
  daily_km_limit: {
    type: Number,
    default: 300, // 0 indicates Unlimited
    min: 0
  },
  excess_km_charge: {
    type: Number,
    default: 12, // in ₹/km
    min: 0
  },
  late_return_fee_hourly: {
    type: Number,
    default: 250, // in ₹/hour
    min: 0
  },
  fuel_policy: {
    type: String,
    enum: ['same_to_same', 'full_to_full', 'free_fuel'],
    default: 'same_to_same'
  },

  // --- 4. Maintenance & Condition Logs ---
  next_service_odometer_km: {
    type: Number,
    default: null
  },
  next_service_due_date: {
    type: Date,
    default: null
  },
  existing_damage_log: {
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

module.exports = mongoose.model('Vehicle', vehicleSchema, 'vehicles');
