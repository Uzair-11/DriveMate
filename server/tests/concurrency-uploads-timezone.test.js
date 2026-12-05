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

const mockImageKitUpload = jest.fn();
const mockImageKitUrl = jest.fn(({ src, path }) => {
  const base = src || `https://ik.imagekit.io/drivematetest${path}`;
  return `${base}?ik-t=9999999999&ik-s=signedmock`;
});

jest.mock('imagekit', () => {
  return jest.fn().mockImplementation(() => ({
    upload: mockImageKitUpload,
    url: mockImageKitUrl
  }));
});

const {
  validateBookingSchedule,
  calculateRentalDurationDays
} = require('../src/services/pricing.service');
const {
  generateBookingReference,
  isDuplicateKeyError,
  releaseSlotCapacity,
  lockFirstAvailableVehicle
} = require('../src/services/booking.service');
const {
  detectFileTypeFromBuffer,
  validateUploadedFile,
  validateRemoteImageUrl,
  resolveDocumentUploadTarget
} = require('../src/services/upload-security.service');
const {
  signPrivateImageKitUrl,
  stripImageKitSignature,
  redactVehicleComplianceDocs
} = require('../src/config/imagekit');
const {
  PackageBooking,
  PackageDepartureSlot,
  Package,
  PackageEligibleVehicle,
  PackageOriginBranch,
  PackageGearAddOn,
  PackageBookingAddOn,
  Vehicle,
  VehicleModel,
  Branch,
  DrivingLicense
} = require('../src/models');
const { createPackageBooking } = require('../src/controllers/package.controller');
const { bookVehicleRental } = require('../src/controllers/fleet.booking.controller');
const { createApp } = require('../src/server');
const { generateAccessToken, inMemoryStore } = require('../src/services/token.service');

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

