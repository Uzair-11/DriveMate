import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';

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

declare const Razorpay: any;

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = 'http://localhost:5000/api/payments';
  readonly defaultKeyId = 'rzp_test_TSjwnjBUiXlCiK';

  private getAuthHeaders(): HttpHeaders {
    let token = this.authService.token();
    if (!token) {
      token = localStorage.getItem('drivemate_token');
    }
    return new HttpHeaders({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    });
  }

  /**
   * Fetch Active Razorpay Key ID from backend
   */
  getPublicKey(): Observable<{ success: boolean; key_id: string }> {
    return this.http.get<{ success: boolean; key_id: string }>(`${this.apiUrl}/key`);
  }

  /**
   * Create Razorpay Order on Backend
   */
  createOrder(amount: number, bookingType: 'rental' | 'package', metadata: any = {}): Observable<RazorpayOrderResponse> {
    return this.http.post<RazorpayOrderResponse>(
      `${this.apiUrl}/create-order`,
      { amount, booking_type: bookingType, metadata },
      { headers: this.getAuthHeaders() }
    );
  }

  /**
   * Verify Payment Signature on Backend
   */
  verifyPayment(payload: RazorpaySuccessResponse): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/verify`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  /**
   * Ensure Razorpay checkout.js is loaded in DOM
   */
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

  /**
   * Launch Real Official Razorpay Checkout Modal
   */
  async launchRazorpayCheckout(options: RazorpayCheckoutOptions): Promise<RazorpaySuccessResponse> {
    const loaded = await this.loadRazorpayScript();
    if (!loaded) {
      throw new Error('Unable to initialize Razorpay checkout SDK. Please check your internet connection.');
    }

    // Try fetching key from backend or use default active key
    let activeKey = this.defaultKeyId;
    try {
      const keyRes: any = await new Promise((res, rej) => {
        this.getPublicKey().subscribe({ next: res, error: rej });
      });
      if (keyRes && keyRes.key_id) {
        activeKey = keyRes.key_id;
      }
    } catch (e) {
      // Use fallback default key
    }

    return new Promise((resolve, reject) => {
      const currentUser = this.authService.currentUser();
      const prefillName = options.prefill?.name || (currentUser ? `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim() : '');
      const prefillEmail = options.prefill?.email || currentUser?.email || '';
      const prefillContact = options.prefill?.contact || currentUser?.phone_number || '';

      const rzpOptions: any = {
        key: activeKey,
        amount: Math.round(options.amount * 100), // in paise
        currency: 'INR',
        name: 'DriveMate India',
        description: options.description || 'Self-Drive Vehicle Rental & Security Deposit',
        image: '/logo/logo-icon-transparent.svg',
        order_id: options.order_id || undefined,
        prefill: {
          name: prefillName,
          email: prefillEmail,
          contact: prefillContact
        },
        notes: {
          brand: 'DriveMate India',
          platform: 'Web MEAN Portal',
          ...(options.notes || {})
        },
        theme: {
          color: '#1E3F20', // DriveMate Signature Forest Green
          backdrop_color: 'rgba(5, 20, 10, 0.85)'
        },
        modal: {
          ondismiss: () => {
            reject(new Error('Payment was canceled by the user.'));
          },
          escape: true,
          backdropclose: false
        },
        handler: (response: RazorpaySuccessResponse) => {
          if (response && response.razorpay_payment_id) {
            resolve(response);
          } else {
            reject(new Error('Payment failed or returned invalid response.'));
          }
        }
      };

      try {
        const RazorpayClass = (window as any).Razorpay;
        const rzp = new RazorpayClass(rzpOptions);
        rzp.on('payment.failed', (resp: any) => {
          reject(new Error(resp.error?.description || 'Payment transaction failed.'));
        });
        rzp.open();
      } catch (err: any) {
        reject(new Error(err?.message || 'Error opening Razorpay payment checkout.'));
      }
    });
  }
}
