import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { SosService, SosDispatchData } from '../../../../services/sos.service';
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
  private sosService = inject(SosService);
  authService = inject(AuthService);

  dispatchId = signal<string>('');
  dispatch = signal<SosDispatchData | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Available Replacements
  availableReplacements = signal<any[]>([]);
  isLoadingReplacements = signal<boolean>(false);

  // Modal 1: Buffer Zone Operational Review
  isBufferModalOpen = signal<boolean>(false);
  bufferDecision = signal<'approved' | 'rejected_alternative'>('approved');
  bufferNotes = signal<string>('');
  alternativePolicy = signal<string>('out_of_range_refund');
  isSubmittingBuffer = signal<boolean>(false);

  // Modal 2: Replacement Vehicle & Employee Assignment
  isAssignModalOpen = signal<boolean>(false);
  selectedVehicleId = signal<string>('');
  employeeName = signal<string>('');
  employeePhone = signal<string>('');
  etaMinutes = signal<number>(45);
  isSubmittingAssign = signal<boolean>(false);
  assignError = signal<string | null>(null);

  // Modal 3: Vehicle Handover & Broken Vehicle Recovery
  isHandoverModalOpen = signal<boolean>(false);
  replacementOdo = signal<number | null>(null);
  brokenOdo = signal<number | null>(null);
  brokenDestination = signal<string>('Baner Authorized Service Yard');
  handoverNotes = signal<string>('');
  isSubmittingHandover = signal<boolean>(false);

  // Modal 4: Out-of-Range Refund & Compensation Processing
  isRefundModalOpen = signal<boolean>(false);
  rentalRefundAmount = signal<number>(0);
  compensationAmount = signal<number>(2000);
  refundReason = signal<string>('Outside 60km standard roadside assistance coverage perimeter');
  txnRef = signal<string>('');
  communicationNotes = signal<string>('');
  isSubmittingRefund = signal<boolean>(false);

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
    this.sosService.getSosTrack(id).subscribe({
      next: (res) => {
        this.dispatch.set(res.data);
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

  // --- Buffer Zone Review ---
  openBufferModal(): void {
    const d = this.dispatch();
    if (!d) return;
    this.bufferDecision.set('approved');
    this.bufferNotes.set(d.operational_review?.review_notes || '');
    this.isBufferModalOpen.set(true);
  }

  confirmBufferReview(): void {
    const d = this.dispatch();
    if (!d) return;
    this.isSubmittingBuffer.set(true);

    this.sosService.reviewBufferZone(d.id, {
      decision: this.bufferDecision(),
      review_notes: this.bufferNotes().trim(),
      alternative_policy: this.alternativePolicy()
    }).subscribe({
      next: () => {
        this.isSubmittingBuffer.set(false);
        this.isBufferModalOpen.set(false);
        this.showToast('success', `Buffer review completed: ${this.bufferDecision().toUpperCase()}`);
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.isSubmittingBuffer.set(false);
        this.showToast('error', err.error?.message || 'Failed to submit buffer review.');
      }
    });
  }

  // --- Assign Replacement & Staff ---
  openAssignModal(): void {
    const d = this.dispatch();
    if (!d) return;

    this.isLoadingReplacements.set(true);
    this.isAssignModalOpen.set(true);
    this.employeeName.set(d.replacement_details?.assigned_employee_name || 'Ramesh Kumar (Quick Response Unit)');
    this.employeePhone.set(d.replacement_details?.assigned_employee_phone || '+91 98200 11001');
    this.etaMinutes.set(d.replacement_details?.estimated_arrival_minutes || 45);

    this.sosService.getAvailableReplacements(d.id).subscribe({
      next: (res) => {
        this.availableReplacements.set(res.data);
        if (res.data.length > 0) {
          this.selectedVehicleId.set(res.data[0].id);
        }
        this.isLoadingReplacements.set(false);
      },
      error: () => {
        this.isLoadingReplacements.set(false);
      }
    });
  }

  confirmAssignReplacement(): void {
    const d = this.dispatch();
    if (!d) return;
    this.assignError.set(null);
    if (!this.selectedVehicleId()) {
      this.assignError.set('Please select an available replacement vehicle from the fleet inventory.');
      return;
    }
    if (!this.employeeName().trim()) {
      this.assignError.set('Please provide the employee or patrol driver name.');
      return;
    }

    this.isSubmittingAssign.set(true);
    this.sosService.assignReplacement(d.id, {
      replacement_vehicle_id: this.selectedVehicleId(),
      employee_name: this.employeeName().trim(),
      employee_phone: this.employeePhone().trim(),
      eta_minutes: Number(this.etaMinutes()) || 45
    }).subscribe({
      next: () => {
        this.isSubmittingAssign.set(false);
        this.isAssignModalOpen.set(false);
        this.showToast('success', 'Replacement vehicle & employee successfully dispatched!');
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.isSubmittingAssign.set(false);
        this.showToast('error', err.error?.message || 'Failed to dispatch replacement vehicle.');
      }
    });
  }

  // --- Progress: Staff Arrived ---
  markEmployeeArrived(): void {
    const d = this.dispatch();
    if (!d) return;

    this.sosService.updateProgress(d.id, 'arrived').subscribe({
      next: () => {
        this.showToast('success', 'Patrol marked as Arrived On Scene.');
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update progress.');
      }
    });
  }

  // --- Complete Vehicle Handover ---
  openHandoverModal(): void {
    const d = this.dispatch();
    if (!d) return;
    this.replacementOdo.set(d.replacement_vehicle?.current_odometer_reading || null);
    this.brokenOdo.set(d.broken_vehicle?.current_odometer_reading || null);
    this.brokenDestination.set('Authorized Dealership Service Garage');
    this.handoverNotes.set('Vehicle replacement keys and documents exchanged with customer. Customer active reservation updated.');
    this.isHandoverModalOpen.set(true);
  }

  confirmHandover(): void {
    const d = this.dispatch();
    if (!d) return;

    this.isSubmittingHandover.set(true);
    this.sosService.completeHandover(d.id, {
      replacement_odometer: this.replacementOdo() || undefined,
      broken_odometer: this.brokenOdo() || undefined,
      broken_vehicle_destination: this.brokenDestination().trim(),
      handover_notes: this.handoverNotes().trim()
    }).subscribe({
      next: () => {
        this.isSubmittingHandover.set(false);
        this.isHandoverModalOpen.set(false);
        this.showToast('success', 'Handover confirmed! Active booking updated and case closed.');
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.isSubmittingHandover.set(false);
        this.showToast('error', err.error?.message || 'Failed to complete vehicle handover.');
      }
    });
  }

  // --- Process Out-of-Range Refund ---
  openRefundModal(): void {
    const d = this.dispatch();
    if (!d) return;
    this.rentalRefundAmount.set(d.refund_details?.rental_refund_amount || 4500);
    this.compensationAmount.set(d.refund_details?.compensation_amount || 2000);
    this.txnRef.set(d.refund_details?.transaction_reference || `UTR-DM-${Date.now()}`);
    this.communicationNotes.set('Called customer and explained out-of-range resolution. Agreed on 100% refund of unused days + inconvenience travel allowance.');
    this.isRefundModalOpen.set(true);
  }

  confirmRefund(): void {
    const d = this.dispatch();
    if (!d) return;

    this.isSubmittingRefund.set(true);
    this.sosService.processRefund(d.id, {
      rental_refund_amount: Number(this.rentalRefundAmount()),
      compensation_amount: Number(this.compensationAmount()),
      refund_reason: this.refundReason().trim(),
      transaction_reference: this.txnRef().trim(),
      communication_notes: this.communicationNotes().trim()
    }).subscribe({
      next: () => {
        this.isSubmittingRefund.set(false);
        this.isRefundModalOpen.set(false);
        this.showToast('success', 'Refund and inconvenience compensation processed. Case closed.');
        this.loadDispatchData(d.id);
      },
      error: (err) => {
        this.isSubmittingRefund.set(false);
        this.showToast('error', err.error?.message || 'Failed to process refund.');
      }
    });
  }

  trackByIndex(index: number): number {
    return index;
  }
}
