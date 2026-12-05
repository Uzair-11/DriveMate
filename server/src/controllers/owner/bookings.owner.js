const {
  User,
  UserDocument,
  DrivingLicense,
  Vehicle,
  VehicleModel,
  Branch,
  Package,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  BookingProtection
} = require('../../models');
const { signLicenseOrDocumentRecord } = require('../../config/imagekit');
const { isModelReady, releaseBookingAddOnStock } = require('../../services/addon-inventory.service');

function buildBookingProtectionSnapshot(protectionRow, bookingAddOns = []) {
  if (protectionRow) {
    return protectionRow;
  }
  const legacyZeroDep = bookingAddOns.find(a => a.add_on_id === 'addon-zero-dep');
  if (legacyZeroDep) {
    const rate = Number(legacyZeroDep.unit_price_snapshot ?? legacyZeroDep.unit_price) || 499;
    const days = Number(legacyZeroDep.days) || 1;
    return {
      plan_id: 'plan-zero-dep',
      name_snapshot: 'Zero-Dep Adventure',
      price_per_day_snapshot: rate,
      days,
      line_total: legacyZeroDep.line_total != null ? Number(legacyZeroDep.line_total) : rate * days,
      is_legacy: true
    };
  }
  return {
    plan_id: 'plan-standard',
    name_snapshot: 'Standard Cover',
    price_per_day_snapshot: 0,
    days: 1,
    line_total: 0,
    is_legacy: true
  };
}

