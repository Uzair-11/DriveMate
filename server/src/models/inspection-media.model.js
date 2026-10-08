const mongoose = require('mongoose');
const crypto = require('crypto');

const inspectionMediaSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  inspection_id: {
    type: String,
    ref: 'VehicleInspection',
    required: [true, 'Inspection ID is required'],
    index: true
  },
  media_url: {
    type: String,
    required: [true, 'Media URL is required'],
    trim: true
  },
  media_type: {
    type: String,
    enum: ['image', 'video'],
    default: 'image'
  },
  tag: {
    type: String,
    enum: [
      'front',
      'rear',
      'left_side',
      'right_side',
      'interior',
      'dashboard',
      'odometer',
      'fuel_gauge',
      'damage',
      'other'
    ],
    default: 'other'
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

module.exports = mongoose.model('InspectionMedia', inspectionMediaSchema, 'inspection_media');
