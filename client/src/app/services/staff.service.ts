import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export interface StaffHubResponse {
  success: boolean;
  has_assigned_hub: boolean;
  hub: {
    id: string;
    branch_name: string;
    branch_code: string;
    city: string;
    state?: string;
    street_address?: string;
    contact_phone?: string;
  } | null;
  message?: string;
  is_admin_all?: boolean;
}

export interface StaffBookingsResponse {
  success: boolean;
  count: number;
  bookings: any[];
  has_assigned_hub: boolean;
  message?: string;
}

@Injectable({
  providedIn: 'root'
})
export class StaffService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/staff`;

  private getAuthHeaders(): HttpHeaders {
    const token = this.authService.token() || '';
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    });
  }

  getStaffHub(): Observable<StaffHubResponse> {
    return this.http.get<StaffHubResponse>(
      `${this.apiUrl}/hub`,
      { headers: this.getAuthHeaders() }
    );
  }

  getStaffBookings(): Observable<StaffBookingsResponse> {
    return this.http.get<StaffBookingsResponse>(
      `${this.apiUrl}/bookings`,
      { headers: this.getAuthHeaders() }
    );
  }

  dispatchBooking(bookingId: string, payload: {
    dispatch_odometer: number;
    dispatch_fuel_percentage: number;
    dispatch_remarks?: string;
    operator_notes?: string;
  }): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/dispatch`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  returnBooking(bookingId: string, payload: {
    return_odometer: number;
    return_fuel_percentage: number;
    return_remarks?: string;
    vehicle_operational_status?: string;
    operator_notes?: string;
  }): Observable<any> {
    return this.http.put<{ success: boolean; message: string; booking: any }>(
      `${this.apiUrl}/bookings/${bookingId}/return`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }
}
