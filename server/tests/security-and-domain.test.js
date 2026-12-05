const crypto = require('crypto');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || `rzp_test_${crypto.randomBytes(6).toString('hex')}`;
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(16).toString('hex');
process.env.CLIENT_URL = 'http://localhost:4200';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';

const mockUserFindOne = jest.fn();
const mockUserCreate = jest.fn();
const mockUserFindOneAndUpdate = jest.fn();
const mockSessionFindOne = jest.fn();
const mockSessionUpdateMany = jest.fn().mockResolvedValue({});
const mockEmergencyFind = jest.fn();
const mockDispatchFindOne = jest.fn();
const mockDispatchCreate = jest.fn();
const mockSupportTicketCreate = jest.fn();
const mockSupportMessageCreate = jest.fn();
const mockVehicleFindOne = jest.fn();
const mockVehicleFindOneAndUpdate = jest.fn().mockResolvedValue({});
const mockBookingFindOne = jest.fn();
const mockBranchFind = jest.fn();
const mockCategoryFindOne = jest.fn();

jest.mock('../src/models', () => ({
  User: {
    findOne: mockUserFindOne,
    create: mockUserCreate,
    findOneAndUpdate: mockUserFindOneAndUpdate,
    updateOne: jest.fn().mockResolvedValue({}),
    find: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) })
  },
  UserSession: {
    findOne: mockSessionFindOne,
    create: jest.fn().mockResolvedValue({}),
    updateMany: mockSessionUpdateMany,
    updateOne: jest.fn().mockResolvedValue({})
  },
  UserVerificationToken: {
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({}),
    insertMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({})
  },
  UserEmergencyContact: {
    find: mockEmergencyFind,
    create: jest.fn(),
    deleteOne: jest.fn()
  },
  UserDocument: { find: jest.fn().mockResolvedValue([]), findOneAndUpdate: jest.fn(), updateMany: jest.fn() },
  DrivingLicense: { findOne: jest.fn().mockResolvedValue(null), findOneAndUpdate: jest.fn(), updateMany: jest.fn() },
  Branch: { find: mockBranchFind, findOne: jest.fn().mockResolvedValue(null) },
  Vehicle: { findOne: mockVehicleFindOne, findOneAndUpdate: mockVehicleFindOneAndUpdate },
  VehicleModel: { findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }), find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  VehicleCategory: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  VehicleFeature: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  VehicleModelFeature: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  VehicleImage: { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) },
  VehicleInspection: { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) },
  InspectionMedia: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  VehicleMaintenanceRecord: { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) },
  Package: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }), findOne: jest.fn() },
  PackageOriginBranch: { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }), findOne: jest.fn() },
  PackageItinerary: { find: jest.fn() },
  PackageEligibleVehicle: { find: jest.fn() },
  PackageMedia: { find: jest.fn() },
  PackageDepartureSlot: { find: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn() },
  PackageBooking: { findOne: mockBookingFindOne, find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) },
  PackageGearAddOn: { find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }), lean: jest.fn().mockResolvedValue([]) }) },
  PackageBookingAddOn: {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    updateMany: jest.fn().mockResolvedValue({}),
    insertMany: jest.fn().mockResolvedValue([])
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
  PricingAuditLog: {
    create: jest.fn().mockResolvedValue({}),
    find: jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) })
  },
  BillingSetting: {
    findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ id: 'global', grace_minutes: 60 }) }),
    findOneAndUpdate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ id: 'global', grace_minutes: 60 }) })
  },
  FunnelEvent: { create: jest.fn().mockResolvedValue({}) },
  SupportTicketCategory: { findOne: mockCategoryFindOne },
  SupportTicket: { create: mockSupportTicketCreate },
  SupportTicketMessage: { create: mockSupportMessageCreate },
  SupportMessageAttachment: {},
  SupportTicketFeedback: {},
  SupportCannedResponse: {},
  FaqCategory: {},
  FaqArticle: {},
  NewsletterSubscriber: {},
  RoadsideEmergencyDispatch: {
    findOne: mockDispatchFindOne,
    create: mockDispatchCreate
  }
}));

const { validateEnv } = require('../src/config/env');
const { computeRentalPricing, computePackagePricing } = require('../src/services/pricing.service');
const { generateOtpCode, generateAccessToken, inMemoryStore } = require('../src/services/token.service');
const { classifyCoverageZone, calculateDistanceKm } = require('../src/services/sos.service');
const ownerUsers = require('../src/controllers/owner/users.owner');
const digilockerController = require('../src/controllers/digilocker.controller');
const sosController = require('../src/controllers/sos.controller');
const { createApp } = require('../src/server');

