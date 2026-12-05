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
  images: Array<{ id: string; image_url: string; is_primary: boolean; caption?: string; alt_text?: string }>;
  rating: number | null;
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
  stationedBranches?: Array<{
    id: string;
    name: string;
    branch_code?: string;
    city: string;
    state?: string;
    address?: string;
    contact_phone?: string;
    maps_url?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    open_time?: string;
    close_time?: string;
    delivery_fee?: number;
    totalCount: number;
    availableCount: number;
  }>;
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
  latitude?: number | null;
  longitude?: number | null;
  contact_phone?: string;
  maps_url?: string | null;
  open_time?: string;
  close_time?: string;
  delivery_fee?: number;
  vehicleCount: number;
}

export interface ProtectionPlanItem {
  id: string;
  code?: string;
  name: string;
  short_description?: string;
  description: string;
  coverage_bullets?: string[];
  price_per_day: number;
  is_default: boolean;
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface FleetAddOnItem {
  id: string;
  item_name: string;
  name?: string;
  category: string;
  daily_rental_rate: number;
  price?: number;
  pricing_type?: 'per_day' | 'flat';
  max_quantity_per_booking?: number;
  applicable_vehicle_types?: string[];
  short_description?: string;
  description?: string;
  image_url?: string | null;
  low_stock_threshold?: number;
  is_low_stock?: boolean;
  icon_name?: string;
  icon?: string;
  is_available: boolean;
  sort_order?: number;
  total_quantity?: number;
  booked_quantity?: number;
  available_quantity?: number;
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
    const token = this.authService.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
  }

  getFleet(params?: {
    hubId?: string;
    pickupDate?: string;
    dropoffDate?: string;
    pickupTime?: string;
    dropoffTime?: string;
    status?: string;
  }): Observable<VehicleModelItem[]> {
    const query = new URLSearchParams();
    if (params?.hubId && params.hubId !== 'all') query.set('hubId', params.hubId);
    if (params?.pickupDate) query.set('pickupDate', params.pickupDate);
    if (params?.dropoffDate) query.set('dropoffDate', params.dropoffDate);
    if (params?.pickupTime) query.set('pickupTime', params.pickupTime);
    if (params?.dropoffTime) query.set('dropoffTime', params.dropoffTime);
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    const url = qs ? `${this.apiUrl}?${qs}` : this.apiUrl;
    return this.http.get<{ success: boolean; data: VehicleModelItem[] }>(url).pipe(
      map(res => res.data || [])
    );
  }

