const mongoose = require('mongoose');
const crypto = require('crypto');
const {
  SupportTicketCategory,
  SupportTicket,
  SupportTicketMessage,
  SupportMessageAttachment,
  RoadsideEmergencyDispatch,
  SupportTicketFeedback,
  SupportCannedResponse,
  FaqCategory,
  FaqArticle,
  Branch,
  Vehicle,
  NewsletterSubscriber
} = require('../models');

// 1. GET /api/support/categories - List active support ticket categories
exports.getCategories = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const categories = await SupportTicketCategory.find({ is_active: true }).lean();
      return res.status(200).json({ success: true, count: categories.length, data: categories });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[SupportController] getCategories error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving categories.' });
  }
};

// 2. GET /api/support/faqs - List FAQ categories with published articles
exports.getFaqs = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const categories = await FaqCategory.find({ is_active: true }).sort({ display_order: 1 }).lean();
      const articles = await FaqArticle.find({ is_published: true }).lean();

      const grouped = categories.map(cat => ({
        ...cat,
        articles: articles.filter(a => a.faq_category_id === cat.id)
      }));

      return res.status(200).json({ success: true, count: grouped.length, data: grouped });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[SupportController] getFaqs error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving FAQ articles.' });
  }
};

// 3. GET /api/support/faqs/:slug - Get single FAQ article & increment view counter
exports.getFaqArticleBySlug = async (req, res) => {
  try {
    const { slug } = req.params;
    if (mongoose.connection.readyState === 1) {
      const article = await FaqArticle.findOneAndUpdate(
        { slug, is_published: true },
        { $inc: { view_count: 1 } },
        { new: true }
      ).lean();

      if (!article) {
        return res.status(404).json({ success: false, message: 'FAQ article not found.' });
      }

      const category = await FaqCategory.findOne({ id: article.faq_category_id }).lean();

      return res.status(200).json({
        success: true,
        data: {
          ...article,
          category: category || null
        }
      });
    }
    return res.status(404).json({ success: false, message: 'FAQ article not found.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving FAQ article.' });
  }
};

// 4. POST /api/support/tickets - Create new customer support ticket
exports.createTicket = async (req, res) => {
  try {
    const {
      category_id,
      subject,
      description,
      booking_id,
      package_booking_id,
      vehicle_id,
      channel,
      priority,
      attachments
    } = req.body;

    const userId = req.user?.id || req.body.user_id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User authentication required.' });
    }

    if (!category_id || !subject || !description) {
      return res.status(400).json({ success: false, message: 'Category, subject, and description are required.' });
    }

    const category = await SupportTicketCategory.findOne({ id: category_id }).lean();
    if (!category) {
      return res.status(404).json({ success: false, message: 'Invalid ticket category.' });
    }

    // Generate ticket number: SUP-2026-XXXXXX
    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const ticketNumber = `SUP-2026-${randomHex}`;

    const ticket = await SupportTicket.create({
      ticket_number: ticketNumber,
      user_id: userId,
      category_id,
      booking_id: booking_id || null,
      package_booking_id: package_booking_id || null,
      vehicle_id: vehicle_id || null,
      subject: subject.trim(),
      description: description.trim(),
      channel: channel || 'web',
      priority: priority || category.default_priority || 'medium',
      status: 'open'
    });

    // Create Initial Message
    const initialMessage = await SupportTicketMessage.create({
      ticket_id: ticket.id,
      sender_user_id: userId,
      sender_type: 'customer',
      message_body: description.trim(),
      is_internal_note: false
    });

    // Handle Attachments if provided
    if (Array.isArray(attachments) && attachments.length > 0) {
      const attachmentDocs = attachments.map(att => ({
        message_id: initialMessage.id,
        file_url: att.file_url,
        file_name: att.file_name,
        file_type: att.file_type || 'image/jpeg',
        file_size_bytes: att.file_size_bytes || 0
      }));
      await SupportMessageAttachment.create(attachmentDocs);
    }

    return res.status(201).json({
      success: true,
      message: 'Support ticket created successfully.',
      data: ticket
    });
  } catch (error) {
    console.error('[SupportController] createTicket error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create support ticket.' });
  }
};

// 5. GET /api/support/tickets/my-tickets - List authenticated user's tickets (UUID-safe)
exports.getMyTickets = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (mongoose.connection.readyState === 1) {
      const tickets = await SupportTicket.find({ user_id: userId })
        .sort({ created_at: -1 })
        .lean();

      const catIds = tickets.map(t => t.category_id);
      const categories = await SupportTicketCategory.find({ id: { $in: catIds } }).lean();

      const enriched = tickets.map(t => {
        const cat = categories.find(c => c.id === t.category_id);
        return {
          ...t,
          category_id: cat ? cat : { name: 'Support' },
          category: cat || null
        };
      });

      return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[SupportController] getMyTickets error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving your tickets.' });
  }
};

