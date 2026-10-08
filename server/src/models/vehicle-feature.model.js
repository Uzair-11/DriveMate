const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleFeatureSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  feature_name: {
    type: String,
    required: [true, 'Feature name is required'],
    unique: true,
    trim: true,
    maxlength: 150
  },
  category: {
    type: String,
    trim: true,
    default: 'General'
  },
  icon_name: {
    type: String,
    trim: true,
    default: 'check'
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

module.exports = mongoose.model('VehicleFeature', vehicleFeatureSchema, 'vehicle_features');
