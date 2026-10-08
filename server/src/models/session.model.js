const mongoose = require('mongoose');
const crypto = require('crypto');

const sessionSchema = new mongoose.Schema({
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
  refresh_token_hash: {
    type: String,
    default: null
  },
  ip_address: {
    type: String,
    trim: true,
    maxlength: 45,
    default: null
  },
  location: {
    type: String,
    default: 'Mumbai, Maharashtra, India'
  },
  user_agent: {
    type: String,
    default: null
  },
  expires_at: {
    type: Date,
    required: [true, 'Session expiry date is required']
  },
  revoked_at: {
    type: Date,
    default: null
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: false },
  toJSON: {
    transform: (doc, ret) => {
      delete ret.refresh_token_hash;
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

module.exports = mongoose.model('UserSession', sessionSchema, 'user_sessions');
