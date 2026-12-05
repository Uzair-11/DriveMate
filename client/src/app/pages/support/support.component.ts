import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import {
  SupportService,
  SupportCategoryItem,
  FaqCategoryItem,
  FaqArticleItem,
  SupportTicketItem
} from '../../services/support.service';
import { AuthService } from '../../services/auth.service';

import { SosService } from '../../services/sos.service';

@Component({
  selector: 'app-support',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './support.component.html',
  styleUrl: './support.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SupportComponent implements OnInit {
  private supportService = inject(SupportService);
  private sosService = inject(SosService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  authService = inject(AuthService);

  // Main Tab State: 'faq' | 'tickets' | 'new-ticket'
  activeTab = signal<'faq' | 'tickets' | 'new-ticket'>('faq');

  // FAQ State
  faqCategories = signal<FaqCategoryItem[]>([]);
  selectedFaqCategory = signal<string>('all');
  faqSearch = signal<string>('');
  expandedFaqSlug = signal<string>('');
  isLoadingFaqs = signal<boolean>(true);
  faqLoadError = signal<string>('');

  // Tickets State
  categories = signal<SupportCategoryItem[]>([]);
  categoriesLoadError = signal<string>('');
  myTickets = signal<SupportTicketItem[]>([]);
  selectedTicket = signal<SupportTicketItem | null>(null);
  isLoadingTickets = signal<boolean>(false);
  ticketsLoadError = signal<string>('');

  // New Ticket Form State
  newCategoryId = signal<string>('');
  newSubject = signal<string>('');
  newDescription = signal<string>('');
  isUrgentOnRoad = signal<boolean>(false);
  isSubmittingTicket = signal<boolean>(false);
  ticketCreatedSuccess = signal<boolean>(false);
  createdTicketNumber = signal<string>('');
  ticketFormError = signal<string>('');

  // Ticket Message Reply State
  replyMessageText = signal<string>('');
  isSendingReply = signal<boolean>(false);
  replyError = signal<string>('');

  // Feedback State
  feedbackRating = signal<number>(5);
  feedbackComment = signal<string>('');
  feedbackSubmitted = signal<boolean>(false);
  isSubmittingRating = signal<boolean>(false);
  ratingError = signal<string>('');

  sosFormError = signal<string>('');

  // 24/7 Roadside SOS State
  showSosModal = signal<boolean>(false);
  sosIncidentType = signal<string>('engine_failure');
  sosLocation = signal<string>('');
  sosLat = signal<number | null>(null);
  sosLng = signal<number | null>(null);
  sosNotes = signal<string>('');
  isDetectingGps = signal<boolean>(false);
  isDispatchingSos = signal<boolean>(false);
  sosDispatchSuccess = signal<boolean>(false);
  dispatchedSosTicket = signal<string>('');
  dispatchedDispatchId = signal<string>('');
  dispatchedZone = signal<string>('standard');
  dispatchedDistance = signal<number>(0);
  activeRental = signal<any | null>(null);

  // Filtered FAQ Articles
  filteredFaqArticles = computed(() => {
    let allArticles: Array<FaqArticleItem & { categoryName: string }> = [];

    this.faqCategories().forEach(cat => {
      if (this.selectedFaqCategory() === 'all' || this.selectedFaqCategory() === cat.id) {
        cat.articles.forEach(art => {
          allArticles.push({ ...art, categoryName: cat.name });
        });
      }
    });

    if (this.faqSearch().trim()) {
      const q = this.faqSearch().toLowerCase().trim();
      allArticles = allArticles.filter(art =>
        art.question.toLowerCase().includes(q) ||
        art.answer.toLowerCase().includes(q)
      );
    }

    return allArticles;
  });

  // Ticket Search & Filter State
  ticketSearch = signal<string>('');
  ticketStatusFilter = signal<string>('all');

  filteredTickets = computed(() => {
    let list = this.myTickets();
    const status = this.ticketStatusFilter();
    if (status !== 'all') {
      list = list.filter(t => t.status === status);
    }

    const q = this.ticketSearch().toLowerCase().trim();
    if (q) {
      list = list.filter(t =>
        (t.ticket_number && t.ticket_number.toLowerCase().includes(q)) ||
        (t.subject && t.subject.toLowerCase().includes(q)) ||
        (t.description && t.description.toLowerCase().includes(q))
      );
    }

    return list;
  });

  ngOnInit(): void {
    this.loadFaqs();
    this.loadCategories();

    if (this.authService.isLoggedIn()) {
      this.loadMyTickets();
    }

    this.route.queryParams.subscribe(params => {
      if (params['sos'] === '1' || params['sos'] === 'true') {
        this.openSosModal();
      }
    });
  }

  loadFaqs(): void {
    this.isLoadingFaqs.set(true);
    this.faqLoadError.set('');
    this.supportService.getFaqs().subscribe({
      next: (cats) => {
        this.faqCategories.set(cats);
        this.isLoadingFaqs.set(false);
      },
      error: (err) => {
        this.isLoadingFaqs.set(false);
        this.faqLoadError.set(err?.error?.message || 'Unable to load FAQ articles right now. Please try again.');
      }
    });
  }

  loadCategories(): void {
    this.categoriesLoadError.set('');
    this.supportService.getCategories().subscribe({
      next: (cats) => {
        this.categories.set(cats);
        if (cats.length > 0 && !this.newCategoryId()) {
          this.newCategoryId.set(cats[0].id);
        }
      },
      error: () => {
        this.categoriesLoadError.set('Unable to load issue categories. Retry or describe your topic clearly below.');
      }
    });
  }

  loadMyTickets(): void {
    this.isLoadingTickets.set(true);
    this.ticketsLoadError.set('');
    this.supportService.getMyTickets().subscribe({
      next: (tickets) => {
        this.myTickets.set(tickets);
        this.isLoadingTickets.set(false);
      },
      error: (err) => {
        this.isLoadingTickets.set(false);
        this.ticketsLoadError.set(err?.error?.message || 'Unable to load your support tickets right now. Please try again.');
      }
    });
  }

  resetFaqFilters(): void {
    this.faqSearch.set('');
    this.selectedFaqCategory.set('all');
  }

  resetTicketFilters(): void {
    this.ticketSearch.set('');
    this.ticketStatusFilter.set('all');
  }

  toggleFaq(slug: string): void {
    if (this.expandedFaqSlug() === slug) {
      this.expandedFaqSlug.set('');
    } else {
      this.expandedFaqSlug.set(slug);
    }
  }

  openTicketDetails(ticket: SupportTicketItem): void {
    this.replyError.set('');
    this.ratingError.set('');
    this.feedbackSubmitted.set(false);
    this.supportService.getTicketById(ticket.id).subscribe({
      next: (fullTicket) => {
        this.selectedTicket.set(fullTicket);
      },
      error: () => {
        this.selectedTicket.set(ticket);
      }
    });
  }

  closeTicketDrawer(): void {
    this.selectedTicket.set(null);
    this.replyMessageText.set('');
    this.replyError.set('');
    this.ratingError.set('');
    this.isSubmittingRating.set(false);
    this.feedbackSubmitted.set(false);
  }

  submitNewTicket(): void {
    this.ticketFormError.set('');
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    if (!this.newSubject().trim() || !this.newDescription().trim()) {
      this.ticketFormError.set('Please enter both a subject and detailed description before submitting.');
      return;
    }

    this.isSubmittingTicket.set(true);
    const payload = {
      category_id: this.newCategoryId(),
      subject: this.newSubject().trim(),
      description: this.newDescription().trim(),
      priority: this.isUrgentOnRoad() ? 'urgent' : 'medium'
    };

    this.supportService.createTicket(payload).subscribe({
      next: (res) => {
        this.isSubmittingTicket.set(false);
        this.ticketFormError.set('');
        this.createdTicketNumber.set(res.data?.ticket_number || 'SUP-2026-CREATED');
        this.ticketCreatedSuccess.set(true);
        this.newSubject.set('');
        this.newDescription.set('');
        this.loadMyTickets();
      },
      error: (err) => {
        this.isSubmittingTicket.set(false);
        this.ticketCreatedSuccess.set(false);
        this.ticketFormError.set(
          err?.error?.message || 'Unable to submit your support ticket right now. Your details are preserved—please try again.'
        );
      }
    });
  }

  sendTicketReply(): void {
    const ticket = this.selectedTicket();
    this.replyError.set('');
    if (!ticket) return;
    if (!this.replyMessageText().trim()) {
      this.replyError.set('Please enter a message before sending your reply.');
      return;
    }

    this.isSendingReply.set(true);
    this.supportService.addTicketMessage(ticket.id, this.replyMessageText().trim()).subscribe({
      next: () => {
        this.isSendingReply.set(false);
        this.replyError.set('');
        this.replyMessageText.set('');
        // Refresh ticket details
        this.openTicketDetails(ticket);
      },
      error: (err) => {
        this.isSendingReply.set(false);
        this.replyError.set(
          err?.error?.message || 'Could not send your reply. Your text is kept—please retry.'
        );
      }
    });
  }

  submitRating(): void {
    const ticket = this.selectedTicket();
    if (!ticket) return;

    this.ratingError.set('');
    this.isSubmittingRating.set(true);
    this.supportService.submitFeedback(ticket.id, this.feedbackRating(), this.feedbackComment()).subscribe({
      next: () => {
        this.isSubmittingRating.set(false);
        this.feedbackSubmitted.set(true);
      },
      error: (err) => {
        this.isSubmittingRating.set(false);
        this.feedbackSubmitted.set(false);
        this.ratingError.set(
          err?.error?.message || 'Unable to save your rating right now. Please try again.'
        );
      }
    });
  }

  // 24/7 Roadside SOS Methods
  openSosModal(): void {
    this.showSosModal.set(true);
    this.sosDispatchSuccess.set(false);
    this.sosFormError.set('');

    if (this.authService.isLoggedIn()) {
      this.sosService.getActiveRental().subscribe({
        next: (res) => {
          if (res.has_active_rental) {
            this.activeRental.set(res);
          }
        },
        error: () => {}
      });
    }

    if (!this.sosLocation()) {
      this.detectGpsLocation();
    }
  }

  closeSosModal(): void {
    this.showSosModal.set(false);
    this.sosDispatchSuccess.set(false);
    this.sosFormError.set('');
  }

  detectGpsLocation(): void {
    if (!navigator.geolocation) {
      this.sosLocation.set('Expressway Milepost / Landmark (Manual Entry)');
      return;
    }

    this.isDetectingGps.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.sosLat.set(pos.coords.latitude);
        this.sosLng.set(pos.coords.longitude);
        this.sosLocation.set(`GPS: ${pos.coords.latitude.toFixed(4)}° N, ${pos.coords.longitude.toFixed(4)}° E (Auto-detected)`);
        this.isDetectingGps.set(false);
      },
      () => {
        this.isDetectingGps.set(false);
        if (!this.sosLocation()) {
          this.sosLocation.set('Mumbai-Pune Expressway (Manual Landmark Entry)');
        }
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  }

  dispatchRoadsideSos(): void {
    this.sosFormError.set('');
    if (!this.sosLocation().trim()) {
      this.sosFormError.set('Please enter or detect your current highway location before dispatching SOS.');
      return;
    }

    this.isDispatchingSos.set(true);
    const ar = this.activeRental();
    const payload = {
      booking_id: ar?.booking?.id || undefined,
      vehicle_id: ar?.vehicle?.id || undefined,
      incident_type: this.sosIncidentType(),
      location_address: this.sosLocation().trim(),
      gps_latitude: this.sosLat() || null,
      gps_longitude: this.sosLng() || null,
      incident_description: this.sosNotes().trim()
    };

    this.sosService.raiseSos(payload).subscribe({
      next: (res) => {
        this.isDispatchingSos.set(false);
        this.sosFormError.set('');
        const ticket = res.ticket_number || res.data?.ticket_number || 'SOS-2026-DISPATCHED';
        const dId = res.dispatch_id || res.data?.id || ticket;
        this.dispatchedSosTicket.set(ticket);
        this.dispatchedDispatchId.set(dId);
        this.dispatchedZone.set(res.coverage_zone || 'standard');
        this.dispatchedDistance.set(res.distance_km || 0);
        this.sosDispatchSuccess.set(true);
      },
      error: (err) => {
        this.isDispatchingSos.set(false);
        this.sosFormError.set(
          err?.error?.message || 'Failed to dispatch Highway SOS. Please retry or call our 24/7 hotline directly: +91 98200 11001.'
        );
      }
    });
  }

  goToTracker(): void {
    const id = this.dispatchedDispatchId() || this.dispatchedSosTicket();
    this.closeSosModal();
    this.router.navigate(['/sos/track', id]);
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || item?.slug || index;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
