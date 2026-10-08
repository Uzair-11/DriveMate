import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AuthService } from './auth.service';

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
  private apiUrl = 'http://localhost:5000/api/fleet';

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

  bookVehicle(payload: any): Observable<{ success: boolean; message: string; booking_reference_code: string; booking: any }> {
    return this.http.post<{ success: boolean; message: string; booking_reference_code: string; booking: any }>(
      `${this.apiUrl}/book`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }
}
