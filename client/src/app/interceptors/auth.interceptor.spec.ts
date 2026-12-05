import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptor } from './auth.interceptor';
import { AuthService, UserProfile } from '../services/auth.service';
import { environment } from '../../environments/environment';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authService: AuthService;

  const user: UserProfile = {
    id: 'usr-1',
    role: 'customer',
    first_name: 'Aarav',
    last_name: 'Mehta',
    email: 'aarav@drivemate.in',
    kyc_status: 'verified',
    account_status: 'active'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.clearLocalSession();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches Bearer token and withCredentials for API URLs', () => {
    authService.setSession(user, 'access-token-1');

    http.get(`${environment.apiUrl}/auth/me`).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/auth/me`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer access-token-1');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ success: true });
  });

  it('skips Authorization and credentials for third-party non-API URLs', () => {
    authService.setSession(user, 'access-token-1');

    http.get('https://example.com/public.json').subscribe();
    const req = httpMock.expectOne('https://example.com/public.json');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.withCredentials).toBe(false);
    req.flush({});
  });

  it('refreshes access token on 401 and retries original API request once', () => {
    authService.setSession(user, 'expired-access-token');
    let responseData: any = null;

    http.get(`${environment.apiUrl}/packages/bookings/my-bookings`).subscribe(res => {
      responseData = res;
    });

    const firstReq = httpMock.expectOne(`${environment.apiUrl}/packages/bookings/my-bookings`);
    firstReq.flush({ success: false, message: 'Expired' }, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    expect(refreshReq.request.withCredentials).toBe(true);
    refreshReq.flush({ success: true, token: 'fresh-access-token', user });

    const retriedReq = httpMock.expectOne(`${environment.apiUrl}/packages/bookings/my-bookings`);
    expect(retriedReq.request.headers.get('Authorization')).toBe('Bearer fresh-access-token');
    retriedReq.flush({ success: true, data: [] });

    expect(responseData).toEqual({ success: true, data: [] });
  });

  it('does not trigger token refresh when 401 occurs on /auth/login', () => {
    let erroredStatus = 0;
    http.post(`${environment.apiUrl}/auth/login`, { email: 'a@b.com', password: 'wrong' }).subscribe({
      error: (err) => (erroredStatus = err.status)
    });

    const loginReq = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    loginReq.flush({ success: false }, { status: 401, statusText: 'Unauthorized' });

    httpMock.expectNone(`${environment.apiUrl}/auth/refresh`);
    expect(erroredStatus).toBe(401);
  });
});
