import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface VehicleCategoryItem {
  id: string;
  name: string;
  slug: string;
  icon: string;
  icon_url?: string;
  count: number;
  description: string;
}

export interface VehicleModelItem {
  id: string;
  name: string;
  brand: string;
  model_name: string;
  model_year: number;
  category: string;
  categoryLabel: string;
  pricePerDay: number;
  baseDailyRate: number;
  securityDepositAmount: number;
  image: string;
  images: Array<{ id: string; image_url: string; is_primary: boolean; caption?: string }>;
  rating: number;
  reviewCount: number;
  tripsCount: number;
  specs: {
    seats: number;
    drivetrain: string;
    transmission: string;
    fuelType: string;
    storage: string;
    engineCapacityCc?: number;
  };
  features: string[];
  availableFleetCount: number;
  totalFleetCount: number;
  badge: string;
  tags?: string[];
  location?: string;
  availableBranches?: string[];
  availableCount?: number;
  totalCount?: number;
  cancellationPolicy?: string;
}

export interface HubItem {
  id: string;
  city: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  vehicleCount: number;
}

export interface FleetAddOnItem {
  id: string;
  item_name: string;
  category: string;
  daily_rental_rate: number;
  description?: string;
  icon_name?: string;
  is_available: boolean;
}

export interface ScenicRouteItem {
  id: string;
  name: string;
  from: string;
  to: string;
  distanceKm: number;
  durationHrs: number;
  terrainType: string;
  difficulty: string;
  recommendedVehicleType: string;
  bestSeason: string;
}

export type Vehicle = any;
export type HubLocation = any;
export type ScenicRoute = any;

@Injectable({
  providedIn: 'root'
})
export class FleetService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/fleet`;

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

  getFleet(): Observable<VehicleModelItem[]> {
    return this.http.get<{ success: boolean; data: VehicleModelItem[] }>(this.apiUrl).pipe(
      map(res => res.data || [])
    );
  }

  getCategories(): Observable<VehicleCategoryItem[]> {
    return this.http.get<{ success: boolean; data: VehicleCategoryItem[] }>(`${this.apiUrl}/categories`).pipe(
      map(res => res.data || [])
    );
  }

  getVehicleModel(id: string): Observable<any> {
    return this.http.get<{ success: boolean; data: any }>(`${this.apiUrl}/models/${id}`).pipe(
      map(res => res.data)
    );
  }

  getHubs(): Observable<HubItem[]> {
    return this.http.get<{ success: boolean; data: HubItem[] }>(`${this.apiUrl}/hubs`).pipe(
      map(res => res.data || [])
    );
  }

  getRoutes(): Observable<ScenicRouteItem[]> {
    return this.http.get<{ success: boolean; data: ScenicRouteItem[] }>(`${this.apiUrl}/routes`).pipe(
      map(res => res.data || [])
    );
  }

  getAddOns(): Observable<FleetAddOnItem[]> {
    return this.http.get<{ success: boolean; data: FleetAddOnItem[] }>(`${this.apiUrl}/addons`).pipe(
      map(res => res.data || [])
    );
  }

  checkAvailability(payload: any): Observable<{
    success: boolean;
    available: boolean;
    vehicle_id?: string;
    branch_id?: string;
    branch_name?: string;
    pricing?: {
      rental_days: number;
      daily_rate: number;
      base_rental_total: number;
      addons_total: number;
      protection_total: number;
      taxable_amount: number;
      gst_amount: number;
      security_deposit: number;
      grand_total: number;
    };
    message?: string;
  }> {
    return this.http.post<any>(`${this.apiUrl}/check-availability`, payload);
  }

  reserveHold(payload: any): Observable<{
    success: boolean;
    message: string;
    booking_id: string;
    booking_reference_code: string;
    assigned_vehicle_id: string;
    vehicle_name: string;
    hold_expires_at: string;
    hold_duration_seconds: number;
    pricing: {
      rental_days: number;
      daily_rate: number;
      base_rental_total: number;
      addons_total: number;
      protection_total: number;
      taxable_amount: number;
      gst_amount: number;
      security_deposit: number;
      grand_total: number;
    };
    razorpay: {
      key_id: string;
      order_id: string;
      amount: number;
      currency: string;
    };
  }> {
    return this.http.post<any>(
      `${this.apiUrl}/reserve-hold`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  confirmBooking(payload: any): Observable<{
    success: boolean;
    message: string;
    booking_reference_code: string;
    booking: any;
  }> {
    return this.http.post<{
      success: boolean;
      message: string;
      booking_reference_code: string;
      booking: any;
    }>(
      `${this.apiUrl}/confirm-booking`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  releaseHold(bookingId: string): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(
      `${this.apiUrl}/release-hold`,
      { booking_id: bookingId },
      { headers: this.getAuthHeaders() }
    );
  }

  bookVehicle(payload: any): Observable<{ success: boolean; message: string; booking_reference_code: string; booking: any }> {
    return this.http.post<{ success: boolean; message: string; booking_reference_code: string; booking: any }>(
      `${this.apiUrl}/book`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }
}
