import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { OwnerService } from '../../services/owner.service';
import { SosService } from '../../services/sos.service';
import { StaffService } from '../../services/staff.service';

interface StaffBookingItem {
  id: string;
  booking_reference_code: string;
  booking_status: string;
  total_package_amount: number;
  security_deposit_amount?: number;
  payment_status: string;
  user?: {
    first_name?: string;
    last_name?: string;
    phone_number?: string;
    email?: string;
  };
  package?: {
    title?: string;
  };
  slot?: {
    start_date?: string;
    end_date?: string;
  };
  origin_branch?: {
    id?: string;
    branch_name?: string;
    city?: string;
  };
  assigned_vehicle?: {
    id?: string;
    license_plate_number?: string;
    model?: {
      brand_name?: string;
      model_name?: string;
    };
    current_odometer_reading?: number;
    fuel_level_percentage?: number;
  };
  dispatch_odometer?: number;
  dispatch_fuel_percentage?: number;
  dispatch_at?: string;
  dispatch_remarks?: string;
}

@Component({
  selector: 'app-staff-portal',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './staff.component.html',
  styleUrl: './staff.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StaffComponent implements OnInit {
  authService = inject(AuthService);
  private ownerService = inject(OwnerService);
  private sosService = inject(SosService);
  private staffService = inject(StaffService);
  private router = inject(Router);

  // Active view tab: 'dispatches_returns' | 'emergency_sos'
  activeTab = signal<'dispatches_returns' | 'emergency_sos'>('dispatches_returns');

  // Loading & error state
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  // Hub Authorization & Identity State
  assignedHub = signal<any | null>(null);
  hasAssignedHub = signal<boolean>(false);

  // Operational Queues
  allBookings = signal<StaffBookingItem[]>([]);
  sosDispatches = signal<any[]>([]);

  // Filtered booking lists for station handovers
  readyForDispatch = computed(() =>
    this.allBookings().filter(b => b.booking_status === 'confirmed')
  );

  activeTripsToReturn = computed(() =>
    this.allBookings().filter(b => b.booking_status === 'in_progress')
  );

  // Modal State: Rental Dispatch (Pre-trip Handover)
  selectedDispatchBooking = signal<StaffBookingItem | null>(null);
  dispatchOdometer = signal<number>(12450);
  dispatchFuel = signal<number>(100);
  dispatchRemarks = signal<string>('Clean exterior, verified driving license & key handed over.');
  isSubmittingDispatch = signal<boolean>(false);

  // Modal State: Rental Return Check-in (Post-trip Inspection)
  selectedReturnBooking = signal<StaffBookingItem | null>(null);
  returnOdometer = signal<number>(12750);
  returnFuel = signal<number>(95);
  returnRemarks = signal<string>('Normal wear, no visible panel damage, accessories returned.');
  vehicleStatusOnReturn = signal<string>('available');
  isSubmittingReturn = signal<boolean>(false);

  // Modal State: SOS Vehicle Handover On-Scene
  selectedSosHandover = signal<any | null>(null);
  sosReplacementOdo = signal<number>(15200);
  sosBrokenOdo = signal<number>(45800);
  sosBrokenDestination = signal<string>('Authorized Regional Service Yard');
  sosHandoverNotes = signal<string>('Key swap completed with customer on highway shoulder.');
  isSubmittingSosHandover = signal<boolean>(false);

  // Role check computed signals
  isStaffRole = computed(() => this.authService.currentUser()?.role === 'staff');
  rentalOperationsConfigured = computed(() => this.hasAssignedHub() || !this.isStaffRole());

  ngOnInit(): void {
    // Role Guard: Reject unauthenticated or customer users
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login'], { queryParams: { returnUrl: '/staff' } });
      return;
    }

    if (!this.authService.isStaffOrAbove()) {
      this.router.navigate(['/']);
      return;
    }

    this.loadStaffWorkflows();
  }

  loadStaffWorkflows(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    // 1. Fetch authorized transit hub information
    this.staffService.getStaffHub().subscribe({
      next: (hubRes) => {
        if (hubRes.has_assigned_hub) {
          this.hasAssignedHub.set(true);
          this.assignedHub.set(hubRes.hub);

          // If staff has a valid authorized hub, fetch scoped hub bookings
          this.staffService.getStaffBookings().subscribe({
            next: (bookRes) => {
              this.allBookings.set(bookRes.bookings || []);
              this.isLoading.set(false);
            },
            error: (err) => {
              this.errorMessage.set(err.error?.message || 'Failed to load hub operations bookings.');
              this.isLoading.set(false);
            }
          });
        } else {
          this.hasAssignedHub.set(false);
          this.assignedHub.set(null);
          this.allBookings.set([]);
          this.isLoading.set(false);
          // If staff has no assigned hub, switch view to emergency SOS missions
          if (this.isStaffRole()) {
            this.activeTab.set('emergency_sos');
          }
        }
      },
      error: (err) => {
        console.warn('[StaffComponent] getStaffHub error:', err);
        this.hasAssignedHub.set(false);
        this.assignedHub.set(null);
        this.allBookings.set([]);
        this.isLoading.set(false);
        if (this.isStaffRole()) {
          this.activeTab.set('emergency_sos');
        }
      }
    });

    // 2. Fetch assigned emergency SOS cases (strictly verified employee ID)
    this.sosService.getAdminDispatches().subscribe({
      next: (res) => {
        this.sosDispatches.set(res.data || []);
      },
      error: (err) => {
        console.warn('[StaffComponent] Error loading assigned SOS cases:', err);
      }
    });
  }

  // Toast Helper
  showToast(type: 'success' | 'error', message: string): void {
    this.actionToast.set({ type, message });
    setTimeout(() => this.actionToast.set(null), 3500);
  }

  // --- Handover / Dispatch Workflow ---
  openDispatchModal(b: StaffBookingItem): void {
    this.selectedDispatchBooking.set(b);
    const initialOdo = b.assigned_vehicle?.current_odometer_reading || 12000;
    const initialFuel = b.assigned_vehicle?.fuel_level_percentage || 100;
    this.dispatchOdometer.set(initialOdo);
    this.dispatchFuel.set(initialFuel);
    this.dispatchRemarks.set('Clean exterior, verified driving license & keys handed over.');
  }

  closeDispatchModal(): void {
    if (this.isSubmittingDispatch()) return;
    this.selectedDispatchBooking.set(null);
  }

  submitDispatch(): void {
    const booking = this.selectedDispatchBooking();
    if (!booking) return;

    this.isSubmittingDispatch.set(true);
    this.staffService.dispatchBooking(booking.id, {
      dispatch_odometer: this.dispatchOdometer(),
      dispatch_fuel_percentage: this.dispatchFuel(),
      dispatch_remarks: this.dispatchRemarks(),
      operator_notes: 'Station Handover dispatched via Staff Portal'
    }).subscribe({
      next: (res) => {
        this.isSubmittingDispatch.set(false);
        this.closeDispatchModal();
        this.showToast('success', `Vehicle successfully dispatched for booking ${booking.booking_reference_code}! Trip is now Active.`);
        this.loadStaffWorkflows();
      },
      error: (err) => {
        this.isSubmittingDispatch.set(false);
        this.showToast('error', err.error?.message || 'Failed to complete vehicle dispatch.');
      }
    });
  }

  // --- Return / Check-In Workflow ---
  openReturnModal(b: StaffBookingItem): void {
    this.selectedReturnBooking.set(b);
    const startOdo = b.dispatch_odometer || b.assigned_vehicle?.current_odometer_reading || 12000;
    this.returnOdometer.set(startOdo + 250);
    this.returnFuel.set(b.dispatch_fuel_percentage || 100);
    this.returnRemarks.set('Normal wear, zero body damage. Keys & documents received.');
    this.vehicleStatusOnReturn.set('available');
  }

  closeReturnModal(): void {
    if (this.isSubmittingReturn()) return;
    this.selectedReturnBooking.set(null);
  }

  submitReturn(): void {
    const booking = this.selectedReturnBooking();
    if (!booking) return;

    this.isSubmittingReturn.set(true);
    this.staffService.returnBooking(booking.id, {
      return_odometer: this.returnOdometer(),
      return_fuel_percentage: this.returnFuel(),
      return_remarks: this.returnRemarks(),
      vehicle_operational_status: this.vehicleStatusOnReturn(),
      operator_notes: 'Station Check-In verified via Staff Portal'
    }).subscribe({
      next: (res) => {
        this.isSubmittingReturn.set(false);
        this.closeReturnModal();
        this.showToast('success', `Return check-in completed for ${booking.booking_reference_code}. Vehicle released to ${this.vehicleStatusOnReturn()}.`);
        this.loadStaffWorkflows();
      },
      error: (err) => {
        this.isSubmittingReturn.set(false);
        this.showToast('error', err.error?.message || 'Failed to complete vehicle return check-in.');
      }
    });
  }

  // --- SOS Field Patrol Actions ---
  markSosArrived(dispatch: any): void {
    this.sosService.updateProgress(dispatch.id, 'arrived').subscribe({
      next: (res) => {
        this.showToast('success', `On-scene arrival recorded for ticket ${dispatch.ticket_number}! Preparing vehicle exchange.`);
        this.loadStaffWorkflows();
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to mark on-scene arrival.');
      }
    });
  }

  openSosHandoverModal(dispatch: any): void {
    this.selectedSosHandover.set(dispatch);
    this.sosReplacementOdo.set(15000);
    this.sosBrokenOdo.set(45000);
    this.sosBrokenDestination.set('Authorized Regional Service Center');
    this.sosHandoverNotes.set('Vehicle swap executed on highway shoulder. Customer continued journey in replacement SUV.');
  }

  closeSosHandoverModal(): void {
    if (this.isSubmittingSosHandover()) return;
    this.selectedSosHandover.set(null);
  }

  submitSosHandover(): void {
    const dispatch = this.selectedSosHandover();
    if (!dispatch) return;

    this.isSubmittingSosHandover.set(true);
    this.sosService.completeHandover(dispatch.id, {
      replacement_odometer: this.sosReplacementOdo(),
      broken_odometer: this.sosBrokenOdo(),
      broken_vehicle_destination: this.sosBrokenDestination(),
      handover_notes: this.sosHandoverNotes()
    }).subscribe({
      next: (res) => {
        this.isSubmittingSosHandover.set(false);
        this.closeSosHandoverModal();
        this.showToast('success', `Vehicle handover completed for SOS ${dispatch.ticket_number}! Broken vehicle routed to garage.`);
        this.loadStaffWorkflows();
      },
      error: (err) => {
        this.isSubmittingSosHandover.set(false);
        this.showToast('error', err.error?.message || 'Failed to complete SOS handover.');
      }
    });
  }

  trackByIndex(index: number): number {
    return index;
  }
}
