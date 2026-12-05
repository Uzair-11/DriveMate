const crypto = require('crypto');
const {
  Vehicle,
  PackageBooking,
  PackageBookingAddOn,
  PackageGearAddOn,
  PackageDepartureSlot,
  BookingProtection,
  VehicleModel,
  Branch,
  FunnelEvent
} = require('../models');
const { getRazorpayConfig } = require('../config/env');
const {
  calculateRentalDurationDays,
  getBillingGraceMinutes,
  validateBookingSchedule,
  computeRentalPricing,
  normalizeIstDateString
} = require('../services/pricing.service');
const {
  isModelReady,
  normalizeAddonSelections,
  resolveSelectedProtectionPlan,
  validateAddOnsAndAcquireLocks,
  releaseAddOnStockLocks,
  releaseBookingAddOnStock
} = require('../services/addon-inventory.service');
const {
  createRazorpayOrder,
  verifyAndValidateRazorpayPayment,
  attemptAutomaticRefund
} = require('../services/payment.service');
const {
  generateBookingReference,
  isDuplicateKeyError,
  resolveVehicleModel,
  resolveRentalBranches,
  getOverlappingVehicleIds,
  validateDriverAndLicenseEligibility,
  upsertPendingDrivingLicense,
  releaseSlotCapacity,
  releaseExpiredHolds,
  supersedeUserPendingHolds,
  lockFirstAvailableVehicle,
  releaseVehicleLock,
  startTransactionIfSupported,
  formatHoldResponse
} = require('../services/booking.service');
const { BookingStateContext } = require('../patterns/booking.state');

