const mongoose = require('mongoose');
const crypto = require('crypto');

const branchAddOnStockSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  branch_id: {
    type: String,
    ref: 'Branch',
    required: [true, 'Branch ID is required'],
    index: true
  },
  addon_id: {
    type: String,
    ref: 'PackageGearAddOn',
    required: [true, 'Add-on ID is required'],
    index: true
  },
  total_quantity: {
    type: Number,
    required: [true, 'Total stock quantity is required'],
    min: 0,
    default: 0
  },
  lock_expires_at: {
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

branchAddOnStockSchema.index({ branch_id: 1, addon_id: 1 }, { unique: true });

module.exports = mongoose.model('BranchAddOnStock', branchAddOnStockSchema, 'branch_addon_stock');
