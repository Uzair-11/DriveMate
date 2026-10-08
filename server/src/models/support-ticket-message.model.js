const mongoose = require('mongoose');
const crypto = require('crypto');

const supportTicketMessageSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  ticket_id: {
    type: String,
    ref: 'SupportTicket',
    required: [true, 'Ticket ID is required'],
    index: true
  },
  sender_user_id: {
    type: String,
    ref: 'User',
    required: [true, 'Sender User ID is required'],
    index: true
  },
  sender_type: {
    type: String,
    enum: ['customer', 'agent', 'admin', 'system'],
    default: 'customer',
    required: true
  },
  message_body: {
    type: String,
    required: [true, 'Message body is required'],
    trim: true
  },
  is_internal_note: {
    type: Boolean,
    default: false,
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

module.exports = mongoose.model('SupportTicketMessage', supportTicketMessageSchema, 'support_ticket_messages');
