import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of, firstValueFrom } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface UserEmergencyContact {
  id: string;
  user_id?: string;
  contact_name: string;
  relationship: string;
  phone_number: string;
  created_at?: string;
}

export interface UserDocument {
  id: string;
  user_id?: string;
  document_type: 'national_id' | 'passport' | 'address_proof' | 'other';
  document_number: string;
  front_image_url?: string;
  back_image_url?: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  is_digilocker_verified?: boolean;
  digilocker_uri?: string;
  issuer_name?: string;
  rejection_reason?: string;
  created_at?: string;
}

export interface DrivingLicenseInfo {
  id?: string;
  license_number: string;
  license_number_masked?: string;
  issuing_state: string;
  issuing_country: string;
  license_category: string;
  issue_date?: string;
  expiry_date: string;
  front_image_url?: string;
  back_image_url?: string;
  status: 'pending' | 'verified' | 'rejected' | 'expired';
  is_digilocker_verified?: boolean;
  digilocker_uri?: string;
  issuer_name?: string;
  rejection_reason?: string;
}

export interface UserSessionInfo {
  id: string;
  ip_address: string;
  location?: string;
  user_agent: string;
  created_at: string;
  expires_at: string;
}

export interface UserProfile {
  id: string;
  role: 'customer' | 'staff' | 'admin' | 'owner';
  first_name: string;
  last_name: string;
  email: string;
  phone_number?: string;
  date_of_birth?: string;
  street_address?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  is_email_verified?: boolean;
  is_phone_verified?: boolean;
  kyc_status: 'pending' | 'verified' | 'rejected';
  kyc_rejection_reason?: string;
  account_status: 'active' | 'suspended' | 'blocked' | 'deleted';
  assigned_branch_id?: string | null;
  assigned_branch?: {
    id: string;
    branch_name: string;
    branch_code: string;
    city: string;
    state?: string;
  } | null;
  last_login_at?: string;
  created_at?: string;
  driving_license?: DrivingLicenseInfo | null;
}

export interface FullProfileData {
  user: UserProfile;
  driving_license?: DrivingLicenseInfo | null;
  driving_license_masked?: string | null;
  emergency_contacts: UserEmergencyContact[];
  documents: UserDocument[];
}

