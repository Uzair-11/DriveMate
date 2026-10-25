const express = require('express');
const router = express.Router();
const fleetController = require('../controllers/fleet.controller');

// Categories & Features
router.get('/categories', fleetController.getCategories);
router.get('/features', fleetController.getFeatures);
router.get('/addons', fleetController.getAddOns);

// Scenic Routes & Hubs
router.get('/routes', fleetController.getRoutes);
router.get('/hubs', fleetController.getHubs);

// Physical Fleet Inventory, Inspections & Maintenance
router.get('/vehicles', fleetController.getPhysicalVehicles);
router.get('/vehicles/:id/inspections', fleetController.getVehicleInspections);
router.get('/vehicles/:id/maintenance', fleetController.getVehicleMaintenance);

const { protect } = require('../middleware/auth.middleware');

// Customer Vehicle Rental Booking Flow
router.post('/check-availability', fleetController.checkAvailability);
router.post('/reserve-hold', protect, fleetController.reserveHold);
router.post('/confirm-booking', protect, fleetController.confirmBooking);
router.post('/release-hold', protect, fleetController.releaseHold);
router.post('/book', protect, fleetController.bookVehicleRental);

// Vehicle Models & Fleet
router.get('/', fleetController.getFleet);
router.get('/models/:id', fleetController.getVehicleById);
router.get('/:id', fleetController.getVehicleById);

module.exports = router;