// 6. GET /api/support/tickets/:id - Get ticket details + conversation message history (UUID-safe)
exports.getTicketById = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;

    if (mongoose.connection.readyState === 1) {
      const ticket = await SupportTicket.findOne({ $or: [{ id }, { ticket_number: id }] }).lean();

      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Support ticket not found.' });
      }

      const category = await SupportTicketCategory.findOne({ id: ticket.category_id }).lean();
      const vehicle = ticket.vehicle_id ? await Vehicle.findOne({ id: ticket.vehicle_id }).lean() : null;

      // Fetch message history - hide internal notes from regular customers
      const messageQuery = { ticket_id: ticket.id };
      if (req.user?.role !== 'agent' && req.user?.role !== 'admin') {
        messageQuery.is_internal_note = false;
      }

      const messages = await SupportTicketMessage.find(messageQuery).sort({ created_at: 1 }).lean();
      const messageIds = messages.map(m => m.id);
      const attachments = await SupportMessageAttachment.find({ message_id: { $in: messageIds } }).lean();

      const enrichedMessages = messages.map(msg => ({
        ...msg,
        attachments: attachments.filter(a => a.message_id === msg.id)
      }));

      // Fetch roadside emergency dispatch if linked
      const dispatch = await RoadsideEmergencyDispatch.findOne({ ticket_id: ticket.id }).lean();
      let dispatchBranch = null;
      if (dispatch && dispatch.assigned_branch_id) {
        dispatchBranch = await Branch.findOne({ id: dispatch.assigned_branch_id }).lean();
      }

      // Fetch feedback if exists
      const feedback = await SupportTicketFeedback.findOne({ ticket_id: ticket.id }).lean();

      return res.status(200).json({
        success: true,
        data: {
          ...ticket,
          category_id: category || { name: 'Support' },
          category: category || null,
          vehicle: vehicle || null,
          messages: enrichedMessages,
          roadside_dispatch: dispatch ? { ...dispatch, assigned_branch: dispatchBranch } : null,
          feedback: feedback || null
        }
      });
    }
    return res.status(404).json({ success: false, message: 'Ticket not found.' });
  } catch (error) {
    console.error('[SupportController] getTicketById error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving ticket.' });
  }
};

// 7. POST /api/support/tickets/:id/messages - Post reply to ticket
exports.addTicketMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { message_body, is_internal_note, attachments } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (!message_body || !message_body.trim()) {
      return res.status(400).json({ success: false, message: 'Message body cannot be empty.' });
    }

    const ticket = await SupportTicket.findOne({ $or: [{ id }, { ticket_number: id }] });
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Ticket not found.' });
    }

    const isStaff = req.user?.role === 'agent' || req.user?.role === 'admin';
    const senderType = isStaff ? (req.user?.role === 'admin' ? 'admin' : 'agent') : 'customer';

    const message = await SupportTicketMessage.create({
      ticket_id: ticket.id,
      sender_user_id: userId,
      sender_type: senderType,
      message_body: message_body.trim(),
      is_internal_note: isStaff && Boolean(is_internal_note)
    });

    if (Array.isArray(attachments) && attachments.length > 0) {
      const attachmentDocs = attachments.map(att => ({
        message_id: message.id,
        file_url: att.file_url,
        file_name: att.file_name,
        file_type: att.file_type || 'image/jpeg',
        file_size_bytes: att.file_size_bytes || 0
      }));
      await SupportMessageAttachment.create(attachmentDocs);
    }

    // Update ticket status
    if (isStaff) {
      ticket.status = 'waiting_for_customer';
      if (!ticket.first_responded_at) ticket.first_responded_at = new Date();
    } else {
      ticket.status = 'in_progress';
    }
    await ticket.save();

    return res.status(201).json({
      success: true,
      message: 'Reply sent successfully.',
      data: message
    });
  } catch (error) {
    console.error('[SupportController] addTicketMessage error:', error);
    return res.status(500).json({ success: false, message: 'Failed to post reply.' });
  }
};

