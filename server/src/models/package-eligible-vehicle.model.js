const mongoose = require('mongoose');
const crypto = require('crypto');

const packageEligibleVehicleSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  package_id: {
    type: String,
    ref: 'Package',
    required: [true, 'Package ID is required'],
    index: true
  },
  vehicle_model_id: {
    type: String,
    ref: 'VehicleModel',
    required: [true, 'Vehicle Model ID is required'],
    index: true
  },
  is_recommended: {
    type: Boolean,
    default: false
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

// Ensure a vehicle model is mapped to a package only once
packageEligibleVehicleSchema.index({ package_id: 1, vehicle_model_id: 1 }, { unique: true });

module.exports = mongoose.model('PackageEligibleVehicle', packageEligibleVehicleSchema, 'package_eligible_vehicles');
