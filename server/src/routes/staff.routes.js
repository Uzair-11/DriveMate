const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staff.controller');
const { protect, staffOrAbove } = require('../middleware/auth.middleware');

// All staff endpoints require authentication and staff, admin, or owner role
router.use(protect, staffOrAbove);

// 1. Hub information for logged-in staff member
router.get('/hub', staffController.getStaffHub);

// 2. Booking queue strictly scoped to staff member's assigned hub
router.get('/bookings', staffController.getStaffBookings);

// 3. Pre-trip vehicle dispatch clearance (with strict server-side hub validation)
router.put('/bookings/:id/dispatch', staffController.dispatchStaffBooking);

// 4. Post-trip vehicle return & inspection check-in (with strict server-side hub validation)
router.put('/bookings/:id/return', staffController.returnStaffBooking);

module.exports = router;
