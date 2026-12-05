import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FleetService, VehicleModelItem, VehicleCategoryItem, HubItem } from '../../services/fleet.service';

@Component({
  selector: 'app-fleet',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './fleet.component.html',
  styleUrl: './fleet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FleetComponent implements OnInit {
  private fleetService = inject(FleetService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  fleetList = signal<VehicleModelItem[]>([]);
  categories = signal<VehicleCategoryItem[]>([]);
  hubs = signal<HubItem[]>([]);
  isLoading = signal<boolean>(true);

  // Filter Signals
  selectedCategory = signal<string>('all');
  selectedHub = signal<string>('all');
  pickupDate = signal<string>('');
  dropoffDate = signal<string>('');
  pickupTime = signal<string>('');
  dropoffTime = signal<string>('');
  searchQuery = signal<string>('');
  selectedFuel = signal<string>('all');
  selectedTransmission = signal<string>('all');
  selectedDrivetrain = signal<string>('all');
  maxPrice = signal<number>(25000);
  priceCeiling = computed<number>(() => {
    const maxRate = Math.max(0, ...this.fleetList().map(v => Number(v.pricePerDay || 0)));
    return Math.max(6000, Math.ceil(maxRate / 1000) * 1000);
  });
  loadError = signal<string>('');
  private hasCustomMaxPrice = false;
  sortBy = signal<'popular' | 'price-low' | 'price-high'>('popular');

  // Filtered & Sorted Fleet
  filteredFleet = computed(() => {
    let list = this.fleetList();

    // Category Filter
    if (this.selectedCategory() !== 'all') {
      list = list.filter(v => v.category === this.selectedCategory());
    }

    // Search Query
    if (this.searchQuery().trim()) {
      const q = this.searchQuery().toLowerCase().trim();
      list = list.filter(v =>
        v.name.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        v.categoryLabel.toLowerCase().includes(q) ||
        v.features.some(f => f.toLowerCase().includes(q))
      );
    }

    // Fuel Type
    if (this.selectedFuel() !== 'all') {
      list = list.filter(v => v.specs.fuelType.toLowerCase().includes(this.selectedFuel().toLowerCase()));
    }

    // Transmission
    if (this.selectedTransmission() !== 'all') {
      list = list.filter(v => v.specs.transmission.toLowerCase().includes(this.selectedTransmission().toLowerCase()));
    }

    // Drivetrain
    if (this.selectedDrivetrain() !== 'all') {
      list = list.filter(v => v.specs.drivetrain.toLowerCase().includes(this.selectedDrivetrain().toLowerCase()));
    }

    // Hub Location Filter (strict: vehicle must actually be stationed at the selected hub)
    if (this.selectedHub() !== 'all') {
      const targetHubId = this.selectedHub().toLowerCase().trim();
      const targetHub = this.hubs().find(h => h.id.toLowerCase() === targetHubId || h.city.toLowerCase() === targetHubId);
      list = list.filter(v => {
        const stationed = (v as any).stationedBranches || [];
        if (stationed.length > 0) {
          return stationed.some((b: any) =>
            String(b.id || '').toLowerCase() === targetHubId ||
            (targetHub && String(b.id || '').toLowerCase() === targetHub.id.toLowerCase()) ||
            (targetHub && String(b.city || '').toLowerCase() === targetHub.city.toLowerCase())
          );
        }
        const branches: string[] = (v as any).availableBranches || (v as any).branchIds || [];
        if (branches.length > 0) {
          return branches.some(b =>
            b.toLowerCase() === targetHubId ||
            (targetHub && b.toLowerCase() === targetHub.id.toLowerCase())
          );
        }
        if (targetHub && v.location) {
          return v.location.toLowerCase().includes(targetHub.city.toLowerCase());
        }
        return false;
      });
    }

    // Max Price
    list = list.filter(v => v.pricePerDay <= this.maxPrice());

    // Sorting
    if (this.sortBy() === 'price-low') {
      list = [...list].sort((a, b) => a.pricePerDay - b.pricePerDay);
    } else if (this.sortBy() === 'price-high') {
      list = [...list].sort((a, b) => b.pricePerDay - a.pricePerDay);
    }

    return list;
  });

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const hubParam = params.get('hub');
      const pDate = params.get('pickupDate') || '';
      const dDate = params.get('dropoffDate') || '';
      const pTime = params.get('pickupTime') || '';
      const dTime = params.get('dropoffTime') || '';
      this.selectedHub.set(hubParam || 'all');
      this.pickupDate.set(pDate);
      this.dropoffDate.set(dDate);
      this.pickupTime.set(pTime);
      this.dropoffTime.set(dTime);
    });
    this.loadData();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.loadError.set('');
    this.fleetService.getCategories().subscribe({
      next: (cats) => this.categories.set(cats),
      error: () => {}
    });

    this.fleetService.getHubs().subscribe({
      next: (hubs) => this.hubs.set(hubs),
      error: () => {}
    });

    const hasDateQuery = Boolean(this.pickupDate() && this.dropoffDate());
    const fleetParams = (this.selectedHub() !== 'all' || hasDateQuery)
      ? {
          hubId: this.selectedHub() !== 'all' ? this.selectedHub() : undefined,
          pickupDate: this.pickupDate() || undefined,
          dropoffDate: this.dropoffDate() || undefined,
          pickupTime: this.pickupTime() || undefined,
          dropoffTime: this.dropoffTime() || undefined
        }
      : undefined;

    this.fleetService.getFleet(fleetParams).subscribe({
      next: (fleet) => {
        this.fleetList.set(fleet);
        if (!this.hasCustomMaxPrice) {
          this.maxPrice.set(this.priceCeiling());
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.loadError.set('Unable to load vehicles from the server. Please check that the API is running and try again.');
        this.isLoading.set(false);
      }
    });
  }

  onMaxPriceChange(val: number): void {
    this.hasCustomMaxPrice = true;
    this.maxPrice.set(Number(val));
  }

  setCategory(slug: string): void {
    this.selectedCategory.set(slug);
  }

  onHubChange(hubId: string): void {
    this.selectedHub.set(hubId);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hub: hubId === 'all' ? null : hubId },
      queryParamsHandling: 'merge'
    });
  }

  clearHubFilter(): void {
    this.onHubChange('all');
  }

  getSelectedHubName(): string {
    const hub = this.hubs().find(h => h.id === this.selectedHub() || h.city.toLowerCase() === this.selectedHub().toLowerCase());
    return hub ? `${hub.city} (${hub.name})` : this.selectedHub();
  }

  getBookingQueryParams(): Record<string, string> {
    const qp: Record<string, string> = {};
    if (this.selectedHub() !== 'all') qp['pickupHub'] = this.selectedHub();
    if (this.pickupDate()) qp['pickupDate'] = this.pickupDate();
    if (this.dropoffDate()) qp['dropoffDate'] = this.dropoffDate();
    if (this.pickupTime()) qp['pickupTime'] = this.pickupTime();
    if (this.dropoffTime()) qp['dropoffTime'] = this.dropoffTime();
    return qp;
  }

  getStationedCitiesLabel(vehicle: VehicleModelItem): string {
    const stationed = vehicle.stationedBranches || [];
    if (stationed.length === 0) return 'Stationed in Active Yards';
    return stationed.map(b => b.city).join(', ');
  }

  getAvailabilityLabel(vehicle: VehicleModelItem): string {
    if ((vehicle.availableFleetCount ?? 0) > 0) {
      return `${vehicle.availableFleetCount} Available (${this.getStationedCitiesLabel(vehicle)})`;
    }
    if ((vehicle.totalFleetCount ?? 0) === 0) {
      return this.selectedHub() !== 'all' ? 'Not Stationed at Hub' : 'No Units Stationed';
    }
    if (this.pickupDate() && this.dropoffDate()) {
      return 'Booked for Selected Dates';
    }
    return 'Currently Unavailable';
  }

  resetFilters(): void {
    this.selectedCategory.set('all');
    this.clearHubFilter();
    this.searchQuery.set('');
    this.selectedFuel.set('all');
    this.selectedTransmission.set('all');
    this.selectedDrivetrain.set('all');
    this.hasCustomMaxPrice = false;
    this.maxPrice.set(this.priceCeiling());
    this.sortBy.set('popular');
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
