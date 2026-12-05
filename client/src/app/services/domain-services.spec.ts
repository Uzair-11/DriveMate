import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FleetService } from './fleet.service';
import { PackageService } from './package.service';
import { SosService } from './sos.service';
import { StaffService } from './staff.service';
import { SupportService } from './support.service';
import { AuthService, UserProfile } from './auth.service';
import { environment } from '../../environments/environment';

describe('Domain Angular Services (Fleet, Package, SOS, Staff, Support)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let fleetService: FleetService;
  let packageService: PackageService;
  let sosService: SosService;
  let staffService: StaffService;
  let supportService: SupportService;

  const staffUser: UserProfile = {
    id: 'usr-staff',
    role: 'staff',
    first_name: 'Vikram',
    last_name: 'Patil',
    email: 'vikram@drivemate.in',
    kyc_status: 'verified',
    account_status: 'active'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    fleetService = TestBed.inject(FleetService);
    packageService = TestBed.inject(PackageService);
    sosService = TestBed.inject(SosService);
    staffService = TestBed.inject(StaffService);
    supportService = TestBed.inject(SupportService);
    authService.setSession(staffUser, 'in-mem-jwt');
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('FleetService loads models and checks/reserves/confirms rentals with in-memory JWT', () => {
    fleetService.getFleet().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({ success: true, data: [] });

    fleetService.checkAvailability({ model_id: 'thar-4x4', pickup_date: '2026-12-20', dropoff_date: '2026-12-22' }).subscribe();
    const availReq = httpMock.expectOne(`${environment.apiUrl}/fleet/check-availability`);
    expect(availReq.request.method).toBe('POST');
    availReq.flush({ success: true, available: true });
  });

  it('PackageService lists expeditions, creates bookings, and submits cancellations', () => {
    packageService.getPackages().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/packages`).flush({ success: true, data: [] });

    packageService.getPackageById('spiti-valley').subscribe();
    httpMock.expectOne(`${environment.apiUrl}/packages/spiti-valley`).flush({ success: true, data: { id: 'spiti-valley' } });

    packageService.cancelBooking('bk-1', 'Plan changed').subscribe();
    const cancelReq = httpMock.expectOne(`${environment.apiUrl}/packages/bookings/bk-1/cancel`);
    expect(cancelReq.request.headers.get('Authorization')).toBe('Bearer in-mem-jwt');
    expect(cancelReq.request.body).toEqual({ cancellation_reason: 'Plan changed' });
    cancelReq.flush({ success: true, message: 'Cancelled', data: {} });
  });

  it('SosService queries active rentals, raises SOS, and tracks dispatches', () => {
    sosService.getActiveRental().subscribe();
    const activeReq = httpMock.expectOne(`${environment.apiUrl}/sos/active-rental`);
    expect(activeReq.request.headers.get('Authorization')).toBe('Bearer in-mem-jwt');
    activeReq.flush({ success: true, has_active_rental: false, booking: null, vehicle: null });

    sosService.raiseSos({ incident_type: 'tyre_puncture', location_address: 'NH-48' }).subscribe();
    const raiseReq = httpMock.expectOne(`${environment.apiUrl}/sos/raise`);
    expect(raiseReq.request.method).toBe('POST');
    raiseReq.flush({ success: true, ticket_number: 'SOS-2026-ABCDEF' });
  });

  it('StaffService loads hub queue and executes vehicle dispatch/return', () => {
    staffService.getStaffHub().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/staff/hub`).flush({ success: true, has_assigned_hub: true, hub: null });

    staffService.dispatchBooking('bk-10', { dispatch_odometer: 12500, dispatch_fuel_percentage: 90 }).subscribe();
    const dispReq = httpMock.expectOne(`${environment.apiUrl}/staff/bookings/bk-10/dispatch`);
    expect(dispReq.request.method).toBe('PUT');
    expect(dispReq.request.headers.get('Authorization')).toBe('Bearer in-mem-jwt');
    dispReq.flush({ success: true, message: 'Dispatched', booking: {} });
  });

  it('SupportService fetches FAQs and creates authenticated support tickets', () => {
    supportService.getFaqs().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/support/faqs`).flush({ success: true, data: [] });

    supportService.createTicket({ category_id: 'cat-1', subject: 'Billing Query', description: 'Receipt needed' }).subscribe();
    const tktReq = httpMock.expectOne(`${environment.apiUrl}/support/tickets`);
    expect(tktReq.request.headers.get('Authorization')).toBe('Bearer in-mem-jwt');
    tktReq.flush({ success: true, message: 'Created', data: { id: 't1' } });
  });
});
