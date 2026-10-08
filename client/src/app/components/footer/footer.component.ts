import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { FleetService, VehicleModelItem, HubItem } from '../../services/fleet.service';
import { SupportService } from '../../services/support.service';
import { scrollToElementWhenReady } from '../../utils/scroll-helper';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FooterComponent implements OnInit {
  private fleetService = inject(FleetService);
  private supportService = inject(SupportService);
  private router = inject(Router);

  fleetModels = signal<VehicleModelItem[]>([]);
  hubs = signal<HubItem[]>([]);
  isOwnerRoute = signal<boolean>(false);

  // Newsletter State
  newsletterEmail = signal<string>('');
  isSubmittingNewsletter = signal<boolean>(false);
  newsletterFeedback = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  constructor() {
    // Detect route changes to suppress footer on owner command dashboard
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      const url = event.urlAfterRedirects || event.url || '';
      this.isOwnerRoute.set(url.startsWith('/owner') || url.startsWith('/admin'));
    });
  }

  ngOnInit(): void {
    // Initial route check
    const currentUrl = this.router.url || '';
    this.isOwnerRoute.set(currentUrl.startsWith('/owner') || currentUrl.startsWith('/admin'));
    this.loadFooterData();
  }

  loadFooterData(): void {
    // Load top vehicle models for dynamic fleet column
    this.fleetService.getFleet().subscribe({
      next: (fleet) => {
        if (fleet && fleet.length > 0) {
          this.fleetModels.set(fleet.slice(0, 4));
        }
      },
      error: () => {}
    });

    // Load active hubs for dynamic hub column
    this.fleetService.getHubs().subscribe({
      next: (hubs) => {
        if (hubs && hubs.length > 0) {
          this.hubs.set(hubs.slice(0, 5));
        }
      },
      error: () => {}
    });
  }

  handleNewsletterSubmit(event: Event): void {
    event.preventDefault();
    const email = this.newsletterEmail().trim();

    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      this.newsletterFeedback.set({
        type: 'error',
        message: 'Please enter a valid email address.'
      });
      return;
    }

    this.isSubmittingNewsletter.set(true);
    this.newsletterFeedback.set(null);

    this.supportService.subscribeNewsletter(email).subscribe({
      next: (res) => {
        this.isSubmittingNewsletter.set(false);
        this.newsletterEmail.set('');
        this.newsletterFeedback.set({
          type: 'success',
          message: res.message || 'Subscribed! Special highway guides & discounts are on the way.'
        });
        setTimeout(() => {
          this.newsletterFeedback.set(null);
        }, 5000);
      },
      error: (err) => {
        this.isSubmittingNewsletter.set(false);
        this.newsletterFeedback.set({
          type: 'error',
          message: err.error?.message || 'Could not process subscription. Please check your network and try again.'
        });
      }
    });
  }

  navigateToCalculator(): void {
    if (this.router.url === '/' || this.router.url.startsWith('/#')) {
      scrollToElementWhenReady('trip-calculator');
      return;
    }
    this.router.navigate(['/'], { fragment: 'trip-calculator' }).then(() => {
      scrollToElementWhenReady('trip-calculator');
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
