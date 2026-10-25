const express = require('express');
const router = express.Router();
const ownerController = require('../controllers/owner.controller');
const { protect } = require('../middleware/auth.middleware');

// Strict Owner-Only Guard Middleware (for executive actions, analytics, role modifications & deletions)
const ownerOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'owner') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Executive Owner privileges required.'
    });
  }
  next();
};

// Admin or Owner Guard Middleware (for operational fleet, customers, catalogs & pricing)
const adminOrOwner = (req, res, next) => {
  if (!req.user || !['owner', 'admin'].includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Access denied: Operations Admin or Executive Owner privileges required.'
    });
  }
  next();
};

// 1. Business Analytics (Strict Owner-Only Executive Financial Intelligence)
router.get('/analytics', protect, ownerOnly, ownerController.getAnalytics);

// 2. Fleet Management (Full CRUD)
router.get('/fleet/meta', protect, adminOrOwner, ownerController.getFleetMeta);
router.get('/fleet', protect, adminOrOwner, ownerController.getFleet);
router.get('/fleet/:id', protect, adminOrOwner, ownerController.getVehicleById);
router.post('/fleet', protect, adminOrOwner, ownerController.createVehicle);
router.put('/fleet/:id', protect, adminOrOwner, ownerController.updateVehicle);
router.delete('/fleet/:id', protect, adminOrOwner, ownerController.deleteVehicle);
router.put('/fleet/:id/status', protect, adminOrOwner, ownerController.updateVehicleStatus);

// 3. Bookings Management (Restricted to Operations Admin and Executive Owner)
router.get('/bookings', protect, adminOrOwner, ownerController.getBookings);
router.get('/bookings/:id', protect, adminOrOwner, ownerController.getBookingById);
router.put('/bookings/:id/status', protect, adminOrOwner, ownerController.updateBookingStatus);
router.put('/bookings/:id/assign-vehicle', protect, adminOrOwner, ownerController.assignVehicleToBooking);
router.put('/bookings/:id/dispatch', protect, adminOrOwner, ownerController.dispatchBooking);
router.put('/bookings/:id/return', protect, adminOrOwner, ownerController.checkInBooking);
router.post('/bookings/:id/refund', protect, adminOrOwner, ownerController.processBookingRefund);
router.put('/bookings/:id/reconcile', protect, adminOrOwner, ownerController.reconcileBookingPayment);

// 4. User, Staff & KYC Management
router.get('/customers', protect, adminOrOwner, ownerController.getCustomers);
router.get('/users', protect, adminOrOwner, ownerController.getCustomers);
router.get('/users/:id', protect, adminOrOwner, ownerController.getUserById);
router.get('/customers/:id', protect, adminOrOwner, ownerController.getUserById);
router.post('/users', protect, adminOrOwner, ownerController.createUser);
router.put('/users/:id', protect, adminOrOwner, ownerController.updateUser);
router.put('/users/:id/status', protect, adminOrOwner, ownerController.updateUserStatus);
router.put('/users/:id/role', protect, ownerOnly, ownerController.updateUserRole);
router.post('/users/:id/reset-password', protect, adminOrOwner, ownerController.resetUserPassword);
router.delete('/users/:id', protect, ownerOnly, ownerController.deleteUser);
router.put('/customers/:id/kyc', protect, adminOrOwner, ownerController.updateCustomerKyc);

// 5. Highway Emergency Dispatches
router.get('/dispatches', protect, adminOrOwner, ownerController.getDispatches);
router.get('/dispatches/:id', protect, adminOrOwner, ownerController.getDispatchById);
router.put('/dispatches/:id/status', protect, adminOrOwner, ownerController.updateDispatchStatus);

// 6. Hubs & Branches Management (Full CRUD)
router.get('/branches', protect, adminOrOwner, ownerController.getBranches);
router.get('/branches/:id', protect, adminOrOwner, ownerController.getBranchById);
router.post('/branches', protect, adminOrOwner, ownerController.createBranch);
router.put('/branches/:id', protect, adminOrOwner, ownerController.updateBranch);
router.delete('/branches/:id', protect, adminOrOwner, ownerController.deleteBranch);

// 7. Trips & Expeditions Product Catalog Management (Full CRUD)
router.get('/packages', protect, adminOrOwner, ownerController.getOwnerPackages);
router.get('/packages/:id', protect, adminOrOwner, ownerController.getOwnerPackageById);
router.post('/packages', protect, adminOrOwner, ownerController.createPackage);
router.put('/packages/:id', protect, adminOrOwner, ownerController.updatePackage);
router.put('/packages/:id/status', protect, adminOrOwner, ownerController.updatePackageStatus);
router.delete('/packages/:id', protect, adminOrOwner, ownerController.deletePackage);

// 8. Add-ons & Equipment Catalog Management (Full CRUD)
router.get('/addons', protect, adminOrOwner, ownerController.getAddOns);
router.post('/addons', protect, adminOrOwner, ownerController.createAddOn);
router.put('/addons/:id', protect, adminOrOwner, ownerController.updateAddOn);
router.put('/addons/:id/status', protect, adminOrOwner, ownerController.toggleAddOnStatus);
router.delete('/addons/:id', protect, adminOrOwner, ownerController.deleteAddOn);

module.exports = router;
