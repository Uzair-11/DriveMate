const mongoose = require('mongoose');

const billingSettingSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, default: 'global' },
  grace_minutes: { type: Number, required: true, min: 0, max: 360, default: 60 },
  updated_by: { type: String, default: null },
  updated_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('BillingSetting', billingSettingSchema);
