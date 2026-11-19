import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface DigiLockerInitiateResponse {
  success: boolean;
  txn_id: string;
  otp?: string;
  sms_preview?: string;
  message: string;
  scopes: string[];
  consent_version: string;
}

export interface DigiLockerVerifyResponse {
  success: boolean;
  message: string;
  digilocker_badge: string;
  aadhaar: {
    name: string;
    masked_number: string;
    issuer: string;
    uri: string;
    status: string;
  };
  driving_license: {
    license_number: string;
    category: string;
    issuing_state: string;
    issuer: string;
    uri: string;
    status: string;
  };
}

export interface DigiLockerStatusResponse {
  success: boolean;
  is_digilocker_verified: boolean;
  aadhaar_verified: boolean;
  driving_license_verified: boolean;
  aadhaar_doc?: any;
  driving_license?: any;
}

@Injectable({
  providedIn: 'root'
})
export class DigiLockerService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/digilocker`;

  private getAuthHeaders(): HttpHeaders {
    const t = this.authService.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: t ? `Bearer ${t}` : ''
    });
  }

  initiate(): Observable<DigiLockerInitiateResponse> {
    return this.http.post<DigiLockerInitiateResponse>(
      `${this.apiUrl}/initiate`,
      {},
      { headers: this.getAuthHeaders() }
    );
  }

  verifyAndPull(payload: {
    txn_id: string;
    aadhaar_number: string;
    otp: string;
    fetch_driving_license?: boolean;
  }): Observable<DigiLockerVerifyResponse> {
    return this.http.post<DigiLockerVerifyResponse>(
      `${this.apiUrl}/verify-and-pull`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  getStatus(): Observable<DigiLockerStatusResponse> {
    return this.http.get<DigiLockerStatusResponse>(
      `${this.apiUrl}/status`,
      { headers: this.getAuthHeaders() }
    );
  }
}
