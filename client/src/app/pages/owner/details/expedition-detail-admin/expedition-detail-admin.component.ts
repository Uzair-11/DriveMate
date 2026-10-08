import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService, FleetMeta } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-expedition-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './expedition-detail-admin.component.html',
  styleUrl: './expedition-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExpeditionDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  packageId = signal<string>('');
  pkg = signal<any | null>(null);
  fleetMeta = signal<FleetMeta>({ models: [], branches: [], categories: [] });
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit Modal State
  isEditModalOpen = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  editFormError = signal<string | null>(null);
  activeModalTab = signal<number>(1);
  editFormData: any = {};

  // Delete Modal State
  isDeleteModalOpen = signal<boolean>(false);
  isDeleting = signal<boolean>(false);
  deleteError = signal<string | null>(null);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No expedition identifier provided.');
      this.isLoading.set(false);
      return;
    }
    this.packageId.set(id);
    this.loadPackageData(id);
    this.loadMetadata();
  }

  loadPackageData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getPackageById(id).subscribe({
      next: (data) => {
        this.pkg.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[ExpeditionDetailAdmin] Failed to load expedition:', err);
        this.errorMessage.set(err.error?.message || 'Expedition package record could not be found.');
        this.isLoading.set(false);
      }
    });
  }

  loadMetadata(): void {
    this.ownerService.getFleetMeta().subscribe({
      next: (meta) => this.fleetMeta.set(meta),
      error: () => {}
    });
  }

  showToast(type: 'success' | 'error', message: string): void {
    this.actionToast.set({ type, message });
    setTimeout(() => {
      this.actionToast.set(null);
    }, 4500);
  }

  togglePublicationStatus(): void {
    const p = this.pkg();
    if (!p) return;
    const targetStatus = !p.is_active;

    this.ownerService.updatePackageStatus(p.id, targetStatus).subscribe({
      next: (res) => {
        this.showToast('success', res.message || `Expedition is now ${targetStatus ? 'PUBLISHED' : 'DRAFT'}`);
        this.loadPackageData(p.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update publication status.');
      }
    });
  }

  openEditModal(): void {
    const p = this.pkg();
    if (!p) return;

    this.editFormData = {
      title: p.title || '',
      slug: p.slug || '',
      destination_region: p.destination_region || '',
      difficulty_level: p.difficulty_level || 'moderate',
      duration_days: p.duration_days || 5,
      duration_nights: p.duration_nights || 4,
      base_price_per_person: p.base_price_per_person || 15000,
      min_travelers: p.min_travelers || 1,
      max_travelers: p.max_travelers || 10,
      is_featured: Boolean(p.is_featured),
      is_active: Boolean(p.is_active),
      cover_image_url: p.cover_image_url || '',
      overview: p.overview || '',
      inclusions: Array.isArray(p.inclusions) ? p.inclusions.join('\n') : (p.inclusions || ''),
      exclusions: Array.isArray(p.exclusions) ? p.exclusions.join('\n') : (p.exclusions || ''),
      itineraries: p.itineraries ? JSON.parse(JSON.stringify(p.itineraries)) : [],
      departure_slots: p.departure_slots ? JSON.parse(JSON.stringify(p.departure_slots)) : [],
      eligible_vehicle_model_ids: p.eligible_vehicles ? p.eligible_vehicles.map((ev: any) => ({
        vehicle_model_id: ev.vehicle_model_id || ev.model?.id,
        is_recommended: Boolean(ev.is_recommended)
      })) : [],
      origin_branch_ids: p.origin_branches ? p.origin_branches.map((ob: any) => ({
        branch_id: ob.branch_id || ob.branch?.id,
        custom_base_price: ob.custom_base_price || p.base_price_per_person,
        estimated_distance_km: ob.estimated_distance_km || 0
      })) : []
    };

    this.activeModalTab.set(1);
    this.editFormError.set(null);
    this.isEditModalOpen.set(true);
  }

  closeEditModal(): void {
    this.isEditModalOpen.set(false);
    this.editFormError.set(null);
  }

  savePackage(): void {
    const p = this.pkg();
    if (!p) return;

    if (!this.editFormData.title || !this.editFormData.destination_region) {
      this.editFormError.set('Title and Destination Region are required.');
      return;
    }

    this.isSaving.set(true);
    this.editFormError.set(null);

    const payload = {
      ...this.editFormData,
      inclusions: typeof this.editFormData.inclusions === 'string'
        ? this.editFormData.inclusions.split('\n').map((s: string) => s.trim()).filter(Boolean)
        : this.editFormData.inclusions,
      exclusions: typeof this.editFormData.exclusions === 'string'
        ? this.editFormData.exclusions.split('\n').map((s: string) => s.trim()).filter(Boolean)
        : this.editFormData.exclusions
    };

    this.ownerService.updatePackage(p.id, payload).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.isEditModalOpen.set(false);
        this.showToast('success', res.message || 'Expedition updated successfully!');
        this.loadPackageData(p.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.editFormError.set(err.error?.message || 'Failed to update expedition package.');
      }
    });
  }

  openDeleteModal(): void {
    this.deleteError.set(null);
    this.isDeleteModalOpen.set(true);
  }

  closeDeleteModal(): void {
    this.isDeleteModalOpen.set(false);
    this.deleteError.set(null);
  }

  confirmDelete(): void {
    const p = this.pkg();
    if (!p) return;

    if (p.active_bookings > 0) {
      this.deleteError.set(`Safety Protection Guard: Cannot delete '${p.title}' because there are ${p.active_bookings} active reservation(s) confirmed or on the trail.`);
      return;
    }

    this.isDeleting.set(true);
    this.deleteError.set(null);

    this.ownerService.deletePackage(p.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.isDeleteModalOpen.set(false);
        this.router.navigate(['/owner'], { queryParams: { tab: 'packages' } });
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(err.error?.message || 'Safety Protection Guard: Could not delete this expedition.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
