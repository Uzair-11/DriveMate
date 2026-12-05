const mongoose = require('mongoose');
const {
  User,
  Branch,
  PackageBooking,
  Package,
  PackageDepartureSlot,
  Vehicle,
  VehicleModel,
  VehicleInspection
} = require('../models');
const { signVehicleComplianceDocs } = require('../config/imagekit');
const { releaseBookingAddOnStock } = require('../services/addon-inventory.service');
const { getInspectionFactory } = require('../patterns/inspection.factory');
const {
  BookingStateContext,
  IllegalBookingStateTransitionError
} = require('../patterns/booking.state');

const IMMUTABLE_BOOKING_FIELDS = ['origin_branch_id', 'pickup_hub', 'pickupHub', 'drop_branch_id', 'drop_hub', 'dropHub', 'drop_hub_id', 'dropHubId', 'return_branch_id', 'assigned_vehicle_id'];
function hasImmutableBookingMutation(body = {}) {
  return IMMUTABLE_BOOKING_FIELDS.some(field => Object.prototype.hasOwnProperty.call(body, field));
}

/**
 * 1. GET /api/staff/hub - Get current staff member's assigned transit hub
 */
exports.getStaffHub = async (req, res) => {
  try {
    const userRole = req.user?.role;
    const assignedBranchId = req.user?.assigned_branch_id;

    if (userRole === 'staff') {
      if (!assignedBranchId) {
        return res.status(200).json({
          success: true,
          has_assigned_hub: false,
          hub: null,
          message: 'No authorized transit hub assigned to this staff account.'
        });
      }

      const branch = await Branch.findOne({ id: assignedBranchId, is_active: true }).lean();
      if (!branch) {
        return res.status(200).json({
          success: true,
          has_assigned_hub: false,
          hub: null,
          message: 'Assigned hub is inactive or not found.'
        });
      }

      return res.status(200).json({
        success: true,
        has_assigned_hub: true,
        hub: {
          id: branch.id,
          branch_name: branch.branch_name,
          branch_code: branch.branch_code,
          city: branch.city,
          state: branch.state,
          street_address: branch.street_address,
          contact_phone: branch.contact_phone
        }
      });
    }

    // For Admin / Owner roles accessing the staff interface:
    if (assignedBranchId) {
      const branch = await Branch.findOne({ id: assignedBranchId, is_active: true }).lean();
      if (branch) {
        return res.status(200).json({
          success: true,
          has_assigned_hub: true,
          hub: branch
        });
      }
    }

    return res.status(200).json({
      success: true,
      has_assigned_hub: true,
      is_admin_all: true,
      hub: {
        id: 'all',
        branch_name: 'All Hubs (Operations Admin View)',
        branch_code: 'ALL-HUBS',
        city: 'System-wide Operations'
      }
    });
  } catch (error) {
    console.error('[StaffController] getStaffHub error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve staff hub information.'
    });
  }
};

/**
 * 2. GET /api/staff/bookings - Station queue strictly scoped to staff's assigned hub
 */
