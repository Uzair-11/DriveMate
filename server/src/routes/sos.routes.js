const express = require('express');
const router = express.Router();
const sosController = require('../controllers/sos.controller');
const { protect, optionalAuth, staffOrAbove } = require('../middleware/auth.middleware');

// Admin or Owner Guard Middleware (for financial refunds, replacement assignment & buffer review)
const adminOrOwner = (req, res, next) => {
  if (!req.user || !['owner', 'admin'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Operations Admin or Executive Owner privileges required.'
    });
  }
  next();
};

// Customer Endpoints
router.get('/active-rental', protect, sosController.getActiveRental);
router.post('/raise', protect, sosController.raiseSos);
router.get('/track/:id', optionalAuth, sosController.getSosTrack);
router.get('/my-requests', protect, sosController.getMyRequests);

// Operations / Field Staff Endpoints
// Staff, Admin, Owner can view dispatches and record on-scene arrival and handover
router.get('/admin/all', protect, staffOrAbove, sosController.getAdminDispatches);
router.post('/admin/update-progress/:id', protect, staffOrAbove, sosController.updateProgress);
router.post('/admin/complete-handover/:id', protect, staffOrAbove, sosController.completeHandover);

// Elevated Operations: Buffer Review, Replacement Fleet Assignment, and Out-of-Range Refunds
router.get('/admin/available-replacements/:id', protect, adminOrOwner, sosController.getAvailableReplacements);
router.post('/admin/review-buffer/:id', protect, adminOrOwner, sosController.reviewBufferZone);
router.post('/admin/assign-replacement/:id', protect, adminOrOwner, sosController.assignReplacement);
router.post('/admin/process-refund/:id', protect, adminOrOwner, sosController.processRefund);

module.exports = router;
