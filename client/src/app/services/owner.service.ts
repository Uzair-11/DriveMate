import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface OwnerAnalytics {
  financials: {
    total_revenue: number;
    average_trip_value: number;
  };
  fleet: {
    total: number;
    available: number;
    rented: number;
    maintenance: number;
    operational_rate: number;
  };
  bookings: {
    total: number;
    confirmed: number;
    completed: number;
    cancelled: number;
  };
  customers: {
    total: number;
    verified_kyc: number;
    pending_kyc: number;
    kyc_rate: number;
  };
  support: {
    open_tickets: number;
    active_sos_dispatches: number;
  };
  recent_bookings: any[];
}

export interface FleetModelOption {
  id: string;
  brand: string;
  model_name: string;
  name: string;
  category_id: string;
  model_year: number;
  transmission_type: string;
  fuel_type: string;
  seating_capacity: number;
  base_daily_rate: number;
  security_deposit_amount: number;
  image_url: string;
}

export interface FleetBranchOption {
  id: string;
  branch_name: string;
  city: string;
  state: string;
  address: string;
}

export interface FleetCategoryOption {
  id: string;
  name: string;
  slug: string;
}

export interface FleetMeta {
  models: FleetModelOption[];
  branches: FleetBranchOption[];
  categories: FleetCategoryOption[];
}

export interface CreateVehiclePayload {
  model_id?: string;
  brand?: string;
  model_name?: string;
  model_year?: number;
  category_id?: string;
  transmission_type?: string;
  fuel_type?: string;
  drivetrain?: string;
  seating_capacity?: number;
  base_daily_rate?: number;
  security_deposit_amount?: number;
  image_url?: string;
  images?: string[];
  branch_id?: string;
  transfer_reason?: string;
  license_plate_number: string;
  vin_number: string;
  color?: string;
  current_odometer_reading?: number;
  fuel_level_percentage?: number;
  operational_status?: string;
  current_yard_location?: string;
  // 1. Regulatory & Compliance
  insurance_policy_number?: string;
  insurance_expiry_date?: string;
  insurance_doc_url?: string;
  permit_type?: string;
  permit_number?: string;
  permit_expiry_date?: string;
  permit_doc_url?: string;
  fitness_cert_expiry_date?: string;
  fitness_doc_url?: string;
  pollution_cert_expiry_date?: string;
  puc_doc_url?: string;
  rc_doc_url?: string;
  // 2. Telematics & Hardware
  gps_device_imei?: string;
  gps_vendor?: string;
  fastag_tag_id?: string;
  fastag_bank?: string;
  speed_governor_limit_kmh?: number;
  // 3. Rental Pricing & Usage Constraints
  daily_km_limit?: number;
  excess_km_charge?: number;
  late_return_fee_hourly?: number;
  fuel_policy?: string;
  // 4. Maintenance & Condition Logs
  next_service_odometer_km?: number;
  next_service_due_date?: string;
  existing_damage_log?: string;
}

export interface UpdateVehiclePayload {
  model_id?: string;
  brand?: string;
  model_name?: string;
  base_daily_rate?: number;
  security_deposit_amount?: number;
  transmission_type?: string;
  fuel_type?: string;
  image_url?: string;
  images?: string[];
  branch_id?: string;
  license_plate_number?: string;
  vin_number?: string;
  color?: string;
  current_odometer_reading?: number;
  current_odometer_km?: number;
  fuel_level_percentage?: number;
  operational_status?: string;
  current_status?: string;
  current_yard_location?: string;
  // 1. Regulatory & Compliance
  insurance_policy_number?: string;
  insurance_expiry_date?: string;
  insurance_doc_url?: string;
  permit_type?: string;
  permit_number?: string;
  permit_expiry_date?: string;
  permit_doc_url?: string;
  fitness_cert_expiry_date?: string;
  fitness_doc_url?: string;
  pollution_cert_expiry_date?: string;
  puc_doc_url?: string;
  rc_doc_url?: string;
  // 2. Telematics & Hardware
  gps_device_imei?: string;
  gps_vendor?: string;
  fastag_tag_id?: string;
  fastag_bank?: string;
  speed_governor_limit_kmh?: number;
  // 3. Rental Pricing & Usage Constraints
  daily_km_limit?: number;
  excess_km_charge?: number;
  late_return_fee_hourly?: number;
  fuel_policy?: string;
  // 4. Maintenance & Condition Logs
  next_service_odometer_km?: number;
  next_service_due_date?: string;
  existing_damage_log?: string;
}

