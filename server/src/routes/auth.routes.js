const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');

function createAuthLimiter({ windowMs, limit, message, byAccount = false }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(byAccount
      ? {
          skip: (req) => !req.body?.email,
          keyGenerator: (req) => `acct:${String(req.body.email).toLowerCase().trim()}`,
          validate: false
        }
      : {}),
    message: {
      success: false,
      message
    }
  });
}

const loginIpLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Too many login attempts from this network. Please try again in 15 minutes.'
});

const loginAccountLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  byAccount: true,
  message: 'Too many login attempts for this account. Please try again in 15 minutes.'
});

const otpIpLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  message: 'Too many verification or reset requests. Please try again later.'
});

const otpAccountLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  byAccount: true,
  message: 'Too many verification or reset attempts for this email. Please wait 15 minutes.'
});

const registerLimiter = createAuthLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  message: 'Too many registration requests from this IP. Please try again later.'
});

const refreshLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: 'Too many session refresh requests from this network. Please try again later.'
});

// Public Auth Routes
router.post('/register', registerLimiter, authController.register);
router.post('/login', loginIpLimiter, loginAccountLimiter, authController.login);
router.post('/verify-email', otpIpLimiter, otpAccountLimiter, authController.verifyEmail);
router.post('/resend-verification', otpIpLimiter, otpAccountLimiter, authController.resendVerification);
router.post('/forgot-password', otpIpLimiter, otpAccountLimiter, authController.forgotPassword);
router.post('/verify-reset-code', otpIpLimiter, otpAccountLimiter, authController.verifyResetCode);
router.post('/reset-password', otpIpLimiter, otpAccountLimiter, authController.resetPassword);
router.post('/refresh', refreshLimiter, authController.refreshToken);
router.post('/logout', authController.logout);

// Protected Profile & Account Management Routes
router.get('/me', protect, authController.getMe);
router.put('/profile', protect, authController.updateProfile);
router.post('/driving-license', protect, authController.updateDrivingLicense);
router.post('/restart-kyc', protect, authController.restartKyc);

// Emergency Contacts
router.get('/emergency-contacts', protect, authController.getEmergencyContacts);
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