describe('DriveMate Concurrency, Refunds, Uploads, Timezone & Rate Limit Fixes', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    inMemoryStore.users.clear();
    inMemoryStore.sessions.clear();
    inMemoryStore.tokens.clear();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.ALLOW_IN_MEMORY_FALLBACK = 'false';
    process.env.ALLOW_MOCK_PAYMENTS = 'false';
  });

  describe('1. Timezone Pinning (Asia/Kolkata IST)', () => {
    it('treats UTC midnight-to-05:30 IST boundary strictly using Asia/Kolkata calendar date and clock', () => {
      // 2026-12-04T19:00:00.000Z === 2026-12-05 00:30 IST
      const utcDec4ButIstDec5 = new Date('2026-12-04T19:00:00.000Z');

      const pastUtcDayCheck = validateBookingSchedule({
        pickupDate: '2026-12-04',
        dropoffDate: '2026-12-06',
        pickupTime: '10:00',
        dropoffTime: '18:00',
        now: utcDec4ButIstDec5
      });
      expect(pastUtcDayCheck.valid).toBe(false);
      expect(pastUtcDayCheck.message).toMatch(/past/i);

      const validIstTodayCheck = validateBookingSchedule({
        pickupDate: '2026-12-05',
        dropoffDate: '2026-12-07',
        pickupTime: '10:00',
        dropoffTime: '18:00',
        now: utcDec4ButIstDec5
      });
      expect(validIstTodayCheck.valid).toBe(true);

      // 2026-12-05T04:00:00.000Z === 2026-12-05 09:30 IST
      const istMorning = new Date('2026-12-05T04:00:00.000Z');
      const pastPickupTime = validateBookingSchedule({
        pickupDate: '2026-12-05',
        dropoffDate: '2026-12-06',
        pickupTime: '09:00',
        dropoffTime: '18:00',
        now: istMorning
      });
      expect(pastPickupTime.valid).toBe(false);
      expect(pastPickupTime.message).toMatch(/09:30 IST/);
    });

    it('calculates start/end instants anchored to +05:30 IST', () => {
      const { requestedStart, requestedEnd, rentalDays } = calculateRentalDurationDays(
        '2026-12-10',
        '2026-12-12',
        '10:00',
        '10:00'
      );
      expect(requestedStart.toISOString()).toBe('2026-12-10T04:30:00.000Z');
      expect(requestedEnd.toISOString()).toBe('2026-12-12T04:30:00.000Z');
      expect(rentalDays).toBe(2);
    });
  });

  describe('2. Booking References, Unique Partial Index & Slot Concurrency', () => {
    it('generates high-entropy 12-hex booking references and defines unique partial index on payment_id', () => {
      const expRef = generateBookingReference('DM-EXP');
      const rentRef = generateBookingReference('DM-RENT');
      expect(expRef).toMatch(/^DM-EXP-[0-9A-F]{12}$/);
      expect(rentRef).toMatch(/^DM-RENT-[0-9A-F]{12}$/);
      expect(expRef).not.toBe(rentRef);

      const indexes = PackageBooking.schema.indexes();
      const paymentIdx = indexes.find(([fields]) => fields.payment_id === 1);
      expect(paymentIdx).toBeDefined();
      expect(paymentIdx[1].unique).toBe(true);
      expect(paymentIdx[1].partialFilterExpression).toEqual({ payment_id: { $type: 'string', $gt: '' } });

      expect(isDuplicateKeyError({ code: 11000, keyPattern: { payment_id: 1 } }, 'payment_id')).toBe(true);
      expect(isDuplicateKeyError({ code: 11000, keyPattern: { booking_reference_code: 1 } }, 'payment_id')).toBe(false);
    });

    it('releaseSlotCapacity decrements booked_count cleanly without resetting shared slots to 0', async () => {
      const findOneAndUpdateSpy = jest.spyOn(PackageDepartureSlot, 'findOneAndUpdate').mockResolvedValue({
        id: 'slot-shared',
        booked_count: 3,
        max_capacity: 10,
        status: 'available'
      });
      jest.spyOn(PackageDepartureSlot, 'updateOne').mockResolvedValue({});

      const updated = await releaseSlotCapacity({ slotId: 'slot-shared', count: 2 });
      expect(findOneAndUpdateSpy).toHaveBeenCalledWith(
        { id: 'slot-shared', booked_count: { $gte: 2 } },
        { $inc: { booked_count: -2 } },
        { new: true }
      );
      expect(updated.booked_count).toBe(3);
    });

    it('lockFirstAvailableVehicle filters on operational_status + lock lease and skips to next candidate on race', async () => {
      jest.spyOn(PackageBooking, 'find').mockReturnValue({
        select: () => ({ lean: async () => [] })
      });
      jest.spyOn(PackageDepartureSlot, 'find').mockReturnValue({
        select: () => ({ lean: async () => [] })
      });

      const v1 = { id: 'veh-1', operational_status: 'available', __v: 0 };
      const v2 = { id: 'veh-2', operational_status: 'available', __v: 0 };

      const vehUpdateSpy = jest.spyOn(Vehicle, 'findOneAndUpdate')
        .mockResolvedValueOnce(null) // veh-1 raced by another request
        .mockResolvedValueOnce({ id: 'veh-2', operational_status: 'reserved', __v: 1 });

      const locked = await lockFirstAvailableVehicle({
        candidateVehicles: [v1, v2],
        requestedStart: new Date('2026-12-10T04:30:00.000Z'),
        requestedEnd: new Date('2026-12-11T12:30:00.000Z')
      });

      expect(locked).toBeTruthy();
      expect(locked.vehicle.id).toBe('veh-2');
      expect(vehUpdateSpy.mock.calls[0][0]).toEqual(expect.objectContaining({
        id: 'veh-1',
        operational_status: 'available',
        __v: 0
      }));
    });

    it('createPackageBooking uses conditional atomic slot reservation and auto-refunds on 409 slot full', async () => {
      const rzp = makeSignedRazorpayPayload('order_pkg_full', 'pay_pkg_full');
      mockPaymentFetch.mockResolvedValue({
        id: rzp.razorpay_payment_id,
        order_id: rzp.razorpay_order_id,
        amount: 2360000,
        currency: 'INR',
        status: 'captured'
      });
      mockPaymentRefund.mockResolvedValue({ id: 'rfnd_pkg_1', status: 'processed' });

      jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
      jest.spyOn(Package, 'findOne').mockResolvedValue({
        id: 'pkg-1',
        title: 'Spiti',
        base_price_per_person: 10000,
        security_deposit_amount: 0,
        duration_days: 4
      });
      jest.spyOn(PackageDepartureSlot, 'findOne').mockResolvedValue({
        id: 'slot-1',
        package_id: 'pkg-1',
        origin_branch_id: 'hub-1',
        max_capacity: 5,
        booked_count: 4,
        start_date: new Date('2026-12-20T04:30:00.000Z'),
        end_date: new Date('2026-12-24T12:30:00.000Z')
      });
      jest.spyOn(PackageOriginBranch, 'findOne').mockReturnValue({ lean: async () => null });
      const atomicSlotSpy = jest.spyOn(PackageDepartureSlot, 'findOneAndUpdate').mockResolvedValue(null);

      const res = createMockRes();
      await createPackageBooking({
        user: { id: 'usr-1' },
        body: {
          package_id: 'pkg-1',
          slot_id: 'slot-1',
          number_of_travelers: 2,
          deposit_option: 'standard',
          ...rzp
        }
      }, res);

      expect(atomicSlotSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'slot-1',
          package_id: 'pkg-1',
          $expr: { $lte: [{ $add: ['$booked_count', 2] }, '$max_capacity'] }
        }),
        { $inc: { booked_count: 2 } },
        { new: true }
      );
      expect(res.statusCode).toBe(409);
      expect(res.jsonData.refund_initiated).toBe(true);
      expect(res.jsonData.refund_id).toBe('rfnd_pkg_1');
      expect(mockPaymentRefund).toHaveBeenCalledWith(
        rzp.razorpay_payment_id,
        expect.objectContaining({ amount: 2360000 })
      );
    });

    it('bookVehicleRental initiates automatic Razorpay refund when vehicle availability fails with 409', async () => {
      const rzp = makeSignedRazorpayPayload('order_rent_unavail', 'pay_rent_unavail');
      mockPaymentFetch.mockResolvedValue({
        id: rzp.razorpay_payment_id,
        order_id: rzp.razorpay_order_id,
        amount: 354000, // daily 3000 * 1 + 18% GST + 0 deposit = 3540
        currency: 'INR',
        status: 'captured'
      });
      mockPaymentRefund.mockResolvedValue({ id: 'rfnd_rent_1', status: 'processed' });

      jest.spyOn(PackageBooking, 'find').mockResolvedValue([]);
      jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
      jest.spyOn(VehicleModel, 'findOne').mockResolvedValue({
        id: 'mod-thar',
        brand: 'Mahindra',
        model_name: 'Thar',
        base_daily_rate: 3000,
        security_deposit_amount: 0
      });
      jest.spyOn(Branch, 'findOne').mockResolvedValue({ id: 'hub-1', branch_name: 'Baner Hub', city: 'Pune' });
      jest.spyOn(Vehicle, 'find').mockReturnValue({ lean: async () => [] });

      const futureDate1 = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
      const futureDate2 = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];

      const res = createMockRes();
      await bookVehicleRental({
        user: { id: 'usr-1' },
        body: {
          model_id: 'mod-thar',
          pickup_hub: 'hub-1',
          pickup_date: futureDate1,
          dropoff_date: futureDate2,
          pickup_time: '10:00',
          dropoff_time: '10:00',
          deposit_option: 'zero',
          ...rzp
        }
      }, res);

      expect(res.statusCode).toBe(409);
      expect(res.jsonData.refund_initiated).toBe(true);
      expect(res.jsonData.refund_id).toBe('rfnd_rent_1');
      expect(mockPaymentRefund).toHaveBeenCalled();
    });

    it('returns 409 without refunding when DB raises duplicate payment_id 11000', async () => {
      const rzp = makeSignedRazorpayPayload('order_dup_1', 'pay_dup_1');
      mockPaymentFetch.mockResolvedValue({
        id: rzp.razorpay_payment_id,
        order_id: rzp.razorpay_order_id,
        amount: 1180000,
        currency: 'INR',
        status: 'captured'
      });

      jest.spyOn(PackageBooking, 'findOne').mockReturnValue({ lean: async () => null });
      jest.spyOn(Package, 'findOne').mockResolvedValue({
        id: 'pkg-1',
        title: 'Spiti',
        base_price_per_person: 10000,
        security_deposit_amount: 0,
        duration_days: 3
      });
      jest.spyOn(PackageDepartureSlot, 'findOne').mockResolvedValue({
        id: 'slot-1',
        package_id: 'pkg-1',
        origin_branch_id: 'hub-1',
        max_capacity: 5,
        booked_count: 0
      });
      jest.spyOn(PackageOriginBranch, 'findOne').mockReturnValue({ lean: async () => null });
      jest.spyOn(PackageDepartureSlot, 'findOneAndUpdate').mockResolvedValue({
        id: 'slot-1',
        booked_count: 1,
        max_capacity: 5,
        status: 'available'
      });
      jest.spyOn(PackageDepartureSlot, 'updateOne').mockResolvedValue({});
      jest.spyOn(PackageEligibleVehicle, 'find').mockReturnValue({ lean: async () => [] });
      jest.spyOn(Vehicle, 'find').mockReturnValue({ lean: async () => [] });
      jest.spyOn(DrivingLicense, 'findOneAndUpdate').mockResolvedValue({});
      jest.spyOn(PackageBooking, 'create').mockRejectedValue({
        code: 11000,
        keyPattern: { payment_id: 1 }
      });

      const res = createMockRes();
      await createPackageBooking({
        user: { id: 'usr-1' },
        body: { package_id: 'pkg-1', slot_id: 'slot-1', number_of_travelers: 1, ...rzp }
      }, res);

      expect(res.statusCode).toBe(409);
      expect(mockPaymentRefund).not.toHaveBeenCalled();
    });
  });

  describe('3. Upload Security, Magic Bytes, SSRF & Private Signed KYC/Compliance URLs', () => {
    it('detectFileTypeFromBuffer & validateUploadedFile verify binary magic bytes and block spoofed payloads', () => {
      const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj');
      const htmlSpoof = Buffer.from('<html><script>alert(1)</script></html>');

      expect(detectFileTypeFromBuffer(pngBuf)).toEqual({ ext: '.png', mime: 'image/png', category: 'image' });
      expect(detectFileTypeFromBuffer(pdfBuf)).toEqual({ ext: '.pdf', mime: 'application/pdf', category: 'document' });

      expect(validateUploadedFile({ buffer: pngBuf, mimetype: 'image/png' }, { allowPdf: false }).valid).toBe(true);
      expect(validateUploadedFile({ buffer: htmlSpoof, mimetype: 'image/jpeg' }, { allowPdf: false }).valid).toBe(false);
      expect(validateUploadedFile({ buffer: pdfBuf, mimetype: 'application/pdf' }, { allowPdf: false }).valid).toBe(false);
      expect(validateUploadedFile({ buffer: pdfBuf, mimetype: 'application/pdf' }, { allowPdf: true }).valid).toBe(true);
    });

    it('validateRemoteImageUrl rejects loopback/metadata/private IPs and DNS SSRF targets', async () => {
      const r1 = await validateRemoteImageUrl('http://127.0.0.1/secret');
      const r2 = await validateRemoteImageUrl('http://169.254.169.254/latest/meta-data');
      const r3 = await validateRemoteImageUrl('https://localhost/admin');
      const r4 = await validateRemoteImageUrl('https://internal.example.com/a.jpg', async () => [{ address: '10.0.0.5', family: 4 }]);
      const r5 = await validateRemoteImageUrl('https://cdn.example.com/car.jpg', async () => [{ address: '93.184.216.34', family: 4 }]);

      expect(r1.valid).toBe(false);
      expect(r2.valid).toBe(false);
      expect(r3.valid).toBe(false);
      expect(r4.valid).toBe(false);
      expect(r5.valid).toBe(true);
    });

    it('role-gates upload routes, rejects spoofed uploads, forces private KYC/compliance flags, and prevents raw URL fallback', async () => {
      process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';
      const app = createApp();
      inMemoryStore.users.set('cust-u', { id: 'cust-u', role: 'customer', account_status: 'active', email: 'c@dm.in' });
      inMemoryStore.users.set('staff-u', { id: 'staff-u', role: 'staff', account_status: 'active', email: 's@dm.in' });
      inMemoryStore.sessions.set('s-c', { id: 's-c', user_id: 'cust-u', revoked_at: null, expires_at: new Date(Date.now() + 60000) });
      inMemoryStore.sessions.set('s-s', { id: 's-s', user_id: 'staff-u', revoked_at: null, expires_at: new Date(Date.now() + 60000) });

      const custToken = generateAccessToken(inMemoryStore.users.get('cust-u'), 's-c');
      const staffToken = generateAccessToken(inMemoryStore.users.get('staff-u'), 's-s');

      // Customer blocked from vehicle photo and compliance uploads
      const custPhotoRes = await request(app)
        .post('/api/upload/photos')
        .set('Authorization', `Bearer ${custToken}`)
        .attach('photos', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]), 'car.jpg');
      expect(custPhotoRes.status).toBe(403);

      const custComplianceRes = await request(app)
        .post('/api/upload/document')
        .set('Authorization', `Bearer ${custToken}`)
        .field('doc_type', 'rc_doc_url')
        .attach('document', Buffer.from('%PDF-1.4 test'), 'rc.pdf');
      expect(custComplianceRes.status).toBe(403);

      // Spoofed HTML bytes rejected even with image/jpeg mimetype from staff
      const spoofRes = await request(app)
        .post('/api/upload/photos')
        .set('Authorization', `Bearer ${staffToken}`)
        .attach('photos', Buffer.from('<svg onload=alert(1)>'), { filename: 'evil.jpg', contentType: 'image/jpeg' });
      expect(spoofRes.status).toBe(400);
      expect(spoofRes.body.message).toMatch(/spoofed|Unsupported/i);

      // Customer KYC upload stored privately and returned with signed URL
      mockImageKitUpload.mockResolvedValue({
        url: 'https://ik.imagekit.io/drivematetest/drivemate/kyc_docs/cust-u/dl.png',
        fileId: 'ik-priv-1',
        name: 'dl.png',
        size: 120
      });
      const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
      const kycRes = await request(app)
        .post('/api/upload/document')
        .set('Authorization', `Bearer ${custToken}`)
        .field('document_type', 'driving_license_front')
        .attach('document', pngMagic, { filename: 'dl.png', contentType: 'image/png' });

      expect(kycRes.status).toBe(200);
      expect(kycRes.body.is_private).toBe(true);
      expect(kycRes.body.url).toContain('ik-s=');
      expect(mockImageKitUpload).toHaveBeenCalledWith(expect.objectContaining({
        folder: '/drivemate/kyc_docs/cust-u',
        isPrivateFile: true
      }));

      // /upload/urls does NOT store/return raw fallback URL when ImageKit fetch fails
      mockImageKitUpload.mockRejectedValueOnce(new Error('ImageKit remote fetch timeout'));
      const dns = require('dns').promises;
      jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
      const failedUrlRes = await request(app)
        .post('/api/upload/urls')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ url: 'https://example.com/photo.jpg' });
      expect(failedUrlRes.status).toBe(502);
    });

    it('redactVehicleComplianceDocs strips compliance URLs and sign/strip helpers manage ImageKit tokens cleanly', () => {
      const signed = signPrivateImageKitUrl('https://ik.imagekit.io/drivematetest/drivemate/compliance_docs/rc.pdf');
      expect(signed).toContain('ik-s=');
      expect(stripImageKitSignature(signed)).toBe('https://ik.imagekit.io/drivematetest/drivemate/compliance_docs/rc.pdf');

      const sanitized = redactVehicleComplianceDocs({
        id: 'v1',
        license_plate_number: 'MH14AA1234',
        rc_doc_url: 'https://ik.imagekit.io/drivematetest/drivemate/compliance_docs/rc.pdf',
        insurance_doc_url: 'https://ik.imagekit.io/drivematetest/drivemate/compliance_docs/ins.pdf',
        vin_number: 'SECRET_VIN',
        gps_device_imei: 'IMEI123'
      });
      expect(sanitized.rc_doc_url).toBeUndefined();
      expect(sanitized.insurance_doc_url).toBeUndefined();
      expect(sanitized.vin_number).toBeUndefined();
      expect(sanitized.license_plate_number).toBe('MH14AA1234');
      expect(resolveDocumentUploadTarget({ rawDocType: 'unknown', userRole: 'owner', userId: 'o1' }).allowed).toBe(false);
    });
  });

  describe('4. Password Policy (Min Length 8) & /auth/refresh Rate Limiting', () => {
    it('enforces minimum password length of 8 on register', async () => {
      process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';
      const app = createApp();

      const shortPassRes = await request(app)
        .post('/api/auth/register')
        .send({ first_name: 'Test', last_name: 'User', email: 'short8@dm.in', password: '1234567' });
      expect(shortPassRes.status).toBe(400);
      expect(shortPassRes.body.message).toMatch(/8 characters/);

      const okPassRes = await request(app)
        .post('/api/auth/register')
        .send({ first_name: 'Test', last_name: 'User', email: 'good8@dm.in', password: 'Password123' });
      expect(okPassRes.status).toBe(201);
      expect(okPassRes.body.token).toBeTruthy();
    });

    it('rate limits /api/auth/refresh with HTTP 429 after burst limit', async () => {
      process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';
      const app = createApp();

      for (let i = 0; i < 60; i++) {
        const r = await request(app).post('/api/auth/refresh').send({});
        expect(r.status).toBe(401);
      }

      const throttled = await request(app).post('/api/auth/refresh').send({});
      expect(throttled.status).toBe(429);
    });
  });
});
