const mongoose = require('mongoose');
const {
  Package,
  PackageOriginBranch,
  PackageEligibleVehicle,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  Branch,
  VehicleModel,
  Vehicle,
  BookingProtection
} = require('../models');
const { isModelReady, releaseBookingAddOnStock } = require('../services/addon-inventory.service');
const { computePackagePricing } = require('../services/pricing.service');
const {
  verifyAndValidateRazorpayPayment,
  attemptAutomaticRefund
} = require('../services/payment.service');
const {
  generateBookingReference,
  isDuplicateKeyError,
  upsertPendingDrivingLicense,
  reserveSlotCapacityAtomically,
  releaseSlotCapacity,
  lockFirstAvailableVehicle,
  releaseVehicleLock,
  enrichCustomerBookings
} = require('../services/booking.service');
const {
  BookingStateContext,
  IllegalBookingStateTransitionError
} = require('../patterns/booking.state');

exports.createPackageBooking = async (req, res) => {
  try {
    const {
      package_id,
      slot_id,
      origin_branch_id,
      assigned_vehicle_id,
      number_of_travelers,
      gear_add_ons,
      deposit_option,
      driving_license,
      co_driver_name,
      co_driver_phone,
      special_requests,
      payment_id,
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature
    } = req.body;

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User authentication required.' });
    }
    if (!package_id || !slot_id) {
      return res.status(400).json({ success: false, message: 'Package ID and Departure Slot are required.' });
    }

    const payId = razorpay_payment_id || payment_id;
    if (!payId) {
      return res.status(400).json({ success: false, message: 'Razorpay Payment ID is required to complete booking.' });
    }

    const existingWithPayment = await PackageBooking.findOne({ payment_id: payId }).lean();
    if (existingWithPayment) {
      return res.status(409).json({
        success: false,
        message: 'This payment has already been applied to another booking.'
      });
    }

    const [pkg, slot] = await Promise.all([
      Package.findOne({ id: package_id }),
      PackageDepartureSlot.findOne({ id: slot_id })
    ]);

    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Package not found.' });
    }
    if (!slot || slot.package_id !== pkg.id) {
      return res.status(404).json({ success: false, message: 'Departure slot not found for this package.' });
    }

    let resolvedBranchId = origin_branch_id || slot.origin_branch_id;
    if (!resolvedBranchId) {
      const orig = await PackageOriginBranch.findOne({ package_id: pkg.id });
      resolvedBranchId = orig ? orig.branch_id : 'hub-baner-main';
    }

    const numTravelers = Math.max(1, parseInt(number_of_travelers, 10) || 1);
    const originBranch = await PackageOriginBranch.findOne({ package_id, branch_id: resolvedBranchId }).lean();
    let dbGearItems = [];
    if (Array.isArray(gear_add_ons) && gear_add_ons.length > 0) {
      const ids = gear_add_ons.map(item => item.add_on_id || item.id).filter(Boolean);
      dbGearItems = await PackageGearAddOn.find({ id: { $in: ids } }).lean();
    }

    const pricing = computePackagePricing({
      pkg,
      originBranch,
      numberOfTravelers: numTravelers,
      gearAddOns: gear_add_ons,
      dbGearItems,
      depositOption: deposit_option || 'standard'
    });

    const paymentVerification = await verifyAndValidateRazorpayPayment({
      orderId: razorpay_order_id,
      paymentId: payId,
      signature: razorpay_signature,
      expectedAmountInr: pricing.grand_total
    });

    if (!paymentVerification.valid) {
      return res.status(paymentVerification.statusCode || 400).json({
        success: false,
        message: paymentVerification.message || 'Payment verification failed.'
      });
    }

    const reservedSlot = await reserveSlotCapacityAtomically({
      slotId: slot.id,
      packageId: pkg.id,
      count: pricing.travelers
    });
    if (!reservedSlot) {
      const refundResult = await attemptAutomaticRefund({
        paymentId: payId,
        amountInr: pricing.grand_total,
        reason: 'Expedition slot capacity filled before booking finalization',
        notes: { package_id: pkg.id, slot_id: slot.id, user_id: userId }
      });
      return res.status(409).json({
        success: false,
        refund_initiated: refundResult.refunded,
        refund_id: refundResult.refund_id || null,
        message: refundResult.refunded
          ? `Selected departure slot filled up before booking completion. Automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
          : 'Selected departure slot does not have sufficient capacity. Please contact support if payment was debited.'
      });
    }

    let allocatedVehicleId = assigned_vehicle_id || null;
    let lockedVehicleInfo = null;
    const requestedSlotStart = slot.start_date ? new Date(slot.start_date) : null;
    const requestedSlotEnd = slot.end_date ? new Date(slot.end_date) : null;

    if (allocatedVehicleId) {
      const targetVeh = await Vehicle.findOne({ id: allocatedVehicleId }).lean();
      if (!targetVeh) {
        await releaseSlotCapacity({ slotId: slot.id, count: pricing.travelers });
        const refundResult = await attemptAutomaticRefund({
          paymentId: payId,
          amountInr: pricing.grand_total,
          reason: 'Requested expedition vehicle not found in fleet'
        });
        return res.status(404).json({
          success: false,
          refund_initiated: refundResult.refunded,
          refund_id: refundResult.refund_id || null,
          message: 'Requested vehicle not found in fleet.'
        });
      }
      if (['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(targetVeh.operational_status)) {
        await releaseSlotCapacity({ slotId: slot.id, count: pricing.travelers });
        const refundResult = await attemptAutomaticRefund({
          paymentId: payId,
          amountInr: pricing.grand_total,
          reason: `Requested vehicle ${targetVeh.license_plate_number} unavailable (${targetVeh.operational_status})`
        });
        return res.status(409).json({
          success: false,
          refund_initiated: refundResult.refunded,
          refund_id: refundResult.refund_id || null,
          message: refundResult.refunded
            ? `Requested vehicle (${targetVeh.license_plate_number}) is currently ${targetVeh.operational_status}. Automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
            : `Requested vehicle (${targetVeh.license_plate_number}) is currently in ${targetVeh.operational_status} and cannot be assigned.`
        });
      }

      lockedVehicleInfo = await lockFirstAvailableVehicle({
        candidateVehicles: [targetVeh],
        requestedStart: requestedSlotStart,
        requestedEnd: requestedSlotEnd
      });
      if (!lockedVehicleInfo) {
        await releaseSlotCapacity({ slotId: slot.id, count: pricing.travelers });
        const refundResult = await attemptAutomaticRefund({
          paymentId: payId,
          amountInr: pricing.grand_total,
          reason: `Requested vehicle ${targetVeh.license_plate_number} overlapping booking`
        });
        return res.status(409).json({
          success: false,
          refund_initiated: refundResult.refunded,
          refund_id: refundResult.refund_id || null,
          message: refundResult.refunded
            ? `Requested vehicle (${targetVeh.license_plate_number}) was committed to another booking. Automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
            : `Requested vehicle (${targetVeh.license_plate_number}) is already committed to an overlapping booking during this expedition.`
        });
      }
      allocatedVehicleId = lockedVehicleInfo.vehicle.id;
    } else {
      const eligibleModels = await PackageEligibleVehicle.find({ package_id: pkg.id }).lean();
      const eligibleModelIds = eligibleModels.map(em => em.vehicle_model_id);
      const candidateQuery = {
        operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] },
        ...(eligibleModelIds.length > 0 ? { model_id: { $in: eligibleModelIds } } : {})
      };

      let candidateVehicles = await Vehicle.find(candidateQuery).lean();
      if (candidateVehicles.length === 0) {
        candidateVehicles = await Vehicle.find({
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] }
        }).lean();
      }

      candidateVehicles.sort((a, b) => (a.branch_id === resolvedBranchId ? 0 : 1) - (b.branch_id === resolvedBranchId ? 0 : 1));
      lockedVehicleInfo = await lockFirstAvailableVehicle({
        candidateVehicles,
        requestedStart: requestedSlotStart,
        requestedEnd: requestedSlotEnd
      });
      allocatedVehicleId = lockedVehicleInfo ? lockedVehicleInfo.vehicle.id : null;
    }

    await upsertPendingDrivingLicense(userId, driving_license);

    let booking = null;
    let bookingRef = null;
    for (let refAttempt = 1; refAttempt <= 3; refAttempt++) {
      bookingRef = generateBookingReference('DM-EXP');
      try {
        booking = await PackageBooking.create({
          booking_reference_code: bookingRef,
          package_id: pkg.id,
          slot_id: slot.id,
          user_id: userId,
          origin_branch_id: resolvedBranchId,
          drop_branch_id: resolvedBranchId,
          legacy_hub_status: 'verified',
          assigned_vehicle_id: allocatedVehicleId,
          number_of_travelers: pricing.travelers,
          total_package_amount: pricing.grand_total,
          security_deposit_amount: pricing.security_deposit,
          payment_status: 'paid',
          payment_id: payId,
          razorpay_order_id: razorpay_order_id || null,
          razorpay_signature: razorpay_signature || null,
          booking_status: 'confirmed',
          special_requests: [
            special_requests,
            co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
            `Razorpay TXN: ${payId}`
          ].filter(Boolean).join(' | ')
        });
        break;
      } catch (createErr) {
        if (isDuplicateKeyError(createErr, 'payment_id')) {
          await releaseSlotCapacity({ slotId: slot.id, count: pricing.travelers });
          if (lockedVehicleInfo) {
            await releaseVehicleLock({ vehicleId: allocatedVehicleId, restoreStatus: lockedVehicleInfo.previousStatus });
          }
          return res.status(409).json({
            success: false,
            message: 'This payment has already been applied to another booking.'
          });
        }
        if (isDuplicateKeyError(createErr, 'booking_reference_code') && refAttempt < 3) {
          continue;
        }
        await releaseSlotCapacity({ slotId: slot.id, count: pricing.travelers });
        if (lockedVehicleInfo) {
          await releaseVehicleLock({ vehicleId: allocatedVehicleId, restoreStatus: lockedVehicleInfo.previousStatus });
        }
        await attemptAutomaticRefund({
          paymentId: payId,
          amountInr: pricing.grand_total,
          reason: 'Booking creation database error after payment capture'
        });
        throw createErr;
      }
    }

    if (allocatedVehicleId) {
      await releaseVehicleLock({ vehicleId: allocatedVehicleId });
    }

    if (pricing.resolved_addons.length > 0) {
      await PackageBookingAddOn.create(
        pricing.resolved_addons.map(ao => ({
          package_booking_id: booking.id,
          add_on_id: ao.add_on_id,
          branch_id: resolvedBranchId,
          quantity: ao.quantity,
          unit_price: ao.unit_price,
          name_snapshot: ao.name_snapshot,
          unit_price_snapshot: ao.unit_price_snapshot,
          pricing_type: ao.pricing_type || 'per_day',
          days: ao.days || pkg.duration_days || 1,
          line_total: ao.line_total != null ? ao.line_total : ao.unit_price * ao.quantity,
          stock_released_at: null
        }))
      );
    }

    return res.status(201).json({
      success: true,
      message: `Road-trip expedition booked! Reference: ${bookingRef}`,
      booking_reference_code: bookingRef,
      data: booking
    });
  } catch (error) {
    console.error('[PackageBookingsController] createPackageBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create package booking.' });
  }
};

exports.getMyPackageBookings = async (req, res) => {
  try {
    const userId = req.user.id;
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }

    const bookings = await PackageBooking.find({ user_id: userId }).sort({ created_at: -1 }).lean();
    const packageIds = bookings.map(b => b.package_id).filter(Boolean);
    const slotIds = bookings.map(b => b.slot_id).filter(Boolean);
    const branchIds = bookings.map(b => b.origin_branch_id).filter(Boolean);
    const vehicleIds = bookings.map(b => b.assigned_vehicle_id).filter(Boolean);
    const bookingIds = bookings.map(b => b.id);

    const [packages, vehicleModels, slots, branches, vehicles, bookingAddOns, gearItems, bookingProtections] = await Promise.all([
      Package.find({ id: { $in: packageIds } }).lean(),
      VehicleModel.find({ id: { $in: packageIds } }).lean(),
      PackageDepartureSlot.find({ id: { $in: slotIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      Vehicle.find({ id: { $in: vehicleIds } }).lean(),
      PackageBookingAddOn.find({ package_booking_id: { $in: bookingIds } }).lean(),
      PackageGearAddOn.find().lean(),
      isModelReady(BookingProtection, 'find')
        ? BookingProtection.find({ booking_id: { $in: bookingIds } }).lean()
        : Promise.resolve([])
    ]);

    const enriched = enrichCustomerBookings({
      bookings,
      packages,
      vehicleModels,
      slots,
      branches,
      vehicles,
      bookingAddOns,
      gearItems,
      bookingProtections
    });

    return res.status(200).json({ success: true, count: enriched.length, data: enriched });
  } catch (error) {
    console.error('[PackageBookingsController] getMyPackageBookings error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving your package bookings.' });
  }
};

exports.cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { cancellation_reason } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }
    if (booking.user_id !== userId) {
      return res.status(403).json({ success: false, message: 'Access denied: You do not have permission to cancel this booking.' });
    }

    const cancelCtx = new BookingStateContext(booking);
    if (!['confirmed', 'pending'].includes(cancelCtx.getStateName())) {
      cancelCtx.cancel();
    }

    let slot = null;
    let hoursBeforePickup = 999;

    if (booking.slot_id) {
      slot = await PackageDepartureSlot.findOne({ id: booking.slot_id });
      if (slot && slot.start_date) {
        hoursBeforePickup = (new Date(slot.start_date).getTime() - Date.now()) / (1000 * 60 * 60);
        if (hoursBeforePickup <= 0) {
          return res.status(400).json({
            success: false,
            message: 'Trip scheduled pick-up time has already passed. Online cancellation is no longer available.'
          });
        }
      }
    }

    const totalPaid = Number(booking.total_package_amount) || 0;
    const securityDeposit = Number(booking.security_deposit_amount) || 0;
    const rentalPaid = Math.max(0, totalPaid - securityDeposit);

    let refundPercentage = 100;
    let refundAmount = totalPaid;
    let deductionFee = 0;

    if (hoursBeforePickup < 24) {
      refundPercentage = 50;
      deductionFee = Math.round(rentalPaid * 0.50);
      refundAmount = (rentalPaid - deductionFee) + securityDeposit;
    }

    const reasonNote = cancellation_reason ? `Reason: ${cancellation_reason}. ` : '';
    const policyNote = hoursBeforePickup >= 24
      ? 'Full 100% refund calculated (cancelled >24h before trip). Refund queued for operational disbursement.'
      : `50% late-cancellation fee applied (₹${deductionFee} retained; ₹${refundAmount} refund queued).`;

    cancelCtx.cancel({
      note: `Cancelled by customer on ${new Date().toISOString()}. ${reasonNote}${policyNote}`
    });
    booking.refund_amount = refundAmount;
    booking.refund_status = refundAmount > 0 ? 'pending' : 'none';
    booking.deposit_settlement_status = 'held';
    booking.refund_processed_at = null;
    booking.refund_notes = `${reasonNote}${policyNote}`;

    await booking.save();

    if (booking.assigned_vehicle_id) {
      const otherActive = await PackageBooking.findOne({
        id: { $ne: booking.id },
        assigned_vehicle_id: booking.assigned_vehicle_id,
        booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
      });
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id, operational_status: { $in: ['reserved', 'rented'] } },
        { $set: { operational_status: otherActive ? 'reserved' : 'available', booking_lock_expires_at: null } }
      );
    }

    if (slot) {
      await releaseSlotCapacity({ slotId: slot.id, count: Number(booking.number_of_travelers) || 1 });
    }

    await releaseBookingAddOnStock(booking.id);

    return res.status(200).json({
      success: true,
      message: `Reservation ${booking.booking_reference_code} has been successfully cancelled. Your eligible refund of ₹${refundAmount.toLocaleString('en-IN')} is pending manual processing and has not yet been sent.`,
      data: {
        booking_id: booking.id,
        booking_reference_code: booking.booking_reference_code,
        booking_status: booking.booking_status,
        refund_amount: refundAmount,
        refund_percentage: refundPercentage,
        deduction_fee: deductionFee,
        refund_status: booking.refund_status,
        refund_notes: booking.refund_notes
      }
    });
  } catch (error) {
    if (error instanceof IllegalBookingStateTransitionError || error?.statusCode === 400) {
      return res.status(error.statusCode || 400).json({
        success: false,
        message: error.message
      });
    }
    console.error('[PackageBookingsController] cancelBooking error:', error);
    return res.status(500).json({ success: false, message: 'Server error while processing booking cancellation.' });
  }
};
