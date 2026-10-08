const mongoose = require('mongoose');
const crypto = require('crypto');

const faqArticleSchema = new mongoose.Schema({
  id: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true,
    index: true,
    required: true
  },
  faq_category_id: {
    type: String,
    ref: 'FaqCategory',
    required: [true, 'FAQ category ID is required'],
    index: true
  },
  question: {
    type: String,
    required: [true, 'Question is required'],
    trim: true,
    maxlength: 300
  },
  answer: {
    type: String,
    required: [true, 'Answer is required'],
    trim: true
  },
  slug: {
    type: String,
    required: [true, 'Slug is required'],
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },
  view_count: {
    type: Number,
    default: 0
  },
  is_published: {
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

module.exports = mongoose.model('FaqArticle', faqArticleSchema, 'faq_articles');
