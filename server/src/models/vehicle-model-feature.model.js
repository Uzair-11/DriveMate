const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleModelFeatureSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  vehicle_model_id: {
    type: String,
    ref: 'VehicleModel',
    required: [true, 'Vehicle Model ID is required'],
    index: true
  },
  feature_id: {
    type: String,
    ref: 'VehicleFeature',
    required: [true, 'Feature ID is required'],
    index: true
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

// Compound unique index ensuring no duplicate feature assignment to same model
vehicleModelFeatureSchema.index({ vehicle_model_id: 1, feature_id: 1 }, { unique: true });

module.exports = mongoose.model('VehicleModelFeature', vehicleModelFeatureSchema, 'vehicle_model_features');
