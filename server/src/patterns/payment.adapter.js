const crypto = require('crypto');
const Razorpay = require('razorpay');
const { getRazorpayConfig, isMockPaymentsEnabled } = require('../config/env');

/**
 * Structural Pattern: Adapter Pattern
 *
 * Isolates DriveMate's domain payment workflows from the proprietary Razorpay SDK
 * behind a standardized PaymentGatewayAdapter target interface (DIP & OCP).
 */

class PaymentGatewayAdapter {
  async createOrder(_request) {
    throw new Error('createOrder() must be implemented by PaymentGatewayAdapter subclasses.');
  }

  verifySignature(_request) {
    throw new Error('verifySignature() must be implemented by PaymentGatewayAdapter subclasses.');
  }

  async verifyPayment(_request) {
    throw new Error('verifyPayment() must be implemented by PaymentGatewayAdapter subclasses.');
  }

  async refundPayment(_request) {
    throw new Error('refundPayment() must be implemented by PaymentGatewayAdapter subclasses.');
  }
}

class RazorpayPaymentAdapter extends PaymentGatewayAdapter {
  constructor() {
    super();
    // Tracks server-created synthetic orders when ALLOW_MOCK_PAYMENTS=true
    this.pendingMockOrders = new Map();
  }

  _getClient() {
    const config = getRazorpayConfig();
    return new Razorpay(config);
  }

