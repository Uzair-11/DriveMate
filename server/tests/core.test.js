const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Configure ephemeral runtime test environment secrets before loading app modules
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || `rzp_test_${crypto.randomBytes(6).toString('hex')}`;
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(16).toString('hex');
process.env.ALLOW_MOCK_PAYMENTS = 'false';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'false';

const mockPaymentFetch = jest.fn();
const mockOrderCreate = jest.fn();

jest.mock('razorpay', () => {
  return jest.fn().mockImplementation(() => ({
    orders: { create: mockOrderCreate },
    payments: { fetch: mockPaymentFetch }
  }));
});

const mockSave = jest.fn().mockResolvedValue(true);
const mockExpiredBooking = {
  id: 'bk-expired-test',
  booking_status: 'pending',
  hold_expires_at: new Date(Date.now() - 60000),
  operator_notes: '',
  save: mockSave
};

const mockUserFindOne = jest.fn();
const mockSessionFindOne = jest.fn();
const mockBookingFindOne = jest.fn();
const mockPackageFindOne = jest.fn();

jest.mock('../src/models', () => ({
  User: { findOne: mockUserFindOne },
  UserSession: { findOne: mockSessionFindOne },
  UserVerificationToken: { findOne: jest.fn(), create: jest.fn(), updateMany: jest.fn(), find: jest.fn() },
  Package: { findOne: mockPackageFindOne },
  PackageOriginBranch: { findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) },
  PackageGearAddOn: { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }), lean: jest.fn().mockResolvedValue([]) }) },
  PackageBookingAddOn: {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    insertMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({})
  },
  ProtectionPlan: {
    find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }), lean: jest.fn().mockResolvedValue([]) }),
    findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null), sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) })
  },
  BranchAddOnStock: {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    findOneAndUpdate: jest.fn().mockResolvedValue(null),
    updateOne: jest.fn().mockResolvedValue({})
  },
  BookingProtection: {
    create: jest.fn().mockResolvedValue({}),
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
  },
  PricingAuditLog: { create: jest.fn().mockResolvedValue({}) },
  BillingSetting: { findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ id: 'global', grace_minutes: 60 }) }) },
  FunnelEvent: { create: jest.fn().mockResolvedValue({}) },
  PackageBooking: {
    find: jest.fn().mockImplementation((query) => {
      if (query.booking_status === 'pending' && query.hold_expires_at) {
        return Promise.resolve([mockExpiredBooking]);
      }
      return Promise.resolve([]);
    }),
    findOne: mockBookingFindOne
  },
  PackageDepartureSlot: { findOne: jest.fn().mockResolvedValue(null), findOneAndUpdate: jest.fn().mockResolvedValue({}) },
  Vehicle: { findOneAndUpdate: jest.fn().mockResolvedValue({}) },
  VehicleCategory: { find: jest.fn().mockResolvedValue([]) },
  VehicleFeature: { find: jest.fn().mockResolvedValue([]) },
  VehicleModel: { find: jest.fn().mockResolvedValue([]) },
  Branch: { find: jest.fn().mockResolvedValue([]) },
  DrivingLicense: { findOneAndUpdate: jest.fn().mockResolvedValue({}) }
}));

const { protect, optionalAuth, staffOrAbove } = require('../src/middleware/auth.middleware');
const { createOrder, verifyPayment } = require('../src/controllers/payment.controller');
const { confirmBooking, releaseExpiredHolds } = require('../src/controllers/fleet.controller');

