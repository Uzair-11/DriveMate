const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_patterns_unit_suite_123456';
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_patterns_id';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_patterns_secret_12345';
process.env.ALLOW_MOCK_PAYMENTS = 'false';

const mockOrderCreate = jest.fn();
const mockPaymentFetch = jest.fn();
const mockPaymentRefund = jest.fn();

jest.mock('razorpay', () => {
  return jest.fn().mockImplementation(() => ({
    orders: { create: mockOrderCreate },
    payments: { fetch: mockPaymentFetch, refund: mockPaymentRefund }
  }));
});

const request = require('supertest');
const { createApp } = require('../src/server');
const {
  BaseVehicleInspection,
  PreRentalInspection,
  PostRentalInspection,
  VehicleInspectionFactory,
  PreRentalInspectionFactory,
  PostRentalInspectionFactory,
  getInspectionFactory
} = require('../src/patterns/inspection.factory');
const {
  PaymentGatewayAdapter,
  RazorpayPaymentAdapter,
  getPaymentGateway
} = require('../src/patterns/payment.adapter');
const {
  IllegalBookingStateTransitionError,
  BookingStateContext
} = require('../src/patterns/booking.state');
const {
  Vehicle,
  PackageBooking
} = require('../src/models');
const staffController = require('../src/controllers/staff.controller');

function createMockRes() {
  const res = {
    statusCode: 200,
    jsonData: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.jsonData = data;
      return this;
    }
  };
  return res;
}

