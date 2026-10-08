const mongoose = require('mongoose');
const crypto = require('crypto');

const verificationTokenSchema = new mongoose.Schema({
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
  token_type: {
    type: String,
    enum: ['email_verification', 'phone_verification', 'password_reset'],
    required: [true, 'Token type is required']
  },
  token_hash: {
    type: String,
    required: [true, 'Token hash is required'],
    index: true
  },
  expires_at: {
    type: Date,
    required: [true, 'Token expiry date is required']
  },
  used_at: {
    type: Date,
    default: null
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false },
  toJSON: {
    transform: (doc, ret) => {
      delete ret.token_hash;
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

module.exports = mongoose.model('UserVerificationToken', verificationTokenSchema, 'user_verification_tokens');
