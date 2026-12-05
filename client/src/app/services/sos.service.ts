import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export interface ActiveRentalResponse {
  success: boolean;
  has_active_rental: boolean;
  booking: {
    id: string;
    booking_reference_code: string;
    booking_status: string;
    origin_branch_id: string;
    branch_name: string;
  } | null;
  vehicle: {
    id: string;
    license_plate_number: string;
    color: string;
    model_name: string;
    seating_capacity: number;
    category_id: string;
    fuel_level: number;
    odometer: number;
  } | null;
}

export interface SosDispatchData {
  id: string;
  ticket_number: string;
  user_id: string;
  booking_id?: string;
  vehicle_id?: string;
  assigned_branch_id?: string;
  incident_type: string;
  incident_description?: string;
  location_description: string;
  location_address?: string;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  is_gps_unavailable: boolean;
  distance_km: number;
  coverage_zone: 'standard' | 'buffer' | 'out_of_range' | 'manual_verification';
  case_status: string;
  dispatch_status: string;
  operational_review: {
    status: 'none' | 'pending' | 'approved' | 'rejected_alternative';
    reviewed_by?: string;
    reviewed_at?: string;
    review_notes?: string;
    alternative_policy?: string;
  };
  replacement_details: {
    target_category_id?: string;
    target_seating_capacity?: number;
    assigned_replacement_vehicle_id?: string;
    assigned_employee_name?: string;
    assigned_employee_phone?: string;
    estimated_arrival_minutes?: number;
    estimated_arrival_time?: string;
  };
  handover_details: {
    completed_at?: string;
    replacement_odometer?: number;
    broken_odometer?: number;
    broken_vehicle_destination?: string;
    handover_notes?: string;
    confirmed_by_customer?: boolean;
    confirmed_by_employee?: boolean;
  };
  refund_details: {
    is_refund_required: boolean;
    status: 'none' | 'pending' | 'processed' | 'rejected';
    rental_refund_amount?: number;
    compensation_amount?: number;
    total_refund_amount?: number;
    refund_reason?: string;
    transaction_reference?: string;
    processed_at?: string;
    communication_notes?: string;
  };
  timeline: Array<{
    event: string;
    title: string;
    description: string;
    performed_by: string;
    timestamp: string;
  }>;
  user?: any;
  broken_vehicle?: any;
  replacement_vehicle?: any;
  branch?: any;
  booking?: any;
  created_at: string;
  updated_at: string;
}

@Injectable({
  providedIn: 'root'
})
export class SosService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/sos`;

  private getAuthHeaders() {
    const token = this.authService.token() || '';
    return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  }

  // 1. Get customer's active rental
  getActiveRental(): Observable<ActiveRentalResponse> {
    return this.http.get<ActiveRentalResponse>(`${this.apiUrl}/active-rental`, this.getAuthHeaders());
  }

  // 2. Raise new SOS
  raiseSos(payload: {
    booking_id?: string;
    vehicle_id?: string;
    incident_type: string;
    incident_description?: string;
    gps_latitude?: number | null;
    gps_longitude?: number | null;
    location_address: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/raise`, payload, this.getAuthHeaders());
  }

  // 3. Track SOS case
  getSosTrack(id: string): Observable<{ success: boolean; data: SosDispatchData }> {
    return this.http.get<{ success: boolean; data: SosDispatchData }>(`${this.apiUrl}/track/${id}`, this.getAuthHeaders());
  }

  // 4. Customer's historical requests
  getMyRequests(): Observable<{ success: boolean; count: number; data: SosDispatchData[] }> {
    return this.http.get<{ success: boolean; count: number; data: SosDispatchData[] }>(`${this.apiUrl}/my-requests`, this.getAuthHeaders());
  }

  // 5. Admin & Field Staff: Get all/assigned dispatches
  getAdminDispatches(): Observable<{
    success: boolean;
    count: number;
    stats: {
      total: number;
      active: number;
      standardZone: number;
      bufferZone: number;
      outOfRange: number;
      resolved: number;
    };
    data: any[];
  }> {
    return this.http.get<any>(`${this.apiUrl}/admin/all`, this.getAuthHeaders());
  }

  // 6. Admin: Get available replacement vehicles
  getAvailableReplacements(id: string): Observable<{
    success: boolean;
    target_seating_capacity: number;
    total_available: number;
    data: any[];
  }> {
    return this.http.get<any>(`${this.apiUrl}/admin/available-replacements/${id}`, this.getAuthHeaders());
  }

  // 7. Admin: Review buffer zone
  reviewBufferZone(id: string, payload: {
    decision: 'approved' | 'rejected_alternative';
    review_notes?: string;
    alternative_policy?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/admin/review-buffer/${id}`, payload, this.getAuthHeaders());
  }

  // 8. Admin: Assign replacement vehicle and staff
  assignReplacement(id: string, payload: {
    replacement_vehicle_id: string;
    employee_name: string;
    employee_phone: string;
    eta_minutes?: number;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/admin/assign-replacement/${id}`, payload, this.getAuthHeaders());
  }

  // 9. Staff/Admin: Update progress (arrived)
  updateProgress(id: string, stage: 'arrived'): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/admin/update-progress/${id}`, { stage }, this.getAuthHeaders());
  }

  // 10. Staff/Admin: Complete handover
  completeHandover(id: string, payload: {
    replacement_odometer?: number;
    broken_odometer?: number;
    broken_vehicle_destination?: string;
    handover_notes?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/admin/complete-handover/${id}`, payload, this.getAuthHeaders());
  }

  // 11. Admin: Process refund & compensation
  processRefund(id: string, payload: {
    rental_refund_amount: number;
    compensation_amount?: number;
    refund_reason?: string;
    transaction_reference?: string;
    communication_notes?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/admin/process-refund/${id}`, payload, this.getAuthHeaders());
  }
}
