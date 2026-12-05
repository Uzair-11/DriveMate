const {
  PaymentGatewayAdapter,
  RazorpayPaymentAdapter,
  defaultRazorpayAdapter,
  getPaymentGateway
} = require('../patterns/payment.adapter');

// Backward-compatible reference to the active adapter's mock order store
const pendingMockOrders = defaultRazorpayAdapter.pendingMockOrders;

function getRazorpayInstance() {
  return getPaymentGateway()._getClient();
}

function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  return getPaymentGateway().verifySignature({ orderId, paymentId, signature });
}

async function createRazorpayOrder({ amountInr, receipt, notes = {}, bookingId = null, userId = null }) {
  return getPaymentGateway().createOrder({ amountInr, receipt, notes, bookingId, userId });
}

async function verifyAndValidateRazorpayPayment({
  orderId,
  paymentId,
  signature,
  expectedAmountInr = null
}) {
  return getPaymentGateway().verifyPayment({ orderId, paymentId, signature, expectedAmountInr });
}

async function attemptAutomaticRefund({
  paymentId,
  amountInr = null,
  reason = 'Selected vehicle or slot became unavailable after payment capture',
  notes = {}
}) {
  return getPaymentGateway().refundPayment({ paymentId, amountInr, reason, notes });
}

module.exports = {
  PaymentGatewayAdapter,
  RazorpayPaymentAdapter,
  getPaymentGateway,
  pendingMockOrders,
  getRazorpayInstance,
  verifyRazorpaySignature,
  createRazorpayOrder,
  verifyAndValidateRazorpayPayment,
  attemptAutomaticRefund
};
