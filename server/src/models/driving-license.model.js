const mongoose = require('mongoose');
const crypto = require('crypto');

const drivingLicenseSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  user_id: {
    type: String,
    required: [true, 'User ID is required'],
    index: true
  },
  license_number: {
    type: String,
    required: [true, 'Driving License number is required'],
    trim: true,
    uppercase: true,
    maxlength: 100
  },
  issuing_state: {
    type: String,
    trim: true,
    maxlength: 100,
    default: 'Maharashtra'
  },
  issuing_country: {
    type: String,
    required: [true, 'Issuing country is required'],
    trim: true,
    maxlength: 100,
    default: 'India'
  },
  license_category: {
    type: String,
    required: [true, 'License category is required (e.g. LMV / MCWG)'],
    trim: true,
    maxlength: 50,
    default: 'LMV'
  },
  issue_date: {
    type: Date,
    default: null
  },
  expiry_date: {
    type: Date,
    required: [true, 'License expiry date is required']
  },
  front_image_url: {
    type: String,
    default: null
  },
  back_image_url: {
    type: String,
    default: null
  },
  verification_status: {
    type: String,
    enum: ['pending', 'verified', 'rejected', 'expired'],
    default: 'pending'
  },
  is_digilocker_verified: {
    type: Boolean,
    default: false
  },
  digilocker_uri: {
    type: String,
    default: null
  },
  issuer_name: {
    type: String,
    default: 'Ministry of Road Transport and Highways (MoRTH)'
  },
  rejection_reason: {
    type: String,
    default: null
  },
  verified_at: {
    type: Date,
    default: null
  },
  verified_by: {
    type: String,
    default: null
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

module.exports = mongoose.model('DrivingLicense', drivingLicenseSchema, 'driving_licenses');
