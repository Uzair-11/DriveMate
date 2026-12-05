const crypto = require('crypto');
const {
  Package,
  PackageOriginBranch,
  PackageGearAddOn,
  PackageDepartureSlot,
  PackageBooking
} = require('../models');
const { getRazorpayConfig, isMockPaymentsEnabled } = require('../config/env');
const { computePackagePricing } = require('../services/pricing.service');
const {
  createRazorpayOrder,
  verifyAndValidateRazorpayPayment
} = require('../services/payment.service');

/**
 * Get Public Razorpay Key ID & Mock Flag
 * GET /api/payments/key
 */
exports.getRazorpayKey = async (req, res) => {
  const { key_id } = getRazorpayConfig();
  const mockEnabled = isMockPaymentsEnabled();
  const mode = (String(key_id || '').startsWith('rzp_live_') && !mockEnabled) ? 'live' : 'test';
  return res.status(200).json({
    success: true,
    key_id,
    mock_payments_enabled: mockEnabled,
    mode
  });
};

/**
 * Create Razorpay Order using Authoritative Server-Side Booking Total
 * POST /api/payments/create-order
 */
exports.createOrder = async (req, res) => {
  try {
    const userId = req.user?.id;
    const {
      booking_id,
      booking_reference_code,
      booking_type,
      package_id,
      slot_id,
      origin_branch_id,
      number_of_travelers,
      gear_add_ons,
      deposit_option
    } = req.body;

    let amountInr = null;
    let resolvedBookingId = null;
    const notes = {
      booking_type: booking_type || 'package',
      user_id: userId || 'guest'
    };

    if (booking_id || booking_reference_code) {
      const lookup = booking_id || booking_reference_code;
      const booking = await PackageBooking.findOne({
        $or: [{ id: lookup }, { booking_reference_code: lookup }]
      });
      if (!booking) {
        return res.status(404).json({ success: false, message: 'Booking not found.' });
      }
      if (booking.user_id && userId && booking.user_id !== userId && !['admin', 'owner'].includes(req.user?.role)) {
        return res.status(403).json({ success: false, message: 'Unauthorized access to booking.' });
      }
      amountInr = Number(booking.total_package_amount);
      resolvedBookingId = booking.id;
      notes.booking_id = booking.id;
      notes.booking_reference = booking.booking_reference_code;
    } else if (package_id) {
      const pkg = await Package.findOne({ id: package_id }).lean();
      if (!pkg) {
        return res.status(404).json({ success: false, message: 'Package not found.' });
      }

      if (slot_id) {
        const requestedTravelers = Math.max(1, parseInt(number_of_travelers, 10) || 1);
        const slot = await PackageDepartureSlot.findOne({ id: slot_id, package_id: pkg.id }).lean();
        if (!slot) {
          return res.status(404).json({ success: false, message: 'Departure slot not found for this package.' });
        }
        if ((slot.booked_count || 0) + requestedTravelers > slot.max_capacity) {
          return res.status(409).json({
            success: false,
            message: 'Selected departure slot does not have sufficient capacity for checkout.'
          });
        }
      }
      const originBranch = origin_branch_id
        ? await PackageOriginBranch.findOne({ package_id, branch_id: origin_branch_id }).lean()
        : null;

      let dbGearItems = [];
      if (Array.isArray(gear_add_ons) && gear_add_ons.length > 0) {
        const ids = gear_add_ons.map(g => g.add_on_id || g.id).filter(Boolean);
        dbGearItems = await PackageGearAddOn.find({ id: { $in: ids } }).lean();
      }

      const pricing = computePackagePricing({
        pkg,
        originBranch,
        numberOfTravelers: number_of_travelers,
        gearAddOns: gear_add_ons,
        dbGearItems,
        depositOption: deposit_option || 'standard'
      });

      amountInr = pricing.grand_total;
      notes.package_id = pkg.id;
      notes.package_title = pkg.title;
      notes.travelers = pricing.travelers;
    } else {
      return res.status(400).json({
        success: false,
        message: 'A valid booking_id or package_id is required to compute authoritative payment order amount.'
      });
    }

    const receiptId = `rcpt_${Date.now()}_${crypto.randomInt(100, 1000)}`;
    const { key_id, order } = await createRazorpayOrder({
      amountInr,
      receipt: receiptId,
      notes,
      bookingId: resolvedBookingId,
      userId
    });

    return res.status(200).json({
      success: true,
      message: 'Razorpay order created successfully.',
      key_id,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('[DriveMate Payment] Create Order Error:', error);
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to create payment order.'
    });
  }
};

/**
 * Verify Razorpay Payment Signature & Captured Amount
 * POST /api/payments/verify
 */
exports.verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, booking_id } = req.body;

    let expectedAmountInr = null;
    if (booking_id) {
      const booking = await PackageBooking.findOne({
        $or: [{ id: booking_id }, { booking_reference_code: booking_id }]
      });
      if (!booking) {
        return res.status(404).json({ success: false, message: 'Booking not found.' });
      }
      if (booking.user_id && req.user?.id && booking.user_id !== req.user.id && !['admin', 'owner'].includes(req.user?.role)) {
        return res.status(403).json({ success: false, message: 'Unauthorized access to booking.' });
      }
      expectedAmountInr = Number(booking.total_package_amount);
    }

    const verification = await verifyAndValidateRazorpayPayment({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      expectedAmountInr
    });

    if (!verification.valid) {
      return res.status(verification.statusCode || 400).json({
        success: false,
        message: verification.message || 'Payment verification failed. Invalid signature.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified successfully.',
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id
    });
  } catch (error) {
    console.error('[DriveMate Payment] Verify Payment Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error during payment verification.'
    });
  }
};
