const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || `rzp_test_${crypto.randomBytes(6).toString('hex')}`;
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(16).toString('hex');
process.env.IMAGEKIT_PUBLIC_KEY = process.env.IMAGEKIT_PUBLIC_KEY || 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY = process.env.IMAGEKIT_PRIVATE_KEY || 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT = process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/drivematetest';
process.env.CLIENT_URL = 'http://localhost:4200';
process.env.ALLOW_MOCK_PAYMENTS = 'false';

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

const mongoose = require('mongoose');
const {
  Vehicle,
  VehicleModel,
  VehicleCategory,
  VehicleFeature,
  VehicleModelFeature,
  VehicleImage,
  Branch,
  PackageBooking,
  PackageDepartureSlot,
  DrivingLicense,
  ProtectionPlan,
  PricingAuditLog
} = require('../src/models');
const fleetController = require('../src/controllers/fleet.controller');
const ownerFleetController = require('../src/controllers/owner/fleet.owner');
const ownerBranchesController = require('../src/controllers/owner/branches.owner');
const ownerBookingsController = require('../src/controllers/owner/bookings.owner');
const { lockFirstAvailableVehicle } = require('../src/services/booking.service');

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

describe('Phase 8: Vehicle Base Hub Locking, Guards & Booking Integrity', () => {
  const hubAhmedabad = {
    id: 'hub-amd-001',
    branch_name: 'Ahmedabad Yard',
    branch_code: 'AMD-01',
    city: 'Ahmedabad',
    state: 'Gujarat',
    is_active: true
  };

  const hubPune = {
    id: 'hub-pun-001',
    branch_name: 'Pune Yard',
    branch_code: 'PUN-01',
    city: 'Pune',
    state: 'Maharashtra',
    is_active: true
  };

  const vehAhmedabad = {
    id: 'veh-amd-fortuner',
    model_id: 'mod-fortuner',
    branch_id: hubAhmedabad.id,
    license_plate_number: 'GJ01FL8800',
    operational_status: 'available',
    __v: 0
  };

  const modelFortuner = {
    id: 'mod-fortuner',
    brand: 'Toyota',
    model_name: 'Fortuner Legender 4x4',
    base_daily_rate: 5000,
    security_deposit_amount: 0
  };

  const futureStart = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];
  const futureEnd = new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0];

  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Test 1: Sending a different pickupHub for a vehicle is ignored and server locks pickupHub to vehicle.branch_id', async () => {
    const rzp = makeSignedRazorpayPayload('order_hub_override', 'pay_hub_override');
    // 2 days * 5000 = 10000 + 18% GST = 11800 INR = 1180000 paise
    mockPaymentFetch.mockResolvedValue({
      id: rzp.razorpay_payment_id,
      order_id: rzp.razorpay_order_id,
      amount: 1180000,
      currency: 'INR',
      status: 'captured'
    });

    jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehAhmedabad });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAhmedabad);
    jest.spyOn(PackageBooking, 'find')
      .mockResolvedValueOnce([]) // releaseExpiredHolds
      .mockReturnValue({ select: () => ({ lean: async () => [] }) });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });
    jest.spyOn(Vehicle, 'findOneAndUpdate').mockResolvedValue({ ...vehAhmedabad, operational_status: 'reserved', __v: 1 });
    jest.spyOn(DrivingLicense, 'findOneAndUpdate').mockResolvedValue({});
    jest.spyOn(PackageDepartureSlot, 'create').mockResolvedValue({ id: 'slot-rental-test' });
    const createBookingSpy = jest.spyOn(PackageBooking, 'create').mockImplementation(async (doc) => ({
      ...doc,
      id: 'bk-1',
      toObject: () => ({ ...doc, id: 'bk-1' })
    }));

    const res = createMockRes();
    await fleetController.bookVehicleRental({
      user: { id: 'usr-cust-1' },
      body: {
        vehicleId: vehAhmedabad.id,
        pickupHub: hubPune.id, // Attempted spoofed pick-up hub
        pickup_date: futureStart,
        dropoff_date: futureEnd,
        pickup_time: '10:00',
        dropoff_time: '10:00',
        deposit_option: 'zero',
        ...rzp
      }
    }, res);

    expect(res.statusCode).toBe(201);
    expect(createBookingSpy).toHaveBeenCalledWith(expect.objectContaining({
      origin_branch_id: hubAhmedabad.id,
      drop_branch_id: hubAhmedabad.id,
      assigned_vehicle_id: vehAhmedabad.id
    }));
    expect(res.jsonData.booking.origin_branch_id).toBe(hubAhmedabad.id);
    expect(res.jsonData.booking.origin_branch_id).not.toBe(hubPune.id);
  });

  it('Test 2: Booking an Ahmedabad vehicle with a Pune drop-off or out-of-city delivery is rejected (400)', async () => {
    jest.spyOn(PackageBooking, 'find').mockResolvedValue([]);
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehAhmedabad });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne')
      .mockResolvedValueOnce(hubAhmedabad)
      .mockResolvedValueOnce(hubPune);

    const dropRes = createMockRes();
    await fleetController.checkAvailability({
      body: {
        vehicleId: vehAhmedabad.id,
        dropHubId: hubPune.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd
      }
    }, dropRes);

    expect(dropRes.statusCode).toBe(400);
    expect(dropRes.jsonData.message).toMatch(/One-way rentals are disabled|must match/i);

    jest.spyOn(Branch, 'findOne').mockResolvedValueOnce(hubAhmedabad);
    const deliveryRes = createMockRes();
    await fleetController.checkAvailability({
      body: {
        vehicleId: vehAhmedabad.id,
        deliveryCity: 'Pune',
        pickup_date: futureStart,
        dropoff_date: futureEnd
      }
    }, deliveryRes);

    expect(deliveryRes.statusCode).toBe(400);
    expect(deliveryRes.jsonData.message).toMatch(/outside the pick-up hub city/i);
  });

  it('Test 3: Second overlapping booking on the same vehicle returns 409', async () => {
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehAhmedabad });
    jest.spyOn(VehicleModel, 'findOne').mockResolvedValue(modelFortuner);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAhmedabad);
    jest.spyOn(PackageBooking, 'find')
      .mockResolvedValueOnce([]) // releaseExpiredHolds
      .mockReturnValue({
        select: () => ({
          lean: async () => [{
            id: 'bk-existing',
            assigned_vehicle_id: vehAhmedabad.id,
            slot_id: 'slot-existing',
            booking_status: 'confirmed'
          }]
        })
      });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{
          id: 'slot-existing',
          start_date: new Date(`${futureStart}T04:30:00.000Z`),
          end_date: new Date(`${futureEnd}T12:30:00.000Z`)
        }]
      })
    });

    const overlapRes = createMockRes();
    await fleetController.checkAvailability({
      body: {
        vehicleId: vehAhmedabad.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd
      }
    }, overlapRes);

    expect(overlapRes.statusCode).toBe(409);
    expect(overlapRes.jsonData.message).toMatch(/already booked/i);
  });

  it('Test 4: Updating pickupHub / origin_branch_id on an existing booking is blocked at schema and API levels', async () => {
    expect(PackageBooking.schema.path('origin_branch_id').options.immutable).toBe(true);
    expect(PackageBooking.schema.path('origin_branch_id').isRequired).toBe(true);

    const apiRes = createMockRes();
    await ownerBookingsController.updateBooking({
      params: { id: 'bk-1' },
      body: { origin_branch_id: hubPune.id }
    }, apiRes);

    expect(apiRes.statusCode).toBe(400);
    expect(apiRes.jsonData.message).toMatch(/immutable/i);

    const statusRes = createMockRes();
    await ownerBookingsController.updateBookingStatus({
      params: { id: 'bk-1' },
      body: { pickupHub: hubPune.id, booking_status: 'confirmed' }
    }, statusRes);

    expect(statusRes.statusCode).toBe(400);
    expect(statusRes.jsonData.message).toMatch(/immutable/i);
  });

  it('Test 5: Changing a vehicle Base Hub with an active/future booking or deactivating a hub with vehicles is blocked', async () => {
    jest.spyOn(Vehicle, 'findOne').mockResolvedValue(vehAhmedabad);
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubPune);
    jest.spyOn(PackageBooking, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{
          id: 'bk-future',
          booking_reference_code: 'DM-RENT-FUTURE123456',
          booking_status: 'confirmed',
          slot_id: 'slot-future'
        }]
      })
    });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({
      select: () => ({
        lean: async () => [{
          id: 'slot-future',
          start_date: new Date(Date.now() + 2 * 86400000),
          end_date: new Date(Date.now() + 4 * 86400000)
        }]
      })
    });

    const changeHubRes = createMockRes();
    await ownerFleetController.updateVehicle({
      user: { id: 'adm-1', role: 'admin' },
      params: { id: vehAhmedabad.id },
      body: { branch_id: hubPune.id }
    }, changeHubRes);

    expect(changeHubRes.statusCode).toBe(409);
    expect(changeHubRes.jsonData.message).toMatch(/active or upcoming booking/i);

    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAhmedabad);
    jest.spyOn(Vehicle, 'countDocuments').mockResolvedValue(4);
    const deactivateRes = createMockRes();
    await ownerBranchesController.updateBranch({
      params: { id: hubAhmedabad.id },
      body: { is_active: false }
    }, deactivateRes);

    expect(deactivateRes.statusCode).toBe(400);
    expect(deactivateRes.jsonData.message).toMatch(/Cannot deactivate/i);
  });

  it('Test 6: Adding a vehicle without an active hub fails validation', async () => {
    expect(Vehicle.schema.path('branch_id').isRequired).toBe(true);

    const missingHubRes = createMockRes();
    await ownerFleetController.createVehicle({
      user: { id: 'own-1', role: 'owner' },
      body: {
        brand: 'Toyota',
        model_name: 'Fortuner Legender 4x4',
        license_plate_number: 'GJ01NEW9999',
        vin_number: 'MAT1234567890ABCD'
      }
    }, missingHubRes);

    expect(missingHubRes.statusCode).toBe(400);
    expect(missingHubRes.jsonData.message).toMatch(/branch_id.*required/i);

    jest.spyOn(Branch, 'findOne').mockResolvedValue(null);
    const inactiveHubRes = createMockRes();
    await ownerFleetController.createVehicle({
      user: { id: 'adm-1', role: 'admin' },
      body: {
        branch_id: 'hub-inactive',
        brand: 'Toyota',
        model_name: 'Fortuner Legender 4x4',
        license_plate_number: 'GJ01NEW9999',
        vin_number: 'MAT1234567890ABCD'
      }
    }, inactiveHubRes);

    expect(inactiveHubRes.statusCode).toBe(400);
    expect(inactiveHubRes.jsonData.message).toMatch(/does not exist or is currently inactive/i);
  });

  it('GET /api/fleet/vehicles filters strictly by hubId and status while redacting compliance docs', async () => {
    const origReadyState = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    try {
      jest.spyOn(Branch, 'findOne').mockResolvedValue(hubPune);
      const vehFindSpy = jest.spyOn(Vehicle, 'find').mockReturnValue({
        lean: async () => [{
          id: 'veh-pun-1',
          model_id: 'mod-velar',
          branch_id: hubPune.id,
          license_plate_number: 'MH14AB7576',
          operational_status: 'available',
          rc_doc_url: 'https://ik.imagekit.io/dm/drivemate/compliance_docs/rc.pdf',
          vin_number: 'SECRET'
        }]
      });
      jest.spyOn(Branch, 'find').mockReturnValue({ lean: async () => [hubPune] });
      jest.spyOn(VehicleModel, 'find').mockReturnValue({
        lean: async () => [{ id: 'mod-velar', brand: 'Land Rover', model_name: 'Range Rover Velar Dynamic HSE' }]
      });

      const res = createMockRes();
      await fleetController.getPhysicalVehicles({
        query: { hubId: hubPune.id, status: 'available' }
      }, res);

      expect(vehFindSpy).toHaveBeenCalledWith({
        branch_id: hubPune.id,
        operational_status: 'available'
      });
      expect(res.statusCode).toBe(200);
      expect(res.jsonData.count).toBe(1);
      expect(res.jsonData.data[0].baseHub).toBe(hubPune.id);
      expect(res.jsonData.data[0].rc_doc_url).toBeUndefined();
      expect(res.jsonData.data[0].vin_number).toBeUndefined();
    } finally {
      Object.defineProperty(mongoose.connection, 'readyState', { value: origReadyState, configurable: true });
    }
  });

  it('Gap Verification: Reserved vehicle remains bookable on non-overlapping dates, pincode validation enforces hub city, and hub transfer logs audit trail', async () => {
    // 1. drop_branch_id is immutable on PackageBooking schema
    expect(PackageBooking.schema.path('drop_branch_id').options.immutable).toBe(true);

    // 2. Unit with operational_status='reserved' is still locked by lockFirstAvailableVehicle for non-overlapping dates
    const reservedCar = { ...vehAhmedabad, operational_status: 'reserved', __v: 2 };
    jest.spyOn(PackageBooking, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });
    jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });
    const lockUpdateSpy = jest.spyOn(Vehicle, 'findOneAndUpdate').mockResolvedValue({ ...reservedCar, __v: 3 });
    const lockRes = await lockFirstAvailableVehicle({
      candidateVehicles: [reservedCar],
      requestedStart: new Date(`${futureStart}T04:30:00.000Z`),
      requestedEnd: new Date(`${futureEnd}T12:30:00.000Z`)
    });
    expect(lockRes).toBeTruthy();
    expect(lockUpdateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: reservedCar.id, operational_status: 'reserved' }),
      expect.any(Object),
      expect.any(Object)
    );

    // 3. Doorstep delivery pincode outside hub city (e.g. Pune 411001 on Ahmedabad hub) is rejected with 400
    jest.spyOn(Vehicle, 'findOne').mockReturnValue({ lean: async () => vehAhmedabad });
    jest.spyOn(VehicleModel, 'findOne').mockImplementation(() => {
      const p = Promise.resolve(modelFortuner);
      p.lean = async () => modelFortuner;
      return p;
    });
    jest.spyOn(Branch, 'findOne').mockResolvedValue(hubAhmedabad);
    jest.spyOn(Branch, 'find').mockReturnValue({ select: () => ({ lean: async () => [hubAhmedabad, hubPune] }) });
    jest.spyOn(ProtectionPlan, 'findOne').mockImplementation(() => ({ lean: async () => null, sort: () => ({ lean: async () => null }) }));

    const pinErrRes = createMockRes();
    await fleetController.quoteRentalBooking({
      body: {
        vehicleId: vehAhmedabad.id,
        pickup_date: futureStart,
        dropoff_date: futureEnd,
        delivery_requested: true,
        delivery_city: 'Ahmedabad',
        delivery_pincode: '411001',
        delivery_address: '14 Satellite Road'
      }
    }, pinErrRes);
    expect(pinErrRes.statusCode).toBe(400);
    expect(pinErrRes.jsonData.message).toMatch(/pincode 411001 is outside/i);

    // 4. Vehicle hub transfer without reason returns 400; with reason saves transfer & writes PricingAuditLog
    jest.spyOn(Vehicle, 'findOne').mockResolvedValue({ ...vehAhmedabad, operational_status: 'available' });
    jest.spyOn(Branch, 'findOne').mockImplementation(() => {
      const p = Promise.resolve(hubPune);
      p.lean = async () => hubPune;
      return p;
    });
    jest.spyOn(VehicleCategory, 'findOne').mockReturnValue({ lean: async () => ({ id: 'suv', name: 'SUV' }) });
    jest.spyOn(PackageBooking, 'find').mockReturnValue({ select: () => ({ lean: async () => [] }) });

    const missingReasonRes = createMockRes();
    await ownerFleetController.updateVehicle({
      user: { id: 'adm-1', email: 'admin@dm.in', role: 'admin' },
      params: { id: vehAhmedabad.id },
      body: { branch_id: hubPune.id }
    }, missingReasonRes);
    expect(missingReasonRes.statusCode).toBe(400);
    expect(missingReasonRes.jsonData.message).toMatch(/transfer_reason.*required/i);

    const updatedVehObj = { ...vehAhmedabad, branch_id: hubPune.id };
    jest.spyOn(Vehicle, 'findOneAndUpdate').mockResolvedValue({ ...updatedVehObj, toObject: () => updatedVehObj });
    const auditSpy = jest.spyOn(PricingAuditLog, 'create').mockResolvedValue({ id: 'aud-hub-1' });

    const validTransferRes = createMockRes();
    await ownerFleetController.updateVehicle({
      user: { id: 'adm-1', email: 'admin@dm.in', role: 'admin' },
      params: { id: vehAhmedabad.id },
      body: { branch_id: hubPune.id, transfer_reason: 'Seasonal fleet balancing to Pune' }
    }, validTransferRes);
    expect(validTransferRes.statusCode).toBe(200);
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      entity_type: 'vehicle_hub',
      entity_id: vehAhmedabad.id,
      field_changed: 'branch_id',
      old_value: hubAhmedabad.id,
      new_value: hubPune.id,
      reason: 'Seasonal fleet balancing to Pune'
    }));
  });

  it('getFleet excludes catalog models with zero physical units unless includeEmpty=true', async () => {
    const origReadyState = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    try {
      const stockedModel = {
        ...modelFortuner,
        category_id: 'suv',
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD',
        seating_capacity: 7,
        luggage_capacity: '5 bags',
        engine_capacity_cc: 2755
      };
      const emptyTemplateModel = {
        id: 'model-scorpio-n',
        brand: 'Mahindra',
        model_name: 'Scorpio-N 4x4 Z8L',
        category_id: 'suv',
        model_year: 2025,
        base_daily_rate: 3800,
        security_deposit_amount: 5000,
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD',
        seating_capacity: 7,
        luggage_capacity: '5 bags',
        engine_capacity_cc: 2184
      };

      jest.spyOn(VehicleModel, 'find').mockReturnValue({ lean: async () => [stockedModel, emptyTemplateModel] });
      jest.spyOn(VehicleCategory, 'find').mockReturnValue({ lean: async () => [{ id: 'suv', slug: 'suv', name: '4x4 SUV' }] });
      jest.spyOn(VehicleFeature, 'find').mockReturnValue({ lean: async () => [] });
      jest.spyOn(VehicleModelFeature, 'find').mockReturnValue({ lean: async () => [] });
      jest.spyOn(VehicleImage, 'find').mockReturnValue({ sort: () => ({ lean: async () => [] }) });
      jest.spyOn(Vehicle, 'find').mockReturnValue({ lean: async () => [vehAhmedabad] });
      jest.spyOn(Branch, 'find').mockReturnValue({ lean: async () => [hubAhmedabad] });

      const defaultRes = createMockRes();
      await fleetController.getFleet({ query: {} }, defaultRes);
      expect(defaultRes.statusCode).toBe(200);
      expect(defaultRes.jsonData.count).toBe(1);
      expect(defaultRes.jsonData.data.map(m => m.id)).toEqual([modelFortuner.id]);

      const includeEmptyRes = createMockRes();
      await fleetController.getFleet({ query: { includeEmpty: 'true' } }, includeEmptyRes);
      expect(includeEmptyRes.statusCode).toBe(200);
      expect(includeEmptyRes.jsonData.count).toBe(2);
      expect(includeEmptyRes.jsonData.data.find(m => m.id === 'model-scorpio-n')?.totalFleetCount).toBe(0);
    } finally {
      Object.defineProperty(mongoose.connection, 'readyState', { value: origReadyState, configurable: true });
    }
  });
});
