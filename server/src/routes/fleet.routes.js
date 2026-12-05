const express = require('express');
const router = express.Router();
const fleetController = require('../controllers/fleet.controller');

// Categories & Features
router.get('/categories', fleetController.getCategories);
router.get('/features', fleetController.getFeatures);
router.get('/protection-plans', fleetController.getProtectionPlans);
router.get('/addons', fleetController.getAddOns);

// Scenic Routes & Hubs
router.get('/routes', fleetController.getRoutes);
router.get('/hubs', fleetController.getHubs);

// Physical Fleet Inventory, Inspections & Maintenance
router.get('/vehicles', fleetController.getPhysicalVehicles);
router.get('/vehicles/:id/inspections', fleetController.getVehicleInspections);
router.get('/vehicles/:id/maintenance', fleetController.getVehicleMaintenance);

const { protect, optionalAuth } = require('../middleware/auth.middleware');

// Customer Vehicle Rental Booking Flow
router.post('/quote', fleetController.quoteRentalBooking);
router.post('/check-availability', fleetController.checkAvailability);
router.get('/holds/active', protect, fleetController.getActiveHold);
router.post('/funnel-events', optionalAuth, fleetController.logFunnelEvent);
router.post('/reserve-hold', protect, fleetController.reserveHold);
router.post('/confirm-booking', protect, fleetController.confirmBooking);
router.post('/release-hold', protect, fleetController.releaseHold);
router.post('/book', protect, fleetController.bookVehicleRental);

// Vehicle Models & Fleet
router.get('/', fleetController.getFleet);
router.get('/:modelId/availability-calendar', fleetController.getModelAvailabilityCalendar);
router.get('/:id/availability', fleetController.getModelDateAvailability);
router.get('/models/:id', fleetController.getVehicleById);
router.get('/:id', fleetController.getVehicleById);

module.exports = router;
