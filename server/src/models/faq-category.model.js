const mongoose = require('mongoose');
const crypto = require('crypto');

const faqCategorySchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  name: {
    type: String,
    required: [true, 'FAQ category name is required'],
    trim: true,
    maxlength: 100
  },
  slug: {
    type: String,
    required: [true, 'FAQ category slug is required'],
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 100,
    index: true
  },
  display_order: {
    type: Number,
    default: 0
  },
  is_active: {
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

module.exports = mongoose.model('FaqCategory', faqCategorySchema, 'faq_categories');