exports.getStaffBookings = async (req, res) => {
  try {
    const userRole = req.user?.role;
    const assignedBranchId = req.user?.assigned_branch_id;

    let filter = {
      booking_status: { $in: ['confirmed', 'in_progress'] }
    };

    if (userRole === 'staff') {
      // Requirement 5: Staff with no valid assigned hub must receive no rental booking data
      if (!assignedBranchId) {
        return res.status(200).json({
          success: true,
          count: 0,
          bookings: [],
          has_assigned_hub: false,
          message: 'No authorized hub assigned to your staff account.'
        });
      }

      const branchExists = await Branch.findOne({ id: assignedBranchId, is_active: true }).lean();
      if (!branchExists) {
        return res.status(200).json({
          success: true,
          count: 0,
          bookings: [],
          has_assigned_hub: false,
          message: 'Your assigned transit hub is inactive or invalid.'
        });
      }

      // Requirement 3: Staff can see only bookings associated with their authorized hub
      filter.origin_branch_id = assignedBranchId;
    } else if (['admin', 'owner'].includes(userRole) && assignedBranchId) {
      filter.origin_branch_id = assignedBranchId;
    }

    const bookings = await PackageBooking.find(filter).sort({ created_at: -1 }).lean();

    const userIds = bookings.map(b => b.user_id).filter(Boolean);
    const pkgIds = bookings.map(b => b.package_id).filter(Boolean);
    const slotIds = bookings.map(b => b.slot_id).filter(Boolean);
    const branchIds = bookings.map(b => b.origin_branch_id).filter(Boolean);
    const vehicleIds = bookings.map(b => b.assigned_vehicle_id).filter(Boolean);

    const [users, packages, slots, branches, vehicles, models] = await Promise.all([
      User.find({ id: { $in: userIds } }).select('id first_name last_name email phone_number').lean(),
      Package.find({ id: { $in: pkgIds } }).select('id title destination_region duration_days duration_nights').lean(),
      PackageDepartureSlot.find({ id: { $in: slotIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      Vehicle.find({ id: { $in: vehicleIds } }).lean(),
      VehicleModel.find().lean()
    ]);

    const enriched = bookings.map(b => {
      const veh = vehicles.find(v => v.id === b.assigned_vehicle_id) || null;
      let enrichedVeh = null;
      if (veh) {
        const mod = models.find(m => m.id === veh.model_id) || null;
        enrichedVeh = {
          ...signVehicleComplianceDocs(veh),
          model: mod ? { brand_name: mod.brand_name, model_name: mod.model_name } : null
        };
      }

      return {
        ...b,
        user: users.find(u => u.id === b.user_id) || null,
        package: packages.find(p => p.id === b.package_id) || null,
        slot: slots.find(s => s.id === b.slot_id) || null,
        origin_branch: branches.find(br => br.id === b.origin_branch_id) || null,
        assigned_vehicle: enrichedVeh
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      bookings: enriched,
      has_assigned_hub: true
    });
  } catch (error) {
    console.error('[StaffController] getStaffBookings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve hub operations bookings.'
    });
  }
};

/**
 * 3. PUT /api/staff/bookings/:id/dispatch - Pre-trip key handover Clearance
 */
exports.dispatchStaffBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = req.user?.role;
    const assignedBranchId = req.user?.assigned_branch_id;

    const {
      dispatch_odometer,
      dispatch_fuel_percentage,
      dispatch_remarks,
      operator_notes
    } = req.body;

    if (hasImmutableBookingMutation(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Booking hub and assigned vehicle cannot be modified during dispatch.'
      });
    }

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    // Requirement 4 & 5: Server-side hub ownership verification
    if (userRole === 'staff') {
      if (!assignedBranchId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: No authorized hub assigned to your staff account.'
        });
      }

      if (booking.origin_branch_id !== assignedBranchId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: This booking belongs to another transit station hub.'
        });
      }
    }

    // Requirement 7: Enforce legal booking transitions via State Pattern (without mutating yet)
    const stateCtx = new BookingStateContext(booking);
    if (stateCtx.getStateName() !== 'confirmed') {
      stateCtx.dispatch();
    }

    let vehicle = null;
    if (booking.assigned_vehicle_id) {
      vehicle = await Vehicle.findOne({ id: booking.assigned_vehicle_id });
    }

    // Creational Pattern (Factory Method): polymorphic PreRentalInspection validation & prep
    const inspectionFactory = getInspectionFactory('pre_rental');
    const audit = inspectionFactory.executeInspectionAudit(
      {
        dispatch_odometer,
        dispatch_fuel_percentage,
        dispatch_remarks,
        operator_notes
      },
      { booking, vehicle, staffUserId: req.user?.id }
    );

    stateCtx.dispatch();
    Object.assign(booking, audit.bookingFields);

    if (vehicle) {
      Object.assign(vehicle, audit.vehicleFields);
      await vehicle.save();
    }

    await booking.save();

    if (
      audit.inspectionRecord &&
      mongoose.connection?.readyState === 1 &&
      VehicleInspection &&
      typeof VehicleInspection.create === 'function'
    ) {
      await VehicleInspection.create(audit.inspectionRecord).catch(err => {
        console.warn('[StaffController] Non-blocking pre-rental VehicleInspection log skipped:', err.message);
      });
    }

    return res.status(200).json({
      success: true,
      message: `Expedition ${booking.booking_reference_code} successfully dispatched. Vehicle is now on journey.`,
      booking
    });
  } catch (error) {
    if (error instanceof IllegalBookingStateTransitionError || error?.statusCode === 400) {
      return res.status(error.statusCode || 400).json({
        success: false,
        message: error.message
      });
    }
    console.error('[StaffController] dispatchStaffBooking error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to dispatch vehicle handover.'
    });
  }
};

/**
 * 4. PUT /api/staff/bookings/:id/return - Post-trip return check-in & inspection
 */
exports.returnStaffBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = req.user?.role;
    const assignedBranchId = req.user?.assigned_branch_id;

    const {
      return_odometer,
      return_fuel_percentage,
      return_remarks,
      vehicle_operational_status,
      operator_notes
    } = req.body;

    if (hasImmutableBookingMutation(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Booking hub and assigned vehicle cannot be modified during return check-in.'
      });
    }

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    // Requirement 4 & 5: Server-side hub ownership verification
    if (userRole === 'staff') {
      if (!assignedBranchId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: No authorized hub assigned to your staff account.'
        });
      }

      if (booking.origin_branch_id !== assignedBranchId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: This booking belongs to another transit station hub.'
        });
      }
    }

    // Requirement 7: Enforce legal booking transitions via State Pattern (without mutating yet)
    const stateCtx = new BookingStateContext(booking);
    if (stateCtx.getStateName() !== 'in_progress') {
      stateCtx.completeReturn();
    }

    // Creational Pattern (Factory Method): polymorphic PostRentalInspection validation & prep
    const inspectionFactory = getInspectionFactory('post_rental');
    const audit = inspectionFactory.executeInspectionAudit(
      {
        return_odometer,
        return_fuel_percentage,
        return_remarks,
        vehicle_operational_status,
        operator_notes
      },
      { booking, staffUserId: req.user?.id }
    );

    const targetStatus = audit.vehicleFields.operational_status;
    stateCtx.completeReturn();
    Object.assign(booking, audit.bookingFields);

    if (booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id },
        {
          $set: audit.vehicleFields
        }
      );
    }

    await booking.save();
    await releaseBookingAddOnStock(booking.id);

    if (
      audit.inspectionRecord &&
      mongoose.connection?.readyState === 1 &&
      VehicleInspection &&
      typeof VehicleInspection.create === 'function'
    ) {
      await VehicleInspection.create(audit.inspectionRecord).catch(err => {
        console.warn('[StaffController] Non-blocking post-rental VehicleInspection log skipped:', err.message);
      });
    }

    return res.status(200).json({
      success: true,
      message: `Return check-in completed for ${booking.booking_reference_code}. Vehicle marked as [${targetStatus}].`,
      booking
    });
  } catch (error) {
    if (error instanceof IllegalBookingStateTransitionError || error?.statusCode === 400) {
      return res.status(error.statusCode || 400).json({
        success: false,
        message: error.message
      });
    }
    console.error('[StaffController] returnStaffBooking error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to complete return check-in.'
    });
  }
};
