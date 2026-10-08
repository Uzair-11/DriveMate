const mongoose = require('mongoose');
const crypto = require('crypto');

const roadsideEmergencyDispatchSchema = new mongoose.Schema({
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
  vehicle_id: {
    type: String,
    ref: 'Vehicle',
    default: null,
    index: true
  },
  booking_id: {
    type: String,
    default: null,
    index: true
  },
  reported_by_user_id: {
    type: String,
    ref: 'User',
    required: [true, 'Reported by user ID is required'],
    index: true
  },
  assigned_mechanic_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  assigned_branch_id: {
    type: String,
    ref: 'Branch',
    default: null,
    index: true
  },
  incident_type: {
    type: String,
    enum: [
      'breakdown',
      'flat_tire',
      'battery_failure',
      'accident',
      'engine_problem',
      'fuel_issue',
      'locked_out',
      'overheating',
      'other'
    ],
    default: 'breakdown',
    required: true
  },
  gps_latitude: {
    type: Number,
    default: null
  },
  gps_longitude: {
    type: Number,
    default: null
  },
  location_description: {
    type: String,
    required: [true, 'Location description is required'],
    trim: true
  },
  dispatch_status: {
    type: String,
    enum: [
      'reported',
      'assigned',
      'mechanic_en_route',
      'arrived',
      'in_progress',
      'resolved',
      'cancelled'
    ],
    default: 'reported',
    index: true
  },
  estimated_arrival_time: {
    type: Date,
    default: null
  },
  resolved_at: {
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

module.exports = mongoose.model('RoadsideEmergencyDispatch', roadsideEmergencyDispatchSchema, 'roadside_emergency_dispatches');