  verifySignature({ orderId, paymentId, signature }) {
    if (!orderId || !paymentId || !signature) {
      return false;
    }

    const { key_secret } = getRazorpayConfig();
    if (!key_secret) {
      return false;
    }

    const generatedSignature = crypto
      .createHmac('sha256', key_secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(generatedSignature, 'utf8');
    const actualBuf = Buffer.from(String(signature), 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  async createOrder({ amountInr, receipt, notes = {}, bookingId = null, userId = null }) {
    const numericAmount = Number(amountInr);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      const err = new Error('Valid payment amount in INR is required.');
      err.statusCode = 400;
      throw err;
    }

    const amountInPaise = Math.round(numericAmount * 100);
    const { key_id } = getRazorpayConfig();

    const orderOptions = {
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        brand: 'DriveMate India',
        ...notes
      }
    };

    let order = null;
    try {
      const razorpayInstance = this._getClient();
      order = await razorpayInstance.orders.create(orderOptions);
    } catch (err) {
      if (!isMockPaymentsEnabled()) {
        const gatewayError = new Error(`Razorpay order creation failed: ${err.message}`);
        gatewayError.statusCode = 502;
        throw gatewayError;
      }
      console.warn('[DriveMate Payment] Using synthetic mock order (ALLOW_MOCK_PAYMENTS=true):', err.message);
    }

    if (!order) {
      order = {
        id: `order_test_${crypto.randomBytes(8).toString('hex')}`,
        entity: 'order',
        amount: amountInPaise,
        amount_paid: 0,
        amount_due: amountInPaise,
        currency: 'INR',
        receipt,
        status: 'created',
        created_at: Math.floor(Date.now() / 1000)
      };
      this.pendingMockOrders.set(order.id, {
        amountInPaise,
        currency: 'INR',
        bookingId,
        userId,
        createdAt: Date.now()
      });
    }

    return {
      key_id,
      order
    };
  }

  async verifyPayment({ orderId, paymentId, signature, expectedAmountInr = null }) {
    if (!paymentId) {
      return { valid: false, statusCode: 400, message: 'Razorpay Payment ID is required for verification.' };
    }

    const expectedAmountPaise = expectedAmountInr != null
      ? Math.round(Number(expectedAmountInr) * 100)
      : null;

    // Explicit opt-in mock payment handling (never active in production)
    if (isMockPaymentsEnabled() && String(paymentId).startsWith('pay_test_')) {
      if (orderId && this.pendingMockOrders.has(orderId)) {
        const mockOrder = this.pendingMockOrders.get(orderId);
        if (expectedAmountPaise != null && mockOrder.amountInPaise !== expectedAmountPaise) {
          return {
            valid: false,
            statusCode: 400,
            message: `Payment amount mismatch: expected ${expectedAmountPaise} paise, got ${mockOrder.amountInPaise} paise.`
          };
        }
        this.pendingMockOrders.delete(orderId);
      }
      return { valid: true, mock: true };
    }

    if (!orderId || !signature) {
      return {
        valid: false,
        statusCode: 400,
        message: 'Razorpay order ID and signature are required for payment verification.'
      };
    }

    if (!this.verifySignature({ orderId, paymentId, signature })) {
      return {
        valid: false,
        statusCode: 400,
        message: 'Payment verification failed. Invalid signature.'
      };
    }

    // Verify authoritative paid amount & status against Razorpay API
    try {
      const razorpay = this._getClient();
      let payment = null;
      if (razorpay?.payments && typeof razorpay.payments.fetch === 'function') {
        payment = await razorpay.payments.fetch(paymentId);
      }

      if (!payment) {
        return {
          valid: false,
          statusCode: 502,
          message: 'Unable to fetch payment record from Razorpay.'
        };
      }

      if (payment.order_id && payment.order_id !== orderId) {
        return {
          valid: false,
          statusCode: 400,
          message: 'Payment order ID does not match the expected Razorpay order.'
        };
      }

      if (!['captured', 'authorized'].includes(payment.status)) {
        return {
          valid: false,
          statusCode: 400,
          message: `Payment is not completed (status: ${payment.status || 'unknown'}).`
        };
      }

      if (payment.currency && payment.currency !== 'INR') {
        return {
          valid: false,
          statusCode: 400,
          message: `Invalid payment currency: ${payment.currency}.`
        };
      }

      if (expectedAmountPaise != null && Number(payment.amount) !== expectedAmountPaise) {
        return {
          valid: false,
          statusCode: 400,
          message: `Payment amount mismatch: paid ${Number(payment.amount)} paise does not match booking total ${expectedAmountPaise} paise.`
        };
      }

      return { valid: true, payment };
    } catch (err) {
      return {
        valid: false,
        statusCode: 502,
        message: `Razorpay payment verification lookup failed: ${err.message}`
      };
    }
  }

  async refundPayment({
    paymentId,
    amountInr = null,
    reason = 'Selected vehicle or slot became unavailable after payment capture',
    notes = {}
  }) {
    if (!paymentId || (isMockPaymentsEnabled() && String(paymentId).startsWith('pay_test_'))) {
      return {
        attempted: false,
        refunded: false,
        mock: Boolean(paymentId && String(paymentId).startsWith('pay_test_')),
        reason: 'Mock or missing payment ID'
      };
    }

    try {
      const razorpay = this._getClient();
      if (!razorpay?.payments || typeof razorpay.payments.refund !== 'function') {
        return { attempted: false, refunded: false, reason: 'Razorpay refund API unavailable' };
      }

      const refundPayload = {
        notes: { reason, ...notes }
      };
      if (amountInr != null && Number(amountInr) > 0) {
        refundPayload.amount = Math.round(Number(amountInr) * 100);
      }

      const refund = await razorpay.payments.refund(paymentId, refundPayload);
      return {
        attempted: true,
        refunded: true,
        refund_id: refund?.id || null,
        status: refund?.status || 'processed'
      };
    } catch (err) {
      console.error('[DriveMate Payment] Automatic refund error:', err.message);
      return {
        attempted: true,
        refunded: false,
        error: err.message
      };
    }
  }
}

const defaultRazorpayAdapter = new RazorpayPaymentAdapter();

function getPaymentGateway() {
  return defaultRazorpayAdapter;
}

module.exports = {
  PaymentGatewayAdapter,
  RazorpayPaymentAdapter,
  defaultRazorpayAdapter,
  getPaymentGateway
};
