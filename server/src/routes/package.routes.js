const express = require('express');
const router = express.Router();
const packageController = require('../controllers/package.controller');
const { protect } = require('../middleware/auth.middleware');

// Public package discovery
router.get('/', packageController.getAllPackages);
router.get('/gear-addons', packageController.getGearAddOns);

// Authenticated booking endpoints
router.get('/bookings/my-bookings', protect, packageController.getMyPackageBookings);
router.post('/bookings', protect, packageController.createPackageBooking);
router.post('/bookings/:id/cancel', protect, packageController.cancelBooking);

// Single package detail (must be placed below specific sub-paths)
router.get('/:id', packageController.getPackageById);

module.exports = router;