exports.getBookings = async (req, res) => {
  try {
    const bookings = await PackageBooking.find().sort({ created_at: -1 }).lean();

    const userIds = bookings.map(b => b.user_id).filter(Boolean);
    const pkgIds = bookings.map(b => b.package_id).filter(Boolean);
    const slotIds = bookings.map(b => b.slot_id).filter(Boolean);
    const branchIds = bookings.map(b => b.origin_branch_id).filter(Boolean);
    const assignedVehicleIds = bookings.map(b => b.assigned_vehicle_id).filter(Boolean);
    const bookingIds = bookings.map(b => b.id).filter(Boolean);

    const [
      users, packages, slots, branches, assignedVehicles, licenses,
      documents, bookingAddOns, allVehicles, allModels, allGear, bookingProtections
    ] = await Promise.all([
      User.find({ id: { $in: userIds } }).lean(),
      Package.find({ id: { $in: pkgIds } }).lean(),
      PackageDepartureSlot.find({ id: { $in: slotIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      Vehicle.find({ id: { $in: assignedVehicleIds } }).lean(),
      DrivingLicense.find({ user_id: { $in: userIds } }).lean(),
      UserDocument.find({ user_id: { $in: userIds } }).lean(),
      PackageBookingAddOn.find({ package_booking_id: { $in: bookingIds } }).lean(),
      Vehicle.find().lean(),
      VehicleModel.find().lean(),
      PackageGearAddOn.find().lean(),
      isModelReady(BookingProtection, 'find')
        ? BookingProtection.find({ booking_id: { $in: bookingIds } }).lean()
        : Promise.resolve([])
    ]);

    const enriched = bookings.map(b => {
      const u = users.find(user => user.id === b.user_id) || {
        first_name: 'Driver',
        last_name: 'Explorer',
        email: 'customer@drivemate.in',
        phone_number: '+91 98765 43210',
        kyc_status: 'verified'
      };
      const dl = signLicenseOrDocumentRecord(licenses.find(l => l.user_id === b.user_id) || null);
      const docs = (documents.filter(d => d.user_id === b.user_id) || []).map(d => signLicenseOrDocumentRecord(d));
      let pkg = packages.find(p => p.id === b.package_id);
      if (!pkg) {
        const vm = allModels.find(m => m.id === b.package_id);
        pkg = vm
          ? { id: vm.id, title: `${vm.brand} ${vm.model_name}`, destination_region: 'Self-Drive Fleet', duration_days: 3 }
          : { title: 'Self-Drive Fleet Unit' };
      }
      const slot = slots.find(s => s.id === b.slot_id) || null;
      const originBranch = branches.find(br => br.id === b.origin_branch_id) || null;

      let assignedVehicle = null;
      if (b.assigned_vehicle_id) {
        const v = assignedVehicles.find(veh => veh.id === b.assigned_vehicle_id) || allVehicles.find(veh => veh.id === b.assigned_vehicle_id);
        if (v) {
          const m = allModels.find(mod => mod.id === v.model_id) || {};
          assignedVehicle = {
            ...v,
            model: m,
            brand_name: m.brand || 'DriveMate',
            model_name: m.model_name || 'Fleet Vehicle',
            registration_plate: v.license_plate_number,
            daily_km_limit: v.daily_km_limit !== undefined ? v.daily_km_limit : (m.daily_km_limit !== undefined ? m.daily_km_limit : 300),
            excess_km_charge: v.excess_km_charge !== undefined ? v.excess_km_charge : (m.excess_km_charge !== undefined ? m.excess_km_charge : 12),
            late_return_fee_hourly: v.late_return_fee_hourly !== undefined ? v.late_return_fee_hourly : (m.late_return_fee_hourly !== undefined ? m.late_return_fee_hourly : 250),
            fuel_policy: v.fuel_policy || m.fuel_policy || 'same_to_same',
            speed_governor_limit_kmh: v.speed_governor_limit_kmh || m.speed_governor_limit_kmh || 80,
            gps_device_imei: v.gps_device_imei || '',
            fastag_tag_id: v.fastag_tag_id || '',
            image_url: m.thumbnail_url || m.hero_image_url || '/images/fortuner_suv_india.jpg'
          };
        }
      }

      const rawBookingAddOns = bookingAddOns.filter(addon => addon.package_booking_id === b.id);
      const addOns = rawBookingAddOns
        .filter(addon => addon.add_on_id !== 'addon-zero-dep')
        .map(addon => {
          const gear = allGear.find(g => g.id === addon.add_on_id) || {};
          const unitPrice = addon.unit_price_snapshot != null ? addon.unit_price_snapshot : addon.unit_price;
          return {
            ...addon,
            name_snapshot: addon.name_snapshot || gear.item_name || gear.name || 'Expedition Gear',
            unit_price_snapshot: unitPrice,
            gear_name: addon.name_snapshot || gear.item_name || gear.name || 'Expedition Gear',
            description: gear.description || '',
            category: gear.category || 'Camping',
            icon: gear.icon_name || gear.icon || '🎒'
          };
        });

      const protectionRow = (bookingProtections || []).find(p => p.booking_id === b.id) || null;
      const protectionPlan = buildBookingProtectionSnapshot(protectionRow, rawBookingAddOns);

      const availableBranchVehicles = allVehicles
        .filter(v => (!b.origin_branch_id || v.branch_id === b.origin_branch_id) && (['available', 'reserved'].includes(v.operational_status) || v.id === b.assigned_vehicle_id))
        .map(v => {
          const m = allModels.find(mod => mod.id === v.model_id) || {};
          return {
            id: v.id,
            registration_plate: v.license_plate_number,
            brand: m.brand || 'DriveMate',
            model_name: m.model_name || 'Vehicle',
            color: v.color || 'Black',
            current_odometer: v.current_odometer_reading || 0,
            fuel_level: v.fuel_level_percentage || 100,
            status: v.operational_status,
            image_url: m.thumbnail_url || '/images/fortuner_suv_india.jpg'
          };
        });

      return {
        ...b,
        user: u,
        driving_license: dl,
        documents: docs,
        package: pkg,
        slot,
        origin_branch: originBranch,
        assigned_vehicle: assignedVehicle,
        protection_plan: protectionPlan,
        add_ons: addOns,
        available_branch_vehicles: availableBranchVehicles
      };
    });

    return res.status(200).json({ success: true, count: enriched.length, bookings: enriched });
  } catch (error) {
    console.error('[OwnerController] getBookings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve bookings.' });
  }
};

exports.getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await PackageBooking.findOne({ id }).lean() || await PackageBooking.findById(id).lean().catch(() => null);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Trip reservation not found.' });
    }

    const [
      user, pkg, slot, branch, dropBranch, assignedVehicle, license,
      documents, bookingAddOns, allGear, allModels, protectionRow
    ] = await Promise.all([
      User.findOne({ id: booking.user_id }).lean(),
      Package.findOne({ id: booking.package_id }).lean(),
      PackageDepartureSlot.findOne({ id: booking.slot_id }).lean(),
      Branch.findOne({ id: booking.origin_branch_id }).lean(),
      booking.drop_branch_id && booking.drop_branch_id !== booking.origin_branch_id
        ? Branch.findOne({ id: booking.drop_branch_id }).lean()
        : null,
      booking.assigned_vehicle_id ? Vehicle.findOne({ id: booking.assigned_vehicle_id }).lean() : null,
      DrivingLicense.findOne({ user_id: booking.user_id }).lean(),
      UserDocument.find({ user_id: booking.user_id }).lean(),
      PackageBookingAddOn.find({ package_booking_id: booking.id }).lean(),
      PackageGearAddOn.find().lean(),
      VehicleModel.find().lean(),
      isModelReady(BookingProtection, 'findOne')
        ? BookingProtection.findOne({ booking_id: booking.id }).lean()
        : Promise.resolve(null)
    ]);

    let assignedVehicleDetails = null;
    if (assignedVehicle) {
      const m = allModels.find(mod => mod.id === assignedVehicle.model_id) || {};
      assignedVehicleDetails = {
        ...assignedVehicle,
        model: m,
        brand_name: m.brand || 'DriveMate',
        model_name: m.model_name || 'Fleet Vehicle',
        registration_plate: assignedVehicle.license_plate_number,
        image_url: m.thumbnail_url || m.hero_image_url || '/images/fortuner_suv_india.jpg'
      };
    }

    const addOns = bookingAddOns
      .filter(addon => addon.add_on_id !== 'addon-zero-dep')
      .map(addon => {
        const gear = allGear.find(g => g.id === addon.add_on_id) || {};
        const unitPrice = addon.unit_price_snapshot != null ? addon.unit_price_snapshot : addon.unit_price;
        return {
          ...addon,
          name_snapshot: addon.name_snapshot || gear.item_name || gear.name || 'Expedition Gear',
          unit_price_snapshot: unitPrice,
          gear_name: addon.name_snapshot || gear.item_name || gear.name || 'Expedition Gear',
          description: gear.description || '',
          category: gear.category || 'Camping',
          icon: gear.icon_name || gear.icon || '🎒'
        };
      });

    const protectionPlan = buildBookingProtectionSnapshot(protectionRow, bookingAddOns);

    let availableBranchVehicles = [];
    if (booking.origin_branch_id) {
      const branchVehs = await Vehicle.find({
        branch_id: booking.origin_branch_id,
        operational_status: { $in: ['available', 'reserved'] }
      }).lean();
      availableBranchVehicles = branchVehs.map(v => {
        const m = allModels.find(mod => mod.id === v.model_id) || {};
        return {
          id: v.id,
          registration_plate: v.license_plate_number,
          brand: m.brand || 'DriveMate',
          model_name: m.model_name || 'Vehicle',
          color: v.color || 'Black',
          current_odometer: v.current_odometer_reading || 0,
          fuel_level: v.fuel_level_percentage || 100,
          status: v.operational_status,
          image_url: m.thumbnail_url || '/images/fortuner_suv_india.jpg'
        };
      });
    }

    return res.status(200).json({
      success: true,
      booking: {
        ...booking,
        user: user || { first_name: 'Driver', last_name: 'Explorer', email: 'customer@drivemate.in' },
        driving_license: signLicenseOrDocumentRecord(license),
        documents: (documents || []).map(d => signLicenseOrDocumentRecord(d)),
        package: pkg || { title: 'Curated Road Trip Expedition' },
        slot,
        departure_slot: slot,
        origin_branch: branch,
        drop_branch_id: booking.drop_branch_id || booking.origin_branch_id,
        drop_branch: dropBranch || branch,
        assigned_vehicle: assignedVehicleDetails,
        protection_plan: protectionPlan,
        add_ons: addOns,
        available_branch_vehicles: availableBranchVehicles
      }
    });
  } catch (error) {
    console.error('[OwnerController] getBookingById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve booking details.' });
  }
};

