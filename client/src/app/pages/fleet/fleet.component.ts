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
  searchQuery = signal<string>('');
  selectedFuel = signal<string>('all');
  selectedTransmission = signal<string>('all');
  selectedDrivetrain = signal<string>('all');
  maxPrice = signal<number>(5500);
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

    // Hub Location Filter
    if (this.selectedHub() !== 'all') {
      const targetHubId = this.selectedHub().toLowerCase().trim();
      const targetHub = this.hubs().find(h => h.id.toLowerCase() === targetHubId || h.city.toLowerCase() === targetHubId);
      list = list.filter(v => {
        const branches: string[] = (v as any).availableBranches || (v as any).branchIds || [];
        if (branches.length > 0) {
          if (branches.some(b => b.toLowerCase() === targetHubId)) return true;
        }
        if (targetHub) {
          const city = targetHub.city.toLowerCase();
          const name = targetHub.name.toLowerCase();
          if ((v.location && v.location.toLowerCase().includes(city)) ||
              (v.name && v.name.toLowerCase().includes(city))) {
            return true;
          }
        }
        if (branches.length === 0) return true;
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
    this.loadData();
    this.route.queryParamMap.subscribe(params => {
      const hubParam = params.get('hub');
      this.selectedHub.set(hubParam || 'all');
    });
  }

  loadData(): void {
    this.isLoading.set(true);
    this.fleetService.getCategories().subscribe({
      next: (cats) => this.categories.set(cats),
      error: () => {}
    });

    this.fleetService.getHubs().subscribe({
      next: (hubs) => this.hubs.set(hubs),
      error: () => {}
    });

    this.fleetService.getFleet().subscribe({
      next: (fleet) => {
        this.fleetList.set(fleet);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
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

  resetFilters(): void {
    this.selectedCategory.set('all');
    this.clearHubFilter();
    this.searchQuery.set('');
    this.selectedFuel.set('all');
    this.selectedTransmission.set('all');
    this.selectedDrivetrain.set('all');
    this.maxPrice.set(5500);
    this.sortBy.set('popular');
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
