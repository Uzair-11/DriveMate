const mongoose = require('mongoose');
const crypto = require('crypto');

const branchSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  branch_name: {
    type: String,
    required: [true, 'Branch name is required'],
    trim: true,
    maxlength: 150
  },
  branch_code: {
    type: String,
    required: [true, 'Branch code is required'],
    unique: true,
    uppercase: true,
    trim: true,
    maxlength: 20,
    index: true
  },
  city: {
    type: String,
    required: [true, 'City is required'],
    trim: true,
    maxlength: 100,
    index: true
  },
  state: {
    type: String,
    required: [true, 'State is required'],
    trim: true,
    maxlength: 100
  },
  country: {
    type: String,
    trim: true,
    default: 'India'
  },
  street_address: {
    type: String,
    required: [true, 'Street address is required'],
    trim: true,
    maxlength: 255
  },
  postal_code: {
    type: String,
    trim: true,
    maxlength: 20
  },
  latitude: {
    type: Number,
    default: null
  },
  longitude: {
    type: Number,
    default: null
  },
  contact_phone: {
    type: String,
    trim: true,
    maxlength: 30
  },
  contact_email: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 255
  },
  manager_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  is_active: {
    type: Boolean,
    default: true,
    index: true
  },
  maps_url: {
    type: String,
    trim: true,
    default: null
  },
  open_time: {
    type: String,
    trim: true,
    default: '08:00'
  },
  close_time: {
    type: String,
    trim: true,
    default: '23:00'
  },
  delivery_fee: {
    type: Number,
    min: 0,
    default: 0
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

module.exports = mongoose.model('Branch', branchSchema, 'branches');
