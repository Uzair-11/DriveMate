import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

export interface SupportCategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  default_priority: string;
}

export interface FaqArticleItem {
  id: string;
  faq_category_id: string;
  question: string;
  answer: string;
  slug: string;
  view_count: number;
}

export interface FaqCategoryItem {
  id: string;
  name: string;
  slug: string;
  display_order: number;
  articles: FaqArticleItem[];
}

export interface SupportTicketMessageItem {
  id: string;
  ticket_id: string;
  sender_user_id: string;
  sender_type: 'customer' | 'agent' | 'admin' | 'system';
  message_body: string;
  is_internal_note: boolean;
  created_at: string;
  attachments?: Array<{ id: string; file_url: string; file_name: string }>;
}

export interface SupportTicketItem {
  id: string;
  ticket_number: string;
  user_id: string;
  booking_id?: string;
  vehicle_id?: string;
  category_id: any;
  subject: string;
  description: string;
  channel: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'waiting_for_customer' | 'waiting_for_internal' | 'resolved' | 'closed' | 'cancelled';
  resolution_summary?: string;
  created_at: string;
  messages?: SupportTicketMessageItem[];
  roadside_dispatch?: any;
  feedback?: any;
}

@Injectable({
  providedIn: 'root'
})
export class SupportService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/support`;

  private getAuthHeaders(): HttpHeaders {
    const token = this.authService.token();
    return new HttpHeaders({
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : ''
    });
  }

  getCategories(): Observable<SupportCategoryItem[]> {
    return this.http.get<{ success: boolean; data: SupportCategoryItem[] }>(`${this.apiUrl}/categories`).pipe(
      map(res => res.data || [])
    );
  }

  getFaqs(): Observable<FaqCategoryItem[]> {
    return this.http.get<{ success: boolean; data: FaqCategoryItem[] }>(`${this.apiUrl}/faqs`).pipe(
      map(res => res.data || [])
    );
  }

  getFaqBySlug(slug: string): Observable<FaqArticleItem> {
    return this.http.get<{ success: boolean; data: FaqArticleItem }>(`${this.apiUrl}/faqs/${slug}`).pipe(
      map(res => res.data)
    );
  }

  createTicket(payload: {
    category_id: string;
    subject: string;
    description: string;
    priority?: string;
    channel?: string;
    booking_id?: string;
    vehicle_id?: string;
  }): Observable<{ success: boolean; message: string; data: SupportTicketItem }> {
    return this.http.post<{ success: boolean; message: string; data: SupportTicketItem }>(
      `${this.apiUrl}/tickets`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  getMyTickets(): Observable<SupportTicketItem[]> {
    return this.http.get<{ success: boolean; data: SupportTicketItem[] }>(
      `${this.apiUrl}/tickets/my-tickets`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.data || [])
    );
  }

  getTicketById(id: string): Observable<SupportTicketItem> {
    return this.http.get<{ success: boolean; data: SupportTicketItem }>(
      `${this.apiUrl}/tickets/${id}`,
      { headers: this.getAuthHeaders() }
    ).pipe(
      map(res => res.data)
    );
  }

  addTicketMessage(ticketId: string, messageBody: string): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(
      `${this.apiUrl}/tickets/${ticketId}/messages`,
      { message_body: messageBody },
      { headers: this.getAuthHeaders() }
    );
  }

  submitFeedback(ticketId: string, ratingScore: number, feedbackComment: string): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(
      `${this.apiUrl}/tickets/${ticketId}/feedback`,
      { rating_score: ratingScore, feedback_comment: feedbackComment },
      { headers: this.getAuthHeaders() }
    );
  }

  triggerRoadsideEmergency(payload: {
    incident_type: string;
    location_description: string;
    gps_latitude?: number;
    gps_longitude?: number;
    notes?: string;
  }): Observable<{ success: boolean; message: string; data: any }> {
    return this.http.post<{ success: boolean; message: string; data: any }>(
      `${this.apiUrl}/roadside-emergency`,
      payload,
      { headers: this.getAuthHeaders() }
    );
  }

  subscribeNewsletter(email: string): Observable<{ success: boolean; message: string; data?: any }> {
    return this.http.post<{ success: boolean; message: string; data?: any }>(
      `${this.apiUrl}/newsletter`,
      { email }
    );
  }
}