// POST /api/fleet/reserve-hold - 10-minute exclusive vehicle hold & server-side Razorpay order
exports.reserveHold = async (req, res) => {
  let session = null;
  let useSession = false;
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Customer authentication required.' });
    }

    await releaseExpiredHolds();
    await supersedeUserPendingHolds(userId);

    const {
      vehicle_id,
      vehicleId,
      model_id,
      modelId,
      pickup_hub,
      pickupHub,
      origin_branch_id,
      drop_hub_id,
      dropHubId,
      drop_hub,
      dropHub,
      dropoff_hub,
      dropoffHub,
      return_branch_id,
      delivery_city,
      deliveryCity,
      delivery_pincode,
      deliveryPincode,
      delivery_address,
      deliveryAddress,
      delivery_requested,
      wantsDelivery,
      pickup_date,
      pickupDate,
      dropoff_date,
      dropoffDate,
      pickup_time,
      pickupTime,
      dropoff_time,
      dropoffTime,
      deposit_option = 'standard',
      protection_tier = 'basic',
      plan_id,
      protection_plan_id,
      selected_addons = [],
      addons,
      driving_license,
      date_of_birth,
      co_driver_name,
      co_driver_phone,
      special_requests
    } = req.body;

    const targetVehicleId = vehicle_id || vehicleId || null;
    const targetModelId = model_id || modelId || null;
    const pDate = pickup_date || pickupDate;
    const dDate = dropoff_date || dropoffDate;
    const rawPickupHub = pickup_hub || pickupHub || origin_branch_id || null;
    const rawDropHub = drop_hub_id || dropHubId || drop_hub || dropHub || dropoff_hub || dropoffHub || return_branch_id || null;
    const reqDeliveryCity = delivery_city || deliveryCity || null;
    const reqDeliveryPincode = delivery_pincode || deliveryPincode || null;
    const reqDeliveryAddress = delivery_address || deliveryAddress || '';
    const reqDeliveryFlag = Boolean(delivery_requested || wantsDelivery);

    if ((!targetModelId && !targetVehicleId) || !pDate || !dDate) {
      return res.status(400).json({ success: false, message: 'Vehicle (or Vehicle Model), Pick-up date, and Return date are required.' });
    }

    const pTime = pickup_time || pickupTime || '10:00';
    const dTime = dropoff_time || dropoffTime || '18:00';
    const sched = validateBookingSchedule({ pickupDate: pDate, dropoffDate: dDate, pickupTime: pTime, dropoffTime: dTime });
    if (!sched.valid) {
      return res.status(400).json({ success: false, message: sched.message });
    }

    const graceMinutes = await getBillingGraceMinutes();
    const {
      requestedStart,
      requestedEnd,
      rentalDays,
      actual_hours: actualHours,
      grace_minutes: appliedGraceMinutes,
      billing_reason: billingReason
    } = calculateRentalDurationDays(pDate, dDate, pTime, dTime, graceMinutes);

    await validateDriverAndLicenseEligibility({
      userId,
      reqUser: req.user,
      bodyDob: date_of_birth,
      drivingLicense: driving_license,
      requestedStart,
      requestedEnd
    });

    let explicitPhysicalVehicle = null;
    if (targetVehicleId) {
      explicitPhysicalVehicle = await Vehicle.findOne({ id: targetVehicleId }).lean();
      if (!explicitPhysicalVehicle) {
        return res.status(404).json({ success: false, message: 'Selected physical vehicle not found.' });
      }
      if (['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(explicitPhysicalVehicle.operational_status)) {
        return res.status(409).json({
          success: false,
          message: `Vehicle ${explicitPhysicalVehicle.license_plate_number || targetVehicleId} is currently ${explicitPhysicalVehicle.operational_status}.`
        });
      }
    }

    const model = await resolveVehicleModel(explicitPhysicalVehicle ? explicitPhysicalVehicle.model_id : targetModelId);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Requested vehicle model not found.' });
    }

    const branchResolution = await resolveRentalBranches({
      physicalVehicle: explicitPhysicalVehicle,
      modelId: model.id,
      pickupHub: rawPickupHub,
      dropHub: rawDropHub,
      deliveryCity: reqDeliveryCity,
      deliveryPincode: reqDeliveryPincode,
      deliveryAddress: reqDeliveryAddress,
      deliveryRequested: reqDeliveryFlag
    });
    if (branchResolution.errorStatus) {
      return res.status(branchResolution.errorStatus).json({
        success: false,
        message: branchResolution.message
      });
    }
    const { pickupBranch, dropBranch } = branchResolution;

    if (explicitPhysicalVehicle) {
      const overlaps = await getOverlappingVehicleIds({
        candidateVehicleIds: [explicitPhysicalVehicle.id],
        requestedStart,
        requestedEnd
      });
      if (overlaps.has(explicitPhysicalVehicle.id)) {
        return res.status(409).json({
          success: false,
          message: `Vehicle ${explicitPhysicalVehicle.license_plate_number || explicitPhysicalVehicle.id} is already reserved or booked for overlapping dates (${pDate} to ${dDate}).`
        });
      }
    }

    const selectedPlan = await resolveSelectedProtectionPlan({
      planId: plan_id || protection_plan_id || null,
      protectionTier: protection_tier || null
    });
    const normalizedAddons = normalizeAddonSelections(req.body);
    const { dbAddons } = await validateAddOnsAndAcquireLocks({
      normalizedSelections: normalizedAddons,
      branchId: pickupBranch.id,
      vehicleType: model.category_id || model.body_type || null,
      requestedStart,
      requestedEnd,
      enforceBranchStock: true,
      acquireLocks: false
    });

    const isDoorstepDelivery = Boolean(reqDeliveryFlag || (reqDeliveryAddress && String(reqDeliveryAddress).trim()));
    const deliveryFee = isDoorstepDelivery ? Math.max(0, Number(pickupBranch?.delivery_fee || 0)) : 0;

    const pricing = computeRentalPricing({
      model,
      selectedAddons: normalizedAddons,
      dbAddons,
      selectedPlan,
      protectionTier: protection_tier,
      depositOption: deposit_option,
      rentalDays,
      deliveryFee,
      actualHours,
      graceMinutes: appliedGraceMinutes,
      billingReason
    });

    const holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const bookingRef = generateBookingReference('DM-RENT');
    const receiptId = `rcpt_${bookingRef}_${crypto.randomInt(100, 1000)}`;

    const { key_id, order } = await createRazorpayOrder({
      amountInr: pricing.grand_total,
      receipt: receiptId,
      notes: {
        booking_reference: bookingRef,
        user_id: userId,
        model_name: model.model_name
      },
      userId
    });

    let allocatedVehicle = null;
    let booking = null;
    const MAX_RETRIES = 3;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const txn = await startTransactionIfSupported();
      session = txn.session;
      useSession = txn.useSession;
      let acquiredAddonLocks = [];

      try {
        const candQuery = Vehicle.find({
          ...(explicitPhysicalVehicle ? { id: explicitPhysicalVehicle.id } : { model_id: model.id, branch_id: pickupBranch.id }),
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] }
        });
        if (useSession && session) candQuery.session(session);
        const candidateVehicles = await candQuery.lean();

        if (candidateVehicles.length === 0) {
          if (useSession && session) await session.abortTransaction();
          return res.status(409).json({
            success: false,
            message: `No operational vehicles for ${model.brand} ${model.model_name} are stationed at the selected pickup hub (${pickupBranch.branch_name || pickupBranch.city}).`
          });
        }

        const lockResult = await lockFirstAvailableVehicle({
          candidateVehicles,
          requestedStart,
          requestedEnd,
          session: useSession ? session : null
        });

        if (!lockResult) {
          if (useSession && session) await session.abortTransaction();
          return res.status(409).json({
            success: false,
            message: `All ${model.brand} ${model.model_name} vehicles at ${pickupBranch.branch_name || pickupBranch.city} are currently reserved or booked for the selected dates (${pDate} to ${dDate}).`
          });
        }

        const addonLockRes = await validateAddOnsAndAcquireLocks({
          normalizedSelections: normalizedAddons,
          branchId: pickupBranch.id,
          vehicleType: model.category_id || model.body_type || null,
          requestedStart,
          requestedEnd,
          enforceBranchStock: true,
          acquireLocks: true,
          session: useSession ? session : null
        });
        acquiredAddonLocks = addonLockRes.acquiredLocks || [];

        const locked = lockResult.vehicle;
        const slotData = {
          id: `slot-rental-${bookingRef.toLowerCase()}`,
          package_id: model.id,
          origin_branch_id: pickupBranch.id,
          start_date: requestedStart,
          end_date: requestedEnd,
          available_slots: 0,
          max_capacity: 1,
          booked_count: 1,
          status: 'full'
        };
        if (useSession && session) {
          await PackageDepartureSlot.create([slotData], { session });
        } else {
          await PackageDepartureSlot.create(slotData);
        }

        const bookingData = {
          booking_reference_code: bookingRef,
          package_id: model.id,
          slot_id: slotData.id,
          user_id: userId,
          origin_branch_id: pickupBranch.id,
          drop_branch_id: dropBranch.id,
          delivery_city: branchResolution.deliveryCity,
          delivery_pincode: reqDeliveryPincode || '',
          delivery_address: reqDeliveryAddress,
          legacy_hub_status: 'verified',
          assigned_vehicle_id: locked.id,
          number_of_travelers: 1,
          total_package_amount: pricing.grand_total,
          security_deposit_amount: pricing.security_deposit,
          payment_status: 'pending',
          booking_status: 'pending',
          hold_expires_at: holdExpiresAt,
          razorpay_order_id: order.id,
          co_driver_name: co_driver_name || '',
          co_driver_phone: co_driver_phone || '',
          delivery_fee: pricing.delivery_fee || 0,
          actual_hours: pricing.actual_hours ?? null,
          billable_days: pricing.billable_days ?? pricing.rental_days,
          grace_minutes: pricing.grace_minutes ?? 60,
          billing_reason: pricing.billing_reason || '',
          special_requests: [
            special_requests,
            co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
            pricing.resolved_protection && pricing.resolved_protection.price_per_day_snapshot > 0
              ? `${pricing.resolved_protection.name_snapshot} Protection Included`
              : ''
          ].filter(Boolean).join(' | ')
        };

        const addOnDocs = pricing.resolved_addons.map(ao => ({
          add_on_id: ao.add_on_id,
          branch_id: pickupBranch.id,
          quantity: ao.quantity,
          unit_price: ao.unit_price,
          name_snapshot: ao.name_snapshot,
          unit_price_snapshot: ao.unit_price_snapshot,
          pricing_type: ao.pricing_type,
          days: ao.days,
          line_total: ao.line_total,
          stock_released_at: null
        }));

        if (useSession && session) {
          const [createdBooking] = await PackageBooking.create([bookingData], { session });
          booking = createdBooking;

          if (pricing.resolved_protection && isModelReady(BookingProtection, 'create')) {
            await BookingProtection.create([{
              booking_id: booking.id,
              plan_id: pricing.resolved_protection.plan_id,
              name_snapshot: pricing.resolved_protection.name_snapshot,
              description_snapshot: pricing.resolved_protection.description_snapshot,
              price_per_day_snapshot: pricing.resolved_protection.price_per_day_snapshot,
              days: pricing.resolved_protection.days,
              line_total: pricing.resolved_protection.line_total
            }], { session }).catch(() => {});
          }

          if (addOnDocs.length > 0) {
            await PackageBookingAddOn.insertMany(
              addOnDocs.map(doc => ({ ...doc, package_booking_id: booking.id })),
              { session }
            );
          }

          await session.commitTransaction();
        } else {
          booking = await PackageBooking.create(bookingData);
          if (pricing.resolved_protection && isModelReady(BookingProtection, 'create')) {
            await BookingProtection.create({
              booking_id: booking.id,
              plan_id: pricing.resolved_protection.plan_id,
              name_snapshot: pricing.resolved_protection.name_snapshot,
              description_snapshot: pricing.resolved_protection.description_snapshot,
              price_per_day_snapshot: pricing.resolved_protection.price_per_day_snapshot,
              days: pricing.resolved_protection.days,
              line_total: pricing.resolved_protection.line_total
            }).catch(() => {});
          }
          if (addOnDocs.length > 0) {
            await PackageBookingAddOn.insertMany(
              addOnDocs.map(doc => ({ ...doc, package_booking_id: booking.id }))
            );
          }
          await releaseVehicleLock({ vehicleId: locked.id });
        }

        allocatedVehicle = locked;
        break;
      } catch (txnError) {
        if (useSession && session) {
          try { await session.abortTransaction(); } catch (e) {}
        }
        if (txnError.statusCode === 400 || txnError.statusCode === 409) {
          throw txnError;
        }
        if (attempt === MAX_RETRIES) throw txnError;
        await new Promise(r => setTimeout(r, 100 * attempt));
      } finally {
        await releaseAddOnStockLocks(acquiredAddonLocks);
        if (session) {
          try { session.endSession(); } catch (e) {}
          session = null;
        }
      }
    }

    if (isModelReady(FunnelEvent, 'create')) {
      FunnelEvent.create({
        id: crypto.randomUUID(),
        event_type: 'hold_created',
        model_id: model.id,
        branch_id: pickupBranch.id,
        booking_id: booking.id,
        user_id: userId,
        step: 4,
        metadata: { grand_total: pricing.grand_total, rental_days: pricing.rental_days }
      }).catch(() => {});
    }

    return res.status(201).json(formatHoldResponse({
      booking,
      bookingRef,
      allocatedVehicle,
      model,
      holdExpiresAt,
      pricing,
      key_id,
      order
    }));
  } catch (error) {
    if (session) {
      try { await session.abortTransaction(); } catch (e) {}
      try { session.endSession(); } catch (e) {}
    }
    console.error('[FleetHoldController] reserveHold error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to reserve vehicle hold.'
    });
  }
};

