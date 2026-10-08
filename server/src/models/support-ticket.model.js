const mongoose = require('mongoose');
const crypto = require('crypto');

const supportTicketSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  ticket_number: {
    type: String,
    required: [true, 'Ticket number is required'],
    unique: true,
    uppercase: true,
    trim: true,
    index: true
  },
  user_id: {
    type: String,
    ref: 'User',
    required: [true, 'User ID is required'],
    index: true
  },
  booking_id: {
    type: String,
    default: null,
    index: true
  },
  package_booking_id: {
    type: String,
    ref: 'PackageBooking',
    default: null,
    index: true
  },
  vehicle_id: {
    type: String,
    ref: 'Vehicle',
    default: null,
    index: true
  },
  category_id: {
    type: String,
    ref: 'SupportTicketCategory',
    required: [true, 'Category ID is required'],
    index: true
  },
  assigned_agent_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  subject: {
    type: String,
    required: [true, 'Subject is required'],
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    required: [true, 'Description is required'],
    trim: true
  },
  channel: {
    type: String,
    enum: ['web', 'mobile_app', 'email', 'phone', 'chat', 'whatsapp', 'system'],
    default: 'web'
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium',
    index: true
  },
  status: {
    type: String,
    enum: [
      'open',
      'in_progress',
      'waiting_for_customer',
      'waiting_for_internal',
      'resolved',
      'closed',
      'cancelled'
    ],
    default: 'open',
    index: true
  },
  resolution_summary: {
    type: String,
    trim: true,
    default: ''
  },
  first_responded_at: {
    type: Date,
    default: null
  },
  resolved_at: {
    type: Date,
    default: null
  },
  closed_at: {
    type: Date,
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

module.exports = mongoose.model('SupportTicket', supportTicketSchema, 'support_tickets');
