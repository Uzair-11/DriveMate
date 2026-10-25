const mongoose = require('mongoose');
const crypto = require('crypto');

const userSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  role: {
    type: String,
    enum: ['customer', 'staff', 'admin', 'owner'],
    default: 'customer',
    required: true
  },
  first_name: {
    type: String,
    required: [true, 'First name is required'],
    trim: true,
    maxlength: 100
  },
  last_name: {
    type: String,
    required: [true, 'Last name is required'],
    trim: true,
    maxlength: 100
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 255
  },
  phone_number: {
    type: String,
    trim: true,
    maxlength: 30,
    sparse: true
  },
  password_hash: {
    type: String,
    default: null
  },
  date_of_birth: {
    type: Date,
    default: null
  },
  street_address: {
    type: String,
    trim: true,
    maxlength: 255,
    default: null
  },
  city: {
    type: String,
    trim: true,
    maxlength: 100,
    default: null
  },
  state: {
    type: String,
    trim: true,
    maxlength: 100,
    default: null
  },
  postal_code: {
    type: String,
    trim: true,
    maxlength: 20,
    default: null
  },
  country: {
    type: String,
    trim: true,
    maxlength: 100,
    default: 'India'
  },
  is_email_verified: {
    type: Boolean,
    default: false
  },
  is_phone_verified: {
    type: Boolean,
    default: false
  },
  kyc_status: {
    type: String,
    enum: ['pending', 'verified', 'rejected'],
    default: 'pending'
  },
  kyc_rejection_reason: {
    type: String,
    default: null
  },
  account_status: {
    type: String,
    enum: ['active', 'suspended', 'blocked', 'deleted'],
    default: 'active'
  },
  assigned_branch_id: {
    type: String,
    ref: 'Branch',
    default: null,
    index: true
  },
  last_login_at: {
    type: Date,
    default: null
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  toJSON: {
    transform: (doc, ret) => {
      delete ret.password_hash;
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

module.exports = mongoose.model('User', userSchema, 'users');
