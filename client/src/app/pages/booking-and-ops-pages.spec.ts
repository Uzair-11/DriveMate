import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { MyBookingsComponent } from './my-bookings/my-bookings.component';
import { SosTrackerComponent } from './sos-tracker/sos-tracker.component';
import { SupportComponent } from './support/support.component';
import { StaffComponent } from './staff/staff.component';
import { ProfileComponent } from './profile/profile.component';
import { AuthService, UserProfile } from '../services/auth.service';
import { environment } from '../../environments/environment';

describe('Customer & Operations Pages (MyBookings, SosTracker, Support, Staff, Profile)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  const customer: UserProfile = {
    id: 'usr-cust',
    role: 'customer',
    first_name: 'Karan',
    last_name: 'Verma',
    email: 'karan@drivemate.in',
    kyc_status: 'verified',
    account_status: 'active'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.setSession(customer, 'jwt-customer');
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('MyBookingsComponent filters reservations by status tab and search reference', () => {
    const fixture = TestBed.createComponent(MyBookingsComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/packages/bookings/my-bookings`).flush({
      success: true,
      data: [
        {
          id: 'b1',
          booking_reference_code: 'DM-RENT-AAA111222333',
          package_id: 'm1',
          number_of_travelers: 1,
          total_package_amount: 10000,
          security_deposit_amount: 5000,
          payment_status: 'paid',
          booking_status: 'confirmed',
          created_at: '2026-12-01T00:00:00Z'
        },
        {
          id: 'b2',
          booking_reference_code: 'DM-EXP-BBB444555666',
          package_id: 'p1',
          number_of_travelers: 2,
          total_package_amount: 30000,
          security_deposit_amount: 5000,
          payment_status: 'refunded',
          booking_status: 'cancelled',
          created_at: '2026-11-20T00:00:00Z'
        }
      ]
    });

    expect(comp.statusCounts()).toEqual({ all: 2, confirmed: 1, completed: 0, cancelled: 1 });
    comp.selectedStatusTab.set('cancelled');
    expect(comp.filteredBookings().map(b => b.id)).toEqual(['b2']);
    comp.selectedStatusTab.set('all');
    comp.searchQuery.set('AAA111');
    expect(comp.filteredBookings().map(b => b.id)).toEqual(['b1']);
  });

  it('SosTrackerComponent handles missing route id and calculates step indices accurately', () => {
    const fixture = TestBed.createComponent(SosTrackerComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.errorMessage()).toMatch(/Invalid or missing SOS reference/i);
    expect(comp.getStepIndex({ coverage_zone: 'standard', case_status: 'employee_en_route' } as any)).toBe(3);
    expect(comp.getStepIndex({ coverage_zone: 'out_of_range', case_status: 'refund_pending' } as any)).toBe(3);
    expect(comp.getStepIndex({ coverage_zone: 'standard', case_status: 'closed' } as any)).toBe(5);
    comp.ngOnDestroy();
  });

  it('SupportComponent loads categories, FAQs, tickets and StaffComponent separates dispatch/return queues', () => {
    const supFixture = TestBed.createComponent(SupportComponent);
    supFixture.detectChanges();
    httpMock.expectOne(`${environment.apiUrl}/support/categories`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/support/faqs`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/support/tickets/my-tickets`).flush({ success: true, data: [] });
    expect(supFixture.componentInstance.activeTab()).toBe('faq');

    authService.setSession({ ...customer, role: 'staff' }, 'jwt-staff');
    const staffFixture = TestBed.createComponent(StaffComponent);
    staffFixture.detectChanges();
    httpMock.expectOne(`${environment.apiUrl}/staff/hub`).flush({ success: true, has_assigned_hub: true, hub: { id: 'h1', branch_name: 'Baner', branch_code: 'PUN', city: 'Pune' } });
    httpMock.expectOne(`${environment.apiUrl}/staff/bookings`).flush({
      success: true,
      count: 2,
      has_assigned_hub: true,
      bookings: [
        { id: 's1', booking_status: 'confirmed', booking_reference_code: 'DM-1', total_package_amount: 5000, payment_status: 'paid' },
        { id: 's2', booking_status: 'in_progress', booking_reference_code: 'DM-2', total_package_amount: 8000, payment_status: 'paid' }
      ]
    });
    httpMock.expectOne(`${environment.apiUrl}/sos/admin/all`).flush({ success: true, data: [] });

    expect(staffFixture.componentInstance.readyForDispatch().length).toBe(1);
    expect(staffFixture.componentInstance.activeTripsToReturn().length).toBe(1);
  });

  it('ProfileComponent enforces 8-character minimum new password in security tab', () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    const comp = fixture.componentInstance;

    comp.currentPassword.set('OldPass123');
    comp.newPassword.set('short7');
    comp.confirmNewPassword.set('short7');
    comp.saveNewPassword(new Event('submit'));

    expect(comp.errorToast()).toMatch(/8 characters/);
  });

  it('SupportComponent shows real inline errors without fake success or alert() popups', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const fixture = TestBed.createComponent(SupportComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/support/categories`).flush({
      success: true,
      data: [{ id: 'cat-1', name: 'Billing & FASTag' }]
    });
    httpMock.expectOne(`${environment.apiUrl}/support/faqs`).flush(
      { message: 'Service unavailable' },
      { status: 500, statusText: 'Server Error' }
    );
    httpMock.expectOne(`${environment.apiUrl}/support/tickets/my-tickets`).flush({ success: true, data: [] });

    fixture.detectChanges();
    expect(comp.faqLoadError()).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain("Couldn't Load FAQ Knowledgebase");
    expect(fixture.nativeElement.textContent).not.toContain('No FAQs Match Your Search');

    // Validation uses inline error instead of alert()
    comp.submitNewTicket();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(comp.ticketFormError()).toMatch(/subject and detailed description/i);

    // Failed ticket submission does NOT fake success and preserves user input
    comp.newSubject.set('Double toll charge');
    comp.newDescription.set('Charged twice at Khalapur toll plaza');
    comp.submitNewTicket();
    httpMock.expectOne(`${environment.apiUrl}/support/tickets`).flush(
      { message: 'Database timeout' },
      { status: 503, statusText: 'Service Unavailable' }
    );
    expect(comp.ticketCreatedSuccess()).toBe(false);
    expect(comp.ticketFormError()).toContain('Database timeout');
    expect(comp.newSubject()).toBe('Double toll charge');
    expect(comp.newDescription()).toBe('Charged twice at Khalapur toll plaza');

    // Failed rating does NOT fake submission success
    comp.selectedTicket.set({
      id: 't1',
      ticket_number: 'SUP-1',
      subject: 'Resolved issue',
      description: 'Done',
      status: 'resolved',
      priority: 'low',
      created_at: '2026-12-01T00:00:00Z'
    } as any);
    comp.submitRating();
    httpMock.expectOne(`${environment.apiUrl}/support/tickets/t1/feedback`).flush(
      { message: 'Rating save failed' },
      { status: 500, statusText: 'Server Error' }
    );
    expect(comp.feedbackSubmitted()).toBe(false);
    expect(comp.ratingError()).toContain('Rating save failed');

    // SOS validation uses inline error instead of alert()
    comp.sosLocation.set('');
    comp.dispatchRoadsideSos();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(comp.sosFormError()).toMatch(/highway location/i);

    alertSpy.mockRestore();
  });
});
