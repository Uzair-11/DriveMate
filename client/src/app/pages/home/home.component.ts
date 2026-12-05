import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FleetService, Vehicle, HubLocation } from '../../services/fleet.service';
import { PackageService, PackageSummary } from '../../services/package.service';
import { AuthService } from '../../services/auth.service';
import { scrollToElementWhenReady } from '../../utils/scroll-helper';

interface AddonOption {
  id: string;
  name: string;
  pricePerDay: number;
  icon: string;
  selected: boolean;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HomeComponent implements OnInit {
  private fleetService = inject(FleetService);
  private packageService = inject(PackageService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  authService = inject(AuthService);

  // Data signals connected to real MongoDB Database
  fleet = signal<Vehicle[]>([]);
  packages = signal<PackageSummary[]>([]);
  branches = signal<any[]>([]);
  hubs = signal<HubLocation[]>([]);
  isLoading = signal<boolean>(true);
  isPackagesLoading = signal<boolean>(true);
  fleetError = signal<string>('');
  packagesError = signal<string>('');

  // Interactive Filter States
  selectedCategory = signal<string>('all');
  mobileMenuOpen = signal<boolean>(false);

  // Search Engine Form State (Ahmedabad Hub default)
  searchLocation = signal<string>('a2166e77-40cd-4759-84ab-d3db769136ea');
  pickupDate = signal<string>('');
  returnDate = signal<string>('');
  pickupTime = signal<string>('10:00');
  returnTime = signal<string>('18:00');
  searchCategory = signal<string>('all');
  isSearching = signal<boolean>(false);

  // Date Boundaries: Max 30 days in advance, Max 3 months (90 days) rental duration
  minPickupDate = computed(() => new Date().toISOString().split('T')[0]);
  maxPickupDate = computed(() => {
    const max = new Date();
    max.setDate(max.getDate() + 30);
    return max.toISOString().split('T')[0];
  });

  minDropoffDate = computed(() => this.pickupDate() || this.minPickupDate());
  maxDropoffDate = computed(() => {
    const base = this.pickupDate() ? new Date(this.pickupDate()) : new Date();
    base.setDate(base.getDate() + 90);
    return base.toISOString().split('T')[0];
  });

  durationDays = computed(() => {
    if (!this.pickupDate() || !this.returnDate()) return 3;
    const start = new Date(this.pickupDate() + 'T' + (this.pickupTime() || '10:00') + ':00').getTime();
    const end = new Date(this.returnDate() + 'T' + (this.returnTime() || '18:00') + ':00').getTime();
    const diffMs = end - start;
    if (diffMs <= 0) return 1;
    return Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));
  });

  // Trip Cost Calculator State (INR ₹)
  calcDays = signal<number>(3);
  calcVehicleId = signal<string>('');
  calcAddons = signal<AddonOption[]>([
    { id: 'zero-deposit', name: 'Zero Security Deposit Waiver', pricePerDay: 299, icon: '🛡️', selected: true },
    { id: 'unlimited-km', name: 'Unlimited Kilometers Plan', pricePerDay: 499, icon: '⚡', selected: true },
    { id: 'doorstep-delivery', name: 'Doorstep Drop & Pickup Pass', pricePerDay: 199, icon: '📍', selected: false },
    { id: 'carrier-rack', name: 'Rooftop Carrier / Expedition Tent', pricePerDay: 700, icon: '⛺', selected: true }
  ]);

  // Computed Values
  filteredFleet = computed(() => {
    const cat = this.selectedCategory();
    const all = this.fleet();
    if (cat === 'all') return all;
    return all.filter(v => v.category === cat);
  });

  calcSelectedVehicle = computed(() => {
    const list = this.fleet();
    if (list.length === 0) return null;
    const found = list.find(v => v.id === this.calcVehicleId());
    return found || list[0];
  });

  calcBaseRateTotal = computed(() => {
    const v = this.calcSelectedVehicle();
    if (!v) return 0;
    return v.pricePerDay * this.calcDays();
  });

  calcAddonsTotal = computed(() => {
    const days = this.calcDays();
    return this.calcAddons()
      .filter(a => a.selected)
      .reduce((sum, a) => sum + (a.pricePerDay * days), 0);
  });

