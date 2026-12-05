import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { authGuard, staffGuard, ownerOrAdminGuard } from './auth.guard';
import { AuthService, UserProfile } from '../services/auth.service';

describe('Route Guards (authGuard, staffGuard, ownerOrAdminGuard)', () => {
  let authService: AuthService;
  let router: Router;

  const mockUser = (role: UserProfile['role']): UserProfile => ({
    id: `usr-${role}`,
    role,
    first_name: 'Test',
    last_name: role,
    email: `${role}@drivemate.in`,
    kyc_status: 'verified',
    account_status: 'active'
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient()]
    });
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    authService.clearLocalSession();
  });

  it('authGuard redirects unauthenticated users to /login with returnUrl', () => {
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as any, { url: '/profile' } as any)
    );
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login?returnUrl=%2Fprofile');
  });

  it('authGuard allows authenticated users', () => {
    authService.setSession(mockUser('customer'), 'in-memory-jwt');
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as any, { url: '/profile' } as any)
    );
    expect(result).toBe(true);
  });

  it('staffGuard blocks customers (redirects to /) and allows staff', () => {
    authService.setSession(mockUser('customer'), 'in-memory-jwt');
    const blocked = TestBed.runInInjectionContext(() =>
      staffGuard({} as any, { url: '/staff' } as any)
    );
    expect(router.serializeUrl(blocked as UrlTree)).toBe('/');

    authService.setSession(mockUser('staff'), 'in-memory-jwt');
    const allowed = TestBed.runInInjectionContext(() =>
      staffGuard({} as any, { url: '/staff' } as any)
    );
    expect(allowed).toBe(true);
  });

  it('ownerOrAdminGuard blocks staff/customers and allows admin and owner', () => {
    authService.setSession(mockUser('staff'), 'in-memory-jwt');
    const blocked = TestBed.runInInjectionContext(() =>
      ownerOrAdminGuard({} as any, { url: '/owner' } as any)
    );
    expect(router.serializeUrl(blocked as UrlTree)).toBe('/');

    authService.setSession(mockUser('admin'), 'in-memory-jwt');
    expect(TestBed.runInInjectionContext(() => ownerOrAdminGuard({} as any, { url: '/owner' } as any))).toBe(true);

    authService.setSession(mockUser('owner'), 'in-memory-jwt');
    expect(TestBed.runInInjectionContext(() => ownerOrAdminGuard({} as any, { url: '/owner' } as any))).toBe(true);
  });
});
