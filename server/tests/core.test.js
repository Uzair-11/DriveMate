const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Mock Mongoose models used by auth.middleware and fleet.controller
const mockSave = jest.fn().mockResolvedValue(true);
const mockExpiredBooking = {
  id: 'bk-expired-test',
  booking_status: 'pending',
  hold_expires_at: new Date(Date.now() - 60000), // 1 min in past
  operator_notes: '',
  save: mockSave
};

jest.mock('../src/models', () => ({
  User: {
    findOne: jest.fn().mockResolvedValue(null)
  },
  PackageBooking: {
    find: jest.fn().mockImplementation((query) => {
      if (query.booking_status === 'pending' && query.hold_expires_at) {
        return Promise.resolve([mockExpiredBooking]);
      }
      return Promise.resolve([]);
    }),
    findOne: jest.fn().mockResolvedValue(null)
  },
  PackageDepartureSlot: {
    findOneAndUpdate: jest.fn().mockResolvedValue({})
  },
  Vehicle: {
    findOneAndUpdate: jest.fn().mockResolvedValue({})
  },
  VehicleCategory: { find: jest.fn().mockResolvedValue([]) },
  VehicleFeature: { find: jest.fn().mockResolvedValue([]) },
  VehicleModel: { find: jest.fn().mockResolvedValue([]) },
  Branch: { find: jest.fn().mockResolvedValue([]) }
}));

// Import REAL production functions
const { protect, staffOrAbove } = require('../src/middleware/auth.middleware');
const { verifyPayment } = require('../src/controllers/payment.controller');
const { releaseExpiredHolds } = require('../src/controllers/fleet.controller');

describe('DriveMate Core Backend Automated Tests (Real Production Functions)', () => {
  const TEST_JWT_SECRET = process.env.JWT_SECRET || 'drivemate_jwt_secret_dev_key_2026';
  const RAZORPAY_TEST_SECRET = process.env.RAZORPAY_KEY_SECRET || 'wQzv9s6238vL6xXJJ8WUATxg';

  function createMockHttp(body = {}) {
    const req = { headers: {}, body };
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

  describe('1. Production Razorpay Payment Verification (verifyPayment)', () => {
    it('verifyPayment() should return 200 and success:true for a valid HMAC SHA-256 signature', async () => {
      const orderId = 'order_test_987654321';
      const paymentId = 'pay_test_valid_sig_123';

      const validSignature = crypto
        .createHmac('sha256', RAZORPAY_TEST_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      const { req, res } = createMockHttp({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: validSignature
      });

      await verifyPayment(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.jsonData.success).toBe(true);
      expect(res.jsonData.payment_id).toBe(paymentId);
      expect(res.jsonData.order_id).toBe(orderId);
    });

    it('verifyPayment() should return 400 when signature is tampered or invalid', async () => {
      const orderId = 'order_test_987654321';
      const paymentId = 'non_test_tampered_id_999';

      const { req, res } = createMockHttp({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: 'invalid_tampered_signature_hex'
      });

      await verifyPayment(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/Payment verification failed/i);
    });

    it('verifyPayment() should return 400 when payment_id is missing', async () => {
      const { req, res } = createMockHttp({
        razorpay_order_id: 'order_test_123'
      });

      await verifyPayment(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/Payment ID is required/i);
    });
  });

  describe('2. Production Authentication Middleware (protect & staffOrAbove)', () => {
    it('protect() should return 401 when Authorization header is missing', async () => {
      const { req, res, next } = createMockHttp();

      await protect(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/Not authorized/i);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should return 401 for an invalid or corrupted JWT token', async () => {
      const { req, res, next } = createMockHttp();
      req.headers.authorization = 'Bearer invalid.corrupted.token';

      await protect(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/invalid or has expired/i);
      expect(next).not.toHaveBeenCalled();
    });

    it('protect() should decode valid token, attach req.user, and call next()', async () => {
      const { req, res, next } = createMockHttp();
      const payload = {
        id: 'usr-real-test-123',
        email: 'customer@drivemate.in',
        role: 'customer',
        first_name: 'Aditya',
        last_name: 'Verma'
      };
      const token = jwt.sign(payload, TEST_JWT_SECRET, { expiresIn: '1h' });
      req.headers.authorization = `Bearer ${token}`;

      await protect(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toBeDefined();
      expect(req.user.id).toBe('usr-real-test-123');
      expect(req.user.role).toBe('customer');
    });

    it('staffOrAbove() should reject customer role with 403 Forbidden', () => {
      const { req, res, next } = createMockHttp();
      req.user = { id: 'usr-cust', role: 'customer' };

      staffOrAbove(req, res, next);

      expect(res.statusCode).toBe(403);
      expect(res.jsonData.success).toBe(false);
      expect(res.jsonData.message).toMatch(/Access denied/i);
      expect(next).not.toHaveBeenCalled();
    });

    it('staffOrAbove() should allow staff, admin, and owner roles', () => {
      ['staff', 'admin', 'owner'].forEach(role => {
        const { req, res, next } = createMockHttp();
        req.user = { id: 'usr-role', role };

        staffOrAbove(req, res, next);

        expect(next).toHaveBeenCalled();
        expect(res.statusCode).toBe(200);
      });
    });
  });

  describe('3. Production Hold Expiry Logic (releaseExpiredHolds)', () => {
    it('releaseExpiredHolds() should find expired pending bookings, mark cancelled, and save', async () => {
      expect(mockExpiredBooking.booking_status).toBe('pending');

      await releaseExpiredHolds();

      expect(mockExpiredBooking.booking_status).toBe('cancelled');
      expect(mockExpiredBooking.hold_expires_at).toBeNull();
      expect(mockSave).toHaveBeenCalled();
    });
  });
});
