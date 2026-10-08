const mongoose = require('mongoose');
const crypto = require('crypto');

const emergencyContactSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  user_id: {
    type: String,
    required: [true, 'User ID reference is required'],
    index: true
  },
  contact_name: {
    type: String,
    required: [true, 'Contact name is required'],
    trim: true,
    maxlength: 150
  },
  relationship: {
    type: String,
    required: [true, 'Relationship is required'],
    trim: true,
    maxlength: 50
  },
  phone_number: {
    type: String,
    required: [true, 'Phone number is required'],
    trim: true,
    maxlength: 30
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

module.exports = mongoose.model('UserEmergencyContact', emergencyContactSchema, 'user_emergency_contacts');