describe('GoF Design Patterns Integration (Factory Method, Adapter, State)', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockOrderCreate.mockReset();
    mockPaymentFetch.mockReset();
    mockPaymentRefund.mockReset();
  });

  describe('1. Creational: VehicleInspectionFactory (Factory Method)', () => {
    it('instantiates PreRentalInspection and PostRentalInspection polymorphically', () => {
      const preFactory = getInspectionFactory('pre_rental');
      const postFactory = getInspectionFactory('post_rental');

      expect(preFactory).toBeInstanceOf(VehicleInspectionFactory);
      expect(preFactory).toBeInstanceOf(PreRentalInspectionFactory);
      expect(postFactory).toBeInstanceOf(PostRentalInspectionFactory);

      const pre = preFactory.createInspection();
      const post = postFactory.createInspection();
      expect(pre).toBeInstanceOf(BaseVehicleInspection);
      expect(pre).toBeInstanceOf(PreRentalInspection);
      expect(post).toBeInstanceOf(BaseVehicleInspection);
      expect(post).toBeInstanceOf(PostRentalInspection);

      expect(() => getInspectionFactory('invalid_stage')).toThrow(/Unsupported vehicle inspection type/i);
    });

    it('enforces odometer & fuel bounds for pre-rental and post-rental audits', () => {
      const preFactory = getInspectionFactory('pre_rental');
      expect(() =>
        preFactory.executeInspectionAudit(
          { dispatch_odometer: 900, dispatch_fuel_percentage: 80 },
          { vehicle: { current_odometer_reading: 1200 } }
        )
      ).toThrow(/cannot be less than vehicle's current odometer/i);

      const postFactory = getInspectionFactory('post_rental');
      expect(() =>
        postFactory.executeInspectionAudit(
          { return_odometer: 1100, return_fuel_percentage: 70 },
          { booking: { dispatch_odometer: 1500 } }
        )
      ).toThrow(/cannot be less than dispatch odometer/i);

      const audit = postFactory.executeInspectionAudit(
        {
          return_odometer: 1680,
          return_fuel_percentage: 85,
          vehicle_operational_status: 'maintenance',
          return_remarks: 'Front brake pad check requested'
        },
        {
          booking: { id: 'bk-1', assigned_vehicle_id: 'veh-1', dispatch_odometer: 1500 },
          staffUserId: 'staff-1'
        }
      );

      expect(audit.vehicleFields).toEqual({
        operational_status: 'maintenance',
        current_odometer_reading: 1680,
        fuel_level_percentage: 85
      });
      expect(audit.inspectionRecord.has_scratches_or_damage).toBe(true);
    });
  });

  describe('2. Structural: RazorpayPaymentAdapter (Adapter Pattern)', () => {
    it('wraps Razorpay SDK and crypto HMAC behind PaymentGatewayAdapter contract', async () => {
      const gateway = getPaymentGateway();
      expect(gateway).toBeInstanceOf(PaymentGatewayAdapter);
      expect(gateway).toBeInstanceOf(RazorpayPaymentAdapter);

      mockOrderCreate.mockResolvedValue({
        id: 'order_adapter_1',
        amount: 550000,
        currency: 'INR',
        status: 'created',
        receipt: 'rcpt_1'
      });

      const orderRes = await gateway.createOrder({
        amountInr: 5500,
        receipt: 'rcpt_1',
        notes: { booking_id: 'bk-1' }
      });
      expect(mockOrderCreate).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 550000, currency: 'INR', receipt: 'rcpt_1' })
      );
      expect(orderRes.order.id).toBe('order_adapter_1');

      const sig = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update('order_adapter_1|pay_adapter_1')
        .digest('hex');

      expect(
        gateway.verifySignature({ orderId: 'order_adapter_1', paymentId: 'pay_adapter_1', signature: sig })
      ).toBe(true);
      expect(
        gateway.verifySignature({ orderId: 'order_adapter_1', paymentId: 'pay_adapter_1', signature: 'tampered' })
      ).toBe(false);

      mockPaymentFetch.mockResolvedValue({
        id: 'pay_adapter_1',
        order_id: 'order_adapter_1',
        status: 'captured',
        currency: 'INR',
        amount: 550000
      });

      const validVerify = await gateway.verifyPayment({
        orderId: 'order_adapter_1',
        paymentId: 'pay_adapter_1',
        signature: sig,
        expectedAmountInr: 5500
      });
      expect(validVerify.valid).toBe(true);

      const mismatchVerify = await gateway.verifyPayment({
        orderId: 'order_adapter_1',
        paymentId: 'pay_adapter_1',
        signature: sig,
        expectedAmountInr: 9000
      });
      expect(mismatchVerify.valid).toBe(false);
      expect(mismatchVerify.statusCode).toBe(400);
    });
  });

  describe('3. Behavioral: BookingStateContext (State Pattern)', () => {
    it('enforces valid lifecycle transitions and rejects illegal state transitions', () => {
      const booking = { id: 'bk-state', booking_status: 'pending', payment_status: 'pending', hold_expires_at: new Date() };
      const ctx = new BookingStateContext(booking);

      expect(() => ctx.dispatch()).toThrow(IllegalBookingStateTransitionError);
      expect(() => ctx.completeReturn()).toThrow(IllegalBookingStateTransitionError);

      expect(ctx.confirmPayment()).toBe('confirmed');
      expect(booking.booking_status).toBe('confirmed');
      expect(booking.payment_status).toBe('paid');
      expect(booking.hold_expires_at).toBeNull();

      expect(() => ctx.completeReturn()).toThrow(IllegalBookingStateTransitionError);
      expect(ctx.dispatch()).toBe('in_progress');
      expect(() => ctx.cancel()).toThrow(IllegalBookingStateTransitionError);

      expect(ctx.completeReturn()).toBe('completed');
      expect(() => ctx.cancel()).toThrow(IllegalBookingStateTransitionError);
    });

    it('staffController uses StateContext & InspectionFactory safely on dispatch and return', async () => {
      const bookingDoc = {
        id: 'bk-staff-1',
        booking_reference_code: 'DM-PAT-101',
        origin_branch_id: 'hub-1',
        assigned_vehicle_id: 'veh-1',
        booking_status: 'pending',
        save: jest.fn().mockResolvedValue(true)
      };

      jest.spyOn(PackageBooking, 'findOne').mockResolvedValue(bookingDoc);
      const pendingDispatchRes = createMockRes();
      await staffController.dispatchStaffBooking(
        {
          params: { id: 'bk-staff-1' },
          user: { id: 'staff-1', role: 'staff', assigned_branch_id: 'hub-1' },
          body: { dispatch_odometer: 1200, dispatch_fuel_percentage: 90 }
        },
        pendingDispatchRes
      );
      expect(pendingDispatchRes.statusCode).toBe(400);
      expect(pendingDispatchRes.jsonData.message).toMatch(/Only confirmed bookings can be dispatched/i);

      bookingDoc.booking_status = 'confirmed';
      const vehicleDoc = {
        id: 'veh-1',
        current_odometer_reading: 1000,
        fuel_level_percentage: 80,
        operational_status: 'reserved',
        save: jest.fn().mockResolvedValue(true)
      };
      jest.spyOn(Vehicle, 'findOne').mockResolvedValue(vehicleDoc);

      const okDispatchRes = createMockRes();
      await staffController.dispatchStaffBooking(
        {
          params: { id: 'bk-staff-1' },
          user: { id: 'staff-1', role: 'staff', assigned_branch_id: 'hub-1' },
          body: { dispatch_odometer: 1050, dispatch_fuel_percentage: 95, dispatch_remarks: 'All 4 tires verified' }
        },
        okDispatchRes
      );
      expect(okDispatchRes.statusCode).toBe(200);
      expect(bookingDoc.booking_status).toBe('in_progress');
      expect(vehicleDoc.operational_status).toBe('rented');
      expect(bookingDoc.save).toHaveBeenCalled();
    });

    it('Express app boots cleanly and serves health & key endpoints without crashing', async () => {
      const app = createApp();
      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.status).toBe('online');

      const keyRes = await request(app).get('/api/payments/key');
      expect(keyRes.status).toBe(200);
      expect(keyRes.body.success).toBe(true);
    });
  });
});
