const mongoose = require('mongoose');
const crypto = require('crypto');

const supportTicketFeedbackSchema = new mongoose.Schema({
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
    unique: true,
    index: true
  },
  user_id: {
    type: String,
    ref: 'User',
    required: [true, 'User ID is required'],
    index: true
  },
  rating_score: {
    type: Number,
    required: [true, 'Rating score is required'],
    min: 1,
    max: 5
  },
  feedback_comment: {
    type: String,
    trim: true,
    default: ''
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

module.exports = mongoose.model('SupportTicketFeedback', supportTicketFeedbackSchema, 'support_ticket_feedback');