describe('DriveMate Core Backend Security & Booking Automated Tests', () => {
  const TEST_JWT_SECRET = process.env.JWT_SECRET;
  const TEST_RZP_SECRET = process.env.RAZORPAY_KEY_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.ALLOW_MOCK_PAYMENTS = 'false';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'false';
  });

  function createMockHttp(body = {}) {
    const req = { headers: {}, body, user: { id: 'usr-1', role: 'customer' } };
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
    const next = jest.fn();
    return { req, res, next };
  }

  describe('1. Razorpay Payment Order & Verification Security', () => {
    it('createOrder() should reject raw client amount without booking_id or package_id', async () => {
      const { req, res } = createMockHttp({ amount: 1 });
      await createOrder(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.jsonData.success).toBe(false);
    });

    it('createOrder() should compute order amount from server package price regardless of client amount', async () => {
      mockPackageFindOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          id: 'pkg-spiti',
          title: 'Spiti Valley 4x4',
          base_price_per_person: 15000,
          security_deposit_amount: 5000,
          duration_days: 5
        })
      });
      mockOrderCreate.mockResolvedValue({
        id: 'order_srv_001',
        amount: 4040000, // (15000*2)*1.18 + 5000 = 40400 INR = 4040000 paise
        currency: 'INR',
        receipt: 'rcpt_1'
      });

      const { req, res } = createMockHttp({
        amount: 1, // tampered client amount ignored
        package_id: 'pkg-spiti',
        number_of_travelers: 2
      });
      await createOrder(req, res);

      expect(res.statusCode).toBe(200);
      expect(mockOrderCreate).toHaveBeenCalledWith(expect.objectContaining({ amount: 4040000, currency: 'INR' }));
    });

    it('verifyPayment() should pass for valid HMAC signature and matching Razorpay captured amount', async () => {
      const orderId = 'order_live_987654321';
      const paymentId = 'pay_live_valid_123';
      const validSignature = crypto
        .createHmac('sha256', TEST_RZP_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      mockBookingFindOne.mockResolvedValue({
        id: 'bk-1',
        user_id: 'usr-1',
        total_package_amount: 20000
      });
      mockPaymentFetch.mockResolvedValue({
        id: paymentId,
        order_id: orderId,
        amount: 2000000,
        currency: 'INR',
        status: 'captured'
      });

      const { req, res } = createMockHttp({
        booking_id: 'bk-1',
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature
      });

      await verifyPayment(req, res);
      expect(res.statusCode).toBe(200);
      expect(res.jsonData.success).toBe(true);
    });

    it('verifyPayment() should reject when captured Razorpay amount is less than booking total (₹1 vs ₹20,000)', async () => {
      const orderId = 'order_underpaid_1';
      const paymentId = 'pay_underpaid_1';
      const validSignature = crypto
        .createHmac('sha256', TEST_RZP_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      mockBookingFindOne.mockResolvedValue({
        id: 'bk-20k',
        user_id: 'usr-1',
        total_package_amount: 20000
      });
      mockPaymentFetch.mockResolvedValue({
        id: paymentId,
        order_id: orderId,
        amount: 100, // ₹1 in paise!
        currency: 'INR',
        status: 'captured'
      });

      const { req, res } = createMockHttp({
        booking_id: 'bk-20k',
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature
      });

      await verifyPayment(req, res);
      expect(res.statusCode).toBe(400);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/mismatch/i);
    });

    it('verifyPayment() should reject pay_test_ bypass unless ALLOW_MOCK_PAYMENTS=true', async () => {
      const { req, res } = createMockHttp({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_bypass_attempt',
        razorpay_signature: 'fake_sig'
      });

      await verifyPayment(req, res);
      expect(res.statusCode).toBe(400);
      expect(res.jsonData.success).toBe(false);

      process.env.ALLOW_MOCK_PAYMENTS = 'true';
      const { req: req2, res: res2 } = createMockHttp({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_bypass_attempt',
        razorpay_signature: 'fake_sig'
      });
      await verifyPayment(req2, res2);
      expect(res2.statusCode).toBe(200);
    });

    it('verifyPayment() should return 400 when payment_id is missing', async () => {
      const { req, res } = createMockHttp({ razorpay_order_id: 'order_test_123' });
      await verifyPayment(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.jsonData.message).toMatch(/Payment ID is required/i);
    });

    it('confirmBooking() should reject booking confirmation when paid amount does not match booking total', async () => {
      const orderId = 'order_hold_1';
      const paymentId = 'pay_hold_underpaid';
      const validSig = crypto.createHmac('sha256', TEST_RZP_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

      const mockPendingBooking = {
        id: 'bk-hold-1',
        booking_reference_code: 'DM-RENT-AAAA',
        user_id: 'usr-1',
        booking_status: 'pending',
        payment_status: 'pending',
        total_package_amount: 12000,
        razorpay_order_id: orderId,
        save: jest.fn()
      };

      mockBookingFindOne
        .mockResolvedValueOnce(mockPendingBooking)
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(null) });

      mockPaymentFetch.mockResolvedValue({
        id: paymentId,
        order_id: orderId,
        amount: 500, // ₹5 instead of ₹12,000
        currency: 'INR',
        status: 'captured'
      });

      const { req, res } = createMockHttp({
        booking_id: 'bk-hold-1',
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSig
      });

      await confirmBooking(req, res);
      expect(res.statusCode).toBe(400);
      expect(res.jsonData.message).toMatch(/mismatch/i);
      expect(mockPendingBooking.save).not.toHaveBeenCalled();
    });
  });

  describe('2. Authentication Middleware (protect, optionalAuth & staffOrAbove)', () => {
    it('protect() should return 401 when Authorization header is missing', async () => {
      const { req, res, next } = createMockHttp();
      req.user = undefined;

      await protect(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should return 401 for a corrupted JWT token', async () => {
      const { req, res, next } = createMockHttp();
      req.headers.authorization = 'Bearer invalid.corrupted.token';

      await protect(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should reject deleted user even with valid signed JWT (no JWT-claim fallback)', async () => {
      mockSessionFindOne.mockResolvedValue({ id: 'sess-1', user_id: 'usr-deleted', revoked_at: null });
      mockUserFindOne.mockResolvedValue(null);

      const token = jwt.sign({ id: 'usr-deleted', role: 'owner', sid: 'sess-1' }, TEST_JWT_SECRET, { expiresIn: '15m' });
      const { req, res, next } = createMockHttp();
      req.headers.authorization = `Bearer ${token}`;

      await protect(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should reject token when UserSession is revoked', async () => {
      mockSessionFindOne.mockResolvedValue(null);
      mockUserFindOne.mockResolvedValue({ id: 'usr-1', role: 'customer', account_status: 'active' });

      const token = jwt.sign({ id: 'usr-1', role: 'customer', sid: 'sess-revoked' }, TEST_JWT_SECRET, { expiresIn: '15m' });
      const { req, res, next } = createMockHttp();
      req.headers.authorization = `Bearer ${token}`;

      await protect(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(res.jsonData.message).toMatch(/revoked or expired/i);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should attach current DB user and call next() when session and user are active', async () => {
      mockSessionFindOne.mockResolvedValue({ id: 'sess-active', user_id: 'usr-real-123', revoked_at: null });
      mockUserFindOne.mockResolvedValue({
        id: 'usr-real-123',
        email: 'customer@drivemate.in',
        role: 'customer',
        account_status: 'active',
        first_name: 'Aditya'
      });

      // Even if token claimed 'owner', req.user gets DB's 'customer' role
      const token = jwt.sign({ id: 'usr-real-123', role: 'owner', sid: 'sess-active' }, TEST_JWT_SECRET, { expiresIn: '15m' });
      const { req, res, next } = createMockHttp();
      req.headers.authorization = `Bearer ${token}`;

      await protect(req, res, next);
      expect(next).toHaveBeenCalled();
      expect(req.user.role).toBe('customer');
    });

    it('optionalAuth() should not attach req.user if account_status is suspended', async () => {
      mockSessionFindOne.mockResolvedValue({ id: 'sess-susp', user_id: 'usr-susp', revoked_at: null });
      mockUserFindOne.mockResolvedValue({ id: 'usr-susp', role: 'admin', account_status: 'suspended' });

      const token = jwt.sign({ id: 'usr-susp', role: 'admin', sid: 'sess-susp' }, TEST_JWT_SECRET, { expiresIn: '15m' });
      const { req, res, next } = createMockHttp();
      req.user = undefined;
      req.headers.authorization = `Bearer ${token}`;

      await optionalAuth(req, res, next);
      expect(next).toHaveBeenCalled();
      expect(req.user).toBeUndefined();
    });

    it('staffOrAbove() should reject customer and allow staff/admin/owner', () => {
      const cust = createMockHttp();
      cust.req.user = { id: 'u1', role: 'customer' };
      staffOrAbove(cust.req, cust.res, cust.next);
      expect(cust.res.statusCode).toBe(403);
      expect(cust.next).not.toHaveBeenCalled();

      ['staff', 'admin', 'owner'].forEach(role => {
        const { req, res, next } = createMockHttp();
        req.user = { id: 'u2', role };
        staffOrAbove(req, res, next);
        expect(next).toHaveBeenCalled();
      });
    });
  });

  describe('3. Hold Expiry Logic (releaseExpiredHolds)', () => {
    it('releaseExpiredHolds() should cancel expired pending bookings', async () => {
      expect(mockExpiredBooking.booking_status).toBe('pending');
      await releaseExpiredHolds();
      expect(mockExpiredBooking.booking_status).toBe('cancelled');
      expect(mockExpiredBooking.hold_expires_at).toBeNull();
      expect(mockSave).toHaveBeenCalled();
    });
  });
});
