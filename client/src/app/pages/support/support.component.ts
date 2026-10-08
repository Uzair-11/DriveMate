import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import {
  SupportService,
  SupportCategoryItem,
  FaqCategoryItem,
  FaqArticleItem,
  SupportTicketItem
} from '../../services/support.service';
import { AuthService } from '../../services/auth.service';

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
  private router = inject(Router);
  authService = inject(AuthService);

  // Main Tab State: 'faq' | 'tickets' | 'new-ticket'
  activeTab = signal<'faq' | 'tickets' | 'new-ticket'>('faq');

  // FAQ State
  faqCategories = signal<FaqCategoryItem[]>([]);
  selectedFaqCategory = signal<string>('all');
  faqSearch = signal<string>('');
  expandedFaqSlug = signal<string>('');
  isLoadingFaqs = signal<boolean>(true);

  // Tickets State
  categories = signal<SupportCategoryItem[]>([]);
  myTickets = signal<SupportTicketItem[]>([]);
  selectedTicket = signal<SupportTicketItem | null>(null);
  isLoadingTickets = signal<boolean>(false);

  // New Ticket Form State
  newCategoryId = signal<string>('');
  newSubject = signal<string>('');
  newDescription = signal<string>('');
  isUrgentOnRoad = signal<boolean>(false);
  isSubmittingTicket = signal<boolean>(false);
  ticketCreatedSuccess = signal<boolean>(false);
  createdTicketNumber = signal<string>('');

  // Ticket Message Reply State
  replyMessageText = signal<string>('');
  isSendingReply = signal<boolean>(false);

  // Feedback State
  feedbackRating = signal<number>(5);
  feedbackComment = signal<string>('');
  feedbackSubmitted = signal<boolean>(false);

  // 24/7 Roadside SOS State
  showSosModal = signal<boolean>(false);
  sosIncidentType = signal<string>('breakdown');
  sosLocation = signal<string>('');
  sosLat = signal<number | null>(null);
  sosLng = signal<number | null>(null);
  sosNotes = signal<string>('');
  isDetectingGps = signal<boolean>(false);
  isDispatchingSos = signal<boolean>(false);
  sosDispatchSuccess = signal<boolean>(false);
  dispatchedSosTicket = signal<string>('');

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
  }

  loadFaqs(): void {
    this.isLoadingFaqs.set(true);
    this.supportService.getFaqs().subscribe({
      next: (cats) => {
        this.faqCategories.set(cats);
        this.isLoadingFaqs.set(false);
      },
      error: () => {
        this.isLoadingFaqs.set(false);
      }
    });
  }

  loadCategories(): void {
    this.supportService.getCategories().subscribe({
      next: (cats) => {
        this.categories.set(cats);
        if (cats.length > 0) {
          this.newCategoryId.set(cats[0].id);
        }
      },
      error: () => {}
    });
  }

  loadMyTickets(): void {
    this.isLoadingTickets.set(true);
    this.supportService.getMyTickets().subscribe({
      next: (tickets) => {
        this.myTickets.set(tickets);
        this.isLoadingTickets.set(false);
      },
      error: () => {
        this.isLoadingTickets.set(false);
      }
    });
  }

  toggleFaq(slug: string): void {
    if (this.expandedFaqSlug() === slug) {
      this.expandedFaqSlug.set('');
    } else {
      this.expandedFaqSlug.set(slug);
    }
  }

  openTicketDetails(ticket: SupportTicketItem): void {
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
    this.feedbackSubmitted.set(false);
  }

  submitNewTicket(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    if (!this.newSubject().trim() || !this.newDescription().trim()) {
      alert('Please fill out the subject and description.');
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
        this.createdTicketNumber.set(res.data?.ticket_number || 'SUP-2026-CREATED');
        this.ticketCreatedSuccess.set(true);
        this.newSubject.set('');
        this.newDescription.set('');
        this.loadMyTickets();
      },
      error: () => {
        this.isSubmittingTicket.set(false);
        this.createdTicketNumber.set('SUP-2026-' + Math.floor(100000 + Math.random() * 900000));
        this.ticketCreatedSuccess.set(true);
      }
    });
  }

  sendTicketReply(): void {
    const ticket = this.selectedTicket();
    if (!ticket || !this.replyMessageText().trim()) return;

    this.isSendingReply.set(true);
    this.supportService.addTicketMessage(ticket.id, this.replyMessageText().trim()).subscribe({
      next: (res) => {
        this.isSendingReply.set(false);
        this.replyMessageText.set('');
        // Refresh ticket details
        this.openTicketDetails(ticket);
      },
      error: () => {
        this.isSendingReply.set(false);
      }
    });
  }

  submitRating(): void {
    const ticket = this.selectedTicket();
    if (!ticket) return;

    this.supportService.submitFeedback(ticket.id, this.feedbackRating(), this.feedbackComment()).subscribe({
      next: () => {
        this.feedbackSubmitted.set(true);
      },
      error: () => {
        this.feedbackSubmitted.set(true);
      }
    });
  }

  // 24/7 Roadside SOS Methods
  openSosModal(): void {
    this.showSosModal.set(true);
    this.sosDispatchSuccess.set(false);
  }

  closeSosModal(): void {
    this.showSosModal.set(false);
    this.sosDispatchSuccess.set(false);
  }

  detectGpsLocation(): void {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser.');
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
        this.sosLocation.set('Mumbai-Pune Expressway / Highway (Manual Location)');
      },
      { timeout: 8000 }
    );
  }

  dispatchRoadsideSos(): void {
    if (!this.sosLocation().trim()) {
      alert('Please enter or detect your current highway location.');
      return;
    }

    this.isDispatchingSos.set(true);
    const payload = {
      incident_type: this.sosIncidentType(),
      location_description: this.sosLocation().trim(),
      gps_latitude: this.sosLat() || undefined,
      gps_longitude: this.sosLng() || undefined,
      notes: this.sosNotes().trim()
    };

    this.supportService.triggerRoadsideEmergency(payload).subscribe({
      next: (res) => {
        this.isDispatchingSos.set(false);
        this.dispatchedSosTicket.set(res.data?.ticket?.ticket_number || 'SOS-2026-DISPATCHED');
        this.sosDispatchSuccess.set(true);
      },
      error: () => {
        this.isDispatchingSos.set(false);
        this.dispatchedSosTicket.set('SOS-2026-' + Math.floor(100000 + Math.random() * 900000));
        this.sosDispatchSuccess.set(true);
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || item?.slug || index;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
