const express = require('express');
const router = express.Router();
const ownerController = require('../controllers/owner.controller');
const { protect } = require('../middleware/auth.middleware');

// Strict Owner-Only Guard Middleware
const ownerOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'owner') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Executive Owner privileges required.'
    });
  }
  next();
};

// 1. Business Analytics
router.get('/analytics', protect, ownerOnly, ownerController.getAnalytics);

// 2. Fleet Management (Full CRUD)
router.get('/fleet/meta', protect, ownerOnly, ownerController.getFleetMeta);
router.get('/fleet', protect, ownerOnly, ownerController.getFleet);
router.get('/fleet/:id', protect, ownerOnly, ownerController.getVehicleById);
router.post('/fleet', protect, ownerOnly, ownerController.createVehicle);
router.put('/fleet/:id', protect, ownerOnly, ownerController.updateVehicle);
router.delete('/fleet/:id', protect, ownerOnly, ownerController.deleteVehicle);
router.put('/fleet/:id/status', protect, ownerOnly, ownerController.updateVehicleStatus);

// 3. Bookings Management
router.get('/bookings', protect, ownerOnly, ownerController.getBookings);
router.get('/bookings/:id', protect, ownerOnly, ownerController.getBookingById);
router.put('/bookings/:id/status', protect, ownerOnly, ownerController.updateBookingStatus);
router.put('/bookings/:id/assign-vehicle', protect, ownerOnly, ownerController.assignVehicleToBooking);
router.put('/bookings/:id/dispatch', protect, ownerOnly, ownerController.dispatchBooking);
router.put('/bookings/:id/return', protect, ownerOnly, ownerController.checkInBooking);
router.post('/bookings/:id/refund', protect, ownerOnly, ownerController.processBookingRefund);

// 4. User, Staff & KYC Management
router.get('/customers', protect, ownerOnly, ownerController.getCustomers);
router.get('/users', protect, ownerOnly, ownerController.getCustomers);
router.get('/users/:id', protect, ownerOnly, ownerController.getUserById);
router.get('/customers/:id', protect, ownerOnly, ownerController.getUserById);
router.post('/users', protect, ownerOnly, ownerController.createUser);
router.put('/users/:id', protect, ownerOnly, ownerController.updateUser);
router.put('/users/:id/status', protect, ownerOnly, ownerController.updateUserStatus);
router.put('/users/:id/role', protect, ownerOnly, ownerController.updateUserRole);
router.post('/users/:id/reset-password', protect, ownerOnly, ownerController.resetUserPassword);
router.delete('/users/:id', protect, ownerOnly, ownerController.deleteUser);
router.put('/customers/:id/kyc', protect, ownerOnly, ownerController.updateCustomerKyc);

// 5. Highway Emergency Dispatches
router.get('/dispatches', protect, ownerOnly, ownerController.getDispatches);
router.get('/dispatches/:id', protect, ownerOnly, ownerController.getDispatchById);
router.put('/dispatches/:id/status', protect, ownerOnly, ownerController.updateDispatchStatus);

// 6. Hubs & Branches Management (Full CRUD)
router.get('/branches', protect, ownerOnly, ownerController.getBranches);
router.get('/branches/:id', protect, ownerOnly, ownerController.getBranchById);
router.post('/branches', protect, ownerOnly, ownerController.createBranch);
router.put('/branches/:id', protect, ownerOnly, ownerController.updateBranch);
router.delete('/branches/:id', protect, ownerOnly, ownerController.deleteBranch);

// 7. Trips & Expeditions Product Catalog Management (Full CRUD)
router.get('/packages', protect, ownerOnly, ownerController.getOwnerPackages);
router.get('/packages/:id', protect, ownerOnly, ownerController.getOwnerPackageById);
router.post('/packages', protect, ownerOnly, ownerController.createPackage);
router.put('/packages/:id', protect, ownerOnly, ownerController.updatePackage);
router.put('/packages/:id/status', protect, ownerOnly, ownerController.updatePackageStatus);
router.delete('/packages/:id', protect, ownerOnly, ownerController.deletePackage);

module.exports = router;
