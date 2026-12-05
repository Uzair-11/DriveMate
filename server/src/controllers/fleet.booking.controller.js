const {
  Vehicle,
  PackageBooking,
  PackageBookingAddOn,
  PackageGearAddOn,
  PackageDepartureSlot,
  BookingProtection
} = require('../models');
const { getRazorpayConfig } = require('../config/env');
const {
  calculateRentalDurationDays,
  getBillingGraceMinutes,
  validateBookingSchedule,
  computeRentalPricing
} = require('../services/pricing.service');
const {
  isModelReady,
  normalizeAddonSelections,
  resolveSelectedProtectionPlan,
  validateAddOnsAndAcquireLocks,
  releaseAddOnStockLocks
} = require('../services/addon-inventory.service');
const {
  verifyAndValidateRazorpayPayment,
  attemptAutomaticRefund
} = require('../services/payment.service');
const {
  generateBookingReference,
  isDuplicateKeyError,
  resolveVehicleModel,
  resolveRentalBranches,
  validateDriverAndLicenseEligibility,
  upsertPendingDrivingLicense,
  releaseExpiredHolds,
  findFirstAvailableVehicle,
  lockFirstAvailableVehicle,
  releaseVehicleLock
} = require('../services/booking.service');
const holdController = require('./fleet.hold.controller');

