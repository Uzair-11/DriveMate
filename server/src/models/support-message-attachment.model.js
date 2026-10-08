const mongoose = require('mongoose');
const crypto = require('crypto');

const supportMessageAttachmentSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  message_id: {
    type: String,
    ref: 'SupportTicketMessage',
    required: [true, 'Message ID is required'],
    index: true
  },
  file_url: {
    type: String,
    required: [true, 'File URL is required'],
    trim: true
  },
  file_name: {
    type: String,
    required: [true, 'File name is required'],
    trim: true
  },
  file_type: {
    type: String,
    trim: true,
    default: 'image/jpeg'
  },
  file_size_bytes: {
    type: Number,
    default: 0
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

module.exports = mongoose.model('SupportMessageAttachment', supportMessageAttachmentSchema, 'support_message_attachments');
