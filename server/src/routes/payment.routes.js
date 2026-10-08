const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { optionalAuth } = require('../middleware/auth.middleware');

// Public Key Endpoint
router.get('/key', paymentController.getRazorpayKey);

// Order Creation & Verification (Supports authenticated & guest session tokens)
router.post('/create-order', optionalAuth, paymentController.createOrder);
router.post('/verify', optionalAuth, paymentController.verifyPayment);

module.exports = router;
