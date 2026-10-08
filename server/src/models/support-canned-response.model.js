const mongoose = require('mongoose');
const crypto = require('crypto');

const supportCannedResponseSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  title: {
    type: String,
    required: [true, 'Title is required'],
    trim: true,
    maxlength: 150
  },
  shortcut_key: {
    type: String,
    required: [true, 'Shortcut key is required'],
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },
  category_id: {
    type: String,
    ref: 'SupportTicketCategory',
    required: [true, 'Category ID is required'],
    index: true
  },
  message_template: {
    type: String,
    required: [true, 'Message template is required'],
    trim: true
  },
  created_by_user_id: {
    type: String,
    ref: 'User',
    default: null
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

module.exports = mongoose.model('SupportCannedResponse', supportCannedResponseSchema, 'support_canned_responses');
