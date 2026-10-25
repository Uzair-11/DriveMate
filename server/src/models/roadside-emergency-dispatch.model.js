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
    default: null,
    index: true
  },
  ticket_number: {
    type: String,
    required: true,
    index: true
  },
  user_id: {
    type: String,
    ref: 'User',
    required: [true, 'User ID is required'],
    index: true
  },
  reported_by_user_id: {
    type: String,
    ref: 'User',
    default: null,
    index: true
  },
  booking_id: {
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
  assigned_branch_id: {
    type: String,
    ref: 'Branch',
    default: null,
    index: true
  },
  incident_type: {
    type: String,
    enum: [
      'engine_failure',
      'tyre_puncture',
      'battery_failure',
      'accident',
      'overheating',
      'brake_failure',
      'electrical_issue',
      'fuel_issue',
      'locked_out',
      'breakdown',
      'flat_tire',
      'other'
    ],
    default: 'engine_failure',
    required: true
  },
  incident_description: {
    type: String,
    default: '',
    trim: true
  },
  location_description: {
    type: String,
    required: [true, 'Location description is required'],
    trim: true
  },
  location_address: {
    type: String,
    default: '',
    trim: true
  },
  gps_latitude: {
    type: Number,
    default: null
  },
  gps_longitude: {
    type: Number,
    default: null
  },
  is_gps_unavailable: {
    type: Boolean,
    default: false
  },
  distance_km: {
    type: Number,
    default: 0
  },
  coverage_zone: {
    type: String,
    enum: ['standard', 'buffer', 'out_of_range', 'manual_verification'],
    default: 'standard',
    index: true
  },
  operational_review: {
    status: {
      type: String,
      enum: ['none', 'pending', 'approved', 'rejected_alternative'],
      default: 'none'
    },
    reviewed_by: { type: String, default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: '' },
    alternative_policy: { type: String, default: '' }
  },
  replacement_details: {
    target_category_id: { type: String, default: null },
    target_seating_capacity: { type: Number, default: 5 },
    assigned_replacement_vehicle_id: { type: String, ref: 'Vehicle', default: null },
    assigned_employee_id: { type: String, ref: 'User', default: null },
    assigned_employee_name: { type: String, default: '' },
    assigned_employee_phone: { type: String, default: '' },
    estimated_arrival_minutes: { type: Number, default: 45 },
    estimated_arrival_time: { type: Date, default: null }
  },
  handover_details: {
    completed_at: { type: Date, default: null },
    replacement_odometer: { type: Number, default: null },
    broken_odometer: { type: Number, default: null },
    broken_vehicle_destination: { type: String, default: '' },
    handover_notes: { type: String, default: '' },
    confirmed_by_customer: { type: Boolean, default: false },
    confirmed_by_employee: { type: Boolean, default: false }
  },
  refund_details: {
    is_refund_required: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['none', 'pending', 'processed', 'rejected'],
      default: 'none'
    },
    rental_refund_amount: { type: Number, default: 0 },
    compensation_amount: { type: Number, default: 0 },
    total_refund_amount: { type: Number, default: 0 },
    refund_reason: { type: String, default: '' },
    transaction_reference: { type: String, default: '' },
    processed_by: { type: String, default: null },
    processed_at: { type: Date, default: null },
    communication_notes: { type: String, default: '' }
  },
  dispatch_status: {
    type: String,
    enum: [
      'reported',
      'location_verified',
      'review_pending',
      'vehicle_assigned',
      'employee_en_route',
      'employee_arrived',
      'handover_completed',
      'refund_pending',
      'refund_processed',
      'closed',
      'cancelled',
      // Backwards-compatible legacy values:
      'assigned',
      'mechanic_en_route',
      'arrived',
      'in_progress',
      'resolved'
    ],
    default: 'reported',
    index: true
  },
  case_status: {
    type: String,
    enum: [
      'reported',
      'location_verified',
      'review_pending',
      'vehicle_assigned',
      'employee_en_route',
      'employee_arrived',
      'handover_completed',
      'refund_pending',
      'refund_processed',
      'closed',
      'cancelled'
    ],
    default: 'reported',
    index: true
  },
  timeline: [
    {
      event: { type: String, required: true },
      title: { type: String, required: true },
      description: { type: String, default: '' },
      performed_by: { type: String, default: 'System' },
      timestamp: { type: Date, default: Date.now }
    }
  ],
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

// Sync user_id and reported_by_user_id for backwards compatibility
roadsideEmergencyDispatchSchema.pre('save', function (next) {
  if (this.user_id && !this.reported_by_user_id) {
    this.reported_by_user_id = this.user_id;
  } else if (this.reported_by_user_id && !this.user_id) {
    this.user_id = this.reported_by_user_id;
  }
  if (!this.dispatch_status) {
    this.dispatch_status = this.case_status || 'reported';
  }
  next();
});

module.exports = mongoose.model('RoadsideEmergencyDispatch', roadsideEmergencyDispatchSchema, 'roadside_emergency_dispatches');
