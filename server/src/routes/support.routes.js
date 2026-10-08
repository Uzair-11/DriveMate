const express = require('express');
const router = express.Router();
const supportController = require('../controllers/support.controller');
const { protect } = require('../middleware/auth.middleware');

// Public FAQ & Category Discovery
router.get('/categories', supportController.getCategories);
router.get('/faqs', supportController.getFaqs);
router.get('/faqs/:slug', supportController.getFaqArticleBySlug);
router.post('/newsletter', supportController.subscribeNewsletter);

// Roadside Emergency SOS (urgent)
router.post('/roadside-emergency', protect, supportController.triggerRoadsideEmergency);

// Ticket Management (Authenticated)
router.post('/tickets', protect, supportController.createTicket);
router.get('/tickets/my-tickets', protect, supportController.getMyTickets);
router.get('/tickets/:id', protect, supportController.getTicketById);
router.post('/tickets/:id/messages', protect, supportController.addTicketMessage);
router.post('/tickets/:id/feedback', protect, supportController.submitTicketFeedback);

module.exports = router;
