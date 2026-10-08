const mongoose = require('mongoose');
const crypto = require('crypto');

const packageSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  title: {
    type: String,
    required: [true, 'Package title is required'],
    trim: true,
    maxlength: 200
  },
  slug: {
    type: String,
    required: [true, 'Package slug is required'],
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 200,
    index: true
  },
  destination_region: {
    type: String,
    required: [true, 'Destination region is required'],
    trim: true,
    maxlength: 150,
    index: true
  },
  duration_days: {
    type: Number,
    required: [true, 'Duration days is required'],
    min: 1
  },
  duration_nights: {
    type: Number,
    required: [true, 'Duration nights is required'],
    min: 0
  },
  difficulty_level: {
    type: String,
    enum: ['easy', 'moderate', 'challenging'],
    default: 'moderate',
    required: true,
    index: true
  },
  overview: {
    type: String,
    trim: true,
    default: ''
  },
  inclusions: {
    type: [String],
    default: []
  },
  exclusions: {
    type: [String],
    default: []
  },
  base_price_per_person: {
    type: Number,
    required: [true, 'Base price per person is required'],
    min: 0
  },
  min_travelers: {
    type: Number,
    default: 1,
    min: 1
  },
  max_travelers: {
    type: Number,
    default: 10,
    min: 1
  },
  is_featured: {
    type: Boolean,
    default: false,
    index: true
  },
  is_active: {
    type: Boolean,
    default: true,
    index: true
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

module.exports = mongoose.model('Package', packageSchema, 'packages');
