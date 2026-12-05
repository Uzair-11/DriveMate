import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LoginComponent } from './login/login.component';
import { RegisterComponent } from './register/register.component';
import { VerifyEmailComponent } from './verify-email/verify-email.component';
import { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

describe('Auth Pages (Login, Register, VerifyEmail, ForgotPassword)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.clearLocalSession();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('LoginComponent validates missing fields and submits credentials to /auth/login', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const comp = fixture.componentInstance;

    comp.handleLogin(new Event('submit'));
    expect(comp.errorMessage()).toMatch(/email and password/i);

    comp.email.set('driver@drivemate.in');
    comp.password.set('Password123');
    comp.handleLogin(new Event('submit'));

    const req = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    req.flush({
      success: true,
      message: 'OK',
      token: 'jwt-1',
      user: {
        id: 'u1',
        role: 'customer',
        first_name: 'Rohan',
        last_name: 'Kulkarni',
        email: 'driver@drivemate.in',
        kyc_status: 'verified',
        account_status: 'active'
      }
    });

    expect(comp.successMessage()).toMatch(/Logged in successfully/i);
    expect(comp.getUserInitials()).toBe('RK');
  });

  it('RegisterComponent enforces 8-character minimum password, matching confirm password, and DL format', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const comp = fixture.componentInstance;

    comp.firstName.set('Neha');
    comp.lastName.set('Sharma');
    comp.email.set('neha@drivemate.in');
    comp.password.set('1234567');
    comp.confirmPassword.set('1234567');
    comp.handleRegister(new Event('submit'));
    expect(comp.errorMessage()).toMatch(/8 characters/);

    comp.password.set('StrongPass123');
    comp.confirmPassword.set('Mismatch123');
    comp.handleRegister(new Event('submit'));
    expect(comp.errorMessage()).toMatch(/do not match/i);

    comp.confirmPassword.set('StrongPass123');
    comp.includeLicense.set(true);
    comp.licenseNumber.set('BAD');
    comp.handleRegister(new Event('submit'));
    expect(comp.errorMessage()).toMatch(/Invalid Driving Licence format/i);

    comp.includeLicense.set(false);
    comp.handleRegister(new Event('submit'));
    const req = httpMock.expectOne(`${environment.apiUrl}/auth/register`);
    expect(req.request.body.password).toBe('StrongPass123');
    req.flush({ success: true, message: 'Registered', token: 'jwt-reg', user: { id: 'u2', role: 'customer' } });
    expect(comp.successMessage()).toMatch(/Account registered/i);
  });

  it('VerifyEmailComponent recognizes already-verified accounts without extra HTTP calls', () => {
    authService.setSession({
      id: 'u1',
      role: 'customer',
      first_name: 'Sara',
      last_name: 'Ali',
      email: 'sara@drivemate.in',
      is_email_verified: true,
      kyc_status: 'verified',
      account_status: 'active'
    }, 'tok-1');

    const fixture = TestBed.createComponent(VerifyEmailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.isAlreadyVerified()).toBe(true);
    expect(comp.email()).toBe('sara@drivemate.in');
    comp.ngOnDestroy();
  });

  it('ForgotPasswordComponent validates min 8-character password on reset step', () => {
    const fixture = TestBed.createComponent(ForgotPasswordComponent);
    const comp = fixture.componentInstance;
    comp.email.set('user@drivemate.in');
    comp.verifiedToken.set('tok-reset-1');
    comp.step.set('reset');

    comp.newPassword.set('short7');
    comp.confirmPassword.set('short7');
    comp.handleResetPassword(new Event('submit'));
    expect(comp.errorMessage()).toMatch(/8 characters/);
    comp.ngOnDestroy();
  });
});