export interface AuthResponse {
  success: boolean;
  message: string;
  token?: string;
  user?: UserProfile;
  reset_token?: string;
  verification_otp?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/auth`;

  currentUser = signal<UserProfile | null>(null);
  // Short-lived JWT is kept strictly in memory (never in localStorage)
  token = signal<string | null>(null);
  isLoggedIn = computed(() => !!this.currentUser() && !!this.token());
  isOwner = computed(() => this.currentUser()?.role === 'owner');
  isAdmin = computed(() => this.currentUser()?.role === 'admin');
  isStaff = computed(() => this.currentUser()?.role === 'staff');
  isOwnerOrAdmin = computed(() => ['owner', 'admin'].includes(this.currentUser()?.role || ''));
  isStaffOrAbove = computed(() => ['staff', 'admin', 'owner'].includes(this.currentUser()?.role || ''));

  private refreshInFlight$: Observable<string | null> | null = null;

  constructor() {
    this.cleanupLegacyTokenStorage();
  }

  private cleanupLegacyTokenStorage(): void {
    try {
      localStorage.removeItem('drivemate_token');
      localStorage.removeItem('drivemate_refresh_token');
      localStorage.removeItem('drivemate_user');
    } catch (e) {}
  }

  private getAuthHeaders(): HttpHeaders {
    const t = this.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(t ? { Authorization: `Bearer ${t}` } : {})
    });
  }

  setSession(user: UserProfile, token: string): void {
    this.currentUser.set(user);
    this.token.set(token);
  }

  clearLocalSession(): void {
    this.currentUser.set(null);
    this.token.set(null);
    this.cleanupLegacyTokenStorage();
  }

  async initializeSession(): Promise<void> {
    try {
      await firstValueFrom(this.refreshAccessToken());
    } catch (e) {
      this.clearLocalSession();
    }
  }

  refreshAccessToken(): Observable<string | null> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    this.refreshInFlight$ = this.http
      .post<AuthResponse>(`${this.apiUrl}/refresh`, {}, { withCredentials: true })
      .pipe(
        map(res => {
          if (res.success && res.token && res.user) {
            this.setSession(res.user, res.token);
            return res.token;
          }
          this.clearLocalSession();
          return null;
        }),
        catchError(() => {
          this.clearLocalSession();
          return of(null);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay(1)
      );

    return this.refreshInFlight$;
  }

  async detectRealLocation(): Promise<string> {
    try {
      const res = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client');
      if (res.ok) {
        const data = await res.json();
        const city = data.city || data.locality || data.principalSubdivision;
        const state = data.principalSubdivision;
        const country = data.countryName || 'India';
        if (city && state && country) {
          const loc = `${city}, ${state}, ${country}`;
          try { localStorage.setItem('drivemate_detected_location', loc); } catch (e) {}
          return loc;
        }
      }
    } catch (e) {}

    try {
      const res2 = await fetch('https://ipwho.is/');
      if (res2.ok) {
        const d2 = await res2.json();
        if (d2.city && d2.region && d2.country) {
          const loc2 = `${d2.city}, ${d2.region}, ${d2.country}`;
          try { localStorage.setItem('drivemate_detected_location', loc2); } catch (e) {}
          return loc2;
        }
      }
    } catch (e) {}

    try {
      const cached = localStorage.getItem('drivemate_detected_location');
      if (cached) return cached;
    } catch (e) {}

    return 'Ahmedabad, Gujarat, India';
  }

  updateSessionLocation(location: string): Observable<{ success: boolean; message: string }> {
    return this.http.put<{ success: boolean; message: string }>(
      `${this.apiUrl}/sessions/current-location`,
      { location },
      { headers: this.getAuthHeaders(), withCredentials: true }
    );
  }

  register(userData: any): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/register`, userData, { withCredentials: true }).pipe(
      tap(res => {
        if (res.success && res.user && res.token) {
          this.setSession(res.user, res.token);
        }
      })
    );
  }

  login(credentials: { email: string; password: string; location?: string }): Observable<AuthResponse> {
    let loc = credentials.location;
    if (!loc) {
      try { loc = localStorage.getItem('drivemate_detected_location') || undefined; } catch (e) {}
    }
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, { ...credentials, location: loc }, { withCredentials: true }).pipe(
      tap(res => {
        if (res.success && res.user && res.token) {
          this.setSession(res.user, res.token);
        }
      })
    );
  }

  verifyEmail(token?: string, code?: string, email?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/verify-email`, { token, code, email }).pipe(
      tap(res => {
        if (res.success && this.currentUser()) {
          this.currentUser.set({ ...this.currentUser()!, is_email_verified: true });
        }
      })
    );
  }

  resendVerification(email: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/resend-verification`, { email });
  }

  forgotPassword(email: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/forgot-password`, { email });
  }

  verifyResetCode(tokenOrCode: string, email?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/verify-reset-code`, {
      token: tokenOrCode,
      code: tokenOrCode,
      email
    });
  }

  resetPassword(token: string, new_password: string, email?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/reset-password`, { token, new_password, email });
  }

  getProfile(): Observable<FullProfileData> {
    return this.http.get<{ success: boolean; data: FullProfileData }>(`${this.apiUrl}/me`, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    }).pipe(
      map(res => res.data),
      tap(data => {
        if (data && data.user) {
          this.currentUser.set(data.user);
        }
      })
    );
  }

  getMe(): Observable<FullProfileData> {
    return this.getProfile();
  }

  updateProfile(profileData: Partial<UserProfile>): Observable<{ success: boolean; message: string; user: UserProfile }> {
    return this.http.put<{ success: boolean; message: string; user: UserProfile }>(`${this.apiUrl}/profile`, profileData, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    }).pipe(
      tap(res => {
        if (res.success && res.user) {
          this.currentUser.set({ ...this.currentUser(), ...res.user });
        }
      })
    );
  }

  updateLicense(licenseData: any): Observable<{ success: boolean; message: string; license: DrivingLicenseInfo }> {
    return this.http.post<{ success: boolean; message: string; license: DrivingLicenseInfo }>(`${this.apiUrl}/driving-license`, licenseData, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  restartKyc(): Observable<{ success: boolean; message: string; user?: UserProfile; driving_license?: DrivingLicenseInfo }> {
    return this.http.post<{ success: boolean; message: string; user?: UserProfile; driving_license?: DrivingLicenseInfo }>(
      `${this.apiUrl}/restart-kyc`,
      {},
      { headers: this.getAuthHeaders(), withCredentials: true }
    ).pipe(
      tap(res => {
        if (res.user) {
          this.currentUser.set({ ...this.currentUser(), ...res.user, kyc_status: 'pending' as const, kyc_rejection_reason: undefined });
        }
      })
    );
  }

  addEmergencyContact(contact: { contact_name: string; relationship: string; phone_number: string }): Observable<{ success: boolean; message: string; contact: UserEmergencyContact }> {
    return this.http.post<{ success: boolean; message: string; contact: UserEmergencyContact }>(`${this.apiUrl}/emergency-contacts`, contact, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  deleteEmergencyContact(id: string): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(`${this.apiUrl}/emergency-contacts/${id}`, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  addDocument(doc: { document_type: string; document_number: string; front_image_url?: string }): Observable<{ success: boolean; message: string; document: UserDocument }> {
    return this.http.post<{ success: boolean; message: string; document: UserDocument }>(`${this.apiUrl}/documents`, doc, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  changePassword(current_password: string, new_password: string): Observable<{ success: boolean; message: string }> {
    return this.http.put<{ success: boolean; message: string }>(`${this.apiUrl}/change-password`, { current_password, new_password }, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  getSessions(): Observable<UserSessionInfo[]> {
    return this.http.get<{ success: boolean; sessions: UserSessionInfo[] }>(`${this.apiUrl}/sessions`, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    }).pipe(
      map(res => res.sessions)
    );
  }

  revokeSession(id: string): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(`${this.apiUrl}/sessions/${id}`, {
      headers: this.getAuthHeaders(),
      withCredentials: true
    });
  }

  logout(): void {
    this.http.post(`${this.apiUrl}/logout`, {}, { withCredentials: true }).subscribe({
      next: () => {},
      error: () => {}
    });
    this.clearLocalSession();
  }
}
