const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleMaintenanceRecordSchema = new mongoose.Schema({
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
  assigned_mechanic_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  service_type: {
    type: String,
    enum: [
      'routine_service',
      'oil_change',
      'brake_service',
      'tyre_change',
      'battery',
      'engine_repair',
      'transmission',
      'electrical',
      'body_repair',
      'insurance_repair',
      'other'
    ],
    required: [true, 'Service type is required'],
    index: true
  },
  status: {
    type: String,
    enum: [
      'scheduled',
      'in_progress',
      'completed',
      'cancelled'
    ],
    default: 'scheduled',
    index: true
  },
  odometer_at_service: {
    type: Number,
    required: [true, 'Odometer reading at service is required'],
    min: 0
  },
  service_cost: {
    type: Number,
    min: 0,
    default: 0
  },
  work_description: {
    type: String,
    trim: true,
    default: ''
  },
  started_at: {
    type: Date,
    default: null
  },
  completed_at: {
    type: Date,
    default: null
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

module.exports = mongoose.model('VehicleMaintenanceRecord', vehicleMaintenanceRecordSchema, 'vehicle_maintenance_records');
