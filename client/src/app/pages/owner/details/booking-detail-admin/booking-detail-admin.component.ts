import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { OwnerService } from '../../../../services/owner.service';
import { AuthService } from '../../../../services/auth.service';

@Component({
  selector: 'app-booking-detail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './booking-detail-admin.component.html',
  styleUrl: './booking-detail-admin.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BookingDetailAdminComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);

  bookingId = signal<string>('');
  booking = signal<any | null>(null);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Status Modal State
  isStatusModalOpen = signal<boolean>(false);
  isUpdatingStatus = signal<boolean>(false);
  newBookingStatus = signal<string>('');
  newPaymentStatus = signal<string>('');
  operatorNotes = signal<string>('');

  // Dispatch Modal State
  isDispatchModalOpen = signal<boolean>(false);
  isDispatching = signal<boolean>(false);
  dispatchOdo = signal<number>(0);
  dispatchFuel = signal<number>(100);
  dispatchRemarks = signal<string>('');

  // Return Modal State
  isReturnModalOpen = signal<boolean>(false);
  isCheckingIn = signal<boolean>(false);
  returnOdo = signal<number>(0);
  returnFuel = signal<number>(100);
  excessKmTravelled = signal<number>(0);
  excessKmChargeAmount = signal<number>(0);
  lateReturnHours = signal<number>(0);
  lateReturnFeeAmount = signal<number>(0);
  damageDeductionAmount = signal<number>(0);
  damageDeductionNotes = signal<string>('');
  returnRemarks = signal<string>('');

  // Refund / Settlement Modal State
  isRefundModalOpen = signal<boolean>(false);
  isRefunding = signal<boolean>(false);
  refundAmount = signal<number>(0);
  refundNotes = signal<string>('');
  depositSettlementStatus = signal<string>('refunded');

  // Assign Vehicle Modal State
  isAssignVehicleModalOpen = signal<boolean>(false);
  isAssigningVehicle = signal<boolean>(false);
  selectedVehicleId = signal<string | null>(null);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMessage.set('No booking reference provided.');
      this.isLoading.set(false);
      return;
    }
    this.bookingId.set(id);
    this.loadBookingData(id);
  }

  loadBookingData(id: string): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.ownerService.getBookingById(id).subscribe({
      next: (data) => {
        this.booking.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('[BookingDetailAdmin] Failed to load booking:', err);
        this.errorMessage.set(err.error?.message || 'Trip reservation record could not be found.');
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

  // --- Dispatch Flow ---
  openDispatchModal(): void {
    const b = this.booking();
    if (!b) return;
    this.dispatchOdo.set(b.assigned_vehicle?.current_odometer_reading || b.assigned_vehicle?.current_odometer_km || 0);
    this.dispatchFuel.set(b.assigned_vehicle?.fuel_level_percentage || 100);
    this.dispatchRemarks.set('');
    this.isDispatchModalOpen.set(true);
  }

  confirmDispatch(): void {
    const b = this.booking();
    if (!b) return;

    this.isDispatching.set(true);
    this.ownerService.dispatchBooking(b.id, {
      dispatch_odometer: Number(this.dispatchOdo()),
      dispatch_fuel_percentage: Number(this.dispatchFuel()),
      dispatch_remarks: this.dispatchRemarks(),
      dispatch_at: new Date().toISOString()
    }).subscribe({
      next: () => {
        this.isDispatching.set(false);
        this.isDispatchModalOpen.set(false);
        this.showToast('success', `Vehicle successfully dispatched to driver ${b.user?.first_name}!`);
        this.loadBookingData(b.id);
      },
      error: (err) => {
        this.isDispatching.set(false);
        this.showToast('error', err.error?.message || 'Failed to dispatch vehicle.');
      }
    });
  }

  // --- Return / Check-in Flow ---
  openReturnModal(): void {
    const b = this.booking();
    if (!b) return;
    const startOdo = b.dispatch_odometer || (b.assigned_vehicle?.current_odometer_reading || 0);
    this.returnOdo.set(startOdo + 350);
    this.returnFuel.set(b.dispatch_fuel_percentage || 100);
    this.excessKmTravelled.set(0);
    this.excessKmChargeAmount.set(0);
    this.lateReturnHours.set(0);
    this.lateReturnFeeAmount.set(0);
    this.damageDeductionAmount.set(0);
    this.damageDeductionNotes.set('');
    this.returnRemarks.set('Vehicle checked in in sound mechanical condition.');
    this.isReturnModalOpen.set(true);
  }

  confirmReturn(): void {
    const b = this.booking();
    if (!b) return;

    this.isCheckingIn.set(true);
    this.ownerService.checkInBooking(b.id, {
      return_odometer: Number(this.returnOdo()),
      return_fuel_percentage: Number(this.returnFuel()),
      return_remarks: this.returnRemarks(),
      returned_at: new Date().toISOString(),
      excess_km_travelled: Number(this.excessKmTravelled()),
      excess_km_charge_amount: Number(this.excessKmChargeAmount()),
      late_return_hours: Number(this.lateReturnHours()),
      late_return_fee_amount: Number(this.lateReturnFeeAmount()),
      damage_deduction_amount: Number(this.damageDeductionAmount()),
      damage_deduction_notes: this.damageDeductionNotes()
    }).subscribe({
      next: () => {
        this.isCheckingIn.set(false);
        this.isReturnModalOpen.set(false);
        this.showToast('success', `Vehicle successfully checked in! Ready for settlement.`);
        this.loadBookingData(b.id);
      },
      error: (err) => {
        this.isCheckingIn.set(false);
        this.showToast('error', err.error?.message || 'Failed to check-in vehicle.');
      }
    });
  }

  // --- Refund & Deposit Settlement Flow ---
  openRefundModal(): void {
    const b = this.booking();
    if (!b) return;
    const deposit = b.security_deposit_amount || 5000;
    const deductions = (b.damage_deduction_amount || 0) + (b.excess_km_charge_amount || 0) + (b.late_return_fee_amount || 0);
    const netRefund = Math.max(0, deposit - deductions);
    this.refundAmount.set(netRefund);
    this.refundNotes.set('Security deposit settlement post-trip return inspection.');
    this.depositSettlementStatus.set('refunded');
    this.isRefundModalOpen.set(true);
  }

  confirmRefund(): void {
    const b = this.booking();
    if (!b) return;

    this.isRefunding.set(true);
    this.ownerService.processBookingRefund(b.id, {
      refund_amount: Number(this.refundAmount()),
      refund_notes: this.refundNotes(),
      deposit_settlement_status: this.depositSettlementStatus()
    }).subscribe({
      next: () => {
        this.isRefunding.set(false);
        this.isRefundModalOpen.set(false);
        this.showToast('success', `Deposit settlement of ₹${this.refundAmount()} processed!`);
        this.loadBookingData(b.id);
      },
      error: (err) => {
        this.isRefunding.set(false);
        this.showToast('error', err.error?.message || 'Failed to process refund.');
      }
    });
  }

  // --- Vehicle Assignment Flow ---
  openAssignVehicleModal(): void {
    const b = this.booking();
    if (!b) return;
    this.selectedVehicleId.set(b.assigned_vehicle_id || null);
    this.isAssignVehicleModalOpen.set(true);
  }

  confirmAssignVehicle(): void {
    const b = this.booking();
    if (!b) return;

    this.isAssigningVehicle.set(true);
    this.ownerService.assignVehicleToBooking(b.id, this.selectedVehicleId()).subscribe({
      next: () => {
        this.isAssigningVehicle.set(false);
        this.isAssignVehicleModalOpen.set(false);
        this.showToast('success', 'Physical fleet unit assigned successfully!');
        this.loadBookingData(b.id);
      },
      error: (err) => {
        this.isAssigningVehicle.set(false);
        this.showToast('error', err.error?.message || 'Failed to assign vehicle.');
      }
    });
  }

  // --- General Status Update Flow ---
  openStatusModal(): void {
    const b = this.booking();
    if (!b) return;
    this.newBookingStatus.set(b.booking_status);
    this.newPaymentStatus.set(b.payment_status);
    this.operatorNotes.set(b.operator_notes || '');
    this.isStatusModalOpen.set(true);
  }

  confirmStatusUpdate(): void {
    const b = this.booking();
    if (!b) return;

    this.isUpdatingStatus.set(true);
    this.ownerService.updateBookingStatus(b.id, this.newBookingStatus(), this.newPaymentStatus(), this.operatorNotes()).subscribe({
      next: () => {
        this.isUpdatingStatus.set(false);
        this.isStatusModalOpen.set(false);
        this.showToast('success', 'Booking status updated successfully.');
        this.loadBookingData(b.id);
      },
      error: (err) => {
        this.isUpdatingStatus.set(false);
        this.showToast('error', err.error?.message || 'Failed to update status.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }
}
