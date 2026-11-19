import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface PackageSummary {
  id: string;
  title: string;
  slug: string;
  destination_region: string;
  duration_days: number;
  duration_nights: number;
  difficulty_level: 'easy' | 'moderate' | 'challenging';
  overview: string;
  inclusions: string[];
  exclusions: string[];
  base_price_per_person: number;
  min_travelers: number;
  max_travelers: number;
  is_featured: boolean;
  cover_image_url: string;
  available_origins: string[];
}

export interface PackageItineraryItem {
  id: string;
  day_number: number;
  day_title: string;
  day_description: string;
  start_point: string;
  end_point: string;
  driving_distance_km: number;
  stay_type: 'hotel' | 'resort' | 'camping' | 'homestay' | 'none';
  meals_included: string[];
}

export interface PackageDepartureSlotItem {
  id: string;
  package_id: string;
  origin_branch_id: string;
  start_date: string;
  end_date: string;
  max_capacity: number;
  booked_count: number;
  status: 'available' | 'limited' | 'full' | 'cancelled' | 'completed';
  origin_branch_name?: string;
  origin_city?: string;
}

export interface PackageGearAddOnItem {
  id: string;
  item_name: string;
  category: string;
  daily_rental_rate: number;
  is_available: boolean;
}

export interface PackageDetailData extends PackageSummary {
  itineraries: PackageItineraryItem[];
  eligible_vehicles: any[];
  media: Array<{ id: string; media_url: string; media_type: string; is_cover_image: boolean }>;
  origin_branches: Array<{
    id: string;
    branch_id: string;
    custom_base_price: number;
    estimated_distance_km: number;
    branch: {
      id: string;
      branch_name: string;
      branch_code: string;
      city: string;
      state: string;
    };
  }>;
  departure_slots: PackageDepartureSlotItem[];
}

@Injectable({
  providedIn: 'root'
})
export class PackageService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/packages`;
  private branchUrl = `${environment.apiUrl}/branches`;

  private getAuthHeaders(): HttpHeaders {
    let token = this.authService.token();
    if (!token) {
      token = localStorage.getItem('drivemate_token');
    }
    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : ''
    });
  }

  getPackages(): Observable<PackageSummary[]> {
    return this.http.get<{ success: boolean; data: PackageSummary[] }>(this.apiUrl).pipe(
      map(res => res.data || [])
    );
  }

  getPackageById(id: string): Observable<PackageDetailData> {
    return this.http.get<{ success: boolean; data: PackageDetailData }>(`${this.apiUrl}/${id}`).pipe(
      map(res => res.data)
    );
  }

  getGearAddOns(): Observable<PackageGearAddOnItem[]> {
    return this.http.get<{ success: boolean; data: PackageGearAddOnItem[] }>(`${this.apiUrl}/gear-addons`).pipe(
      map(res => res.data || [])
    );
  }

  getBranches(): Observable<any[]> {
    return this.http.get<{ success: boolean; data: any[] }>(this.branchUrl).pipe(
      map(res => res.data || [])
    );
  }

  bookPackage(bookingPayload: any): Observable<{ success: boolean; message: string; booking_reference_code?: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; booking_reference_code?: string; data: any }>(
      `${this.apiUrl}/bookings`,
      bookingPayload,
      { headers: this.getAuthHeaders() }
    );
  }

  getMyPackageBookings(): Observable<any[]> {
    return this.http.get<{ success: boolean; data: any[] }>(
      `${this.apiUrl}/bookings/my-bookings`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.data || [])
    );
  }

  cancelBooking(bookingId: string, reason?: string): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(
      `${this.apiUrl}/bookings/${bookingId}/cancel`,
      { cancellation_reason: reason || '' },
      { headers: this.getAuthHeaders() }
    );
  }
}