  calcGrandTotal = computed(() => {
    return this.calcBaseRateTotal() + this.calcAddonsTotal();
  });

  getCurrentTimeString(): string {
    const now = new Date();
    const hh = now.getHours().toString().padStart(2, '0');
    const mm = now.getMinutes().toString().padStart(2, '0');
    return `${hh}:${mm}`;
  }

  isPickupToday(): boolean {
    return this.pickupDate() === this.minPickupDate();
  }

  getNextValidTimeSlot(dateStr: string): string {
    const todayStr = this.minPickupDate();
    if (dateStr !== todayStr) {
      return '10:00';
    }
    const currentTime = this.getCurrentTimeString();
    const timeSlots = [
      '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
      '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
      '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'
    ];
    const nextSlot = timeSlots.find(slot => slot > currentTime);
    return nextSlot || '23:00';
  }

  ngOnInit(): void {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    const threeDaysLater = new Date(today);
    threeDaysLater.setDate(today.getDate() + 3);

    this.pickupDate.set(todayStr);
    this.returnDate.set(threeDaysLater.toISOString().split('T')[0]);
    this.pickupTime.set(this.getNextValidTimeSlot(todayStr));

    this.loadDatabaseData();

    this.route.fragment.subscribe(fragment => {
      if (fragment) {
        scrollToElementWhenReady(fragment);
      }
    });
  }

  onPickupDateChange(): void {
    if (this.isPickupToday()) {
      const current = this.getCurrentTimeString();
      if (this.pickupTime() <= current) {
        this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
      }
    }
    const pDate = new Date(this.pickupDate());
    const rDate = new Date(this.returnDate());
    if (rDate <= pDate) {
      const newReturn = new Date(pDate);
      newReturn.setDate(pDate.getDate() + 3);
      this.returnDate.set(newReturn.toISOString().split('T')[0]);
    }
  }

  loadDatabaseData(): void {
    this.retryFleet();
    this.retryPackages();

    // 3. Fetch Branches from MongoDB
    this.packageService.getBranches().subscribe({
      next: (branchList) => {
        this.branches.set(branchList);
        if (branchList.length > 0) {
          this.searchLocation.set(branchList[0].id);
        }
      },
      error: () => {}
    });

    // 4. Fetch Hubs
    this.fleetService.getHubs().subscribe({
      next: (hubs) => {
        this.hubs.set(hubs);
        if (hubs.length > 0 && !this.searchLocation()) {
          this.searchLocation.set(hubs[0].id);
        }
      },
      error: () => {}
    });
  }

  retryFleet(): void {
    this.isLoading.set(true);
    this.fleetError.set('');
    this.fleetService.getFleet().subscribe({
      next: (vehicles) => {
        this.fleet.set(vehicles);
        if (vehicles.length > 0 && !this.calcVehicleId()) {
          this.calcVehicleId.set(vehicles[0].id);
        }
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.fleetError.set(
          err?.error?.message || 'Unable to load the self-drive fleet right now. Please try again.'
        );
      }
    });
  }

  retryPackages(): void {
    this.isPackagesLoading.set(true);
    this.packagesError.set('');
    this.packageService.getPackages().subscribe({
      next: (pkgs) => {
        this.packages.set(pkgs);
        this.isPackagesLoading.set(false);
      },
      error: (err) => {
        this.isPackagesLoading.set(false);
        this.packagesError.set(
          err?.error?.message || 'Unable to load curated road-trip packages right now. Please try again.'
        );
      }
    });
  }

  setCategory(category: string): void {
    this.selectedCategory.set(category);
  }

  executeSearch(): void {
    this.isSearching.set(true);

    setTimeout(() => {
      this.isSearching.set(false);
      this.router.navigate(['/fleet'], {
        queryParams: {
          hub: this.searchLocation() || 'all',
          pickupDate: this.pickupDate(),
          dropoffDate: this.returnDate(),
          pickupTime: this.pickupTime(),
          dropoffTime: this.returnTime()
        }
      });
    }, 300);
  }

  toggleAddon(id: string): void {
    this.calcAddons.update(addons =>
      addons.map(a => a.id === id ? { ...a, selected: !a.selected } : a)
    );
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  logout(): void {
    this.authService.logout();
  }

  formatINR(val: number): string {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByValue(index: number, item: any): any {
    return item;
  }
}
