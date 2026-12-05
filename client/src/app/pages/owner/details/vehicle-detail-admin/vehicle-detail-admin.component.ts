import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService, FleetMeta, UpdateVehiclePayload } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-vehicle-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './vehicle-detail-admin.component.html',
  styleUrl: './vehicle-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class VehicleDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  vehicleId = signal<string>('');
  vehicle = signal<any | null>(null);
  fleetMeta = signal<FleetMeta>({ models: [], branches: [], categories: [] });
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit Modal State
  isEditModalOpen = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  editFormError = signal<string | null>(null);
  originalBranchId = signal<string>('');
  transferReason = signal<string>('');
  editFormData: UpdateVehiclePayload = {};

  // Delete Modal State
  isDeleteModalOpen = signal<boolean>(false);
  isDeleting = signal<boolean>(false);
  deleteError = signal<string | null>(null);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No vehicle ID provided.');
      this.isLoading.set(false);
      return;
    }
    this.vehicleId.set(id);
    this.loadVehicleData(id);
    this.loadMetadata();
  }

  loadVehicleData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getVehicleById(id).subscribe({
      next: (data) => {
        this.vehicle.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[VehicleDetailAdmin] Failed to load vehicle:', err);
        this.errorMessage.set(err.error?.message || 'Vehicle record could not be found.');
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

  changeStatus(newStatus: 'available' | 'rented' | 'maintenance'): void {
    const v = this.vehicle();
    if (!v) return;

    this.ownerService.updateVehicleStatus(v.id, newStatus).subscribe({
      next: () => {
        this.showToast('success', `Vehicle status changed to ${newStatus.toUpperCase()}`);
        this.loadVehicleData(v.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update vehicle status.');
      }
    });
  }

  openEditModal(): void {
    const v = this.vehicle();
    if (!v) return;

    this.originalBranchId.set(v.branch_id || v.branch?.id || '');
    this.transferReason.set('');

    this.editFormData = {
      license_plate_number: v.license_plate_number || v.registration_number,
      vin_number: v.vin_number || v.vin,
      color: v.color || 'White',
      branch_id: v.branch_id || v.branch?.id,
      model_id: v.model_id || v.model?.id,
      current_odometer_reading: v.current_odometer_reading || v.current_odometer_km || 0,
      fuel_level_percentage: v.fuel_level_percentage || 100,
      operational_status: v.operational_status || v.current_status || 'available',
      current_yard_location: v.current_yard_location || '',
      insurance_policy_number: v.insurance_policy_number || '',
      insurance_expiry_date: v.insurance_expiry_date ? v.insurance_expiry_date.substring(0, 10) : '',
      insurance_doc_url: v.insurance_doc_url || '',
      permit_type: v.permit_type || '',
      permit_number: v.permit_number || '',
      permit_expiry_date: v.permit_expiry_date ? v.permit_expiry_date.substring(0, 10) : '',
      permit_doc_url: v.permit_doc_url || '',
      fitness_cert_expiry_date: v.fitness_cert_expiry_date ? v.fitness_cert_expiry_date.substring(0, 10) : '',
      fitness_doc_url: v.fitness_doc_url || '',
      pollution_cert_expiry_date: v.pollution_cert_expiry_date ? v.pollution_cert_expiry_date.substring(0, 10) : '',
      puc_doc_url: v.puc_doc_url || '',
      rc_doc_url: v.rc_doc_url || '',
      gps_device_imei: v.gps_device_imei || '',
      gps_vendor: v.gps_vendor || '',
      fastag_tag_id: v.fastag_tag_id || '',
      fastag_bank: v.fastag_bank || '',
      speed_governor_limit_kmh: v.speed_governor_limit_kmh || 80,
      daily_km_limit: v.daily_km_limit !== undefined ? v.daily_km_limit : 300,
      excess_km_charge: v.excess_km_charge !== undefined ? v.excess_km_charge : 12,
      late_return_fee_hourly: v.late_return_fee_hourly !== undefined ? v.late_return_fee_hourly : 250,
      fuel_policy: v.fuel_policy || 'same_to_same',
      next_service_odometer_km: v.next_service_odometer_km || 0,
      next_service_due_date: v.next_service_due_date ? v.next_service_due_date.substring(0, 10) : '',
      existing_damage_log: v.existing_damage_log || ''
    };

    this.editFormError.set(null);
    this.isEditModalOpen.set(true);
  }

  closeEditModal(): void {
    this.isEditModalOpen.set(false);
    this.editFormError.set(null);
  }

  saveVehicle(): void {
    const v = this.vehicle();
    if (!v) return;

    if (!this.editFormData.license_plate_number) {
      this.editFormError.set('Registration plate number is required.');
      return;
    }
    if (!this.editFormData.branch_id) {
      this.editFormError.set('Assigned Indian Hub / Base Yard is required.');
      return;
    }
    if (
      this.originalBranchId() &&
      this.editFormData.branch_id !== this.originalBranchId() &&
      !this.transferReason().trim()
    ) {
      this.editFormError.set('Please enter a reason for transferring this vehicle to a different Base Hub.');
      return;
    }

    this.isSaving.set(true);
    this.editFormError.set(null);

    const payload: UpdateVehiclePayload = {
      ...this.editFormData,
      ...(this.transferReason().trim() ? { transfer_reason: this.transferReason().trim() } : {})
    };

    this.ownerService.updateVehicle(v.id, payload).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.isEditModalOpen.set(false);
        this.showToast('success', res.message || 'Vehicle details successfully saved.');
        this.loadVehicleData(v.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.editFormError.set(err.error?.message || 'Failed to update vehicle details.');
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
    const v = this.vehicle();
    if (!v) return;

    this.isDeleting.set(true);
    this.deleteError.set(null);

    this.ownerService.deleteVehicle(v.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.isDeleteModalOpen.set(false);
        this.router.navigate(['/owner'], { queryParams: { tab: 'fleet' } });
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.deleteError.set(err.error?.message || 'Safety Protection Guard: Could not delete this vehicle.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
