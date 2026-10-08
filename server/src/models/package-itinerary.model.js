const mongoose = require('mongoose');
const crypto = require('crypto');

const packageItinerarySchema = new mongoose.Schema({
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
  day_number: {
    type: Number,
    required: [true, 'Day number is required'],
    min: 1
  },
  day_title: {
    type: String,
    required: [true, 'Day title is required'],
    trim: true,
    maxlength: 200
  },
  day_description: {
    type: String,
    trim: true,
    default: ''
  },
  start_point: {
    type: String,
    trim: true,
    default: ''
  },
  end_point: {
    type: String,
    trim: true,
    default: ''
  },
  driving_distance_km: {
    type: Number,
    default: 0,
    min: 0
  },
  stay_type: {
    type: String,
    enum: ['hotel', 'resort', 'camping', 'homestay', 'none'],
    default: 'hotel'
  },
  meals_included: {
    type: [String],
    default: []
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

// Ensure unique day_number per package
packageItinerarySchema.index({ package_id: 1, day_number: 1 }, { unique: true });

module.exports = mongoose.model('PackageItinerary', packageItinerarySchema, 'package_itineraries');
