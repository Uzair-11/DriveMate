const mongoose = require('mongoose');

const funnelEventSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  event_type: {
    type: String,
    enum: ['step_viewed', 'quote_failed', 'hold_created', 'payment_dismissed', 'paid'],
    required: true
  },
  model_id: { type: String, default: null },
  branch_id: { type: String, default: null },
  booking_id: { type: String, default: null },
  user_id: { type: String, default: null },
  step: { type: Number, default: null },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  created_at: { type: Date, default: Date.now }
});

funnelEventSchema.index({ event_type: 1, created_at: -1 });
funnelEventSchema.index({ model_id: 1, created_at: -1 });

module.exports = mongoose.model('FunnelEvent', funnelEventSchema);
