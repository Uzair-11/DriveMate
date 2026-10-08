const mongoose = require('mongoose');
const crypto = require('crypto');

const packageDepartureSlotSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  package_id: {
    type: String,
    ref: 'Package',
    required: [true, 'Package ID is required'],
    index: true
  },
  origin_branch_id: {
    type: String,
    ref: 'Branch',
    required: [true, 'Origin Branch ID is required'],
    index: true
  },
  start_date: {
    type: Date,
    required: [true, 'Start date is required'],
    index: true
  },
  end_date: {
    type: Date,
    required: [true, 'End date is required']
  },
  max_capacity: {
    type: Number,
    required: [true, 'Max capacity is required'],
    min: 1
  },
  booked_count: {
    type: Number,
    default: 0,
    min: 0
  },
  status: {
    type: String,
    enum: ['available', 'limited', 'full', 'cancelled', 'completed'],
    default: 'available',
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

module.exports = mongoose.model('PackageDepartureSlot', packageDepartureSlotSchema, 'package_departure_slots');
