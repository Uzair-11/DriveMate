const crypto = require('crypto');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || `rzp_test_${crypto.randomBytes(6).toString('hex')}`;
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(16).toString('hex');
process.env.IMAGEKIT_PUBLIC_KEY = process.env.IMAGEKIT_PUBLIC_KEY || 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY = process.env.IMAGEKIT_PRIVATE_KEY || 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT = process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/drivematetest';
process.env.CLIENT_URL = 'http://localhost:4200';
process.env.ALLOW_MOCK_PAYMENTS = 'false';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';

const mockPaymentFetch = jest.fn();
const mockPaymentRefund = jest.fn();
const mockOrderCreate = jest.fn();

jest.mock('razorpay', () => {
  return jest.fn().mockImplementation(() => ({
    orders: { create: mockOrderCreate },
    payments: {
      fetch: mockPaymentFetch,
      refund: mockPaymentRefund
    }
  }));
});

const {
  User,
  UserSession,
  UserDocument,
  ProtectionPlan,
  PackageGearAddOn,
  PackageBookingAddOn,
  BranchAddOnStock,
  BookingProtection,
  PricingAuditLog,
  PackageBooking,
  PackageDepartureSlot,
  Package,
  Vehicle,
  VehicleModel,
  Branch,
  DrivingLicense
} = require('../src/models');
const fleetController = require('../src/controllers/fleet.controller');
const ownerProtectionController = require('../src/controllers/owner/protection.owner');
const ownerAddonsController = require('../src/controllers/owner/addons.owner');
const ownerBookingsController = require('../src/controllers/owner/bookings.owner');
const packageBookingsController = require('../src/controllers/package.bookings.controller');
const { createApp } = require('../src/server');
const { generateAccessToken, inMemoryStore } = require('../src/services/token.service');
const { listCustomerAddOnsWithAvailability } = require('../src/services/addon-inventory.service');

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

function makeSignedRazorpayPayload(orderId, paymentId) {
  const sig = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: sig
  };
}

