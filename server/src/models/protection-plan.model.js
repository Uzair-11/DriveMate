const mongoose = require('mongoose');
const crypto = require('crypto');

const protectionPlanSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  code: {
    type: String,
    trim: true,
    lowercase: true,
    sparse: true,
    index: true
  },
  name: {
    type: String,
    required: [true, 'Protection plan name is required'],
    unique: true,
    trim: true,
    maxlength: 150
  },
  description: {
    type: String,
    trim: true,
    maxlength: 400,
    default: ''
  },
  price_per_day: {
    type: Number,
    required: [true, 'Price per day is required'],
    min: 0,
    default: 0
  },
  is_default: {
    type: Boolean,
    default: false
  },
  is_popular: {
    type: Boolean,
    default: false
  },
  is_active: {
    type: Boolean,
    default: true,
    index: true
  },
  short_description: {
    type: String,
    trim: true,
    maxlength: 240,
    default: ''
  },
  coverage_bullets: {
    type: [String],
    default: []
  },
  sort_order: {
    type: Number,
    default: 0,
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

protectionPlanSchema.index(
  { is_default: 1 },
  {
    unique: true,
    partialFilterExpression: { is_default: true, is_active: true }
  }
);

module.exports = mongoose.model('ProtectionPlan', protectionPlanSchema, 'protection_plans');
