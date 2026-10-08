import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-sos-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './sos-detail-admin.component.html',
  styleUrl: './sos-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SosDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  dispatchId = signal<string>('');
  dispatch = signal<any | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Update Status Modal State
  isStatusModalOpen = signal<boolean>(false);
  isUpdating = signal<boolean>(false);
  selectedStatus = signal<string>('reported');
  mechanicName = signal<string>('');
  mechanicPhone = signal<string>('');

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No SOS dispatch ID provided.');
      this.isLoading.set(false);
      return;
    }
    this.dispatchId.set(id);
    this.loadDispatchData(id);
  }

  loadDispatchData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getDispatchById(id).subscribe({
      next: (data) => {
        this.dispatch.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[SosDetailAdmin] Failed to load dispatch:', err);
        this.errorMessage.set(err.error?.message || 'Emergency dispatch record could not be found.');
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

  openStatusModal(): void {
    const d = this.dispatch();
    if (!d) return;
    this.selectedStatus.set(d.status || d.dispatch_status || 'reported');
    this.mechanicName.set(d.mechanic_name || '');
    this.mechanicPhone.set(d.mechanic_phone || '');
    this.isStatusModalOpen.set(true);
  }

  confirmStatusUpdate(): void {
    const d = this.dispatch();
    if (!d) return;

    this.isUpdating.set(true);
    this.ownerService.updateDispatchStatus(
      d.id,
      this.selectedStatus(),
      this.mechanicName(),
      this.mechanicPhone()
    ).subscribe({
      next: () => {
        this.isUpdating.set(false);
        this.isStatusModalOpen.set(false);
        this.showToast('success', `Dispatch status updated to ${this.selectedStatus().toUpperCase()}`);
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.isUpdating.set(false);
        this.showToast('error', err.error?.message || 'Failed to update dispatch status.');
      }
    });
  }

  quickSetStatus(status: string): void {
    const d = this.dispatch();
    if (!d) return;

    this.ownerService.updateDispatchStatus(d.id, status).subscribe({
      next: () => {
        this.showToast('success', `Dispatch status updated to ${status.toUpperCase()}`);
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update status.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
