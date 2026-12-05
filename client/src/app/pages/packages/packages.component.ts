import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PackageService, PackageSummary } from '../../services/package.service';

@Component({
  selector: 'app-packages',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './packages.component.html',
  styleUrl: './packages.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PackagesComponent implements OnInit {
  private packageService = inject(PackageService);

  packageList = signal<PackageSummary[]>([]);
  isLoading = signal<boolean>(true);
  loadError = signal<string>('');

  // Filters
  selectedRegion = signal<string>('all');
  selectedDifficulty = signal<string>('all');
  searchQuery = signal<string>('');
  maxPrice = signal<number>(40000);

  // Regions list extracted dynamically
  regions = computed(() => {
    const list = this.packageList();
    const set = new Set<string>();
    list.forEach(p => {
      if (p.destination_region) set.add(p.destination_region);
    });
    return Array.from(set);
  });

  filteredPackages = computed(() => {
    let list = this.packageList();

    // Region Filter
    if (this.selectedRegion() !== 'all') {
      list = list.filter(p => p.destination_region === this.selectedRegion());
    }

    // Difficulty Filter
    if (this.selectedDifficulty() !== 'all') {
      list = list.filter(p => p.difficulty_level === this.selectedDifficulty());
    }

    // Search Query
    if (this.searchQuery().trim()) {
      const q = this.searchQuery().toLowerCase().trim();
      list = list.filter(p =>
        p.title.toLowerCase().includes(q) ||
        p.destination_region.toLowerCase().includes(q) ||
        p.overview.toLowerCase().includes(q) ||
        p.available_origins.some(o => o.toLowerCase().includes(q))
      );
    }

    // Max Price
    list = list.filter(p => p.base_price_per_person <= this.maxPrice());

    return list;
  });

  ngOnInit(): void {
    this.loadPackages();
  }

  loadPackages(): void {
    this.isLoading.set(true);
    this.loadError.set('');
    this.packageService.getPackages().subscribe({
      next: (pkgs) => {
        this.packageList.set(pkgs);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.loadError.set(
          err?.error?.message || 'Unable to load curated road-trip packages right now. Please check your connection and try again.'
        );
      }
    });
  }

  setRegion(region: string): void {
    this.selectedRegion.set(region);
  }

  resetFilters(): void {
    this.selectedRegion.set('all');
    this.selectedDifficulty.set('all');
    this.searchQuery.set('');
    this.maxPrice.set(40000);
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || item?.slug || index;
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByValue(index: number, item: any): any {
    return item;
  }
}
