import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService, BranchPayload } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-hub-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './hub-detail-admin.component.html',
  styleUrl: './hub-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HubDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  hubId = signal<string>('');
  hub = signal<any | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit Modal State
  isEditModalOpen = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  editFormError = signal<string | null>(null);
  editFormData: BranchPayload = {
    branch_name: '',
    branch_code: '',
    city: '',
    state: '',
    country: 'India',
    street_address: '',
    postal_code: '',
    contact_phone: '',
    contact_email: '',
    is_active: true
  };

  // Delete Modal State
  isDeleteModalOpen = signal<boolean>(false);
  isDeleting = signal<boolean>(false);
  deleteError = signal<string | null>(null);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No hub identifier provided.');
      this.isLoading.set(false);
      return;
    }
    this.hubId.set(id);
    this.loadHubData(id);
  }

  loadHubData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getBranchById(id).subscribe({
      next: (data) => {
        this.hub.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[HubDetailAdmin] Failed to load hub:', err);
        this.errorMessage.set(err.error?.message || 'Transit hub record could not be found.');
        this.isLoading.set(false);
      }
    });
  }

  showToast(type: 'success' | 'error', message: string): void {
    this.actionToast.set({ type, message });
    setTimeout(() => {
      this.actionToast.set(null);
    }, 4500);
  }

  openEditModal(): void {
    const h = this.hub();
    if (!h) return;

    this.editFormData = {
      branch_name: h.branch_name || '',
      branch_code: h.branch_code || '',
      city: h.city || '',
      state: h.state || '',
      country: h.country || 'India',
      street_address: h.street_address || h.address || '',
      postal_code: h.postal_code || '',
      contact_phone: h.contact_phone || '+91 7984622267',
      contact_email: h.contact_email || '',
      latitude: h.latitude || null,
      longitude: h.longitude || null,
      is_active: h.is_active !== undefined ? h.is_active : true
    };

    this.editFormError.set(null);
    this.isEditModalOpen.set(true);
  }

  closeEditModal(): void {
    this.isEditModalOpen.set(false);
    this.editFormError.set(null);
  }

  saveHub(): void {
    const h = this.hub();
    if (!h) return;

    if (!this.editFormData.branch_name || !this.editFormData.city || !this.editFormData.state || !this.editFormData.street_address) {
      this.editFormError.set('Hub name, city, state, and street address are required.');
      return;
    }

    this.isSaving.set(true);
    this.editFormError.set(null);

    this.ownerService.updateBranch(h.id, this.editFormData).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.isEditModalOpen.set(false);
        this.showToast('success', res.message || 'Transit Hub updated successfully.');
        this.loadHubData(h.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.editFormError.set(err.error?.message || 'Failed to update hub.');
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
    const h = this.hub();
    if (!h) return;

    if (h.vehicle_count > 0) {
      this.deleteError.set(`Safety Protection Guard: Cannot delete '${h.branch_name}' while ${h.vehicle_count} vehicle(s) are stationed at this yard. Please reassign them first.`);
      return;
    }

    this.isDeleting.set(true);
    this.deleteError.set(null);

    this.ownerService.deleteBranch(h.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.isDeleteModalOpen.set(false);
        this.router.navigate(['/owner'], { queryParams: { tab: 'branches' } });
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(err.error?.message || 'Safety Protection Guard: Could not delete this transit hub.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
