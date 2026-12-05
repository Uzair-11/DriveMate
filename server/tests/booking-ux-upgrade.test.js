const crypto = require('crypto');
const mongoose = require('mongoose');

jest.mock('razorpay', () => {
  return jest.fn().mockImplementation(() => ({
    orders: {
      create: jest.fn().mockResolvedValue({
        id: 'order_ux_mock_1',
        amount: 200000,
        currency: 'INR'
      })
    },
    payments: {
      fetch: jest.fn(),
      refund: jest.fn()
    }
  }));
});

const pricingService = require('../src/services/pricing.service');
const bookingService = require('../src/services/booking.service');
const fleetController = require('../src/controllers/fleet.controller');
const paymentController = require('../src/controllers/payment.controller');
const authProfileController = require('../src/controllers/auth/profile.auth');
const ownerProtectionController = require('../src/controllers/owner/protection.owner');
const {
  User,
  DrivingLicense,
  UserEmergencyContact,
  UserDocument,
  Branch,
  Vehicle,
  VehicleModel,
  PackageBooking,
  PackageBookingAddOn,
  BookingProtection,
  ProtectionPlan,
  BillingSetting,
  PricingAuditLog,
  FunnelEvent
} = require('../src/models');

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

describe('Vehicle Booking Page Upgrade — Grace Period, Hold Resume, Masking, Age & Calendar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('1. Billing Grace Period Boundary Calculations (60-min default)', () => {
    it('bills 3d 2h (74 hrs) as 4 days with explicit reason when grace_minutes = 60', () => {
      const res = pricingService.calculateRentalDurationDays('2026-12-04', '2026-12-07', '08:00', '10:00', 60);
      expect(res.billable_days).toBe(4);
      expect(res.rentalDays).toBe(4);
      expect(res.actual_hours).toBe(74);
      expect(res.grace_minutes).toBe(60);
      expect(res.billing_reason).toMatch(/3 days 2 hrs -> billed as 4 days/i);
    });

    it('bills 3d 2h 30m (74.5 hrs) as 4 days with overrun reason when grace_minutes = 60', () => {
      const res = pricingService.calculateRentalDurationDays('2026-12-04', '2026-12-07', '08:00', '10:30', 60);
      expect(res.billable_days).toBe(4);
      expect(res.actual_hours).toBe(74.5);
      expect(res.billing_reason).toMatch(/3 days 2 hrs 30 mins -> billed as 4 days/i);
    });

    it('waives overrun within 60-min grace (3d 1h / 73 hrs -> billed as 3 days)', () => {
      const res = pricingService.calculateRentalDurationDays('2026-12-04', '2026-12-07', '08:00', '09:00', 60);
      expect(res.billable_days).toBe(3);
      expect(res.rentalDays).toBe(3);
      expect(res.actual_hours).toBe(73);
      expect(res.billing_reason).toMatch(/3 days 1 hr -> billed as 3 days.*within 60-min grace/i);
    });

    it('bills sub-24h trip (2h 30m same day) as 1 day minimum with clear reason', () => {
      const res = pricingService.calculateRentalDurationDays('2026-12-10', '2026-12-10', '08:00', '10:30', 60);
      expect(res.billable_days).toBe(1);
      expect(res.actual_hours).toBe(2.5);
      expect(res.billing_reason).toMatch(/2 hrs 30 mins -> billed as 1 day/i);
    });

    it('respects editable grace_minutes (e.g., 120 mins waives 3d 2h -> 3 days)', () => {
      const res = pricingService.calculateRentalDurationDays('2026-12-04', '2026-12-07', '08:00', '10:00', 120);
      expect(res.billable_days).toBe(3);
      expect(res.billing_reason).toMatch(/within 120-min grace/i);
    });

    it('computeRentalPricing includes structured line_items[] and doorstep delivery_fee', () => {
      const pricing = pricingService.computeRentalPricing({
        model: { base_daily_rate: 5000, security_deposit_amount: 10000 },
        selectedPlan: { id: 'plan-std', name: 'Standard Cover', description: 'Included', price_per_day: 0 },
        depositOption: 'standard',
        rentalDays: 2,
        deliveryFee: 500,
        actualHours: 48,
        graceMinutes: 60,
        billingReason: '2 days -> billed as 2 days'
      });
      expect(pricing.delivery_fee).toBe(500);
      expect(pricing.taxable_amount).toBe(10500);
      expect(pricing.gst_amount).toBe(1890);
      expect(pricing.grand_total).toBe(22390);
      expect(pricing.line_items.some(li => li.key === 'delivery_fee' && li.amount === 500)).toBe(true);
    });
  });

  describe('2. Owner Billing Grace Setting API & Audit Log', () => {
    it('PUT /api/owner/settings/billing validates range and logs audit trail', async () => {
      const badRes = createMockRes();
      await ownerProtectionController.updateBillingSettings({ body: { grace_minutes: 999 }, user: { id: 'owner-1' } }, badRes);
      expect(badRes.statusCode).toBe(400);

      jest.spyOn(BillingSetting, 'findOne').mockReturnValue({ lean: async () => ({ id: 'global', grace_minutes: 60 }) });
      jest.spyOn(BillingSetting, 'findOneAndUpdate').mockReturnValue({ lean: async () => ({ id: 'global', grace_minutes: 90 }) });
      const auditSpy = jest.spyOn(PricingAuditLog, 'create').mockResolvedValue({});

      const okRes = createMockRes();
      await ownerProtectionController.updateBillingSettings(
        { body: { grace_minutes: 90 }, user: { id: 'owner-1', email: 'owner@dm.in', role: 'owner' } },
        okRes
      );
      expect(okRes.statusCode).toBe(200);
      expect(okRes.jsonData.settings.grace_minutes).toBe(90);
      expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
        entity_type: 'billing_setting',
        field_changed: 'grace_minutes',
        old_value: 60,
        new_value: 90
      }));
    });
  });

  describe('3. Payment Mode & Masked Driving Licence (/payments/key & /auth/me)', () => {
    it('GET /api/payments/key returns mode = test or live accurately', async () => {
      const prevKey = process.env.RAZORPAY_KEY_ID;
      const prevMock = process.env.ENABLE_MOCK_PAYMENTS;
      process.env.RAZORPAY_KEY_ID = 'rzp_live_ABC123';
      process.env.ENABLE_MOCK_PAYMENTS = 'false';
      const liveRes = createMockRes();
      await paymentController.getRazorpayKey({}, liveRes);
      expect(liveRes.jsonData.mode).toBe('live');

      process.env.RAZORPAY_KEY_ID = 'rzp_test_ABC123';
      const testRes = createMockRes();
      await paymentController.getRazorpayKey({}, testRes);
      expect(testRes.jsonData.mode).toBe('test');
      process.env.RAZORPAY_KEY_ID = prevKey;
      process.env.ENABLE_MOCK_PAYMENTS = prevMock;
    });

    it('GET /api/auth/me returns driving_license_masked (GJ01••••••2142)', async () => {
      const readyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
      jest.spyOn(User, 'findOne').mockResolvedValue({
        id: 'u-1',
        first_name: 'Aarav',
        last_name: 'Patel',
        kyc_status: 'verified',
        date_of_birth: new Date('1995-03-15')
      });
      jest.spyOn(DrivingLicense, 'findOne').mockResolvedValue({
        id: 'dl-1',
        user_id: 'u-1',
        license_number: 'GJ0120200012142',
        verification_status: 'verified'
      });
      jest.spyOn(UserEmergencyContact, 'find').mockResolvedValue([]);
      jest.spyOn(UserDocument, 'find').mockResolvedValue([]);

      const res = createMockRes();
      await authProfileController.getMe({ user: { id: 'u-1' } }, res);
      if (readyDesc) Object.defineProperty(mongoose.connection, 'readyState', readyDesc);

      expect(res.statusCode).toBe(200);
      expect(res.jsonData.data.driving_license_masked).toBe('GJ01••••••2142');
      expect(res.jsonData.data.driving_license.license_number_masked).toBe('GJ01••••••2142');
    });
  });

  describe('4. 21+ Driver Age, DL Return-Date Validity & Active Hold Resume/Expiry', () => {
    it('rejects drivers under 21 and DL expiring before return date', async () => {
      await expect(
        bookingService.validateDriverAndLicenseEligibility({
          userId: 'u-young',
          bodyDob: '2007-01-01',
          requestedStart: new Date('2026-12-15T10:00:00+05:30'),
          requestedEnd: new Date('2026-12-18T18:00:00+05:30')
        })
      ).rejects.toThrow(/at least 21 years old/i);

      await expect(
        bookingService.validateDriverAndLicenseEligibility({
          userId: 'u-exp',
          bodyDob: '1992-05-01',
          drivingLicense: { expiry_date: '2026-12-16' },
          requestedStart: new Date('2026-12-15T10:00:00+05:30'),
          requestedEnd: new Date('2026-12-18T18:00:00+05:30')
        })
      ).rejects.toThrow(/expires before the trip return date/i);
    });

    it('GET /api/fleet/holds/active returns live pending hold & reuses Razorpay order', async () => {
      const expiresAt = new Date(Date.now() + 8 * 60 * 1000);
      jest.spyOn(PackageBooking, 'findOne').mockImplementation(() => ({
        sort: jest.fn().mockResolvedValue({
          id: 'bk-hold-live',
          booking_reference_code: 'DM-RENT-LIVE1',
          package_id: 'mod-thar',
          assigned_vehicle_id: 'veh-1',
          origin_branch_id: 'hub-amd',
          drop_branch_id: 'hub-amd',
          trip_start_date: new Date('2026-12-15T10:00:00+05:30'),
          trip_end_date: new Date('2026-12-17T18:00:00+05:30'),
          hold_expires_at: expiresAt,
          razorpay_order_id: 'order_hold_keep_9',
          total_package_amount: 11800,
          security_deposit_amount: 0,
          billable_days: 3,
          actual_hours: 56,
          grace_minutes: 60,
          billing_reason: '2 days 8 hrs -> billed as 3 days',
          delivery_fee: 0
        })
      }));
      jest.spyOn(VehicleModel, 'findOne').mockReturnValue({ lean: async () => ({ id: 'mod-thar', brand: 'Mahindra', model_name: 'Thar', base_daily_rate: 3000 }) });
      jest.spyOn(Branch, 'findOne').mockReturnValue({ lean: async () => ({ id: 'hub-amd', branch_name: 'Ahmedabad Yard' }) });
      jest.spyOn(PackageBookingAddOn, 'find').mockReturnValue({ lean: async () => [] });
      jest.spyOn(BookingProtection, 'findOne').mockReturnValue({ lean: async () => null });

      const res = createMockRes();
      await fleetController.getActiveHold({ user: { id: 'u-1' }, query: { model_id: 'mod-thar' } }, res);
      expect(res.statusCode).toBe(200);
      expect(res.jsonData.active_hold.booking_id).toBe('bk-hold-live');
      expect(res.jsonData.active_hold.razorpay.order_id).toBe('order_hold_keep_9');
      expect(res.jsonData.active_hold.remaining_seconds).toBeGreaterThan(400);
    });
  });

  describe('5. Availability Calendar Endpoint Marks Booked Dates & Ignores Expired Holds', () => {
    it('GET /api/fleet/:modelId/availability-calendar flags fully-booked day only', async () => {
      jest.spyOn(VehicleModel, 'findOne').mockResolvedValue({ id: 'mod-1', brand: 'Toyota', model_name: 'Fortuner' });
      jest.spyOn(Branch, 'findOne').mockResolvedValue({ id: 'hub-amd', branch_name: 'Ahmedabad', is_active: true });
      jest.spyOn(Vehicle, 'find').mockReturnValue({
        select: () => ({ lean: async () => [{ id: 'veh-1', branch_id: 'hub-amd', operational_status: 'available' }] })
      });
      jest.spyOn(PackageBooking, 'find').mockReturnValue({
        select: () => ({
          lean: async () => [
            {
              assigned_vehicle_id: 'veh-1',
              booking_status: 'confirmed',
              trip_start_date: new Date('2026-12-10T09:00:00+05:30'),
              trip_end_date: new Date('2026-12-11T18:00:00+05:30')
            },
            {
              // Expired pending hold MUST NOT block 2026-12-12
              assigned_vehicle_id: 'veh-1',
              booking_status: 'pending',
              hold_expires_at: new Date(Date.now() - 60000),
              trip_start_date: new Date('2026-12-12T09:00:00+05:30'),
              trip_end_date: new Date('2026-12-12T18:00:00+05:30')
            }
          ]
        })
      });

      const res = createMockRes();
      await fleetController.getModelAvailabilityCalendar(
        { params: { modelId: 'mod-1' }, query: { hub_id: 'hub-amd', from: '2026-12-10', to: '2026-12-13' } },
        res
      );
      expect(res.statusCode).toBe(200);
      expect(res.jsonData.unavailable_dates).toEqual(['2026-12-10', '2026-12-11']);
      expect(res.jsonData.date_availability['2026-12-12']).toBe(1);
    });
  });
});