exports.assignVehicleToBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { vehicle_id } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    const previousVehicleId = booking.assigned_vehicle_id;

    if (vehicle_id) {
      const newVehicle = await Vehicle.findOne({ id: vehicle_id });
      if (!newVehicle) {
        return res.status(404).json({ success: false, message: 'Selected vehicle not found in fleet.' });
      }
      if (booking.origin_branch_id && newVehicle.branch_id !== booking.origin_branch_id) {
        return res.status(400).json({
          success: false,
          message: `Vehicle ${newVehicle.license_plate_number} is stationed at a different hub and cannot be assigned to a booking from another pick-up hub.`
        });
      }
      if (['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(newVehicle.operational_status)) {
        return res.status(409).json({
          success: false,
          message: `Vehicle ${newVehicle.license_plate_number} is currently ${newVehicle.operational_status} and cannot be assigned.`
        });
      }
      if (isModelReady(Branch, 'findOne')) {
        const assignedHub = await Branch.findOne({ id: newVehicle.branch_id, is_active: true }).lean();
        if (!assignedHub) {
          return res.status(400).json({
            success: false,
            message: `Vehicle ${newVehicle.license_plate_number} belongs to an inactive hub and cannot be assigned.`
          });
        }
      }

      const currentSlot = await PackageDepartureSlot.findOne({ id: booking.slot_id }).lean();
      if (currentSlot && currentSlot.start_date && currentSlot.end_date) {
        const reqStart = new Date(currentSlot.start_date);
        const reqEnd = new Date(currentSlot.end_date);

        const otherBookings = await PackageBooking.find({
          id: { $ne: booking.id },
          assigned_vehicle_id: vehicle_id,
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        }).select('id slot_id booking_reference_code').lean();

        if (otherBookings.length > 0) {
          const otherSlotIds = otherBookings.map(ob => ob.slot_id).filter(Boolean);
          const otherSlots = await PackageDepartureSlot.find({ id: { $in: otherSlotIds } }).lean();

          for (const ob of otherBookings) {
            const os = otherSlots.find(s => s.id === ob.slot_id);
            if (os && os.start_date && os.end_date) {
              const osStart = new Date(os.start_date);
              const osEnd = new Date(os.end_date);
              if (osStart < reqEnd && osEnd > reqStart) {
                return res.status(409).json({
                  success: false,
                  message: `Vehicle ${newVehicle.license_plate_number} has an overlapping booking (${ob.booking_reference_code}) during this schedule.`
                });
              }
            }
          }
        }
      }

      booking.assigned_vehicle_id = vehicle_id;
      newVehicle.operational_status = booking.booking_status === 'in_progress' ? 'rented' : 'reserved';
      await newVehicle.save();

      if (previousVehicleId && previousVehicleId !== vehicle_id) {
        await Vehicle.findOneAndUpdate({ id: previousVehicleId }, { $set: { operational_status: 'available' } });
      }
    } else {
      if (previousVehicleId) {
        await Vehicle.findOneAndUpdate({ id: previousVehicleId }, { $set: { operational_status: 'available' } });
      }
      booking.assigned_vehicle_id = null;
    }

    await booking.save();

    return res.status(200).json({
      success: true,
      message: vehicle_id ? 'Physical vehicle assigned successfully to reservation.' : 'Vehicle unassigned from reservation.',
      booking
    });
  } catch (error) {
    console.error('[OwnerController] assignVehicleToBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to assign vehicle.' });
  }
};