function createMockRes() {
  return {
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
}

describe('DriveMate Security, RBAC, Pricing, DigiLocker, SOS & Hardening Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    inMemoryStore.users.clear();
    inMemoryStore.tokens.clear();
    inMemoryStore.sessions.clear();
    inMemoryStore.documents.clear();
    inMemoryStore.licenses.clear();
    process.env.ALLOW_DIGILOCKER_SANDBOX = 'false';
    process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';
  });

  afterAll(() => {
    process.env.ALLOW_IN_MEMORY_FALLBACK = 'false';
  });

  describe('1. Environment Startup Validation', () => {
    it('validateEnv() should fail if JWT_SECRET or RAZORPAY keys are missing', () => {
      const origJwt = process.env.JWT_SECRET;
      delete process.env.JWT_SECRET;
      expect(() => validateEnv({ exitOnError: false })).toThrow(/JWT_SECRET/);
      process.env.JWT_SECRET = origJwt;

      const origRzp = process.env.RAZORPAY_KEY_SECRET;
      delete process.env.RAZORPAY_KEY_SECRET;
      expect(() => validateEnv({ exitOnError: false })).toThrow(/RAZORPAY_KEY_SECRET/);
      process.env.RAZORPAY_KEY_SECRET = origRzp;
    });
  });

  describe('2. Server-Side Pricing Calculations', () => {
    it('computeRentalPricing() calculates base rental, add-ons, zero-dep, 18% GST, and deposit accurately', () => {
      const pricing = computeRentalPricing({
        model: { base_daily_rate: 3000, security_deposit_amount: 5000 },
        selectedAddons: [{ id: 'addon-1', quantity: 2 }],
        dbAddons: [{ id: 'addon-1', item_name: 'Roof Tent', daily_rental_rate: 500 }],
        protectionTier: 'zero_dep',
        depositOption: 'standard',
        rentalDays: 3
      });

      // Base: 9000, Addons: 3000, Protection: 1497 -> Taxable: 13497 -> GST: 2429 -> + 5000 = 20926
      expect(pricing.base_rental_total).toBe(9000);
      expect(pricing.addons_total).toBe(3000);
      expect(pricing.protection_total).toBe(1497);
      expect(pricing.taxable_amount).toBe(13497);
      expect(pricing.gst_amount).toBe(2429);
      expect(pricing.security_deposit).toBe(5000);
      expect(pricing.grand_total).toBe(20926);
    });

    it('computePackagePricing() enforces server-side deposit and branch override pricing', () => {
      const pricing = computePackagePricing({
        pkg: { base_price_per_person: 10000, security_deposit_amount: 5000, duration_days: 4 },
        originBranch: { custom_base_price: 12000 },
        numberOfTravelers: 2,
        gearAddOns: [{ add_on_id: 'g1', quantity: 1 }],
        dbGearItems: [{ id: 'g1', daily_rental_rate: 250 }]
      });

      // Base: 24000, Gear: 1000 -> Taxable: 25000, GST: 4500, Deposit: 5000 -> 34500
      expect(pricing.grand_total).toBe(34500);
    });
  });

  describe('3. Admin -> Owner RBAC Privilege Escalation Prevention', () => {
    it('admin cannot create an owner or admin account via POST /owner/users', async () => {
      const req = {
        user: { id: 'adm-1', role: 'admin' },
        body: { first_name: 'Bad', last_name: 'Actor', email: 'escalate@drivemate.in', password: 'Password123', role: 'owner' }
      };
      const res = createMockRes();
      await ownerUsers.createUser(req, res);

      expect(res.statusCode).toBe(403);
      expect(mockUserCreate).not.toHaveBeenCalled();
    });

    it('admin cannot promote an existing customer to owner via PUT /owner/users/:id', async () => {
      mockUserFindOne.mockResolvedValue({ id: 'cust-1', role: 'customer', email: 'c@drivemate.in' });
      const req = {
        user: { id: 'adm-1', role: 'admin' },
        params: { id: 'cust-1' },
        body: { role: 'owner' }
      };
      const res = createMockRes();
      await ownerUsers.updateUser(req, res);

      expect(res.statusCode).toBe(403);
      expect(mockUserFindOneAndUpdate).not.toHaveBeenCalled();
    });

    it('admin cannot modify an existing owner account via updateUser, updateCustomerKyc, or resetUserPassword', async () => {
      mockUserFindOne.mockResolvedValue({ id: 'own-1', role: 'owner', email: 'owner@drivemate.com' });

      for (const handler of [ownerUsers.updateUser, ownerUsers.updateCustomerKyc, ownerUsers.resetUserPassword]) {
        const res = createMockRes();
        await handler({ user: { id: 'adm-1', role: 'admin' }, params: { id: 'own-1' }, body: { kyc_status: 'rejected' } }, res);
        expect(res.statusCode).toBe(403);
      }
    });

    it('owner CAN create an admin account', async () => {
      mockUserFindOne.mockResolvedValue(null);
      mockUserCreate.mockResolvedValue({
        toObject: () => ({ id: 'adm-new', role: 'admin', email: 'newadmin@drivemate.in' })
      });

      const res = createMockRes();
      await ownerUsers.createUser({
        user: { id: 'own-1', role: 'owner' },
        body: { first_name: 'Ops', last_name: 'Lead', email: 'newadmin@drivemate.in', password: 'Password123', role: 'admin' }
      }, res);

      expect(res.statusCode).toBe(201);
      expect(res.jsonData.user.role).toBe('admin');
    });

    it('updateUserRole rejects invalid legacy roles, non-owners, and owner self-demotion', async () => {
      const nonOwnerRes = createMockRes();
      await ownerUsers.updateUserRole({
        user: { id: 'adm-1', role: 'admin' },
        params: { id: 'cust-1' },
        body: { role: 'staff' }
      }, nonOwnerRes);
      expect(nonOwnerRes.statusCode).toBe(403);

      const legacyRoleRes = createMockRes();
      await ownerUsers.updateUserRole({
        user: { id: 'own-1', role: 'owner' },
        params: { id: 'cust-1' },
        body: { role: 'fleet_manager' }
      }, legacyRoleRes);
      expect(legacyRoleRes.statusCode).toBe(400);

      mockUserFindOne.mockResolvedValue({ id: 'own-1', role: 'owner', email: 'owner@drivemate.com' });
      const selfDemoteRes = createMockRes();
      await ownerUsers.updateUserRole({
        user: { id: 'own-1', role: 'owner' },
        params: { id: 'own-1' },
        body: { role: 'admin' }
      }, selfDemoteRes);
      expect(selfDemoteRes.statusCode).toBe(400);
    });

    it('owner CAN promote customer to staff with hub and clear branch when moving off staff', async () => {
      const { Branch } = require('../src/models');
      mockUserFindOne.mockResolvedValueOnce({ id: 'cust-9', role: 'customer', assigned_branch_id: null });
      Branch.findOne.mockResolvedValueOnce({ id: 'hub-amd', is_active: true });
      mockUserFindOneAndUpdate.mockResolvedValueOnce({
        id: 'cust-9',
        role: 'staff',
        assigned_branch_id: 'hub-amd'
      });

      const promoteRes = createMockRes();
      await ownerUsers.updateUserRole({
        user: { id: 'own-1', role: 'owner' },
        params: { id: 'cust-9' },
        body: { role: 'staff', assigned_branch_id: 'hub-amd' }
      }, promoteRes);

      expect(promoteRes.statusCode).toBe(200);
      expect(mockUserFindOneAndUpdate).toHaveBeenCalledWith(
        { id: 'cust-9' },
        { $set: { role: 'staff', assigned_branch_id: 'hub-amd' } },
        { new: true }
      );
      expect(mockSessionUpdateMany).toHaveBeenCalled();

      mockUserFindOne.mockResolvedValueOnce({ id: 'cust-9', role: 'staff', assigned_branch_id: 'hub-amd' });
      mockUserFindOneAndUpdate.mockResolvedValueOnce({
        id: 'cust-9',
        role: 'admin',
        assigned_branch_id: null
      });

      const adminRes = createMockRes();
      await ownerUsers.updateUserRole({
        user: { id: 'own-1', role: 'owner' },
        params: { id: 'cust-9' },
        body: { role: 'admin' }
      }, adminRes);

      expect(adminRes.statusCode).toBe(200);
      expect(mockUserFindOneAndUpdate).toHaveBeenLastCalledWith(
        { id: 'cust-9' },
        { $set: { role: 'admin', assigned_branch_id: null } },
        { new: true }
      );
    });
  });

  describe('4. Cryptographic OTPs & DigiLocker Sandbox Verification', () => {
    it('generateOtpCode() always produces a 6-digit numeric string', () => {
      for (let i = 0; i < 20; i++) {
        const code = generateOtpCode();
        expect(code).toMatch(/^\d{6}$/);
      }
    });

    it('DigiLocker endpoints return 503 when ALLOW_DIGILOCKER_SANDBOX is disabled', async () => {
      const res = createMockRes();
      await digilockerController.initiate({ user: { id: 'u1' } }, res);
      expect(res.statusCode).toBe(503);
    });

    it('DigiLocker verifyAndPull checks exact OTP, rejects invalid OTP, and locks out after 5 attempts', async () => {
      process.env.ALLOW_DIGILOCKER_SANDBOX = 'true';
      inMemoryStore.users.set('u-dl', { id: 'u-dl', first_name: 'Uzair', last_name: 'S', account_status: 'active' });

      const initRes = createMockRes();
      await digilockerController.initiate({ user: { id: 'u-dl' } }, initRes);
      expect(initRes.statusCode).toBe(200);
      const { txn_id, otp } = initRes.jsonData;

      // Wrong 6-digit OTP fails
      const wrongOtp = otp === '111111' ? '222222' : '111111';
      for (let attempt = 1; attempt <= 4; attempt++) {
        const badRes = createMockRes();
        await digilockerController.verifyAndPull({
          user: { id: 'u-dl' },
          body: { txn_id, otp: wrongOtp, aadhaar_number: '548292018492' }
        }, badRes);
        expect(badRes.statusCode).toBe(400);
      }

      // 5th wrong attempt triggers lockout
      const lockRes = createMockRes();
      await digilockerController.verifyAndPull({
        user: { id: 'u-dl' },
        body: { txn_id, otp: wrongOtp, aadhaar_number: '548292018492' }
      }, lockRes);
      expect(lockRes.statusCode).toBe(429);

      // Fresh initiate + valid OTP succeeds
      const initRes2 = createMockRes();
      await digilockerController.initiate({ user: { id: 'u-dl' } }, initRes2);
      const goodRes = createMockRes();
      await digilockerController.verifyAndPull({
        user: { id: 'u-dl' },
        body: { txn_id: initRes2.jsonData.txn_id, otp: initRes2.jsonData.otp, aadhaar_number: '548292018492' }
      }, goodRes);
      expect(goodRes.statusCode).toBe(200);
      expect(goodRes.jsonData.aadhaar.masked_number).toBe('XXXX-XXXX-8492');
    });
  });

  describe('5. SOS Coverage Zone & Staff Assignment Workflow', () => {
    it('classifyCoverageZone() classifies <=50km standard, 50-60km buffer, >60km out_of_range, and missing GPS', () => {
      const mumbaiHub = [{ id: 'hub-bom', branch_name: 'Mumbai Hub', latitude: 19.076, longitude: 72.8777 }];
      expect(calculateDistanceKm(19.076, 72.8777, 19.076, 72.8777)).toBe(0);
      expect(classifyCoverageZone({ gpsLatitude: 19.08, gpsLongitude: 72.88, branches: mumbaiHub }).coverageZone).toBe('standard');
      // ~55 km north
      expect(classifyCoverageZone({ gpsLatitude: 19.57, gpsLongitude: 72.88, branches: mumbaiHub }).coverageZone).toBe('buffer');
      // ~120 km away
      expect(classifyCoverageZone({ gpsLatitude: 20.15, gpsLongitude: 73.1, branches: mumbaiHub }).coverageZone).toBe('out_of_range');
      expect(classifyCoverageZone({ gpsLatitude: null, gpsLongitude: null, branches: mumbaiHub }).coverageZone).toBe('manual_verification');
    });

    it('SOS raise -> assign -> progress -> handover rejects unassigned staff and succeeds for assigned staff', async () => {
      mockBookingFindOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({ id: 'bk-sos', assigned_vehicle_id: 'veh-1', origin_branch_id: 'hub-1' }) });
      mockVehicleFindOne.mockImplementation(() => ({
        lean: jest.fn().mockResolvedValue({ id: 'veh-1', model_id: 'm1', license_plate_number: 'MH01AA1111', operational_status: 'available' }),
        operational_status: 'available',
        save: jest.fn().mockResolvedValue(true)
      }));
      mockBranchFind.mockReturnValue({ lean: jest.fn().mockResolvedValue([{ id: 'hub-1', branch_name: 'Mumbai Hub', latitude: 19.076, longitude: 72.8777 }]) });
      mockCategoryFindOne.mockResolvedValue({ id: 'cat-sos' });
      mockSupportTicketCreate.mockResolvedValue({ id: 'tkt-1' });
      mockSupportMessageCreate.mockResolvedValue({ id: 'msg-1' });
      mockDispatchCreate.mockImplementation(async (doc) => ({ id: 'sos-1', ...doc }));

      const raiseRes = createMockRes();
      await sosController.raiseSos({
        user: { id: 'cust-1', first_name: 'Aarav' },
        body: { booking_id: 'bk-sos', incident_type: 'tyre_puncture', gps_latitude: 19.08, gps_longitude: 72.88, location_address: 'Western Express Hwy' }
      }, raiseRes);
      expect(raiseRes.statusCode).toBe(201);
      expect(raiseRes.jsonData.coverage_zone).toBe('standard');

      const dispatchRecord = {
        id: 'sos-1',
        ticket_number: 'SOS-2026-ABCDEF',
        vehicle_id: 'veh-1',
        booking_id: 'bk-sos',
        replacement_details: { assigned_employee_id: 'staff-assigned' },
        timeline: [],
        save: jest.fn().mockResolvedValue(true)
      };
      mockDispatchFindOne.mockResolvedValue(dispatchRecord);

      // Unassigned staff blocked
      const badStaffRes = createMockRes();
      await sosController.updateProgress({
        user: { id: 'staff-other', role: 'staff' },
        params: { id: 'sos-1' },
        body: { stage: 'arrived' }
      }, badStaffRes);
      expect(badStaffRes.statusCode).toBe(403);

      // Assigned staff can complete handover
      dispatchRecord.replacement_details.assigned_replacement_vehicle_id = 'veh-repl';
      mockBookingFindOne.mockResolvedValue({ id: 'bk-sos', assigned_vehicle_id: 'veh-1', save: jest.fn().mockResolvedValue(true) });
      const handoverRes = createMockRes();
      await sosController.completeHandover({
        user: { id: 'staff-assigned', role: 'staff', first_name: 'Vikram' },
        params: { id: 'sos-1' },
        body: { replacement_odometer: 12000, broken_odometer: 15000 }
      }, handoverRes);
      expect(handoverRes.statusCode).toBe(200);
      expect(dispatchRecord.dispatch_status).toBe('resolved');
    });
  });

  describe('6. Express Hardening, Dedicated Emergency Contacts Route & Rate Limiting', () => {
    it('applies helmet headers, enforces CORS origin restriction, and rejects >1MB JSON payloads', async () => {
      const app = createApp();

      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
      expect(healthRes.headers['x-frame-options']).toBe('SAMEORIGIN');

      const badCorsRes = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
      expect(badCorsRes.status).toBe(403);

      const bigBody = { data: 'a'.repeat(1100 * 1024) };
      const tooLargeRes = await request(app).post('/api/auth/login').send(bigBody);
      expect(tooLargeRes.status).toBe(413);
    });

    it('GET /api/auth/emergency-contacts uses dedicated handler rather than getMe', async () => {
      const app = createApp();
      const userId = 'u-ec-1';
      const sessionId = 'sess-ec-1';
      inMemoryStore.users.set(userId, { id: userId, email: 'ec@drivemate.in', role: 'customer', account_status: 'active' });
      inMemoryStore.sessions.set(sessionId, {
        id: sessionId,
        user_id: userId,
        revoked_at: null,
        expires_at: new Date(Date.now() + 60000)
      });
      inMemoryStore.emergencyContacts.set('ec-1', {
        id: 'ec-1',
        user_id: userId,
        contact_name: 'Riya',
        relationship: 'Sister',
        phone_number: '+919999988888'
      });

      const token = generateAccessToken(inMemoryStore.users.get(userId), sessionId);
      const res = await request(app)
        .get('/api/auth/emergency-contacts')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.emergency_contacts).toHaveLength(1);
      expect(res.body.data).toBeUndefined();
    });

    it('rate limits excessive /api/auth/login attempts with HTTP 429', async () => {
      const app = createApp();
      const email = 'ratelimit@drivemate.in';

      for (let i = 0; i < 10; i++) {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email, password: 'wrongpassword' });
        expect(res.status).toBe(401);
      }

      const throttled = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'wrongpassword' });
      expect(throttled.status).toBe(429);
    });
  });
});