// POST /api/fleet/confirm-booking - Confirm Reservation Hold with Verified Payment & Exact Amount
exports.confirmBooking = async (req, res) => {
  try {
    const userId = req.user?.id;
    const userRole = req.user?.role;
    const {
      booking_id,
      booking_reference_code,
      payment_id,
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature,
      driving_license,
      date_of_birth,
      co_driver_name,
      co_driver_phone,
      special_requests
    } = req.body;

    const lookupId = booking_id || booking_reference_code || req.params?.id;
    if (!lookupId) {
      return res.status(400).json({ success: false, message: 'Booking ID or Reference Code is required.' });
    }

    const booking = await PackageBooking.findOne({
      $or: [{ id: lookupId }, { booking_reference_code: lookupId }]
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation hold not found.' });
    }

    if (booking.user_id && userId && booking.user_id !== userId && userRole !== 'admin' && userRole !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: This reservation does not belong to your user account.'
      });
    }

    if (booking.booking_status === 'confirmed' && booking.payment_status === 'paid') {
      return res.status(200).json({
        success: true,
        message: `Booking ${booking.booking_reference_code} is already confirmed.`,
        booking_reference_code: booking.booking_reference_code,
        booking
      });
    }

    await validateDriverAndLicenseEligibility({
      userId: booking.user_id || userId,
      reqUser: req.user,
      bodyDob: date_of_birth,
      drivingLicense: driving_license,
      requestedStart: booking.trip_start_date,
      requestedEnd: booking.trip_end_date
    });

    const payId = razorpay_payment_id || payment_id;
    const orderId = razorpay_order_id || booking.razorpay_order_id;

    if (!payId) {
      return res.status(400).json({ success: false, message: 'Payment ID is required to confirm reservation.' });
    }

    if (razorpay_order_id && booking.razorpay_order_id && razorpay_order_id !== booking.razorpay_order_id) {
      return res.status(400).json({
        success: false,
        message: 'Order ID discrepancy: The provided Razorpay order does not match this reservation.'
      });
    }

    const replayBooking = await PackageBooking.findOne({
      payment_id: payId,
      id: { $ne: booking.id }
    }).lean();
    if (replayBooking) {
      return res.status(409).json({
        success: false,
        message: 'This payment ID has already been used for another booking.'
      });
    }

    const paymentVerification = await verifyAndValidateRazorpayPayment({
      orderId,
      paymentId: payId,
      signature: razorpay_signature,
      expectedAmountInr: booking.total_package_amount
    });

    if (!paymentVerification.valid) {
      return res.status(paymentVerification.statusCode || 400).json({
        success: false,
        message: paymentVerification.message || 'Payment signature or amount verification failed.'
      });
    }

    const isHoldExpired = booking.booking_status === 'cancelled' ||
      (booking.hold_expires_at && new Date() > new Date(booking.hold_expires_at));

    if (isHoldExpired && booking.assigned_vehicle_id) {
      const collision = await PackageBooking.findOne({
        id: { $ne: booking.id },
        assigned_vehicle_id: booking.assigned_vehicle_id,
        booking_status: { $in: ['confirmed', 'in_progress'] }
      });

      if (collision) {
        const refundResult = await attemptAutomaticRefund({
          paymentId: payId,
          amountInr: booking.total_package_amount,
          reason: `Hold expired and vehicle reassigned to ${collision.booking_reference_code || collision.id}`
        });

        const collisionCtx = new BookingStateContext(booking);
        booking.payment_id = payId;
        if (refundResult.refunded) {
          booking.payment_status = 'refunded';
          collisionCtx.cancel({ allowIdempotent: true });
          booking.refund_amount = booking.total_package_amount;
          booking.refund_status = 'processed';
          booking.refund_processed_at = new Date();
          booking.refund_notes = `Automatic Razorpay refund (${refundResult.refund_id || 'issued'}) processed after expired hold vehicle collision.`;
        } else {
          booking.payment_status = 'paid';
          collisionCtx.markPendingReconciliation();
          booking.refund_status = 'pending';
        }

        booking.operator_notes = [
          booking.operator_notes,
          `Late payment received (${payId}) after hold expired at ${booking.hold_expires_at?.toISOString() || 'N/A'}. Vehicle reallocated to ${collision.booking_reference_code || collision.id}.`
        ].filter(Boolean).join(' | ');
        await booking.save();
        if (booking.booking_status === 'cancelled') {
          await releaseBookingAddOnStock(booking.id);
        }

        return res.status(409).json({
          success: false,
          refund_initiated: refundResult.refunded,
          refund_id: refundResult.refund_id || null,
          requires_reconciliation: !refundResult.refunded,
          message: refundResult.refunded
            ? `Your 10-minute hold window expired and the vehicle was reallocated. An automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
            : 'Your payment was received, but the 10-minute hold window expired and the vehicle was reallocated. Our concierge team has been notified to reallocate or refund immediately.'
        });
      }
    }

    await upsertPendingDrivingLicense(userId, driving_license);

    const slot = await PackageDepartureSlot.findOne({ id: booking.slot_id });
    let rentalDays = 1;
    if (slot && slot.start_date && slot.end_date) {
      const diffMs = new Date(slot.end_date).getTime() - new Date(slot.start_date).getTime();
      rentalDays = Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));
    }

    const confirmCtx = new BookingStateContext(booking);
    confirmCtx.confirmPayment({ allowExpiredHoldRecovery: !isHoldExpired ? false : true });
    booking.payment_id = payId;
    booking.razorpay_order_id = orderId;
    booking.razorpay_signature = razorpay_signature || booking.razorpay_signature;
    booking.special_requests = [
      booking.special_requests,
      special_requests,
      co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
      `Razorpay TXN: ${payId}`
    ].filter(Boolean).join(' | ');

    try {
      await booking.save();
    } catch (saveErr) {
      if (isDuplicateKeyError(saveErr, 'payment_id')) {
        return res.status(409).json({
          success: false,
          message: 'This payment ID has already been used for another booking.'
        });
      }
      throw saveErr;
    }

    if (booking.slot_id) {
      await PackageDepartureSlot.findOneAndUpdate(
        { id: booking.slot_id },
        { $set: { status: 'full', booked_count: Number(booking.number_of_travelers) || 1 } }
      );
    }

    if (booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id },
        { $set: { operational_status: 'reserved', booking_lock_expires_at: null } }
      );
    }

    if (isModelReady(FunnelEvent, 'create')) {
      FunnelEvent.create({
        id: crypto.randomUUID(),
        event_type: 'paid',
        model_id: booking.package_id,
        branch_id: booking.origin_branch_id,
        booking_id: booking.id,
        user_id: booking.user_id || userId,
        step: 5,
        metadata: { grand_total: booking.total_package_amount }
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: `Reservation confirmed! Reference: ${booking.booking_reference_code}`,
      booking_reference_code: booking.booking_reference_code,
      booking: {
        ...booking.toObject(),
        rental_days: rentalDays
      }
    });
  } catch (error) {
    console.error('[FleetHoldController] confirmBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to confirm booking reservation.' });
  }
};

// POST /api/fleet/release-hold
exports.releaseHold = async (req, res) => {
  try {
    const { booking_id } = req.body;
    if (!booking_id) {
      return res.status(400).json({ success: false, message: 'Booking ID is required.' });
    }
    const booking = await PackageBooking.findOne({
      $or: [{ id: booking_id }, { booking_reference_code: booking_id }],
      booking_status: 'pending'
    });
    if (!booking) {
      return res.status(200).json({ success: true, message: 'No active pending hold found.' });
    }
    if (booking.user_id && req.user?.id && booking.user_id !== req.user.id && !['admin', 'owner'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Unauthorized: Cannot release another user hold.' });
    }

    const releaseCtx = new BookingStateContext(booking);
    releaseCtx.cancel({ note: 'Hold released by user checkout cancellation' });
    await booking.save();

    await releaseBookingAddOnStock(booking.id);

    if (booking.slot_id) {
      await releaseSlotCapacity({ slotId: booking.slot_id, count: Number(booking.number_of_travelers) || 1 });
    }

    if (booking.assigned_vehicle_id) {
      const otherActive = await PackageBooking.findOne({
        id: { $ne: booking.id },
        assigned_vehicle_id: booking.assigned_vehicle_id,
        booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
      });
      if (!otherActive) {
        await Vehicle.findOneAndUpdate(
          { id: booking.assigned_vehicle_id, operational_status: 'reserved' },
          { $set: { operational_status: 'available', booking_lock_expires_at: null } }
        );
      }
    }

    return res.status(200).json({ success: true, message: 'Reservation hold released successfully.' });
  } catch (error) {
    console.error('[FleetHoldController] releaseHold error:', error);
    return res.status(500).json({ success: false, message: 'Failed to release reservation hold.' });
  }
};

// GET /api/fleet/holds/active
exports.getActiveHold = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (!isModelReady(PackageBooking, 'findOne')) {
      return res.status(200).json({ success: true, active_hold: null, expired_hold: null });
    }

    const query = { user_id: userId, booking_status: 'pending' };
    if (req.query.model_id) {
      query.package_id = String(req.query.model_id).trim();
    }

    const pending = await PackageBooking.findOne(query).sort({ created_at: -1 });
    if (!pending) {
      return res.status(200).json({ success: true, active_hold: null, expired_hold: null });
    }

    const now = new Date();
    const expiresAt = pending.hold_expires_at ? new Date(pending.hold_expires_at) : null;
    if (expiresAt && expiresAt <= now) {
      const expiredCtx = new BookingStateContext(pending);
      expiredCtx.expireHold('Hold expired prior to resume check');
      await pending.save();
      await releaseBookingAddOnStock(pending.id);
      if (pending.slot_id) {
        await releaseSlotCapacity({ slotId: pending.slot_id, count: Number(pending.number_of_travelers) || 1 });
      }
      if (pending.assigned_vehicle_id) {
        await Vehicle.findOneAndUpdate(
          { id: pending.assigned_vehicle_id, operational_status: 'reserved' },
          { $set: { operational_status: 'available', booking_lock_expires_at: null } }
        ).catch(() => {});
      }
      return res.status(200).json({
        success: true,
        active_hold: null,
        expired_hold: {
          booking_id: pending.id,
          booking_reference_code: pending.booking_reference_code,
          model_id: pending.package_id,
          expired_at: expiresAt.toISOString()
        }
      });
    }

    const [model, branch, addons, prot] = await Promise.all([
      isModelReady(VehicleModel, 'findOne') ? VehicleModel.findOne({ id: pending.package_id }).lean() : Promise.resolve(null),
      isModelReady(Branch, 'findOne') ? Branch.findOne({ id: pending.origin_branch_id }).lean() : Promise.resolve(null),
      isModelReady(PackageBookingAddOn, 'find') ? PackageBookingAddOn.find({ package_booking_id: pending.id }).lean() : Promise.resolve([]),
      isModelReady(BookingProtection, 'findOne') ? BookingProtection.findOne({ booking_id: pending.id }).lean() : Promise.resolve(null)
    ]);

    const remainingSeconds = expiresAt
      ? Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000))
      : 0;

    const toIstHHMM = (d) => {
      if (!d) return '10:00';
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date(d));
    };

    const billableDays = Number(pending.billable_days || 1);
    const dailyRate = Number(model?.base_daily_rate || 0);
    const baseRentalTotal = dailyRate * billableDays;
    const addonsTotal = (addons || []).reduce((s, a) => s + Number(a.line_total || (Number(a.unit_price_at_booking || 0) * (Number(a.quantity) || 1) * (a.pricing_type === 'flat' ? 1 : billableDays))), 0);
    const protectionTotal = Number(prot?.line_total || 0);
    const deliveryFee = Number(pending.delivery_fee || 0);
    const securityDeposit = Number(pending.security_deposit_amount || 0);
    const taxableAmount = baseRentalTotal + addonsTotal + protectionTotal + deliveryFee;
    const gstAmount = Math.max(0, Number(pending.total_package_amount || 0) - taxableAmount - securityDeposit);

    const { key_id } = getRazorpayConfig();

    return res.status(200).json({
      success: true,
      expired_hold: null,
      active_hold: {
        booking_id: pending.id,
        booking_reference_code: pending.booking_reference_code,
        model_id: pending.package_id,
        vehicle_name: model ? `${model.brand} ${model.model_name}` : 'Selected Vehicle',
        assigned_vehicle_id: pending.assigned_vehicle_id,
        origin_branch_id: pending.origin_branch_id,
        drop_branch_id: pending.drop_branch_id || pending.origin_branch_id,
        branch_name: branch?.branch_name || null,
        pickup_date: normalizeIstDateString(pending.trip_start_date),
        dropoff_date: normalizeIstDateString(pending.trip_end_date),
        pickup_time: toIstHHMM(pending.trip_start_date),
        dropoff_time: toIstHHMM(pending.trip_end_date),
        hold_expires_at: expiresAt ? expiresAt.toISOString() : null,
        remaining_seconds: remainingSeconds,
        delivery_address: pending.delivery_address || '',
        delivery_pincode: pending.delivery_pincode || '',
        delivery_fee: deliveryFee,
        co_driver_name: pending.co_driver_name || '',
        co_driver_phone: pending.co_driver_phone || '',
        special_requests: pending.special_requests || '',
        pricing: {
          rental_days: billableDays,
          billable_days: billableDays,
          actual_hours: pending.actual_hours ?? null,
          grace_minutes: pending.grace_minutes ?? 60,
          billing_reason: pending.billing_reason || '',
          daily_rate: dailyRate,
          base_rental_total: baseRentalTotal,
          addons_total: addonsTotal,
          protection_total: protectionTotal,
          delivery_fee: deliveryFee,
          protection_plan: prot || null,
          addons: addons || [],
          taxable_amount: taxableAmount,
          gst_amount: gstAmount,
          security_deposit: securityDeposit,
          grand_total: Number(pending.total_package_amount || 0)
        },
        razorpay: {
          key_id,
          order_id: pending.razorpay_order_id,
          amount: Math.round(Number(pending.total_package_amount || 0) * 100),
          currency: 'INR'
        }
      }
    });
  } catch (error) {
    console.error('[FleetHoldController] getActiveHold error:', error);
    return res.status(500).json({ success: false, message: 'Failed to inspect active reservation hold.' });
  }
};

// POST /api/fleet/funnel-events
exports.logFunnelEvent = async (req, res) => {
  try {
    const { event_type, model_id, branch_id, booking_id, step, metadata } = req.body || {};
    const allowedTypes = ['step_viewed', 'quote_failed', 'hold_created', 'payment_dismissed', 'paid'];
    if (!event_type || !allowedTypes.includes(event_type)) {
      return res.status(400).json({ success: false, message: 'Invalid funnel event_type.' });
    }

    if (isModelReady(FunnelEvent, 'create')) {
      await FunnelEvent.create({
        id: crypto.randomUUID(),
        event_type,
        model_id: model_id || null,
        branch_id: branch_id || null,
        booking_id: booking_id || null,
        user_id: req.user?.id || null,
        step: step !== undefined && step !== null ? Number(step) : null,
        metadata: metadata && typeof metadata === 'object' ? metadata : {}
      });
    }

    return res.status(201).json({ success: true });
  } catch (error) {
    console.error('[FleetHoldController] logFunnelEvent error:', error);
    return res.status(500).json({ success: false, message: 'Failed to log checkout funnel event.' });
  }
};

exports.getRazorpayConfig = getRazorpayConfig;
