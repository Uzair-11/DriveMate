const mongoose = require('mongoose');
const crypto = require('crypto');

const packageMediaSchema = new mongoose.Schema({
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
  display_order: {
    type: Number,
    default: 0
  },
  is_cover_image: {
    type: Boolean,
    default: false,
    index: true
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

module.exports = mongoose.model('PackageMedia', packageMediaSchema, 'package_media');
