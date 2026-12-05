const mongoose = require('mongoose');
const crypto = require('crypto');

const vehicleImageSchema = new mongoose.Schema({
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
  image_url: {
    type: String,
    required: [true, 'Image URL is required'],
    trim: true
  },
  display_order: {
    type: Number,
    default: 0
  },
  is_primary: {
    type: Boolean,
    default: false
  },
  alt_text: {
    type: String,
    trim: true,
    maxlength: 200,
    default: null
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

module.exports = mongoose.model('VehicleImage', vehicleImageSchema, 'vehicle_images');