describe('Phase 8: Dynamic Protection Plans, Add-ons, Stock Locking & Audit Logs', () => {
  const hubAmd = {
    id: 'hub-amd-001',
    branch_name: 'Ahmedabad Yard',
    branch_code: 'AMD-01',
    city: 'Ahmedabad',
    state: 'Gujarat',
    is_active: true
  };

  const vehFortuner = {
    id: 'veh-amd-fortuner',
    model_id: 'mod-fortuner',
    branch_id: hubAmd.id,
    license_plate_number: 'GJ01FL8800',
    operational_status: 'available',
    __v: 0
  };

  const modelFortuner = {
    id: 'mod-fortuner',
    brand: 'Toyota',
    model_name: 'Fortuner Legender 4x4',
    category_id: 'suv',
    base_daily_rate: 5000,
    security_deposit_amount: 0
  };

  const planStandard = {
    id: 'plan-standard',
    code: 'basic',
    name: 'Standard Cover',
    description: 'Third-party & standard comprehensive.',
    price_per_day: 0,
    is_default: true,
    is_popular: false,
    is_active: true,
    sort_order: 1
  };

  const planZeroDep = {
    id: 'plan-zero-dep',
    code: 'zero_dep',
    name: 'Zero-Dep Adventure',
    description: 'Zero deductible adventure protection.',
    price_per_day: 499,
    is_default: false,
    is_popular: true,
    is_active: true,
    sort_order: 2
  };

  const addonTent = {
    id: 'addon-roof-tent',
    item_name: 'Roof-Top Expedition Tent',
    category: 'camping',
    pricing_type: 'per_day',
    daily_rental_rate: 700,
    max_quantity_per_booking: 5,
    applicable_vehicle_types: [],
    is_available: true,
    sort_order: 1
  };

  const addonHelmet = {
    id: 'addon-helmet',
    item_name: 'Riding Helmet & Armor Pack',
    category: 'safety',
    pricing_type: 'per_day',
    daily_rental_rate: 200,
    max_quantity_per_booking: 5,
    applicable_vehicle_types: [],
    is_available: true,
    sort_order: 2
  };

  const addonFullTank = {
    id: 'addon-full-tank',
    item_name: 'Full Fuel Tank Option',
    category: 'comfort',
    pricing_type: 'flat',
    daily_rental_rate: 1500,
    max_quantity_per_booking: 1,
    applicable_vehicle_types: [],
    is_available: true,
    sort_order: 3
  };

  const futureStart = new Date(Date.now() + 4 * 86400000).toISOString().split('T')[0];
  const futureEnd = new Date(Date.now() + 6 * 86400000).toISOString().split('T')[0];

  afterEach(() => {
    jest.restoreAllMocks();
    inMemoryStore.sessions.clear();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Test 1: Client sending a tampered lower price for an add-on or plan is ignored and server DB price is enforced', async () => {
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehFortuner });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAmd);
    jest.spyOn(ProtectionPlan, 'findOne').mockImplementation(q => ({
      lean: async () => (q.id === planZeroDep.id ? planZeroDep : planStandard),
      sort: () => ({ lean: async () => planStandard })
    }));
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({
      lean: async () => [addonTent, addonFullTank]
    });

    const app = createApp();
    // Client attempts to spoof price=1 on both Zero-Dep plan, 2 tents (per_day), and 1 full-tank (flat)
    const quoteRes = await request(app)
      .post('/api/bookings/quote')
      .send({
        vehicleId: vehFortuner.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd,
        pickup_time: '10:00',
        dropoff_time: '10:00',
        deposit_option: 'zero',
        plan_id: planZeroDep.id,
        addons: [
          { addon_id: addonTent.id, quantity: 2, price: 1, unit_price: 1 },
          { addon_id: addonFullTank.id, quantity: 1, price: 1, unit_price: 1 }
        ]
      });

    expect(quoteRes.statusCode).toBe(200);
    // 2 days * 5000 = 10000 base
    // Tents: 2 days * 2 qty * 700 = 2800; Full tank flat: 1 * 1500 = 1500 => addons_total = 4300
    // Zero-Dep protection: 2 days * 499 = 998
    // Taxable = 10000 + 4300 + 998 = 15298; GST 18% = 2754; Grand Total = 18052
    expect(quoteRes.body.pricing.base_rental_total).toBe(10000);
    expect(quoteRes.body.pricing.addons_total).toBe(4300);
    expect(quoteRes.body.pricing.protection_total).toBe(998);
    expect(quoteRes.body.pricing.gst_amount).toBe(2754);
    expect(quoteRes.body.pricing.grand_total).toBe(18052);
    expect(quoteRes.body.pricing.addons[0].unit_price_snapshot).toBe(700);
    expect(quoteRes.body.pricing.addons[1].pricing_type).toBe('flat');
    expect(quoteRes.body.pricing.addons[1].line_total).toBe(1500);
  });

  it('Test 2: Owner updates an add-on price with Audit Log, while existing booking retains immutable snapshot price', async () => {
    const saveMock = jest.fn().mockResolvedValue(true);
    const mutableTent = {
      ...addonTent,
      save: saveMock,
      toObject: () => ({ ...addonTent, daily_rental_rate: 800 })
    };

    jest.spyOn(PackageGearAddOn, 'findOne').mockResolvedValue(mutableTent);
    const auditSpy = jest.spyOn(PricingAuditLog, 'create').mockResolvedValue({ id: 'aud-1' });

    const updateRes = createMockRes();
    await ownerAddonsController.updateAddOn({
      params: { id: addonTent.id },
      user: { id: 'usr-owner', email: 'owner@drivemate.com', role: 'owner' },
      body: { daily_rental_rate: 800 }
    }, updateRes);

    expect(updateRes.statusCode).toBe(200);
    expect(saveMock).toHaveBeenCalled();
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      entity_type: 'addon',
      entity_id: addonTent.id,
      field_changed: 'daily_rental_rate',
      old_value: 700,
      new_value: 800,
      changed_by_email: 'owner@drivemate.com'
    }));

    // Old booking viewed via getBookingById preserves ₹700 snapshot price despite ₹800 catalog price
    const oldBooking = {
      id: 'bk-old-1',
      booking_reference_code: 'DM-RENT-SNAPSHOT1',
      user_id: 'usr-cust',
      package_id: modelFortuner.id,
      slot_id: 'slot-old-1',
      origin_branch_id: hubAmd.id,
      drop_branch_id: hubAmd.id,
      assigned_vehicle_id: vehFortuner.id,
      total_package_amount: 14000,
      booking_status: 'confirmed'
    };
    const oldAddonRow = {
      id: 'bao-1',
      package_booking_id: 'bk-old-1',
      add_on_id: addonTent.id,
      quantity: 2,
      unit_price: 700,
      name_snapshot: 'Roof-Top Expedition Tent',
      unit_price_snapshot: 700,
      pricing_type: 'per_day',
      days: 2,
      line_total: 2800
    };
    const oldProtRow = {
      booking_id: 'bk-old-1',
      plan_id: planZeroDep.id,
      name_snapshot: 'Zero-Dep Adventure',
      price_per_day_snapshot: 499,
      days: 2,
      line_total: 998
    };

    jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => oldBooking });
    jest.spyOn(User, 'findOne').mockReturnValue({ lean: async () => ({ id: 'usr-cust', email: 'c@dm.in' }) });
    jest.spyOn(Package, 'findOne').mockReturnValue({ lean: async () => null });
    jest.spyOn(PackageDepartureSlot, 'findOne').mockReturnValue({ lean: async () => ({ id: 'slot-old-1', start_date: futureStart, end_date: futureEnd }) });
    jest.spyOn(Branch, 'findOne').mockReturnValue({ lean: async () => hubAmd });
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehFortuner });
    jest.spyOn(Vehicle, 'find').mockReturnValue({ lean: async () => [vehFortuner] });
    jest.spyOn(DrivingLicense, 'findOne').mockReturnValue({ lean: async () => null });
    jest.spyOn(UserDocument, 'find').mockReturnValue({ lean: async () => [] });
    jest.spyOn(PackageBookingAddOn, 'find').mockReturnValue({ lean: async () => [oldAddonRow] });
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({ lean: async () => [{ ...addonTent, daily_rental_rate: 800 }] });
    jest.spyOn(VehicleModel, 'find').mockReturnValue({ lean: async () => [modelFortuner] });
    jest.spyOn(BookingProtection, 'findOne').mockReturnValue({ lean: async () => oldProtRow });

    const viewRes = createMockRes();
    await ownerBookingsController.getBookingById({ params: { id: 'bk-old-1' } }, viewRes);

    expect(viewRes.statusCode).toBe(200);
    expect(viewRes.jsonData.booking.protection_plan.price_per_day_snapshot).toBe(499);
    expect(viewRes.jsonData.booking.add_ons[0].unit_price_snapshot).toBe(700);
    expect(viewRes.jsonData.booking.add_ons[0].line_total).toBe(2800);
  });

  it('Test 3: Booking 3 tents when only 2 exist at that pick-up hub returns 409', async () => {
    const rzp = makeSignedRazorpayPayload('order_tent_over', 'pay_tent_over');
    // 2 days * 5000 + 3 tents * 2 days * 700 (=4200) = 14200 + 18% GST (2556) = 16756 => 1675600 paise
    mockPaymentFetch.mockResolvedValue({
      id: rzp.razorpay_payment_id,
      order_id: rzp.razorpay_order_id,
      amount: 1675600,
      currency: 'INR',
      status: 'captured'
    });
    mockPaymentRefund.mockResolvedValue({ id: 'rfnd_tent_over' });

    jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehFortuner });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAmd);
    jest.spyOn(ProtectionPlan, 'findOne').mockImplementation(() => ({
      lean: async () => planStandard,
      sort: () => ({ lean: async () => planStandard })
    }));
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({ lean: async () => [addonTent] });
    jest.spyOn(PackageBooking, 'find')
      .mockResolvedValueOnce([]) // releaseExpiredHolds
      .mockReturnValue({ select: () => ({ lean: async () => [] }) });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });
    const vehLockSpy = jest.spyOn(Vehicle, 'findOneAndUpdate').mockResolvedValue({ ...vehFortuner, operational_status: 'reserved' });

    // Stock at hubAmd is only 2 units -> atomic lock with total_quantity: { $gte: 3 } returns null!
    jest.spyOn(BranchAddOnStock, 'findOneAndUpdate').mockResolvedValue(null);
    jest.spyOn(BranchAddOnStock, 'findOne').mockReturnValue({
      lean: async () => ({ branch_id: hubAmd.id, addon_id: addonTent.id, total_quantity: 2 })
    });

    const res = createMockRes();
    await fleetController.bookVehicleRental({
      user: { id: 'usr-cust-1' },
      body: {
        vehicleId: vehFortuner.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd,
        pickup_time: '10:00',
        dropoff_time: '10:00',
        deposit_option: 'zero',
        addons: [{ addon_id: addonTent.id, quantity: 3 }],
        ...rzp
      }
    }, res);

    expect(res.statusCode).toBe(409);
    expect(res.jsonData.message).toMatch(/Insufficient stock.*Available: 2.*Requested: 3/i);
    expect(res.jsonData.refund_initiated).toBe(true);
    expect(vehLockSpy).toHaveBeenCalled();
  });

  it('Test 4: Two customers concurrently booking the last helmet pack -> one succeeds, one gets 409', async () => {
    const rzpA = makeSignedRazorpayPayload('order_hel_a', 'pay_hel_a');
    const rzpB = makeSignedRazorpayPayload('order_hel_b', 'pay_hel_b');
    // 2 days * 5000 + 2 days * 200 (=400) = 10400 + 18% GST (1872) = 12272 => 1227200 paise
    mockPaymentFetch.mockImplementation(async (pid) => ({
      id: pid,
      order_id: pid === 'pay_hel_a' ? rzpA.razorpay_order_id : rzpB.razorpay_order_id,
      amount: 1227200,
      currency: 'INR',
      status: 'captured'
    }));
    mockPaymentRefund.mockResolvedValue({ id: 'rfnd_hel_race' });

    const secondUnit = { ...vehFortuner, id: 'veh-amd-fortuner-2', license_plate_number: 'GJ01FL8801' };

    jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAmd);
    jest.spyOn(ProtectionPlan, 'findOne').mockImplementation(() => ({
      lean: async () => planStandard,
      sort: () => ({ lean: async () => planStandard })
    }));
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({ lean: async () => [addonHelmet] });
    jest.spyOn(PackageBooking, 'find').mockImplementation(query => {
      if (query && query.hold_expires_at) return Promise.resolve([]);
      return { select: () => ({ lean: async () => [] }) };
    });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });
    jest.spyOn(Vehicle, 'find').mockReturnValue({ lean: async () => [vehFortuner, secondUnit] });

    let vehCall = 0;
    jest.spyOn(Vehicle, 'findOneAndUpdate').mockImplementation(async () => {
      vehCall++;
      return vehCall === 1 ? { ...vehFortuner, operational_status: 'reserved' } : { ...secondUnit, operational_status: 'reserved' };
    });

    // Only 1 Helmet Pack exists at hubAmd -> first atomic lock succeeds, second returns null (409)
    let lockTaken = false;
    jest.spyOn(BranchAddOnStock, 'findOneAndUpdate').mockImplementation(async () => {
      if (!lockTaken) {
        lockTaken = true;
        return { branch_id: hubAmd.id, addon_id: addonHelmet.id, total_quantity: 1 };
      }
      return null;
    });
    jest.spyOn(BranchAddOnStock, 'findOne').mockReturnValue({
      lean: async () => ({ branch_id: hubAmd.id, addon_id: addonHelmet.id, total_quantity: 1 })
    });
    jest.spyOn(BranchAddOnStock, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(DrivingLicense, 'findOneAndUpdate').mockResolvedValue({});
    jest.spyOn(PackageDepartureSlot, 'create').mockImplementation(async (doc) => doc);
    jest.spyOn(PackageBooking, 'create').mockImplementation(async (doc) => ({
      ...doc,
      id: `bk-${Math.random().toString(36).slice(2, 7)}`,
      toObject: () => ({ ...doc })
    }));
    jest.spyOn(BookingProtection, 'create').mockResolvedValue({});
    jest.spyOn(PackageBookingAddOn, 'insertMany').mockResolvedValue([]);

    const resA = createMockRes();
    const resB = createMockRes();

    await Promise.all([
      fleetController.bookVehicleRental({
        user: { id: 'usr-a' },
        body: {
          model_id: modelFortuner.id,
          pickup_hub: hubAmd.id,
          pickup_date: futureStart,
          dropoff_date: futureEnd,
          pickup_time: '10:00',
          dropoff_time: '10:00',
          deposit_option: 'zero',
          addons: [{ addon_id: addonHelmet.id, quantity: 1 }],
          ...rzpA
        }
      }, resA),
      fleetController.bookVehicleRental({
        user: { id: 'usr-b' },
        body: {
          model_id: modelFortuner.id,
          pickup_hub: hubAmd.id,
          pickup_date: futureStart,
          dropoff_date: futureEnd,
          pickup_time: '10:00',
          dropoff_time: '10:00',
          deposit_option: 'zero',
          addons: [{ addon_id: addonHelmet.id, quantity: 1 }],
          ...rzpB
        }
      }, resB)
    ]);

    const statuses = [resA.statusCode, resB.statusCode].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  });

  it('Test 5: Selecting an inactive add-on is rejected with 400', async () => {
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehFortuner });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAmd);
    jest.spyOn(ProtectionPlan, 'findOne').mockImplementation(() => ({
      lean: async () => planStandard,
      sort: () => ({ lean: async () => planStandard })
    }));
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({
      lean: async () => [{ ...addonTent, is_available: false }]
    });

    const res = createMockRes();
    await fleetController.quoteRentalBooking({
      body: {
        vehicleId: vehFortuner.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd,
        addons: [{ addon_id: addonTent.id, quantity: 1 }]
      }
    }, res);

    expect(res.statusCode).toBe(400);
    expect(res.jsonData.message).toMatch(/inactive/i);
  });

  it('Test 6: Deactivating the default protection plan without naming a replacement is rejected with 400', async () => {
    jest.spyOn(ProtectionPlan, 'findOne').mockResolvedValue({ ...planStandard, save: jest.fn() });

    const failRes = createMockRes();
    await ownerProtectionController.updateProtectionPlan({
      params: { id: planStandard.id },
      user: { id: 'usr-owner', email: 'owner@drivemate.com', role: 'owner' },
      body: { is_active: false }
    }, failRes);

    expect(failRes.statusCode).toBe(400);
    expect(failRes.jsonData.message).toMatch(/replacement default plan/i);
  });

  it('Test 7: Cancelling a booking releases its add-on stock and restores customer add-on availability', async () => {
    const saveMock = jest.fn().mockResolvedValue(true);
    const bookingDoc = {
      id: 'bk-cancel-gear',
      booking_reference_code: 'DM-RENT-CAN999',
      user_id: 'usr-cust-1',
      origin_branch_id: hubAmd.id,
      slot_id: 'slot-cancel-1',
      assigned_vehicle_id: vehFortuner.id,
      booking_status: 'confirmed',
      total_package_amount: 12000,
      security_deposit_amount: 5000,
      save: saveMock
    };

    jest.spyOn(PackageBooking, 'findOne').mockResolvedValue(bookingDoc);
    jest.spyOn(PackageDepartureSlot, 'findOne').mockResolvedValue({
      id: 'slot-cancel-1',
      start_date: new Date(Date.now() + 5 * 86400000),
      end_date: new Date(Date.now() + 7 * 86400000)
    });
    jest.spyOn(Vehicle, 'findOneAndUpdate').mockResolvedValue({});
    jest.spyOn(PackageDepartureSlot, 'findOneAndUpdate').mockResolvedValue({
      id: 'slot-cancel-1',
      booked_count: 0,
      max_capacity: 1,
      status: 'available'
    });
    jest.spyOn(PackageDepartureSlot, 'updateOne').mockResolvedValue({ modifiedCount: 1 });
    const releaseAddonsSpy = jest.spyOn(PackageBookingAddOn, 'updateMany').mockResolvedValue({ modifiedCount: 1 });

    const cancelRes = createMockRes();
    await packageBookingsController.cancelBooking({
      params: { id: bookingDoc.id },
      user: { id: 'usr-cust-1', role: 'customer' },
      body: { cancellation_reason: 'Change of dates' }
    }, cancelRes);

    expect(cancelRes.statusCode).toBe(200);
    expect(releaseAddonsSpy).toHaveBeenCalledWith(
      { package_booking_id: bookingDoc.id, stock_released_at: null },
      expect.objectContaining({ $set: expect.objectContaining({ stock_released_at: expect.any(Date) }) }),
      expect.any(Object)
    );

    // After cancellation, getBranchOverlappingBookedQuantities queries { stock_released_at: null } => 0 booked
    jest.spyOn(PackageGearAddOn, 'find').mockReturnValue({ sort: () => ({ lean: async () => [addonTent] }) });
    jest.spyOn(BranchAddOnStock, 'find').mockReturnValue({
      lean: async () => [{ branch_id: hubAmd.id, addon_id: addonTent.id, total_quantity: 5 }]
    });
    jest.spyOn(PackageBooking, 'find').mockReturnValue({
      select: () => ({ lean: async () => [] })
    });

    const list = await listCustomerAddOnsWithAvailability({
      branchId: hubAmd.id,
      fromDate: futureStart,
      toDate: futureEnd
    });
    expect(list[0].available_quantity).toBe(5);
  });

  it('Test 8: Staff or customer without owner/admin role calling /admin or /owner catalog endpoints gets 403', async () => {
    const staffUser = {
      id: 'usr-staff-1',
      email: 'staff@drivemate.com',
      role: 'staff',
      account_status: 'active'
    };
    const sid = 'sess-staff-rbac-1';
    inMemoryStore.sessions.set(sid, { id: sid, user_id: staffUser.id, is_revoked: false });
    jest.spyOn(UserSession, 'findOne').mockResolvedValue(null);
    jest.spyOn(User, 'findOne').mockResolvedValue(staffUser);

    const token = generateAccessToken(staffUser, sid);
    const app = createApp();

    const adminPlanRes = await request(app)
      .post('/api/admin/protection-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Hack Tier', price_per_day: 0 });
    expect(adminPlanRes.statusCode).toBe(403);

    const adminStockRes = await request(app)
      .put(`/api/admin/addons/${addonTent.id}/stock/${hubAmd.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ total_quantity: 99 });
    expect(adminStockRes.statusCode).toBe(403);
  });
});
