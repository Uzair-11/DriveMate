import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { OwnerComponent } from './owner.component';
import { BookingDetailAdminComponent } from './details/booking-detail-admin/booking-detail-admin.component';
import { UserDetailAdminComponent } from './details/user-detail-admin/user-detail-admin.component';
import { VehicleDetailAdminComponent } from './details/vehicle-detail-admin/vehicle-detail-admin.component';
import { ExpeditionDetailAdminComponent } from './details/expedition-detail-admin/expedition-detail-admin.component';
import { HubDetailAdminComponent } from './details/hub-detail-admin/hub-detail-admin.component';
import { SosDetailAdminComponent } from './details/sos-detail-admin/sos-detail-admin.component';
import { AuthService, UserProfile } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

describe('Owner & Admin Management Pages', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  const ownerUser: UserProfile = {
    id: 'usr-owner',
    role: 'owner',
    first_name: 'Uzair',
    last_name: 'Shaikh',
    email: 'owner@drivemate.com',
    kyc_status: 'verified',
    account_status: 'active'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.setSession(ownerUser, 'jwt-owner');
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('OwnerComponent enforces 8-character password validation on submitCreateUser', () => {
    const fixture = TestBed.createComponent(OwnerComponent);
    const comp = fixture.componentInstance;

    comp.userFormData.first_name = 'New';
    comp.userFormData.last_name = 'Staff';
    comp.userFormData.email = 'staff@drivemate.in';
    comp.userFormData.password = '1234567';
    comp.submitCreateUser(new Event('submit'));

    expect(comp.userFormError()).toMatch(/8 characters/);
  });

  it('OwnerComponent surfaces hub deactivation error when hub still has vehicles assigned', () => {
    const fixture = TestBed.createComponent(OwnerComponent);
    const comp = fixture.componentInstance;
    const branch = { id: 'hub-amd', branch_name: 'Ahmedabad Yard', is_active: true };

    comp.toggleBranchActive(branch);
    const req = httpMock.expectOne(`${environment.apiUrl}/owner/branches/hub-amd`);
    expect(req.request.method).toBe('PUT');
    req.flush(
      { success: false, message: "Cannot deactivate 'Ahmedabad Yard' while 4 vehicle(s) remain stationed." },
      { status: 400, statusText: 'Bad Request' }
    );

    expect(branch.is_active).toBe(true);
    expect(comp.actionToast()?.type).toBe('error');
    expect(comp.actionToast()?.message).toMatch(/Cannot deactivate/i);
  });

  it('VehicleDetailAdminComponent blocks saving without Assigned Indian Hub', () => {
    const fixture = TestBed.createComponent(VehicleDetailAdminComponent);
    const comp = fixture.componentInstance;
    comp.vehicle.set({ id: 'veh-1', license_plate_number: 'GJ01FL8800', branch_id: '' });
    comp.editFormData.license_plate_number = 'GJ01FL8800';
    comp.editFormData.branch_id = '';
    comp.saveVehicle();

    expect(comp.editFormError()).toMatch(/Assigned Indian Hub/i);
    httpMock.expectNone(`${environment.apiUrl}/owner/fleet/veh-1`);
  });

  it('UserDetailAdminComponent rejects <8 char password resets before calling API', () => {
    const fixture = TestBed.createComponent(UserDetailAdminComponent);
    const comp = fixture.componentInstance;
    comp.user.set({ id: 'cust-1', email: 'c@dm.in', role: 'customer' });
    comp.newPassword.set('1234567');
    comp.confirmPasswordReset();

    expect(comp.actionToast()?.type).toBe('error');
    expect(comp.actionToast()?.message).toMatch(/8 characters/);
    httpMock.expectNone(`${environment.apiUrl}/owner/users/cust-1/reset-password`);
  });

  it('UserDetailAdminComponent Change User Role modal renders valid DriveMate roles and submits role change', async () => {
    const fixture = TestBed.createComponent(UserDetailAdminComponent);
    const comp = fixture.componentInstance;
    comp.user.set({
      id: 'cust-1',
      first_name: 'Riya',
      last_name: 'Patel',
      email: 'riya@drivemate.in',
      role: 'customer',
      kyc_status: 'verified',
      account_status: 'active',
      bookings: []
    });
    comp.branches.set([
      { id: 'hub-amd', branch_name: 'Ahmedabad Hub', city: 'Ahmedabad', branch_code: 'AMD-01' }
    ]);
    comp.isLoading.set(false);
    comp.openRoleModal();
    fixture.detectChanges();
    await fixture.whenStable();

    const roleSelect: HTMLSelectElement | null = fixture.nativeElement.querySelector('#system-privilege-role');
    expect(roleSelect).toBeTruthy();
    const optionValues = Array.from(roleSelect!.options).map(o => o.value);
    expect(optionValues).toEqual(['customer', 'staff', 'admin', 'owner']);
    expect(optionValues).not.toContain('fleet_manager');
    expect(optionValues).not.toContain('support_agent');

    roleSelect!.value = 'staff';
    roleSelect!.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(comp.selectedRole()).toBe('staff');

    const hubSelect: HTMLSelectElement | null = fixture.nativeElement.querySelector('#role-assigned-hub');
    expect(hubSelect).toBeTruthy();
    hubSelect!.value = 'hub-amd';
    hubSelect!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    comp.confirmRoleUpdate();
    const putReq = httpMock.expectOne(`${environment.apiUrl}/owner/users/cust-1/role`);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body).toEqual({ role: 'staff', assigned_branch_id: 'hub-amd' });
    putReq.flush({ success: true, message: 'User role updated to STAFF.', user: { id: 'cust-1', role: 'staff' } });

    const refreshReq = httpMock.expectOne(`${environment.apiUrl}/owner/users/cust-1`);
    expect(refreshReq.request.method).toBe('GET');
    refreshReq.flush({
      success: true,
      user: { id: 'cust-1', email: 'riya@drivemate.in', role: 'staff', assigned_branch_id: 'hub-amd', bookings: [] }
    });

    expect(comp.isRoleModalOpen()).toBe(false);
    expect(comp.actionToast()?.type).toBe('success');
  });

  it('UserDetailAdminComponent Change User Role modal blocks self-demotion and surfaces inline error', async () => {
    const fixture = TestBed.createComponent(UserDetailAdminComponent);
    const comp = fixture.componentInstance;
    comp.user.set({
      id: ownerUser.id,
      first_name: ownerUser.first_name,
      last_name: ownerUser.last_name,
      email: ownerUser.email,
      role: 'owner',
      kyc_status: 'verified',
      account_status: 'active',
      bookings: []
    });
    comp.isLoading.set(false);
    comp.openRoleModal();
    fixture.detectChanges();
    await fixture.whenStable();

    const roleSelect: HTMLSelectElement | null = fixture.nativeElement.querySelector('#system-privilege-role');
    roleSelect!.value = 'admin';
    roleSelect!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(comp.isSelfDemotionSelected()).toBe(true);
    expect(comp.roleError()).toMatch(/cannot demote yourself/i);
    const errBox = fixture.nativeElement.querySelector('.modal-alert-error');
    expect(errBox?.textContent).toMatch(/cannot demote yourself/i);

    comp.confirmRoleUpdate();
    httpMock.expectNone(`${environment.apiUrl}/owner/users/${ownerUser.id}/role`);
  });

  it('Admin detail components handle missing route identifiers gracefully', () => {
    const bookingFixture = TestBed.createComponent(BookingDetailAdminComponent);
    bookingFixture.detectChanges();
    expect(bookingFixture.componentInstance.errorMessage()).toBeTruthy();

    const vehicleFixture = TestBed.createComponent(VehicleDetailAdminComponent);
    vehicleFixture.detectChanges();
    expect(vehicleFixture.componentInstance.errorMessage()).toBeTruthy();

    const expFixture = TestBed.createComponent(ExpeditionDetailAdminComponent);
    expFixture.detectChanges();
    expect(expFixture.componentInstance.errorMessage()).toBeTruthy();

    const hubFixture = TestBed.createComponent(HubDetailAdminComponent);
    hubFixture.detectChanges();
    expect(hubFixture.componentInstance.errorMessage()).toBeTruthy();

    const sosFixture = TestBed.createComponent(SosDetailAdminComponent);
    sosFixture.detectChanges();
    expect(sosFixture.componentInstance.errorMessage()).toBeTruthy();
  });

  it('OwnerComponent Protection & Add-ons tab requires replacement default before deactivating default tier and saves hub stock', () => {
    const fixture = TestBed.createComponent(OwnerComponent);
    const comp = fixture.componentInstance;

    const stdPlan = { id: 'plan-standard', name: 'Standard Cover', price_per_day: 0, is_default: true, is_active: true };
    const zdPlan = { id: 'plan-zero-dep', name: 'Zero-Dep Adventure', price_per_day: 499, is_default: false, is_active: true };
    comp.protectionPlans.set([stdPlan, zdPlan]);
    comp.branches.set([{ id: 'hub-amd', branch_name: 'Ahmedabad Yard', city: 'Ahmedabad', state: 'Gujarat' }]);

    // Clicking Active toggle on the default plan opens the edit modal requiring a replacement default
    comp.toggleProtectionActive(stdPlan);
    expect(comp.protectionModalOpen()).toBe(true);
    expect(comp.needsReplacementDefault()).toBe(true);

    // Trying to save without choosing replacement default stops client-side before API call
    comp.saveProtectionPlan();
    expect(comp.protectionFormError()).toMatch(/replacement active default/i);
    httpMock.expectNone(`${environment.apiUrl}/owner/protection-plans/plan-standard`);

    // Selecting replacement default and saving sends PATCH to server
    comp.protectionFormData.replacement_default_plan_id = 'plan-zero-dep';
    comp.saveProtectionPlan();
    const patchReq = httpMock.expectOne(`${environment.apiUrl}/owner/protection-plans/plan-standard`);
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body.replacement_default_plan_id).toBe('plan-zero-dep');
    patchReq.flush({ success: true, message: 'Protection plan updated.' });
    httpMock.expectOne(`${environment.apiUrl}/owner/protection-plans`).flush({ success: true, protection_plans: [] });
    httpMock.expectOne(`${environment.apiUrl}/owner/pricing-audit-logs`).flush({ success: true, logs: [] });

    // Per-hub stock update sends PUT to /addons/:id/stock/:branch_id
    comp.openStockModal({ id: 'addon-tent', item_name: 'Roof-Top Tent', branch_stocks: [{ branch_id: 'hub-amd', total_quantity: 5 }] });
    comp.setBranchStockInput('hub-amd', 8);
    comp.saveAllBranchStocks();
    const stockReq = httpMock.expectOne(`${environment.apiUrl}/owner/addons/addon-tent/stock/hub-amd`);
    expect(stockReq.request.method).toBe('PUT');
    expect(stockReq.request.body).toEqual({ total_quantity: 8 });
    stockReq.flush({ success: true, message: 'Updated' });
    httpMock.expectOne(`${environment.apiUrl}/owner/addons`).flush({ success: true, addons: [] });
    httpMock.expectOne(`${environment.apiUrl}/owner/pricing-audit-logs`).flush({ success: true, logs: [] });
  });
});