// POST /api/fleet/book - Direct rental booking (requires verified payment & matching amount)
exports.bookVehicleRental = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Customer authentication required.' });
    }

    if (req.body.booking_id || req.body.booking_reference_code) {
      return holdController.confirmBooking(req, res);
    }

    await releaseExpiredHolds();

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
      deposit_option,
      protection_tier,
      plan_id,
      protection_plan_id,
      addon_helmet,
      addon_action_cam,
      addon_child_seat,
      addon_roof_tent,
      selected_addons,
      addons,
      driving_license,
      date_of_birth,
      co_driver_name,
      co_driver_phone,
      special_requests,
      payment_id,
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature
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

    const payId = razorpay_payment_id || payment_id;
    if (!payId) {
      return res.status(400).json({ success: false, message: 'Verified Razorpay Payment ID is required.' });
    }

    const existingPayment = await PackageBooking.findOne({ payment_id: payId }).lean();
    if (existingPayment) {
      return res.status(409).json({ success: false, message: 'This payment has already been applied to another booking.' });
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
          message: `Vehicle ${explicitPhysicalVehicle.license_plate_number || targetVehicleId} is currently ${explicitPhysicalVehicle.operational_status} and unavailable.`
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
      enforceBranchStock: false,
      acquireLocks: false
    });

    const isDoorstepDelivery = Boolean(reqDeliveryFlag || (reqDeliveryAddress && String(reqDeliveryAddress).trim()));
    const deliveryFee = isDoorstepDelivery ? Math.max(0, Number(pickupBranch?.delivery_fee || 0)) : 0;

    const pricing = computeRentalPricing({
      model,
      selectedAddons: normalizedAddons,
      dbAddons,
      legacyAddons: { addon_helmet, addon_action_cam, addon_child_seat, addon_roof_tent },
      selectedPlan,
      protectionTier: protection_tier || 'basic',
      depositOption: deposit_option || 'standard',
      rentalDays,
      deliveryFee,
      actualHours,
      graceMinutes: appliedGraceMinutes,
      billingReason
    });

    const paymentCheck = await verifyAndValidateRazorpayPayment({
      orderId: razorpay_order_id,
      paymentId: payId,
      signature: razorpay_signature,
      expectedAmountInr: pricing.grand_total
    });

    if (!paymentCheck.valid) {
      return res.status(paymentCheck.statusCode || 400).json({
        success: false,
        message: paymentCheck.message || 'Payment verification failed.'
      });
    }

    const candidateVehicles = explicitPhysicalVehicle
      ? [explicitPhysicalVehicle]
      : await Vehicle.find({
          model_id: model.id,
          branch_id: pickupBranch.id,
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] }
        }).lean();

    const lockResult = candidateVehicles.length > 0
      ? await lockFirstAvailableVehicle({ candidateVehicles, requestedStart, requestedEnd })
      : null;

    if (!lockResult) {
      const refundResult = await attemptAutomaticRefund({
        paymentId: payId,
        amountInr: pricing.grand_total,
        reason: `No available vehicle for ${model.model_name} at ${pickupBranch.branch_name || pickupBranch.city}`
      });
      const baseMsg = explicitPhysicalVehicle
        ? `Vehicle ${explicitPhysicalVehicle.license_plate_number || explicitPhysicalVehicle.id} is already booked for overlapping dates.`
        : candidateVehicles.length === 0
          ? `No operational vehicles for ${model.model_name} are stationed at the selected pickup hub (${pickupBranch.branch_name || pickupBranch.city}).`
          : `All ${model.model_name} vehicles at ${pickupBranch.branch_name || pickupBranch.city} are fully booked for the selected dates.`;
      return res.status(409).json({
        success: false,
        refund_initiated: refundResult.refunded,
        refund_id: refundResult.refund_id || null,
        message: refundResult.refunded
          ? `${baseMsg} Automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
          : baseMsg
      });
    }

    const physicalVehicle = lockResult.vehicle;
    let acquiredAddonLocks = [];

    try {
      const addonLockResult = await validateAddOnsAndAcquireLocks({
        normalizedSelections: normalizedAddons,
        branchId: pickupBranch.id,
        vehicleType: model.category_id || model.body_type || null,
        requestedStart,
        requestedEnd,
        enforceBranchStock: true,
        acquireLocks: true
      });
      acquiredAddonLocks = addonLockResult.acquiredLocks || [];
    } catch (addonLockErr) {
      await releaseVehicleLock({ vehicleId: physicalVehicle.id, restoreStatus: lockResult.previousStatus });
      const refundResult = await attemptAutomaticRefund({
        paymentId: payId,
        amountInr: pricing.grand_total,
        reason: addonLockErr.message || 'Insufficient add-on inventory at pick-up hub'
      });
      return res.status(addonLockErr.statusCode || 409).json({
        success: false,
        refund_initiated: refundResult.refunded,
        refund_id: refundResult.refund_id || null,
        message: refundResult.refunded
          ? `${addonLockErr.message} Automatic refund (${refundResult.refund_id || 'initiated'}) has been triggered.`
          : addonLockErr.message
      });
    }

    try {
      await upsertPendingDrivingLicense(userId, driving_license);

      let booking = null;
      let bookingRef = null;
      let createdSlotId = null;

      for (let refAttempt = 1; refAttempt <= 3; refAttempt++) {
        bookingRef = generateBookingReference('DM-RENT');
        const slot = await PackageDepartureSlot.create({
          id: `slot-rental-${bookingRef.toLowerCase()}`,
          package_id: model.id,
          origin_branch_id: pickupBranch.id,
          start_date: requestedStart,
          end_date: requestedEnd,
          available_slots: 0,
          max_capacity: 1,
          booked_count: 1,
          status: 'full'
        });
        createdSlotId = slot.id;

        try {
          booking = await PackageBooking.create({
            booking_reference_code: bookingRef,
            package_id: model.id,
            slot_id: createdSlotId,
            user_id: userId,
            origin_branch_id: pickupBranch.id,
            drop_branch_id: dropBranch.id,
            delivery_city: branchResolution.deliveryCity,
            delivery_pincode: reqDeliveryPincode || '',
            delivery_address: reqDeliveryAddress,
            legacy_hub_status: 'verified',
            assigned_vehicle_id: physicalVehicle.id,
            number_of_travelers: 1,
            total_package_amount: pricing.grand_total,
            security_deposit_amount: pricing.security_deposit,
            payment_status: 'paid',
            payment_id: payId,
            razorpay_order_id: razorpay_order_id || null,
            razorpay_signature: razorpay_signature || null,
            booking_status: 'confirmed',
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
                : '',
              `Razorpay TXN: ${payId}`
            ].filter(Boolean).join(' | ')
          });
          break;
        } catch (createErr) {
          if (typeof PackageDepartureSlot.deleteOne === 'function') {
            await PackageDepartureSlot.deleteOne({ id: createdSlotId }).catch(() => {});
          }
          if (isDuplicateKeyError(createErr, 'payment_id')) {
            await releaseVehicleLock({ vehicleId: physicalVehicle.id, restoreStatus: lockResult.previousStatus });
            return res.status(409).json({
              success: false,
              message: 'This payment has already been applied to another booking.'
            });
          }
          if (isDuplicateKeyError(createErr, 'booking_reference_code') && refAttempt < 3) {
            continue;
          }
          await releaseVehicleLock({ vehicleId: physicalVehicle.id, restoreStatus: lockResult.previousStatus });
          await attemptAutomaticRefund({
            paymentId: payId,
            amountInr: pricing.grand_total,
            reason: 'Rental booking persistence error after payment capture'
          });
          throw createErr;
        }
      }

      await releaseVehicleLock({ vehicleId: physicalVehicle.id });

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

      const vehicleAddOns = pricing.resolved_addons.map(item => ({
        package_booking_id: booking.id,
        add_on_id: item.add_on_id,
        branch_id: pickupBranch.id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        name_snapshot: item.name_snapshot,
        unit_price_snapshot: item.unit_price_snapshot,
        pricing_type: item.pricing_type,
        days: item.days,
        line_total: item.line_total,
        stock_released_at: null
      }));

      if (vehicleAddOns.length > 0) {
        await PackageBookingAddOn.insertMany(vehicleAddOns);
      }

      return res.status(201).json({
        success: true,
        message: `Reservation confirmed for ${model.model_name}! Reference: ${bookingRef}`,
        booking_reference_code: bookingRef,
        booking: {
          ...booking.toObject(),
          rental_days: rentalDays,
          protection_plan: pricing.resolved_protection,
          addons: pricing.resolved_addons
        }
      });
    } finally {
      await releaseAddOnStockLocks(acquiredAddonLocks);
    }
  } catch (error) {
    console.error('[FleetBookingController] bookVehicleRental error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to complete vehicle rental reservation.'
    });
  }
};

// POST /api/bookings/quote & POST /api/fleet/quote - Server-side quote preview
exports.quoteRentalBooking = async (req, res) => {
  try {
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
      protection_plan_id
    } = req.body;

    const targetVehicleId = vehicle_id || vehicleId || null;
    const targetModelId = model_id || modelId || null;
    const pDate = pickup_date || pickupDate;
    const dDate = dropoff_date || dropoffDate;
    const rawPickupHub = pickup_hub || pickupHub || origin_branch_id || null;
    const rawDropHub = drop_hub_id || dropHubId || drop_hub || dropHub || dropoff_hub || dropoffHub || return_branch_id || null;

    if ((!targetModelId && !targetVehicleId) || !pDate || !dDate) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle (or vehicle model), pickup date, and return date are required.'
      });
    }

    const pTime = pickup_time || pickupTime || '10:00';
    const dTime = dropoff_time || dropoffTime || '18:00';
    const sched = validateBookingSchedule({ pickupDate: pDate, dropoffDate: dDate, pickupTime: pTime, dropoffTime: dTime });
    if (!sched.valid) {
      return res.status(400).json({ success: false, message: sched.message });
    }

    const quoteGraceMinutes = await getBillingGraceMinutes();
    const {
      requestedStart,
      requestedEnd,
      rentalDays,
      actual_hours: quoteActualHours,
      grace_minutes: quoteAppliedGrace,
      billing_reason: quoteBillingReason
    } = calculateRentalDurationDays(pDate, dDate, pTime, dTime, quoteGraceMinutes);

    let explicitPhysicalVehicle = null;
    if (targetVehicleId) {
      explicitPhysicalVehicle = await Vehicle.findOne({ id: targetVehicleId }).lean();
      if (!explicitPhysicalVehicle) {
        return res.status(404).json({ success: false, message: 'Selected physical vehicle not found.' });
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
      deliveryCity: delivery_city || deliveryCity || null,
      deliveryPincode: delivery_pincode || deliveryPincode || null,
      deliveryAddress: delivery_address || deliveryAddress || '',
      deliveryRequested: Boolean(delivery_requested || wantsDelivery)
    });
    if (branchResolution.errorStatus) {
      return res.status(branchResolution.errorStatus).json({
        success: false,
        message: branchResolution.message
      });
    }
    const { pickupBranch, dropBranch } = branchResolution;

    if (!explicitPhysicalVehicle && isModelReady(Vehicle, 'find')) {
      const stationedAtHub = await Vehicle.find({
        model_id: model.id,
        branch_id: pickupBranch.id,
        operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] }
      }).lean();
      if (!stationedAtHub || stationedAtHub.length === 0) {
        return res.status(409).json({
          success: false,
          message: `No operational vehicles for ${model.brand} ${model.model_name} are stationed at the selected pickup hub (${pickupBranch.branch_name || pickupBranch.city}).`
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
      enforceBranchStock: false,
      acquireLocks: false
    });

    const quoteDoorstep = Boolean(
      delivery_requested || wantsDelivery || (delivery_address || deliveryAddress || '').trim()
    );
    const quoteDeliveryFee = quoteDoorstep ? Math.max(0, Number(pickupBranch?.delivery_fee || 0)) : 0;

    const pricing = computeRentalPricing({
      model,
      selectedAddons: normalizedAddons,
      dbAddons,
      selectedPlan,
      protectionTier: protection_tier,
      depositOption: deposit_option,
      rentalDays,
      deliveryFee: quoteDeliveryFee,
      actualHours: quoteActualHours,
      graceMinutes: quoteAppliedGrace,
      billingReason: quoteBillingReason
    });

    return res.status(200).json({
      success: true,
      branch_id: pickupBranch.id,
      branch_name: pickupBranch.branch_name,
      drop_branch_id: dropBranch.id,
      drop_branch_name: dropBranch.branch_name,
      pricing: {
        rental_days: pricing.rental_days,
        billable_days: pricing.billable_days ?? pricing.rental_days,
        actual_hours: pricing.actual_hours ?? null,
        grace_minutes: pricing.grace_minutes ?? 60,
        billing_reason: pricing.billing_reason || '',
        daily_rate: pricing.daily_rate,
        base_rental_total: pricing.base_rental_total,
        addons_total: pricing.addons_total,
        protection_total: pricing.protection_total,
        delivery_fee: pricing.delivery_fee || 0,
        protection_plan: pricing.resolved_protection,
        addons: pricing.resolved_addons,
        line_items: pricing.line_items || [],
        taxable_amount: pricing.taxable_amount,
        gst_amount: pricing.gst_amount,
        security_deposit: pricing.security_deposit,
        grand_total: pricing.grand_total
      }
    });
  } catch (error) {
    console.error('[FleetBookingController] quoteRentalBooking error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to compute booking quote.'
    });
  }
};

// POST /api/fleet/check-availability
exports.checkAvailability = async (req, res) => {
  try {
    await releaseExpiredHolds();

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
      selected_addons = []
    } = req.body;

    const targetVehicleId = vehicle_id || vehicleId || null;
    const targetModelId = model_id || modelId || null;
    const pDate = pickup_date || pickupDate;
    const dDate = dropoff_date || dropoffDate;
    const rawPickupHub = pickup_hub || pickupHub || origin_branch_id || null;
    const rawDropHub = drop_hub_id || dropHubId || drop_hub || dropHub || dropoff_hub || dropoffHub || return_branch_id || null;

    if ((!targetModelId && !targetVehicleId) || !pDate || !dDate) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle (or vehicle model), pickup date, and return date are required.'
      });
    }

    const pTime = pickup_time || pickupTime || '10:00';
    const dTime = dropoff_time || dropoffTime || '18:00';
    const sched = validateBookingSchedule({ pickupDate: pDate, dropoffDate: dDate, pickupTime: pTime, dropoffTime: dTime });
    if (!sched.valid) {
      return res.status(400).json({ success: false, message: sched.message });
    }

    const checkGraceMinutes = await getBillingGraceMinutes();
    const {
      requestedStart,
      requestedEnd,
      rentalDays,
      actual_hours: checkActualHours,
      grace_minutes: checkAppliedGrace,
      billing_reason: checkBillingReason
    } = calculateRentalDurationDays(pDate, dDate, pTime, dTime, checkGraceMinutes);

    let explicitPhysicalVehicle = null;
    if (targetVehicleId) {
      explicitPhysicalVehicle = await Vehicle.findOne({ id: targetVehicleId }).lean();
      if (!explicitPhysicalVehicle) {
        return res.status(404).json({ success: false, message: 'Selected physical vehicle not found.' });
      }
      if (['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(explicitPhysicalVehicle.operational_status)) {
        return res.status(409).json({
          success: false,
          available: false,
          message: `Vehicle ${explicitPhysicalVehicle.license_plate_number || targetVehicleId} is currently ${explicitPhysicalVehicle.operational_status}.`
        });
      }
    }

    const model = await resolveVehicleModel(explicitPhysicalVehicle ? explicitPhysicalVehicle.model_id : targetModelId);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Requested vehicle model not found.' });
    }

    const checkAvailabilityBranch = await resolveRentalBranches({
      physicalVehicle: explicitPhysicalVehicle,
      modelId: model.id,
      pickupHub: rawPickupHub,
      dropHub: rawDropHub,
      deliveryCity: delivery_city || deliveryCity || null,
      deliveryPincode: delivery_pincode || deliveryPincode || null,
      deliveryAddress: delivery_address || deliveryAddress || '',
      deliveryRequested: Boolean(delivery_requested || wantsDelivery)
    });
    if (checkAvailabilityBranch.errorStatus) {
      return res.status(checkAvailabilityBranch.errorStatus).json({
        success: false,
        available: false,
        message: checkAvailabilityBranch.message
      });
    }
    const { pickupBranch, dropBranch } = checkAvailabilityBranch;

    const candidateVehicles = explicitPhysicalVehicle
      ? [explicitPhysicalVehicle]
      : await Vehicle.find({
          model_id: model.id,
          branch_id: pickupBranch.id,
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive', 'rented'] }
        }).lean();

    if (candidateVehicles.length === 0) {
      return res.status(409).json({
        success: false,
        available: false,
        message: `No operational vehicles for ${model.brand} ${model.model_name} are stationed at the selected pickup hub (${pickupBranch.branch_name || pickupBranch.city}).`
      });
    }

    const availableVehicle = await findFirstAvailableVehicle({ candidateVehicles, requestedStart, requestedEnd });
    if (!availableVehicle) {
      return res.status(409).json({
        success: false,
        available: false,
        message: explicitPhysicalVehicle
          ? `Vehicle ${explicitPhysicalVehicle.license_plate_number || explicitPhysicalVehicle.id} is already booked for overlapping dates (${pDate} to ${dDate}).`
          : `All ${model.brand} ${model.model_name} vehicles at ${pickupBranch.branch_name || pickupBranch.city} are fully booked for the selected dates (${pDate} to ${dDate}).`
      });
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
      enforceBranchStock: false,
      acquireLocks: false
    });

    const checkDoorstep = Boolean(
      delivery_requested || wantsDelivery || (delivery_address || deliveryAddress || '').trim()
    );
    const checkDeliveryFee = checkDoorstep ? Math.max(0, Number(pickupBranch?.delivery_fee || 0)) : 0;

    const pricing = computeRentalPricing({
      model,
      selectedAddons: normalizedAddons,
      dbAddons,
      selectedPlan,
      protectionTier: protection_tier,
      depositOption: deposit_option,
      rentalDays,
      deliveryFee: checkDeliveryFee,
      actualHours: checkActualHours,
      graceMinutes: checkAppliedGrace,
      billingReason: checkBillingReason
    });

    return res.status(200).json({
      success: true,
      available: true,
      vehicle_id: availableVehicle.id,
      branch_id: pickupBranch.id,
      branch_name: pickupBranch.branch_name,
      drop_branch_id: dropBranch.id,
      drop_branch_name: dropBranch.branch_name,
      pricing: {
        rental_days: pricing.rental_days,
        billable_days: pricing.billable_days ?? pricing.rental_days,
        actual_hours: pricing.actual_hours ?? null,
        grace_minutes: pricing.grace_minutes ?? 60,
        billing_reason: pricing.billing_reason || '',
        daily_rate: pricing.daily_rate,
        base_rental_total: pricing.base_rental_total,
        addons_total: pricing.addons_total,
        protection_total: pricing.protection_total,
        delivery_fee: pricing.delivery_fee || 0,
        protection_plan: pricing.resolved_protection,
        addons: pricing.resolved_addons,
        line_items: pricing.line_items || [],
        taxable_amount: pricing.taxable_amount,
        gst_amount: pricing.gst_amount,
        security_deposit: pricing.security_deposit,
        grand_total: pricing.grand_total
      }
    });
  } catch (error) {
    console.error('[FleetBookingController] checkAvailability error:', error);
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to verify vehicle availability.'
    });
  }
};

exports.reserveHold = holdController.reserveHold;
exports.confirmBooking = holdController.confirmBooking;
exports.releaseHold = holdController.releaseHold;
exports.getActiveHold = holdController.getActiveHold;
exports.logFunnelEvent = holdController.logFunnelEvent;
exports.getRazorpayConfig = getRazorpayConfig;
