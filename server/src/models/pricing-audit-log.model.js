const mongoose = require('mongoose');
const crypto = require('crypto');

const pricingAuditLogSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  entity_type: {
    type: String,
    enum: ['protection_plan', 'addon', 'branch_addon_stock', 'vehicle_hub', 'billing_setting', 'branch'],
    required: true,
    index: true
  },
  reason: {
    type: String,
    trim: true,
    default: ''
  },
  entity_id: {
    type: String,
    required: true,
    index: true
  },
  branch_id: {
    type: String,
    ref: 'Branch',
    default: null
  },
  action: {
    type: String,
    required: true,
    trim: true
  },
  changed_by_id: {
    type: String,
    ref: 'User',
    default: null
  },
  changed_by_email: {
    type: String,
    trim: true,
    default: ''
  },
  changed_by_role: {
    type: String,
    trim: true,
    default: ''
  },
  field_changed: {
    type: String,
    required: true,
    trim: true
  },
  old_value: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  new_value: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  changed_at: {
    type: Date,
    default: Date.now,
    index: true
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

module.exports = mongoose.model('PricingAuditLog', pricingAuditLogSchema, 'pricing_audit_logs');
