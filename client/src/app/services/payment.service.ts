import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface RazorpayOrderResponse {
  success: boolean;
  message?: string;
  key_id: string;
  order_id: string;
  amount: number;
  currency: string;
  receipt: string;
}

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  amount: number; // in INR
  description: string;
  order_id?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, any>;
}

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/payments`;

  private getAuthHeaders(): HttpHeaders {
    const token = this.authService.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
  }

  getPublicKey(): Observable<{ success: boolean; key_id: string; mock_payments_enabled?: boolean; mode?: 'test' | 'live' }> {
    return this.http.get<{ success: boolean; key_id: string; mock_payments_enabled?: boolean; mode?: 'test' | 'live' }>(`${this.apiUrl}/key`);
  }

  /**
   * Create Razorpay Order on Backend using booking/package identifiers (authoritative server pricing)
   */
  createOrder(payload: Record<string, any>): Observable<RazorpayOrderResponse> {
    return this.http.post<RazorpayOrderResponse>(
      `${this.apiUrl}/create-order`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  verifyPayment(payload: RazorpaySuccessResponse & { booking_id?: string }): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/verify`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  private loadRazorpayScript(): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof (window as any).Razorpay !== 'undefined') {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async launchRazorpayCheckout(options: RazorpayCheckoutOptions): Promise<RazorpaySuccessResponse> {
    const loaded = await this.loadRazorpayScript();
    if (!loaded) {
      throw new Error('Unable to initialize Razorpay checkout SDK. Please check your internet connection.');
    }

    const keyRes = await firstValueFrom(this.getPublicKey());
    if (!keyRes || !keyRes.key_id) {
      throw new Error('Payment gateway key is not configured on the server.');
    }
    const activeKey = keyRes.key_id;

    return new Promise((resolve, reject) => {
      const currentUser = this.authService.currentUser();
      const prefillName = (options.prefill?.name || (currentUser ? `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim() : '')).trim();
      const prefillEmail = (options.prefill?.email || currentUser?.email || '').trim();
      const rawContact = String(options.prefill?.contact || currentUser?.phone_number || '').replace(/[^\d+]/g, '');
      const digitsOnly = rawContact.replace(/\D/g, '');
      const prefillContact = digitsOnly.length >= 10
        ? (digitsOnly.length === 10 ? `+91${digitsOnly}` : `+${digitsOnly}`)
        : '';

      const prefill: Record<string, string> = {};
      if (prefillName) prefill['name'] = prefillName;
      if (prefillEmail) prefill['email'] = prefillEmail;
      if (prefillContact) prefill['contact'] = prefillContact;

      const isSyntheticOrder = options.order_id?.startsWith('order_test_');
      const orderIdForRzp = isSyntheticOrder ? undefined : (options.order_id || undefined);

      const isLocalhost = typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      let settled = false;
      let lastFailureMsg: string | null = null;

      const rzpOptions: any = {
        key: activeKey,
        amount: Math.round(options.amount * 100),
        currency: 'INR',
        name: 'DriveMate India',
        description: options.description || 'Self-Drive Vehicle Rental & Security Deposit',
        image: isLocalhost ? undefined : 'https://ik.imagekit.io/Shaikh11/drivemate/brand/logo.png',
        order_id: orderIdForRzp,
        remember_customer: false,
        ...(Object.keys(prefill).length > 0 ? { prefill } : {}),
        notes: {
          brand: 'DriveMate India',
          platform: 'Web MEAN Portal',
          ...(options.notes || {})
        },
        theme: {
          color: '#1E3F20',
          backdrop_color: 'rgba(5, 20, 10, 0.85)'
        },
        modal: {
          ondismiss: () => {
            if (!settled) {
              settled = true;
              reject(new Error(lastFailureMsg || 'Payment was canceled by the user.'));
            }
          },
          escape: true,
          backdropclose: false
        },
        handler: (response: RazorpaySuccessResponse) => {
          if (response && response.razorpay_payment_id) {
            if (!settled) {
              settled = true;
              resolve(response);
            }
          } else if (!settled) {
            settled = true;
            reject(new Error('Payment failed or returned invalid response.'));
          }
        }
      };

      try {
        const RazorpayClass = (window as any).Razorpay;
        const rzp = new RazorpayClass(rzpOptions);
        rzp.on('payment.failed', (resp: any) => {
          const desc = resp.error?.description || 'Payment transaction failed.';
          const lower = desc.toLowerCase();
          if (lower.includes('failed to fetch') || lower.includes('network')) {
            lastFailureMsg = 'Unable to connect to Razorpay payment gateway (Failed to fetch). An ad-blocker (e.g. Brave Shield, uBlock Origin) or network firewall may be blocking api.razorpay.com.';
          } else if (lower.includes('invalid token')) {
            lastFailureMsg = 'Razorpay rejected the checkout session or payment token ("Invalid Token"). Close the popup and click Retry Razorpay to start with a fresh order, enable third-party cookies for api.razorpay.com (or try an incognito window), and in Test Mode use NetBanking (e.g. Bank of Baroda → Success) or domestic Visa test card "4100 2800 0000 1007".';
          } else if (lower.includes('exceeds maximum') || lower.includes('maximum amount')) {
            lastFailureMsg = `Razorpay declined ₹${Math.round(options.amount).toLocaleString('en-IN')}: "${desc}" (Razorpay Test/UPI per-transaction limit exceeded — try Card/NetBanking or split/verify KYC options).`;
          } else {
            lastFailureMsg = desc;
          }
          if (!settled) {
            settled = true;
            reject(new Error(lastFailureMsg!));
          }
        });
        rzp.open();
      } catch (err: any) {
        const msg = err?.message || 'Error opening Razorpay payment checkout.';
        if (!settled) {
          settled = true;
          if (msg.toLowerCase().includes('failed to fetch')) {
            reject(new Error('Unable to connect to Razorpay payment gateway (Failed to fetch). An ad-blocker (e.g. Brave Shield, uBlock Origin) or network firewall may be blocking api.razorpay.com.'));
          } else {
            reject(new Error(msg));
          }
        }
      }
    });
  }

  async simulateTestPayment(options: RazorpayCheckoutOptions): Promise<RazorpaySuccessResponse> {
    const ts = Date.now();
    const hex = Math.random().toString(36).substring(2, 10);
    return {
      razorpay_payment_id: `pay_test_${ts}_${hex}`,
      razorpay_order_id: options.order_id || `order_test_${ts}`,
      razorpay_signature: `sig_sandbox_valid_${ts}_${hex}`
    };
  }
}
