import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { DateRangeCalendarComponent } from '../../components/date-range-calendar/date-range-calendar.component';
import { InrPipe } from '../../pipes/inr.pipe';
import { AuthService } from '../../services/auth.service';
import { PaymentService } from '../../services/payment.service';
import { VehicleDetailComponent, addDaysIstIso, getTodayIstIso, maskDrivingLicense } from './vehicle-detail.component';

describe('VehicleDetailComponent Upgrade (Phase 6 UX & Hold Flow)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let paymentService: PaymentService;

  const mockVelar = {
    id: 'mod-velar',
    name: 'Land Rover Range Rover Velar',
    brand: 'Land Rover',
    model_name: 'Range Rover Velar',
    model_year: 2025,
    category: 'suv',
    categoryLabel: 'Luxury SUV',
    pricePerDay: 25000,
    baseDailyRate: 25000,
    securityDepositAmount: 50000,
    image: 'https://ik.imagekit.io/demo/velar-front.png',
    images: [
      { id: 'img-1', image_url: 'https://ik.imagekit.io/demo/velar-front.png', is_primary: true, alt_text: 'Velar front' },
      { id: 'img-2', image_url: 'https://ik.imagekit.io/demo/velar-side.png', is_primary: false, alt_text: 'Velar side' }
    ],
    rating: null,
    reviewCount: 0,
    tripsCount: 8,
    specs: { seats: 5, drivetrain: 'AWD', transmission: 'AUTOMATIC', fuelType: 'PETROL', storage: '4 bags' },
    features: ['Panoramic Sunroof', '360 Camera', 'Terrain Response 2'],
    availableFleetCount: 2,
    totalFleetCount: 2,
    availableBranches: ['hub-mum'],
    stationedBranches: [
      {
        id: 'hub-mum',
        name: 'Mumbai - BKC Transit Hub',
        city: 'Mumbai',
        address: 'Bandra Kurla Complex',
        open_time: '08:00',
        close_time: '23:00',
        delivery_fee: 500,
        totalCount: 2,
        availableCount: 2
      }
    ],
    badge: 'Executive'
  };

  function setupTestBed(routeId = 'mod-velar') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(routeId ? { id: routeId } : {}),
              queryParamMap: convertToParamMap({})
            }
          }
        }
      ]
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    paymentService = TestBed.inject(PaymentService);
  }

  function flushInitialEndpoints() {
    httpMock.match(r => r.url === `${environment.apiUrl}/auth/me`).forEach(r =>
      r.flush({
        success: true,
        data: {
          user: {
            id: 'u-ver-1',
            first_name: 'Aarav',
            last_name: 'Patel',
            email: 'aarav@drivemate.in',
            phone_number: '9876543210',
            kyc_status: 'verified',
            date_of_birth: '1994-06-15'
          },
          driving_license_masked: 'GJ01••••••2142',
          driving_license: {
            license_number: 'GJ0120200012142',
            license_number_masked: 'GJ01••••••2142',
            issuing_state: 'Gujarat',
            expiry_date: '2032-12-31',
            verification_status: 'verified'
          }
        }
      })
    );
    httpMock.match(r => r.url === `${environment.apiUrl}/payments/key`).forEach(r =>
      r.flush({ success: true, key_id: 'rzp_live_123456', mock_payments_enabled: false, mode: 'live' })
    );
    httpMock.match(r => r.url === `${environment.apiUrl}/fleet/hubs`).forEach(r =>
      r.flush({
        success: true,
        data: [
          {
            id: 'hub-mum',
            city: 'Mumbai',
            name: 'Mumbai - BKC Transit Hub',
            address: 'Bandra Kurla Complex',
            open_time: '08:00',
            close_time: '23:00',
            delivery_fee: 500,
            lat: 19.06,
            lng: 72.86,
            vehicleCount: 2
          }
        ]
      })
    );
    httpMock.match(r => r.url === `${environment.apiUrl}/fleet/protection-plans`).forEach(r =>
      r.flush({
        success: true,
        data: [
          { id: 'plan-standard', name: 'Standard Cover', short_description: 'Basic cover', description: 'Basic', coverage_bullets: ['Third-party'], price_per_day: 0, is_default: true, is_popular: false, is_active: true, sort_order: 1 },
          { id: 'plan-zero-dep', name: 'Zero-Dep Adventure', short_description: 'Zero excess', description: 'Full', coverage_bullets: ['Zero excess'], price_per_day: 499, is_default: false, is_popular: true, is_active: true, sort_order: 2 }
        ]
      })
    );
    httpMock.match(r => r.url.startsWith(`${environment.apiUrl}/fleet/addons`)).forEach(r =>
      r.flush({
        success: true,
        data: [
          { id: 'addon-tent', item_name: 'Roof Tent', category: 'camping', pricing_type: 'per_day', daily_rental_rate: 700, max_quantity_per_booking: 3, low_stock_threshold: 2, is_available: true, available_quantity: 2 }
        ]
      })
    );
    httpMock.match(r => r.url === `${environment.apiUrl}/fleet`).forEach(r =>
      r.flush({ success: true, data: [mockVelar] })
    );
    httpMock.match(r => r.url.includes('/availability')).forEach(r =>
      r.flush({ success: true, unavailable_dates: [], date_availability: {}, available_units: 2, total_units: 2, hub_availability: [] })
    );
    httpMock.match(r => r.url === `${environment.apiUrl}/bookings/quote`).forEach(r =>
      r.flush({
        success: true,
        pricing: {
          rental_days: 3,
          billable_days: 3,
          actual_hours: 72,
          grace_minutes: 60,
          billing_reason: '3 days -> billed as 3 days',
          daily_rate: 25000,
          base_rental_total: 75000,
          addons_total: 0,
          protection_total: 0,
          delivery_fee: 0,
          taxable_amount: 75000,
          gst_amount: 13500,
          security_deposit: 0,
          grand_total: 88500
        }
      })
    );
    httpMock.match(r => r.url.includes('/holds/active')).forEach(r =>
      r.flush({ success: true, active_hold: null, expired_hold: null })
    );
    httpMock.match(r => r.url.includes('/funnel-events')).forEach(r => r.flush({ success: true }));
  }

  afterEach(() => {
    try {
      localStorage.clear();
    } catch {}
    if (httpMock) {
      httpMock.match(() => true).forEach(r => r.flush({ success: true, data: [] }));
      httpMock.verify();
    }
  });

  it('InrPipe formats values with Indian numbering system (₹25,000 / ₹1,18,000)', () => {
    const pipe = new InrPipe();
    expect(pipe.transform(25000)).toBe('₹25,000');
    expect(pipe.transform(118000)).toBe('₹1,18,000');
    expect(pipe.transform(null)).toBe('₹0');
    expect(maskDrivingLicense('GJ0120200012142')).toBe('GJ01••••••2142');
  });

  it('Past-date draft resets cleanly to Step 1 with dismissible notice', async () => {
    localStorage.setItem(
      'dm_booking_draft_mod-velar',
      JSON.stringify({
        currentStep: 3,
        pickupDate: '2020-01-01',
        dropoffDate: '2020-01-03',
        pickupHub: 'hub-mum'
      })
    );
    setupTestBed('mod-velar');
    const fixture = TestBed.createComponent(VehicleDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialEndpoints();
    await new Promise(r => setTimeout(r, 120));
    flushInitialEndpoints();
    fixture.detectChanges();

    expect(comp.currentStep()).toBe(1);
    expect(comp.pickupDate() >= getTodayIstIso()).toBe(true);
    expect(comp.isDraftRestored()).toBe(true);
    expect(comp.draftNotice()).toMatch(/already passed|reset/i);

    const bannerEl: HTMLElement | null = fixture.nativeElement.querySelector('.draft-restored-banner');
    expect(bannerEl).toBeTruthy();

    comp.dismissDraftBanner();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.draft-restored-banner')).toBeNull();
    comp.ngOnDestroy();
  });

  it('Verified user gets 3-step flow, hides Sandbox badge in live mode, renders masked DL, and enforces 21+ DOB', async () => {
    setupTestBed('mod-velar');
    authService.setSession(
      {
        id: 'u-ver-1',
        role: 'customer',
        first_name: 'Aarav',
        last_name: 'Patel',
        email: 'aarav@drivemate.in',
        phone_number: '9876543210',
        kyc_status: 'verified'
      } as any,
      'tok-ver'
    );

    const fixture = TestBed.createComponent(VehicleDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialEndpoints();
    await new Promise(r => setTimeout(r, 180));
    flushInitialEndpoints();
    fixture.detectChanges();

    expect(comp.isKycApproved()).toBe(true);
    expect(comp.visibleStepperItems().length).toBe(3);

    // Step 2 -> Step 4 skips Step 3 cleanly for verified driver
    comp.nextStep(); // 1 -> 2
    expect(comp.currentStep()).toBe(2);
    comp.nextStep(); // 2 -> 4
    expect(comp.currentStep()).toBe(4);
    fixture.detectChanges();

    const dlText = fixture.nativeElement.querySelector('#review-masked-dl')?.textContent || '';
    expect(dlText.trim()).toBe('GJ01••••••2142');
    expect(dlText).not.toContain('2020001');

    // Sandbox badge hidden in live mode; no fake 4.96 rating pill rendered
    expect(fixture.nativeElement.querySelector('.sandbox-mode-pill')).toBeNull();
    expect(fixture.nativeElement.querySelector('.rating-pill')).toBeNull();

    // 21+ DOB validation rejects an 18-year-old
    comp.driverDob.set(addDaysIstIso(getTodayIstIso(), -(18 * 365)));
    comp.termsAccepted.set(true);
    expect(comp.validateCurrentStep()).toBe(false);
    expect(comp.bookingError()).toMatch(/21 years old/i);
    comp.ngOnDestroy();
  });

  it('Dismissing Razorpay keeps 10-min hold alive with countdown, supports Resume Payment & One-Tap Rebook on expiry', async () => {
    setupTestBed('mod-velar');
    authService.setSession(
      {
        id: 'u-ver-1',
        role: 'customer',
        first_name: 'Aarav',
        last_name: 'Patel',
        email: 'aarav@drivemate.in',
        kyc_status: 'verified',
        date_of_birth: '1994-06-15'
      } as any,
      'tok-ver'
    );

    const fixture = TestBed.createComponent(VehicleDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialEndpoints();
    await new Promise(r => setTimeout(r, 150));
    flushInitialEndpoints();
    fixture.detectChanges();

    const launchSpy = vi
      .spyOn(paymentService, 'launchRazorpayCheckout')
      .mockRejectedValueOnce(new Error('Checkout dismissed by user'))
      .mockResolvedValueOnce({
        razorpay_payment_id: 'pay_resume_123',
        razorpay_order_id: 'order_hold_keep_1',
        razorpay_signature: 'sig_ok'
      });

    comp.termsAccepted.set(true);
    const submitPromise = comp.handleBookingSubmit(false);
    await new Promise(r => setTimeout(r, 20));

    httpMock.expectOne(`${environment.apiUrl}/fleet/reserve-hold`).flush({
      success: true,
      booking_id: 'bk-hold-keep-1',
      booking_reference_code: 'DM-RENT-KEEP1',
      assigned_vehicle_id: 'veh-1',
      vehicle_name: 'Land Rover Range Rover Velar',
      hold_expires_at: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
      hold_duration_seconds: 600,
      pricing: { rental_days: 3, daily_rate: 25000, base_rental_total: 75000, addons_total: 0, protection_total: 0, gst_amount: 13500, security_deposit: 0, grand_total: 88500 },
      razorpay: { key_id: 'rzp_live_123', order_id: 'order_hold_keep_1', amount: 8850000, currency: 'INR' }
    });

    await submitPromise;
    httpMock.match(r => r.url.includes('/funnel-events')).forEach(r => r.flush({ success: true }));
    fixture.detectChanges();

    // Verify hold was NOT released on dismiss and countdown banner is active
    expect(comp.activeHold()?.booking_id).toBe('bk-hold-keep-1');
    expect(comp.holdRemainingSeconds()).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('#hold-countdown-timer')).toBeTruthy();

    // Resume payment reuses existing order_hold_keep_1 without a second reserve-hold POST
    const resumePromise = comp.resumeExistingHoldPayment(false);
    await new Promise(r => setTimeout(r, 20));
    expect(launchSpy).toHaveBeenCalledTimes(2);
    expect(launchSpy.mock.calls[1][0].order_id).toBe('order_hold_keep_1');

    httpMock.expectOne(`${environment.apiUrl}/fleet/confirm-booking`).flush({
      success: true,
      booking_reference_code: 'DM-RENT-KEEP1',
      booking: { id: 'bk-hold-keep-1', booking_reference_code: 'DM-RENT-KEEP1' }
    });

    await resumePromise;
    expect(comp.currentStep()).toBe(5);
    expect(comp.bookingReferenceNumber()).toBe('DM-RENT-KEEP1');
    comp.ngOnDestroy();
  });

  it('Expired hold surfaces banner and rebookExpiredSelection starts a fresh hold in one tap', async () => {
    setupTestBed('mod-velar');
    authService.setSession(
      {
        id: 'u-ver-1',
        role: 'customer',
        first_name: 'Aarav',
        last_name: 'Patel',
        email: 'aarav@drivemate.in',
        kyc_status: 'verified',
        date_of_birth: '1994-06-15'
      } as any,
      'tok-ver'
    );

    const fixture = TestBed.createComponent(VehicleDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialEndpoints();
    await new Promise(r => setTimeout(r, 140));
    flushInitialEndpoints();

    comp.expiredHoldNotice.set('Your 10-minute reservation hold (DM-RENT-OLD) has expired. Tap Rebook Same Selection to reserve again.');
    comp.currentStep.set(4);
    comp.termsAccepted.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.hold-expired-banner')?.textContent).toContain('Rebook Same Selection');

    vi.spyOn(paymentService, 'launchRazorpayCheckout').mockResolvedValueOnce({
      razorpay_payment_id: 'pay_rebook_1',
      razorpay_order_id: 'order_rebook_1',
      razorpay_signature: 'sig_rebook'
    });

    const rebookPromise = comp.rebookExpiredSelection();
    await new Promise(r => setTimeout(r, 20));
    httpMock.expectOne(`${environment.apiUrl}/fleet/reserve-hold`).flush({
      success: true,
      booking_id: 'bk-rebook-1',
      booking_reference_code: 'DM-RENT-NEW1',
      assigned_vehicle_id: 'veh-1',
      vehicle_name: 'Land Rover Range Rover Velar',
      hold_expires_at: new Date(Date.now() + 600000).toISOString(),
      hold_duration_seconds: 600,
      pricing: { rental_days: 3, daily_rate: 25000, base_rental_total: 75000, addons_total: 0, protection_total: 0, gst_amount: 13500, security_deposit: 0, grand_total: 88500 },
      razorpay: { key_id: 'rzp_live_123', order_id: 'order_rebook_1', amount: 8850000, currency: 'INR' }
    });
    await new Promise(r => setTimeout(r, 20));
    httpMock.expectOne(`${environment.apiUrl}/fleet/confirm-booking`).flush({
      success: true,
      booking_reference_code: 'DM-RENT-NEW1',
      booking: { id: 'bk-rebook-1', booking_reference_code: 'DM-RENT-NEW1' }
    });
    await rebookPromise;

    expect(comp.expiredHoldNotice()).toBeNull();
    expect(comp.bookingReferenceNumber()).toBe('DM-RENT-NEW1');
    comp.ngOnDestroy();
  });

  it('DateRangeCalendarComponent greys out unavailableDates and blocks ranges spanning booked days', () => {
    TestBed.configureTestingModule({ imports: [DateRangeCalendarComponent] });
    const fixture = TestBed.createComponent(DateRangeCalendarComponent);
    const cal = fixture.componentInstance;
    const today = getTodayIstIso();
    const d1 = addDaysIstIso(today, 1);
    const d2 = addDaysIstIso(today, 2);
    const d3 = addDaysIstIso(today, 3);

    cal.minDate = today;
    cal.unavailableDates = [d2];
    cal.ngOnChanges({
      minDate: { currentValue: today, previousValue: '', firstChange: true, isFirstChange: () => true },
      unavailableDates: { currentValue: [d2], previousValue: [], firstChange: true, isFirstChange: () => true }
    });
    fixture.detectChanges();

    let lastMsg: string | null = null;
    let emittedRange: any = null;
    cal.validationMessage.subscribe(m => (lastMsg = m));
    cal.rangeSelected.subscribe(r => (emittedRange = r));

    // Selecting start d1 then end d3 spans booked d2 -> blocked
    cal.onDayClick({ iso: d1, day: 1, inMonth: true, disabled: false, unavailable: false, inRange: false, isStart: false, isEnd: false, isToday: false, remainingUnits: 1, ariaLabel: 'd1' });
    cal.onDayClick({ iso: d3, day: 3, inMonth: true, disabled: false, unavailable: false, inRange: false, isStart: false, isEnd: false, isToday: false, remainingUnits: 1, ariaLabel: 'd3' });
    expect(emittedRange).toBeNull();
    expect(lastMsg).toMatch(/unavailable date/i);
  });

  it('Renders mobile sticky bottom bar with concise price controls', async () => {
    setupTestBed('mod-velar');
    const fixture = TestBed.createComponent(VehicleDetailComponent);
    fixture.detectChanges();
    flushInitialEndpoints();
    await new Promise(r => setTimeout(r, 120));
    flushInitialEndpoints();
    fixture.detectChanges();

    const mobBar: HTMLElement | null = fixture.nativeElement.querySelector('.mobile-sticky-bar');
    expect(mobBar).toBeTruthy();
    expect(mobBar?.textContent).toContain('Total');
    expect(mobBar?.textContent).toContain('₹');
    fixture.componentInstance.ngOnDestroy();
  });
});