export interface BranchPayload {
  branch_name: string;
  branch_code?: string;
  city: string;
  state: string;
  country?: string;
  street_address: string;
  postal_code?: string;
  contact_phone?: string;
  contact_email?: string;
  latitude?: number;
  longitude?: number;
  maps_url?: string | null;
  open_time?: string;
  close_time?: string;
  delivery_fee?: number;
  is_active?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class OwnerService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/owner`;

  private getAuthHeaders(): HttpHeaders {
    const token = this.authService.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : ''
    });
  }

  getAnalytics(): Observable<OwnerAnalytics> {
    return this.http.get<{ success: boolean; analytics: OwnerAnalytics }>(
      `${this.apiUrl}/analytics`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.analytics)
    );
  }

  getFleet(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; fleet: any[] }>(
      `${this.apiUrl}/fleet`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.fleet || [])
    );
  }

  getVehicleById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; vehicle: any }>(
      `${this.apiUrl}/fleet/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.vehicle)
    );
  }

  getFleetMeta(): Observable<FleetMeta> {
    return this.http.get<{ success: boolean; models: FleetModelOption[]; branches: FleetBranchOption[]; categories: FleetCategoryOption[] }>(
      `${this.apiUrl}/fleet/meta`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => ({
        models: res.models || [],
        branches: res.branches || [],
        categories: res.categories || []
      }))
    );
  }

  createVehicle(payload: CreateVehiclePayload): Observable<any> {
    return this.http.post<{ success: boolean; message: string; vehicle: any }>(
      `${this.apiUrl}/fleet`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateVehicle(id: string, payload: UpdateVehiclePayload): Observable<any> {
    return this.http.put<{ success: boolean; message: string; vehicle: any }>(
      `${this.apiUrl}/fleet/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  deleteVehicle(id: string): Observable<any> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.apiUrl}/fleet/${id}`,
      { headers: this.getAuthHeaders() }
    );
  }

  updateVehicleStatus(id: string, current_status?: string, current_odometer_km?: number): Observable<any> {
    return this.http.put<{ success: boolean; message: string; vehicle: any }>(
      `${this.apiUrl}/fleet/${id}/status`,
      { current_status, current_odometer_km },
      { headers: this.getAuthHeaders() }
    );
  }

  getBookings(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; bookings: any[] }>(
      `${this.apiUrl}/bookings`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.bookings || [])
    );
  }

  getBookingById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; booking: any }>(
      `${this.apiUrl}/bookings/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.booking)
    );
  }

  updateBookingStatus(id: string, booking_status?: string, payment_status?: string, operator_notes?: string): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${id}/status`,
      { booking_status, payment_status, operator_notes },
      { headers: this.getAuthHeaders() }
    );
  }

  assignVehicleToBooking(bookingId: string, vehicleId: string | null): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/assign-vehicle`,
      { vehicle_id: vehicleId },
      { headers: this.getAuthHeaders() }
    );
  }

  dispatchBooking(bookingId: string, payload: {
    dispatch_odometer?: number;
    dispatch_fuel_percentage?: number;
    dispatch_remarks?: string;
    dispatch_at?: string;
    operator_notes?: string;
  }): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/dispatch`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  checkInBooking(bookingId: string, payload: {
    return_odometer?: number;
    return_fuel_percentage?: number;
    return_remarks?: string;
    returned_at?: string;
    excess_km_travelled?: number;
    excess_km_charge_amount?: number;
    late_return_hours?: number;
    late_return_fee_amount?: number;
    damage_deduction_amount?: number;
    damage_deduction_notes?: string;
    vehicle_operational_status?: string;
    operator_notes?: string;
  }): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/return`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  processBookingRefund(bookingId: string, payload: {
    refund_amount: number;
    refund_notes?: string;
    deposit_settlement_status?: string;
    payment_status?: string;
    operator_notes?: string;
  }): Observable<any> {
    return this.http.post<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/refund`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  getCustomers(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; customers: any[] }>(
      `${this.apiUrl}/customers`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.customers || [])
    );
  }

  getUserById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; user: any }>(
      `${this.apiUrl}/users/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.user)
    );
  }

  updateCustomerKyc(id: string, kyc_status?: string, account_status?: string, role?: string, rejection_reason?: string): Observable<any> {
    return this.http.put<{ success: boolean; message: string; user: any }>(
      `${this.apiUrl}/customers/${id}/kyc`,
      { kyc_status, account_status, role, rejection_reason },
      { headers: this.getAuthHeaders() }
    );
  }

  createUser(payload: {
    first_name: string;
    last_name: string;
    email: string;
    phone_number?: string;
    password: string;
    role?: string;
    account_status?: string;
    kyc_status?: string;
    assigned_branch_id?: string | null;
  }): Observable<any> {
    return this.http.post<{ success: boolean; message: string; user: any }>(
      `${this.apiUrl}/users`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateUser(id: string, payload: {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone_number?: string;
    role?: string;
    account_status?: string;
    kyc_status?: string;
    assigned_branch_id?: string | null;
  }): Observable<any> {
    return this.http.put<{ success: boolean; message: string; user: any }>(
      `${this.apiUrl}/users/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateUserStatus(id: string, account_status: string): Observable<any> {
    return this.http.put<{ success: boolean; message: string; user: any }>(
      `${this.apiUrl}/users/${id}/status`,
      { account_status },
      { headers: this.getAuthHeaders() }
    );
  }

  updateUserRole(id: string, role: string, assigned_branch_id?: string | null): Observable<any> {
    const payload: { role: string; assigned_branch_id?: string | null } = { role };
    if (assigned_branch_id !== undefined) {
      payload.assigned_branch_id = assigned_branch_id;
    }
    return this.http.put<{ success: boolean; message: string; user: any }>(
      `${this.apiUrl}/users/${id}/role`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  resetUserPassword(id: string, new_password?: string): Observable<any> {
    return this.http.post<{ success: boolean; message: string; temporary_password?: string; user_email?: string }>(
      `${this.apiUrl}/users/${id}/reset-password`,
      { new_password },
      { headers: this.getAuthHeaders() }
    );
  }

  deleteUser(id: string): Observable<any> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.apiUrl}/users/${id}`,
      { headers: this.getAuthHeaders() }
    );
  }

  getDispatches(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; dispatches: any[] }>(
      `${this.apiUrl}/dispatches`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.dispatches || [])
    );
  }

  getDispatchById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; dispatch: any }>(
      `${this.apiUrl}/dispatches/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.dispatch)
    );
  }

  updateDispatchStatus(id: string, status?: string, mechanic_name?: string, mechanic_phone?: string): Observable<any> {
    return this.http.put<{ success: boolean; message: string; dispatch: any }>(
      `${this.apiUrl}/dispatches/${id}/status`,
      { status, mechanic_name, mechanic_phone },
      { headers: this.getAuthHeaders() }
    );
  }

  getBranches(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; branches: any[] }>(
      `${this.apiUrl}/branches`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.branches || [])
    );
  }

  getBranchById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; branch: any }>(
      `${this.apiUrl}/branches/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.branch)
    );
  }

  createBranch(payload: BranchPayload): Observable<any> {
    return this.http.post<{ success: boolean; message: string; branch: any }>(
      `${this.apiUrl}/branches`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateBranch(id: string, payload: Partial<BranchPayload>): Observable<any> {
    return this.http.put<{ success: boolean; message: string; branch: any }>(
      `${this.apiUrl}/branches/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  deleteBranch(id: string): Observable<any> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.apiUrl}/branches/${id}`,
      { headers: this.getAuthHeaders() }
    );
  }

  // --- Photo Upload Service (ImageKit) ---

  uploadLocalPhotos(formData: FormData): Observable<{ success: boolean; files: Array<{ url: string; fileId?: string; name?: string }>; urls: string[] }> {
    const token = this.authService.token();
    const headers = new HttpHeaders({
      Authorization: token ? `Bearer ${token}` : ''
    });
    return this.http.post<{ success: boolean; files: any[]; urls: string[] }>(
      `${environment.apiUrl}/upload/photos`,
      formData,
      { headers }
    );
  }

  uploadPhotoUrls(urls: string[]): Observable<{ success: boolean; files: Array<{ url: string; fileId?: string; name?: string }>; urls: string[] }> {
    return this.http.post<{ success: boolean; files: any[]; urls: string[] }>(
      `${environment.apiUrl}/upload/urls`,
      { urls },
      { headers: this.getAuthHeaders() }
    );
  }

  uploadComplianceDocument(formData: FormData): Observable<{ success: boolean; url: string; fileId: string; name: string; docType: string; message: string }> {
    const token = this.authService.token();
    const headers = new HttpHeaders({
      Authorization: token ? `Bearer ${token}` : ''
    });
    return this.http.post<{ success: boolean; url: string; fileId: string; name: string; docType: string; message: string }>(
      `${environment.apiUrl}/upload/document`,
      formData,
      { headers }
    );
  }

  // --- Trips & Expeditions Product Catalog Management (Full CRUD) ---

  getPackages(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; packages: any[] }>(
      `${this.apiUrl}/packages`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.packages || [])
    );
  }

  getPackageById(id: string): Observable<any> {
    return this.http.get<{ success: boolean; package: any }>(
      `${this.apiUrl}/packages/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.package)
    );
  }

  createPackage(payload: any): Observable<any> {
    return this.http.post<{ success: boolean; message: string; package: any }>(
      `${this.apiUrl}/packages`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updatePackage(id: string, payload: any): Observable<any> {
    return this.http.put<{ success: boolean; message: string; package: any }>(
      `${this.apiUrl}/packages/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updatePackageStatus(id: string, is_active: boolean): Observable<any> {
    return this.http.put<{ success: boolean; message: string; package: any }>(
      `${this.apiUrl}/packages/${id}/status`,
      { is_active },
      { headers: this.getAuthHeaders() }
    );
  }

  deletePackage(id: string): Observable<any> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.apiUrl}/packages/${id}`,
      { headers: this.getAuthHeaders() }
    );
  }

  // --- Add-ons & Equipment Catalog Management (Full CRUD) ---

  getAddOns(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; addons: any[] }>(
      `${this.apiUrl}/addons`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.addons || [])
    );
  }

  createAddOn(payload: any): Observable<any> {
    return this.http.post<{ success: boolean; message: string; addon: any }>(
      `${this.apiUrl}/addons`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateAddOn(id: string, payload: any): Observable<any> {
    return this.http.put<{ success: boolean; message: string; addon: any }>(
      `${this.apiUrl}/addons/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  toggleAddOnStatus(id: string, is_available: boolean): Observable<any> {
    return this.http.put<{ success: boolean; message: string; addon: any }>(
      `${this.apiUrl}/addons/${id}/status`,
      { is_available },
      { headers: this.getAuthHeaders() }
    );
  }

  deleteAddOn(id: string): Observable<any> {
    return this.http.delete<{ success: boolean; message: string }>(
      `${this.apiUrl}/addons/${id}`,
      { headers: this.getAuthHeaders() }
    );
  }

  reorderAddOns(ordered_ids: string[]): Observable<any> {
    return this.http.put<{ success: boolean; message: string; addons: any[] }>(
      `${this.apiUrl}/addons/reorder`,
      { ordered_ids },
      { headers: this.getAuthHeaders() }
    );
  }

  updateAddOnStock(addonId: string, branchId: string, total_quantity: number): Observable<any> {
    return this.http.put<{ success: boolean; message: string; stock: any }>(
      `${this.apiUrl}/addons/${addonId}/stock/${branchId}`,
      { total_quantity },
      { headers: this.getAuthHeaders() }
    );
  }

  // --- Protection Plans & Pricing Audit Logs ---

  getProtectionPlans(): Observable<any[]> {
    return this.http.get<{ success: boolean; count: number; protection_plans: any[] }>(
      `${this.apiUrl}/protection-plans`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.protection_plans || [])
    );
  }

  createProtectionPlan(payload: any): Observable<any> {
    return this.http.post<{ success: boolean; message: string; protection_plan: any }>(
      `${this.apiUrl}/protection-plans`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  updateProtectionPlan(id: string, payload: any): Observable<any> {
    return this.http.patch<{ success: boolean; message: string; protection_plan: any }>(
      `${this.apiUrl}/protection-plans/${id}`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  reorderProtectionPlans(ordered_ids: string[]): Observable<any> {
    return this.http.put<{ success: boolean; message: string; protection_plans: any[] }>(
      `${this.apiUrl}/protection-plans/reorder`,
      { ordered_ids },
      { headers: this.getAuthHeaders() }
    );
  }

  getPricingAuditLogs(params?: { entity_type?: string; entity_id?: string }): Observable<any[]> {
    const query = new URLSearchParams();
    if (params?.entity_type) query.set('entity_type', params.entity_type);
    if (params?.entity_id) query.set('entity_id', params.entity_id);
    const qs = query.toString();
    const url = qs ? `${this.apiUrl}/pricing-audit-logs?${qs}` : `${this.apiUrl}/pricing-audit-logs`;
    return this.http.get<{ success: boolean; logs: any[] }>(
      url,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.logs || [])
    );
  }

  getBillingSettings(): Observable<{ id: string; grace_minutes: number; updated_at?: string }> {
    return this.http.get<{ success: boolean; settings: { id: string; grace_minutes: number; updated_at?: string } }>(
      `${this.apiUrl}/settings/billing`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.settings || { id: 'global', grace_minutes: 60 })
    );
  }

  updateBillingSettings(grace_minutes: number): Observable<any> {
    return this.http.put<{ success: boolean; message: string; settings: any }>(
      `${this.apiUrl}/settings/billing`,
      { grace_minutes },
      { headers: this.getAuthHeaders() }
    );
  }
}