  getPhysicalVehicles(params?: {
    hubId?: string;
    modelId?: string;
    status?: string;
    pickupDate?: string;
    dropoffDate?: string;
  }): Observable<any[]> {
    const query = new URLSearchParams();
    if (params?.hubId) query.set('hubId', params.hubId);
    if (params?.modelId) query.set('modelId', params.modelId);
    if (params?.status) query.set('status', params.status);
    if (params?.pickupDate) query.set('pickupDate', params.pickupDate);
    if (params?.dropoffDate) query.set('dropoffDate', params.dropoffDate);
    const qs = query.toString();
    const url = qs ? `${this.apiUrl}/vehicles?${qs}` : `${this.apiUrl}/vehicles`;
    return this.http.get<{ success: boolean; data: any[] }>(url).pipe(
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

  getProtectionPlans(): Observable<ProtectionPlanItem[]> {
    return this.http.get<{ success: boolean; data: ProtectionPlanItem[] }>(`${this.apiUrl}/protection-plans`).pipe(
      map(res => res.data || [])
    );
  }

  getAddOns(params?: {
    branchId?: string;
    from?: string;
    to?: string;
    vehicleType?: string;
  }): Observable<FleetAddOnItem[]> {
    const query = new URLSearchParams();
    if (params?.branchId) query.set('branch_id', params.branchId);
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    if (params?.vehicleType) query.set('vehicle_type', params.vehicleType);
    const qs = query.toString();
    const url = qs ? `${this.apiUrl}/addons?${qs}` : `${this.apiUrl}/addons`;
    return this.http.get<{ success: boolean; data: FleetAddOnItem[] }>(url).pipe(
      map(res => res.data || [])
    );
  }

  quoteBooking(payload: any): Observable<{
    success: boolean;
    branch_id?: string;
    branch_name?: string;
    pricing?: {
      rental_days: number;
      billable_days?: number;
      actual_hours?: number | null;
      grace_minutes?: number;
      billing_reason?: string;
      daily_rate: number;
      base_rental_total: number;
      addons_total: number;
      protection_total: number;
      delivery_fee?: number;
      protection_plan?: any;
      addons?: any[];
      line_items?: Array<{ key: string; label: string; amount: number; refundable?: boolean; taxable?: boolean }>;
      taxable_amount: number;
      gst_amount: number;
      security_deposit: number;
      grand_total: number;
    };
    message?: string;
  }> {
    return this.http.post<any>(`${environment.apiUrl}/bookings/quote`, payload);
  }

  getAvailabilityCalendar(modelId: string, params?: { hubId?: string; from?: string; to?: string }): Observable<{
    success: boolean;
    model_id: string;
    branch_id?: string | null;
    from: string;
    to: string;
    total_units: number;
    unavailable_dates: string[];
    date_availability: Record<string, number>;
  }> {
    const query = new URLSearchParams();
    if (params?.hubId) query.set('hub_id', params.hubId);
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    const qs = query.toString();
    const url = qs
      ? `${this.apiUrl}/${modelId}/availability-calendar?${qs}`
      : `${this.apiUrl}/${modelId}/availability-calendar`;
    return this.http.get<any>(url);
  }

  getModelDateAvailability(
    modelId: string,
    params?: { hub?: string; from?: string; to?: string; pickupTime?: string; dropoffTime?: string }
  ): Observable<{
    success: boolean;
    model_id: string;
    requested_hub_id?: string | null;
    available_units: number;
    total_units: number;
    hub_availability: Array<{
      branch_id: string;
      name: string;
      branch_code?: string;
      city: string;
      state?: string;
      address?: string;
      contact_phone?: string;
      maps_url?: string | null;
      open_time?: string;
      close_time?: string;
      delivery_fee?: number;
      total_units: number;
      available_units: number;
    }>;
  }> {
    const query = new URLSearchParams();
    if (params?.hub) query.set('hub', params.hub);
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    if (params?.pickupTime) query.set('pickup_time', params.pickupTime);
    if (params?.dropoffTime) query.set('dropoff_time', params.dropoffTime);
    const qs = query.toString();
    const url = qs
      ? `${this.apiUrl}/${modelId}/availability?${qs}`
      : `${this.apiUrl}/${modelId}/availability`;
    return this.http.get<any>(url);
  }

  getActiveHold(modelId?: string): Observable<{
    success: boolean;
    active_hold: any | null;
    expired_hold: any | null;
  }> {
    const url = modelId
      ? `${this.apiUrl}/holds/active?model_id=${encodeURIComponent(modelId)}`
      : `${this.apiUrl}/holds/active`;
    return this.http.get<any>(url, { headers: this.getAuthHeaders() });
  }

  logFunnelEvent(payload: {
    event_type: 'step_viewed' | 'quote_failed' | 'hold_created' | 'payment_dismissed' | 'paid';
    model_id?: string | null;
    branch_id?: string | null;
    booking_id?: string | null;
    step?: number | null;
    metadata?: Record<string, any>;
  }): Observable<{ success: boolean }> {
    const token = this.authService.token();
    const options = token ? { headers: this.getAuthHeaders() } : {};
    return this.http.post<{ success: boolean }>(`${this.apiUrl}/funnel-events`, payload, options);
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
      billable_days?: number;
      actual_hours?: number | null;
      grace_minutes?: number;
      billing_reason?: string;
      daily_rate: number;
      base_rental_total: number;
      addons_total: number;
      protection_total: number;
      delivery_fee?: number;
      protection_plan?: any;
      addons?: any[];
      line_items?: Array<{ key: string; label: string; amount: number; refundable?: boolean; taxable?: boolean }>;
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
