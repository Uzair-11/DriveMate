const mongoose = require('mongoose');
const crypto = require('crypto');

const packageOriginBranchSchema = new mongoose.Schema({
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
  branch_id: {
    type: String,
    ref: 'Branch',
    required: [true, 'Branch ID is required'],
    index: true
  },
  custom_base_price: {
    type: Number,
    required: [true, 'Custom base price is required'],
    min: 0
  },
  estimated_distance_km: {
    type: Number,
    required: [true, 'Estimated distance is required'],
    min: 0
  },
  is_available: {
    type: Boolean,
    default: true,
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

// Ensure a branch is linked to a package only once
packageOriginBranchSchema.index({ package_id: 1, branch_id: 1 }, { unique: true });

module.exports = mongoose.model('PackageOriginBranch', packageOriginBranchSchema, 'package_origin_branches');
