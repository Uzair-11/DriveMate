const mongoose = require('mongoose');
const crypto = require('crypto');

const documentSchema = new mongoose.Schema({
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
  document_type: {
    type: String,
    enum: ['national_id', 'passport', 'address_proof', 'other'],
    required: [true, 'Document type is required']
  },
  document_number: {
    type: String,
    trim: true,
    maxlength: 100,
    default: null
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
    enum: ['pending', 'verified', 'rejected'],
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
  digilocker_doc_id: {
    type: String,
    default: null
  },
  issuer_name: {
    type: String,
    default: null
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

module.exports = mongoose.model('UserDocument', documentSchema, 'user_documents');
