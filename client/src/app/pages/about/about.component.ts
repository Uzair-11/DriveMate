import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AboutService, AboutPageData } from '../../services/about.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './about.component.html',
  styleUrl: './about.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AboutComponent implements OnInit {
  private aboutService = inject(AboutService);
  authService = inject(AuthService);

  // Data signals
  aboutData = signal<AboutPageData | null>(null);
  isLoading = signal<boolean>(true);

  // Interactive states
  mobileMenuOpen = signal<boolean>(false);
  activeTab = signal<string>('fleet');

  // Indian rental features & philosophy
  adventureFeatures = [
    {
      id: 'fleet',
      title: 'India Self-Drive Fleet',
      subtitle: 'Thar 4x4s, Fortuners, Cretas & Himalayan 450s',
      items: [
        'Mahindra Thar 4x4 & Toyota Fortuner with high-clearance off-road capability',
        'Royal Enfield Himalayan 450 & Classic 350 adventure bikes',
        'Commercial self-drive registration with All India Tourist Permit (AITP)',
        'Active FASTag fitted on all four-wheelers for seamless toll transit'
      ]
    },
    {
      id: 'experience',
      title: 'The DriveMate Rental Experience',
      subtitle: 'Zero Deposit & Zero Paperwork Hassle',
      items: [
        'Instant digital booking via Aadhaar & Driving Licence verification',
        'Zero Security Deposit options to keep your funds untouched',
        'Doorstep car & bike delivery across 15+ major Indian cities',
        '24/7 National Highway breakdown & roadside assistance'
      ]
    },
    {
      id: 'community',
      title: 'Our Promise To Indian Drivers',
      subtitle: 'Honest Pricing in ₹ & Uncompromised Freedom',
      items: [
        '100% upfront per-day rates in ₹ with zero hidden convenience fees',
        'No arbitrary deductions on return with transparent digital inspection',
        'Unlimited kilometer packages for unrestricted long-distance road trips',
        'Curated Indian scenic route recommendations from local riders'
      ]
    }
  ];

  ngOnInit(): void {
    this.aboutService.getAboutData().subscribe({
      next: (data) => {
        this.aboutData.set(data);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(prev => !prev);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  setActiveTab(tabId: string): void {
    this.activeTab.set(tabId);
  }

  logout(): void {
    this.authService.logout();
  }

  trackById(index: number, item: any): any {
    return item?.id || item?.label || index;
  }

  trackByValue(index: number, item: any): any {
    return item;
  }
}