// 8. POST /api/support/tickets/:id/feedback - Submit rating after resolution
exports.submitTicketFeedback = async (req, res) => {
  try {
    const { id } = req.params;
    const { rating_score, feedback_comment } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const ticket = await SupportTicket.findOne({ $or: [{ id }, { ticket_number: id }] });
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Ticket not found.' });
    }

    const rating = parseInt(rating_score, 10);
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Rating score must be between 1 and 5.' });
    }

    const feedback = await SupportTicketFeedback.findOneAndUpdate(
      { ticket_id: ticket.id },
      {
        ticket_id: ticket.id,
        user_id: userId,
        rating_score: rating,
        feedback_comment: feedback_comment ? feedback_comment.trim() : ''
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Thank you for your feedback!',
      data: feedback
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to submit feedback.' });
  }
};

// 9. POST /api/support/roadside-emergency - Trigger 24/7 Roadside Breakdown SOS
exports.triggerRoadsideEmergency = async (req, res) => {
  try {
    const {
      incident_type,
      location_description,
      gps_latitude,
      gps_longitude,
      vehicle_id,
      booking_id,
      notes
    } = req.body;

    const userId = req.user?.id || req.body.user_id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (!location_description) {
      return res.status(400).json({ success: false, message: 'Location description is required.' });
    }

    // Find Roadside Category
    const roadsideCategory = await SupportTicketCategory.findOne({ slug: 'roadside-assistance' })
      || await SupportTicketCategory.findOne();

    // Find nearest active branch for dispatch
    const branch = await Branch.findOne({ is_active: true });

    // Generate ticket number
    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const ticketNumber = `SOS-2026-${randomHex}`;

    // 1. Create Urgent Support Ticket
    const ticket = await SupportTicket.create({
      ticket_number: ticketNumber,
      user_id: userId,
      category_id: roadsideCategory ? roadsideCategory.id : 'roadside-cat',
      booking_id: booking_id || null,
      vehicle_id: vehicle_id || null,
      subject: `🚨 HIGHWAY SOS: ${incident_type ? incident_type.toUpperCase() : 'BREAKDOWN'} Reported`,
      description: `Emergency breakdown reported: ${location_description}. Notes: ${notes || 'Immediate assistance required.'}`,
      channel: 'web',
      priority: 'urgent',
      status: 'in_progress'
    });

    // 2. Create Roadside Emergency Dispatch Record
    const eta = new Date(Date.now() + 45 * 60000); // 45 minutes ETA
    const dispatch = await RoadsideEmergencyDispatch.create({
      ticket_id: ticket.id,
      vehicle_id: vehicle_id || null,
      booking_id: booking_id || null,
      reported_by_user_id: userId,
      assigned_branch_id: branch ? branch.id : null,
      incident_type: incident_type || 'breakdown',
      gps_latitude: gps_latitude || null,
      gps_longitude: gps_longitude || null,
      location_description: location_description.trim(),
      dispatch_status: 'assigned',
      estimated_arrival_time: eta
    });

    // 3. Post Initial System Confirmation Message
    await SupportTicketMessage.create({
      ticket_id: ticket.id,
      sender_user_id: userId,
      sender_type: 'system',
      message_body: `🚨 24/7 Roadside SOS Dispatched from ${branch ? branch.branch_name : 'Nearest Hub'}. Technician ETA: ~45 mins. Keep hazard lights on.`,
      is_internal_note: false
    });

    return res.status(201).json({
      success: true,
      message: 'Highway Emergency SOS dispatched! Support team and mobile mechanic notified.',
      data: {
        ticket,
        dispatch
      }
    });
  } catch (error) {
    console.error('[SupportController] triggerRoadsideEmergency error:', error);
    return res.status(500).json({ success: false, message: 'Failed to dispatch roadside emergency.' });
  }
};

// 10. POST /api/support/newsletter - Subscribe email to highway offers
exports.subscribeNewsletter = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    if (mongoose.connection.readyState === 1) {
      const existing = await NewsletterSubscriber.findOne({ email: cleanEmail });
      if (existing) {
        return res.status(200).json({
          success: true,
          message: 'You are already subscribed to DriveMate Highway News & Offers!'
        });
      }

      await NewsletterSubscriber.create({ email: cleanEmail });
      return res.status(201).json({
        success: true,
        message: 'Welcome! Special monsoon road trip discounts and ghat driving guides are on the way.'
      });
    }

    // Fallback if DB is disconnected in mock/offline mode
    return res.status(200).json({
      success: true,
      message: 'Welcome! Special rental coupon codes and highway guides are on the way.'
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(200).json({
        success: true,
        message: 'You are already subscribed to DriveMate Highway News & Offers!'
      });
    }
    console.error('[SupportController] subscribeNewsletter error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process subscription. Please try again.' });
  }
};

