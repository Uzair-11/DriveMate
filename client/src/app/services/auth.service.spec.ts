import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService, UserProfile } from './auth.service';
import { PaymentService } from './payment.service';
import { environment } from '../../environments/environment';

describe('AuthService & PaymentService Security', () => {
  let authService: AuthService;
  let paymentService: PaymentService;
  let httpMock: HttpTestingController;

  const sampleUser: UserProfile = {
    id: 'usr-1',
    role: 'customer',
    first_name: 'Aarav',
    last_name: 'Mehta',
    email: 'aarav@drivemate.in',
    kyc_status: 'verified',
    account_status: 'active'
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    authService = TestBed.inject(AuthService);
    paymentService = TestBed.inject(PaymentService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('keeps access tokens strictly in memory and never writes tokens to localStorage', () => {
    authService.login({ email: 'aarav@drivemate.in', password: 'Password123' }).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      success: true,
      message: 'Logged in',
      token: 'short-lived-jwt-token',
      user: sampleUser
    });

    expect(authService.isLoggedIn()).toBe(true);
    expect(authService.token()).toBe('short-lived-jwt-token');
    expect(localStorage.getItem('drivemate_token')).toBeNull();
    expect(localStorage.getItem('drivemate_refresh_token')).toBeNull();
  });

  it('refreshes access token via httpOnly cookie and clears memory on logout', () => {
    let refreshedToken: string | null = null;
    authService.refreshAccessToken().subscribe(t => {
      refreshedToken = t;
    });

    const refreshReq = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(refreshReq.request.withCredentials).toBe(true);
    refreshReq.flush({ success: true, token: 'rotated-jwt', user: sampleUser });

    expect(refreshedToken).toBe('rotated-jwt');
    expect(authService.token()).toBe('rotated-jwt');

    authService.logout();
    const logoutReq = httpMock.expectOne(`${environment.apiUrl}/auth/logout`);
    expect(logoutReq.request.withCredentials).toBe(true);
    logoutReq.flush({ success: true, message: 'Logged out' });

    expect(authService.token()).toBeNull();
    expect(authService.isLoggedIn()).toBe(false);
  });

  it('PaymentService fetches public key from backend and posts package identifiers to createOrder', () => {
    let keyResult: any;
    paymentService.getPublicKey().subscribe(res => (keyResult = res));
    const keyReq = httpMock.expectOne(`${environment.apiUrl}/payments/key`);
    keyReq.flush({ success: true, key_id: 'rzp_test_from_server', mock_payments_enabled: false });
    expect(keyResult.key_id).toBe('rzp_test_from_server');

    paymentService.createOrder({ booking_type: 'package', package_id: 'pkg-1', number_of_travelers: 2 }).subscribe();
    const orderReq = httpMock.expectOne(`${environment.apiUrl}/payments/create-order`);
    expect(orderReq.request.body).toEqual({ booking_type: 'package', package_id: 'pkg-1', number_of_travelers: 2 });
    orderReq.flush({ success: true, key_id: 'rzp_test_from_server', order_id: 'order_1', amount: 100000, currency: 'INR', receipt: 'r1' });
  });

  it('PaymentService disables Flash Checkout cached tokens (remember_customer: false) and explains Invalid Token errors', async () => {
    const capturedOpts: any[] = [];
    const listeners: Record<string, Function> = {};
    (window as any).Razorpay = class MockRazorpay {
      constructor(opts: any) {
        capturedOpts.push(opts);
      }
      on(event: string, cb: Function) {
        listeners[event] = cb;
      }
      open() {
        if (listeners['payment.failed']) {
          listeners['payment.failed']({ error: { description: 'Invalid Token' } });
        }
      }
    };

    try {
      const promise = paymentService.launchRazorpayCheckout({
        amount: 69190,
        description: 'Expedition: Delhi to Leh–Ladakh',
        order_id: 'order_live_123',
        prefill: { name: 'Uzer Shaikh', email: 'uzer@example.com', contact: '9876543210' }
      });

      const keyReqPromise = (async () => {
        await Promise.resolve();
        const keyReq = httpMock.expectOne(`${environment.apiUrl}/payments/key`);
        keyReq.flush({ success: true, key_id: 'rzp_test_from_server', mock_payments_enabled: false, mode: 'test' });
      })();

      await Promise.all([
        keyReqPromise,
        expect(promise).rejects.toThrow(/Invalid Token.*fresh order/i)
      ]);
      expect(capturedOpts[0].remember_customer).toBe(false);
      expect(capturedOpts[0].prefill.contact).toBe('+919876543210');
    } finally {
      delete (window as any).Razorpay;
    }
  });
});
