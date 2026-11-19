const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');

// Public Auth Routes
router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/verify-email', authController.verifyEmail);
router.post('/resend-verification', authController.resendVerification);
router.post('/forgot-password', authController.forgotPassword);
router.post('/verify-reset-code', authController.verifyResetCode);
router.post('/reset-password', authController.resetPassword);
router.post('/logout', authController.logout);

// Protected Profile & Account Management Routes
router.get('/me', protect, authController.getMe);
router.put('/profile', protect, authController.updateProfile);
router.post('/driving-license', protect, authController.updateDrivingLicense);
router.post('/restart-kyc', protect, authController.restartKyc);

// Emergency Contacts
router.get('/emergency-contacts', protect, authController.getMe);
router.post('/emergency-contacts', protect, authController.addEmergencyContact);
router.delete('/emergency-contacts/:id', protect, authController.deleteEmergencyContact);

// KYC Documents
router.post('/documents', protect, authController.addDocument);

// Security & Sessions
router.put('/change-password', protect, authController.changePassword);
router.get('/sessions', protect, authController.getSessions);
router.put('/sessions/current-location', protect, authController.updateCurrentSessionLocation);
router.delete('/sessions/:id', protect, authController.revokeSession);

module.exports = router;