exports.dispatchBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { dispatch_odometer, dispatch_fuel_percentage, dispatch_remarks, dispatch_at, operator_notes } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    booking.booking_status = 'in_progress';
    booking.dispatch_at = dispatch_at ? new Date(dispatch_at) : new Date();
    if (dispatch_odometer !== undefined) booking.dispatch_odometer = Number(dispatch_odometer);
    if (dispatch_fuel_percentage !== undefined) booking.dispatch_fuel_percentage = Number(dispatch_fuel_percentage);
    if (dispatch_remarks) booking.dispatch_remarks = dispatch_remarks;
    if (operator_notes) booking.operator_notes = operator_notes;

    if (booking.assigned_vehicle_id) {
      const vUpdate = { operational_status: 'rented' };
      if (dispatch_odometer !== undefined) vUpdate.current_odometer_reading = Number(dispatch_odometer);
      if (dispatch_fuel_percentage !== undefined) vUpdate.fuel_level_percentage = Number(dispatch_fuel_percentage);
      await Vehicle.findOneAndUpdate({ id: booking.assigned_vehicle_id }, { $set: vUpdate });
    }

    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Expedition ${booking.booking_reference_code} dispatched! Vehicle is now active on journey.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] dispatchBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to dispatch booking.' });
  }
};

