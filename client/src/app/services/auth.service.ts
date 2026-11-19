import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of, tap } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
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
  emergency_contacts: UserEmergencyContact[];
  documents: UserDocument[];
}

export interface AuthResponse {
  success: boolean;
  message: string;
  token?: string;
  refresh_token?: string;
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
  token = signal<string | null>(null);
  isLoggedIn = computed(() => !!this.currentUser());
  isOwner = computed(() => this.currentUser()?.role === 'owner');
  isAdmin = computed(() => this.currentUser()?.role === 'admin');
  isStaff = computed(() => this.currentUser()?.role === 'staff');
  isOwnerOrAdmin = computed(() => ['owner', 'admin'].includes(this.currentUser()?.role || ''));
  isStaffOrAbove = computed(() => ['staff', 'admin', 'owner'].includes(this.currentUser()?.role || ''));

  constructor() {
    this.loadFromStorage();
  }

  private getAuthHeaders(): HttpHeaders {
    const t = this.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: t ? `Bearer ${t}` : ''
    });
  }

  private loadFromStorage(): void {
    try {
      const savedUser = localStorage.getItem('drivemate_user');
      const savedToken = localStorage.getItem('drivemate_token');
      if (savedUser && savedToken) {
        this.currentUser.set(JSON.parse(savedUser));
        this.token.set(savedToken);
      }
    } catch (e) {
      console.warn('[AuthService] Could not parse stored user session');
    }
  }

  saveToStorage(user: UserProfile, token: string, refreshToken?: string): void {
    this.currentUser.set(user);
    this.token.set(token);
    try {
      localStorage.setItem('drivemate_user', JSON.stringify(user));
      localStorage.setItem('drivemate_token', token);
      if (refreshToken) {
        localStorage.setItem('drivemate_refresh_token', refreshToken);
      }
    } catch (e) {
      console.warn('[AuthService] Could not save session to localStorage');
    }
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
          try { localStorage.setItem('drivemate_detected_location', loc); } catch(e) {}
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
          try { localStorage.setItem('drivemate_detected_location', loc2); } catch(e) {}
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
      { headers: this.getAuthHeaders() }
    );
  }

  register(userData: any): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/register`, userData).pipe(
      tap(res => {
        if (res.success && res.user && res.token) {
          this.saveToStorage(res.user, res.token, res.refresh_token);
        }
      })
    );
  }

  login(credentials: { email: string; password: string; location?: string }): Observable<AuthResponse> {
    let loc = credentials.location;
    if (!loc) {
      try { loc = localStorage.getItem('drivemate_detected_location') || undefined; } catch(e) {}
    }
    return this.http.post<AuthResponse>(`${this.apiUrl}/login`, { ...credentials, location: loc }).pipe(
      tap(res => {
        if (res.success && res.user && res.token) {
          this.saveToStorage(res.user, res.token, res.refresh_token);
        }
      })
    );
  }

  verifyEmail(token?: string, code?: string, email?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.apiUrl}/verify-email`, { token, code, email }).pipe(
      tap(res => {
        if (res.success && this.currentUser()) {
          const updated = { ...this.currentUser()!, is_email_verified: true, kyc_status: 'verified' as const };
          this.currentUser.set(updated);
          localStorage.setItem('drivemate_user', JSON.stringify(updated));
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
      headers: this.getAuthHeaders()
    }).pipe(
      map(res => res.data),
      tap(data => {
        if (data && data.user) {
          this.currentUser.set(data.user);
          localStorage.setItem('drivemate_user', JSON.stringify(data.user));
        }
      })
    );
  }

  getMe(): Observable<FullProfileData> {
    return this.getProfile();
  }

  updateProfile(profileData: Partial<UserProfile>): Observable<{ success: boolean; message: string; user: UserProfile }> {
    return this.http.put<{ success: boolean; message: string; user: UserProfile }>(`${this.apiUrl}/profile`, profileData, {
      headers: this.getAuthHeaders()
    }).pipe(
      tap(res => {
        if (res.success && res.user) {
          const merged = { ...this.currentUser(), ...res.user };
          this.currentUser.set(merged);
          localStorage.setItem('drivemate_user', JSON.stringify(merged));
        }
      })
    );
  }

  updateLicense(licenseData: any): Observable<{ success: boolean; message: string; license: DrivingLicenseInfo }> {
    return this.http.post<{ success: boolean; message: string; license: DrivingLicenseInfo }>(`${this.apiUrl}/driving-license`, licenseData, {
      headers: this.getAuthHeaders()
    });
  }

  restartKyc(): Observable<{ success: boolean; message: string; user?: UserProfile; driving_license?: DrivingLicenseInfo }> {
    return this.http.post<{ success: boolean; message: string; user?: UserProfile; driving_license?: DrivingLicenseInfo }>(
      `${this.apiUrl}/restart-kyc`,
      {},
      { headers: this.getAuthHeaders() }
    ).pipe(
      tap(res => {
        if (res.user) {
          const merged = { ...this.currentUser(), ...res.user, kyc_status: 'pending' as const, kyc_rejection_reason: undefined };
          this.currentUser.set(merged);
          try {
            localStorage.setItem('drivemate_user', JSON.stringify(merged));
          } catch (e) {}
        }
      })
    );
  }

  addEmergencyContact(contact: { contact_name: string; relationship: string; phone_number: string }): Observable<{ success: boolean; message: string; contact: UserEmergencyContact }> {
    return this.http.post<{ success: boolean; message: string; contact: UserEmergencyContact }>(`${this.apiUrl}/emergency-contacts`, contact, {
      headers: this.getAuthHeaders()
    });
  }

  deleteEmergencyContact(id: string): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(`${this.apiUrl}/emergency-contacts/${id}`, {
      headers: this.getAuthHeaders()
    });
  }

  addDocument(doc: { document_type: string; document_number: string; front_image_url?: string }): Observable<{ success: boolean; message: string; document: UserDocument }> {
    return this.http.post<{ success: boolean; message: string; document: UserDocument }>(`${this.apiUrl}/documents`, doc, {
      headers: this.getAuthHeaders()
    });
  }

  changePassword(current_password: string, new_password: string): Observable<{ success: boolean; message: string }> {
    return this.http.put<{ success: boolean; message: string }>(`${this.apiUrl}/change-password`, { current_password, new_password }, {
      headers: this.getAuthHeaders()
    });
  }

  getSessions(): Observable<UserSessionInfo[]> {
    return this.http.get<{ success: boolean; sessions: UserSessionInfo[] }>(`${this.apiUrl}/sessions`, {
      headers: this.getAuthHeaders()
    }).pipe(
      map(res => res.sessions)
    );
  }

  revokeSession(id: string): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(`${this.apiUrl}/sessions/${id}`, {
      headers: this.getAuthHeaders()
    });
  }

  logout(): void {
    const refreshToken = localStorage.getItem('drivemate_refresh_token');
    if (refreshToken) {
      this.http.post(`${this.apiUrl}/logout`, { refresh_token: refreshToken }).subscribe({
        next: () => {},
        error: () => {}
      });
    }

    this.currentUser.set(null);
    this.token.set(null);
    try {
      localStorage.removeItem('drivemate_user');
      localStorage.removeItem('drivemate_token');
      localStorage.removeItem('drivemate_refresh_token');
    } catch (e) {}
  }
}