exports.checkInBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      return_odometer, return_fuel_percentage, return_remarks, returned_at,
      excess_km_travelled, excess_km_charge_amount, late_return_hours,
      late_return_fee_amount, damage_deduction_amount, damage_deduction_notes,
      vehicle_operational_status, operator_notes
    } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    booking.booking_status = 'completed';
    booking.returned_at = returned_at ? new Date(returned_at) : new Date();
    if (return_odometer !== undefined) booking.return_odometer = Number(return_odometer);
    if (return_fuel_percentage !== undefined) booking.return_fuel_percentage = Number(return_fuel_percentage);
    if (return_remarks) booking.return_remarks = return_remarks;
    if (excess_km_travelled !== undefined) booking.excess_km_travelled = Number(excess_km_travelled);
    if (excess_km_charge_amount !== undefined) booking.excess_km_charge_amount = Number(excess_km_charge_amount);
    if (late_return_hours !== undefined) booking.late_return_hours = Number(late_return_hours);
    if (late_return_fee_amount !== undefined) booking.late_return_fee_amount = Number(late_return_fee_amount);
    if (damage_deduction_amount !== undefined) booking.damage_deduction_amount = Number(damage_deduction_amount);
    if (damage_deduction_notes) booking.damage_deduction_notes = damage_deduction_notes;
    if (operator_notes) booking.operator_notes = operator_notes;

    if (booking.assigned_vehicle_id) {
      const vUpdate = { operational_status: vehicle_operational_status || 'available' };
      if (return_odometer !== undefined) vUpdate.current_odometer_reading = Number(return_odometer);
      if (return_fuel_percentage !== undefined) vUpdate.fuel_level_percentage = Number(return_fuel_percentage);
      await Vehicle.findOneAndUpdate({ id: booking.assigned_vehicle_id }, { $set: vUpdate });
    }

    await booking.save();
    await releaseBookingAddOnStock(booking.id);

    return res.status(200).json({
      success: true,
      message: `Return check-in completed for ${booking.booking_reference_code}. Trip marked as Completed.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] checkInBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete return check-in.' });
  }
};

exports.processBookingRefund = async (req, res) => {
  try {
    const { id } = req.params;
    const { refund_amount, refund_notes, deposit_settlement_status, payment_status, operator_notes } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const refAmt = Number(refund_amount || 0);
    booking.refund_amount = refAmt;
    booking.refund_status = 'processed';
    booking.refund_notes = refund_notes || `Security deposit settled. Refund amount: ₹${refAmt}`;
    booking.refund_processed_at = new Date();

    if (deposit_settlement_status) {
      booking.deposit_settlement_status = deposit_settlement_status;
    } else if (refAmt >= (booking.security_deposit_amount || 0)) {
      booking.deposit_settlement_status = 'refunded_full';
    } else if (refAmt > 0) {
      booking.deposit_settlement_status = 'partially_refunded';
    } else {
      booking.deposit_settlement_status = 'forfeited';
    }

    if (payment_status) {
      booking.payment_status = payment_status;
    } else if (refAmt > 0 && booking.payment_status === 'paid') {
      booking.payment_status = refAmt >= booking.total_package_amount ? 'refunded' : 'partially_refunded';
    }

    if (operator_notes) booking.operator_notes = operator_notes;
    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Refund of ₹${refAmt.toLocaleString('en-IN')} processed successfully for ${booking.booking_reference_code}.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] processBookingRefund error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process refund.' });
  }
};

const IMMUTABLE_BOOKING_HUB_FIELDS = ['origin_branch_id', 'pickup_hub', 'pickupHub', 'drop_branch_id', 'drop_hub', 'dropHub', 'drop_hub_id', 'dropHubId', 'return_branch_id'];

function hasImmutableHubMutation(body = {}) {
  return IMMUTABLE_BOOKING_HUB_FIELDS.some(field => Object.prototype.hasOwnProperty.call(body, field));
}

exports.updateBooking = async (req, res) => {
  try {
    if (hasImmutableHubMutation(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Pick-up hub (origin_branch_id) and drop-off hub (drop_branch_id) are immutable and cannot be modified on an existing booking.'
      });
    }
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'assigned_vehicle_id')) {
      return res.status(400).json({
        success: false,
        message: 'Use PUT /bookings/:id/assign-vehicle to reassign vehicles so hub and overlap checks run.'
      });
    }
    return exports.updateBookingStatus(req, res);
  } catch (error) {
    console.error('[OwnerController] updateBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update booking.' });
  }
};

exports.updateBookingStatus = async (req, res) => {
  try {
    if (hasImmutableHubMutation(req.body)) {
      return res.status(400).json({
        success: false,
        message: 'Pick-up hub (origin_branch_id) and drop-off hub (drop_branch_id) are immutable and cannot be modified on an existing booking.'
      });
    }
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'assigned_vehicle_id')) {
      return res.status(400).json({
        success: false,
        message: 'Use PUT /bookings/:id/assign-vehicle to reassign vehicles so hub and overlap checks run.'
      });
    }

    const { id } = req.params;
    const { booking_status, payment_status, operator_notes } = req.body;

    const updateObj = {};
    if (booking_status) updateObj.booking_status = booking_status;
    if (payment_status) updateObj.payment_status = payment_status;
    if (operator_notes !== undefined) updateObj.operator_notes = operator_notes;

    const booking = await PackageBooking.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    if (booking_status === 'cancelled' && booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id, operational_status: { $in: ['reserved', 'rented'] } },
        { $set: { operational_status: 'available' } }
      );
    }

    if (booking_status === 'cancelled' || booking_status === 'completed') {
      await releaseBookingAddOnStock(booking.id);
    }

    return res.status(200).json({
      success: true,
      message: `Booking status updated to ${booking_status || payment_status}.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] updateBookingStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update booking status.' });
  }
};

exports.reconcileBookingPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { reconciled_total_amount, gateway_payment_id, audit_reason } = req.body;

    if (!reconciled_total_amount || Number(reconciled_total_amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Valid reconciled total amount is required.' });
    }

    const booking = await PackageBooking.findOne({ $or: [{ id }, { booking_reference_code: id }] });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const previousAmount = booking.total_package_amount;
    const userEmail = req.user ? req.user.email : 'system-admin';
    const auditStamp = `[Audit Reconciliation ${new Date().toISOString()} by ${userEmail}]: Reconciled total from ₹${previousAmount} to ₹${reconciled_total_amount}. Reason: ${audit_reason || 'Gateway settlement reconciliation'}. Payment Ref: ${gateway_payment_id || booking.payment_id || 'N/A'}`;

    booking.total_package_amount = Number(reconciled_total_amount);
    if (gateway_payment_id) booking.payment_id = gateway_payment_id;
    booking.operator_notes = [booking.operator_notes, auditStamp].filter(Boolean).join(' | ');
    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Booking ${booking.booking_reference_code} reconciled successfully. Amount updated to ₹${booking.total_package_amount}.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] reconcileBookingPayment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reconcile booking payment.' });
  }
};
