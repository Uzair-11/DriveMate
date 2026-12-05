import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { PackageService } from '../../services/package.service';
import { AuthService } from '../../services/auth.service';

import { FormsModule } from '@angular/forms';

export interface BookingAddOnItem {
  id: string;
  add_on_id: string;
  gear_name: string;
  name_snapshot?: string;
  gear_description?: string;
  category?: string;
  quantity: number;
  unit_price: number;
  unit_price_snapshot?: number;
  pricing_type?: 'per_day' | 'flat';
  days?: number;
  line_total?: number;
}

export interface BookingProtectionSnapshot {
  plan_id: string;
  name_snapshot: string;
  price_per_day_snapshot: number;
  days: number;
  line_total: number;
  is_legacy?: boolean;
}

export interface PackageBookingDetail {
  id: string;
  booking_reference_code: string;
  package_id: any;
  package?: any;
  slot_id?: any;
  slot?: any;
  origin_branch_id?: any;
  origin_branch?: any;
  assigned_vehicle_id?: string;
  assigned_vehicle?: any;
  number_of_travelers: number;
  total_package_amount: number;
  security_deposit_amount: number;
  payment_status: 'paid' | 'pending' | 'refunded' | 'partially_refunded';
  booking_status: 'confirmed' | 'completed' | 'cancelled' | 'pending' | 'in_progress';
  special_requests?: string;
  protection_plan?: BookingProtectionSnapshot;
  add_ons?: BookingAddOnItem[];
  created_at: string;
  is_vehicle_rental?: boolean;
  booking_type?: string;
  vehicle_name?: string;
  rental_days?: number;
  base_daily_rate?: number;
  base_rental_amount?: number;
}

@Component({
  selector: 'app-my-bookings',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './my-bookings.component.html',
  styleUrl: './my-bookings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MyBookingsComponent implements OnInit {
  private packageService = inject(PackageService);
  private router = inject(Router);
  authService = inject(AuthService);

  bookings = signal<PackageBookingDetail[]>([]);
  isLoading = signal<boolean>(true);
  errorMessage = signal<string | null>(null);
  selectedStatusTab = signal<string>('all');
  searchQuery = signal<string>('');
  selectedReceipt = signal<PackageBookingDetail | null>(null);

  // Cancellation State
  cancellingBooking = signal<PackageBookingDetail | null>(null);
  cancellationReason = signal<string>('Change of plans');
  customReasonText = signal<string>('');
  isCancelling = signal<boolean>(false);
  cancelError = signal<string | null>(null);
  cancelSuccessMessage = signal<string | null>(null);

  // Status Counts
  statusCounts = computed(() => {
    const all = this.bookings();
    return {
      all: all.length,
      confirmed: all.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'pending').length,
      completed: all.filter(b => b.booking_status === 'completed').length,
      cancelled: all.filter(b => b.booking_status === 'cancelled').length
    };
  });

  // Filtered List
  filteredBookings = computed(() => {
    let list = this.bookings();
    const tab = this.selectedStatusTab();
    if (tab === 'confirmed') {
      list = list.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'pending');
    } else if (tab === 'completed') {
      list = list.filter(b => b.booking_status === 'completed');
    } else if (tab === 'cancelled') {
      list = list.filter(b => b.booking_status === 'cancelled');
    }

    const q = this.searchQuery().toLowerCase().trim();
    if (q) {
      list = list.filter(b =>
        (b.booking_reference_code && b.booking_reference_code.toLowerCase().includes(q)) ||
        (b.package?.title && b.package.title.toLowerCase().includes(q)) ||
        (b.vehicle_name && b.vehicle_name.toLowerCase().includes(q)) ||
        (b.assigned_vehicle?.brand_name && b.assigned_vehicle.brand_name.toLowerCase().includes(q)) ||
        (b.assigned_vehicle?.model_name && b.assigned_vehicle.model_name.toLowerCase().includes(q)) ||
        (b.assigned_vehicle?.registration_plate && b.assigned_vehicle.registration_plate.toLowerCase().includes(q)) ||
        (b.origin_branch?.city && b.origin_branch.city.toLowerCase().includes(q)) ||
        (b.origin_branch?.branch_name && b.origin_branch.branch_name.toLowerCase().includes(q))
      );
    }

    return list;
  });

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    this.loadMyBookings();
  }

  loadMyBookings(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.packageService.getMyPackageBookings().subscribe({
      next: (data: any[]) => {
        this.bookings.set(data as PackageBookingDetail[]);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.errorMessage.set(err.error?.message || 'Failed to retrieve your bookings. Please check your network or try again.');
        this.isLoading.set(false);
      }
    });
  }

  filterTab(status: string): void {
    this.selectedStatusTab.set(status);
  }

  openReceipt(booking: PackageBookingDetail): void {
    this.selectedReceipt.set(booking);
  }

  closeReceipt(): void {
    this.selectedReceipt.set(null);
  }

  printReceipt(): void {
    window.print();
  }

  isVehicleBooking(b: PackageBookingDetail | null): boolean {
    if (!b) return false;
    return Boolean(b.is_vehicle_rental || b.booking_reference_code?.startsWith('DM-RENT'));
  }

  getRentalDays(b: PackageBookingDetail | null): number {
    if (!b) return 1;
    if (b.rental_days) return b.rental_days;
    if (b.slot?.start_date && b.slot?.end_date) {
      const s = new Date(b.slot.start_date).getTime();
      const e = new Date(b.slot.end_date).getTime();
      return Math.max(1, Math.ceil((e - s) / (1000 * 60 * 60 * 24)));
    }
    return 1;
  }

  getBaseRentalRate(b: PackageBookingDetail | null): number {
    if (!b) return 0;
    if (b.base_daily_rate) return b.base_daily_rate;
    const days = this.getRentalDays(b);
    const addons = this.getAddonsTotal(b);
    const protection = this.getProtectionTotal(b);
    const taxable = this.getTaxableSubtotal(b);
    return Math.max(0, Math.round((taxable - addons - protection) / days));
  }

  getBaseRentalTotal(b: PackageBookingDetail | null): number {
    if (!b) return 0;
    return this.getBaseRentalRate(b) * this.getRentalDays(b);
  }

  getProtectionTotal(b: PackageBookingDetail | null): number {
    if (!b || !b.protection_plan) return 0;
    if (b.protection_plan.line_total != null) return Number(b.protection_plan.line_total) || 0;
    const days = b.protection_plan.days || this.getRentalDays(b);
    return (Number(b.protection_plan.price_per_day_snapshot) || 0) * days;
  }

  getAddonLineTotal(b: PackageBookingDetail | null, g: BookingAddOnItem): number {
    if (g.line_total != null) return Number(g.line_total) || 0;
    const rate = Number(g.unit_price_snapshot ?? g.unit_price) || 0;
    const qty = Number(g.quantity) || 1;
    if (g.pricing_type === 'flat') return rate * qty;
    const days = g.days || this.getRentalDays(b);
    return rate * qty * days;
  }

  getAddonsTotal(b: PackageBookingDetail | null): number {
    if (!b || !b.add_ons) return 0;
    return b.add_ons.reduce((sum, item) => sum + this.getAddonLineTotal(b, item), 0);
  }

  getTaxableSubtotal(b: PackageBookingDetail | null): number {
    if (!b) return 0;
    const dep = b.security_deposit_amount || 0;
    return Math.round((b.total_package_amount - dep) / 1.18);
  }

  getGstTotal(b: PackageBookingDetail | null): number {
    if (!b) return 0;
    return Math.round(this.getTaxableSubtotal(b) * 0.18);
  }

  // Cancellation Eligibility & Actions
  isEligibleForCancellation(b: PackageBookingDetail | null): boolean {
    if (!b) return false;
    // Completed, in-progress, or already cancelled are not eligible
    if (b.booking_status !== 'confirmed' && b.booking_status !== 'pending') {
      return false;
    }
    // If pickup date has already passed, not eligible
    if (b.slot?.start_date) {
      const pickupTime = new Date(b.slot.start_date).getTime();
      if (pickupTime <= Date.now()) {
        return false;
      }
    }
    return true;
  }

  getHoursUntilPickup(b: PackageBookingDetail | null): number {
    if (!b || !b.slot?.start_date) return 999;
    const pickupTime = new Date(b.slot.start_date).getTime();
    return Math.max(0, (pickupTime - Date.now()) / (1000 * 60 * 60));
  }

  openCancelModal(b: PackageBookingDetail): void {
    this.cancellingBooking.set(b);
    this.cancellationReason.set('Change of plans');
    this.customReasonText.set('');
    this.cancelError.set(null);
    this.cancelSuccessMessage.set(null);
  }

  closeCancelModal(): void {
    if (this.isCancelling()) return;
    this.cancellingBooking.set(null);
    this.cancelError.set(null);
  }

  confirmCancellation(): void {
    const booking = this.cancellingBooking();
    if (!booking) return;

    this.isCancelling.set(true);
    this.cancelError.set(null);

    const reason = this.cancellationReason() === 'Other'
      ? (this.customReasonText().trim() || 'Other reason')
      : this.cancellationReason();

    this.packageService.cancelBooking(booking.id, reason).subscribe({
      next: (res) => {
        this.isCancelling.set(false);
        this.cancelSuccessMessage.set(res.message || 'Booking cancelled successfully.');

        // Update local state reactively: booking_status becomes cancelled, payment_status is preserved
        this.bookings.update(prev =>
          prev.map(item => {
            if (item.id === booking.id) {
              return {
                ...item,
                booking_status: 'cancelled'
              };
            }
            return item;
          })
        );

        // Auto close modal after brief delay to show confirmation
        setTimeout(() => {
          this.cancellingBooking.set(null);
          this.cancelSuccessMessage.set(null);
        }, 2200);
      },
      error: (err) => {
        this.isCancelling.set(false);
        this.cancelError.set(err.error?.message || 'Failed to cancel booking. Please try again or reach out to customer concierge.');
      }
    });
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || item?.booking_reference_code || item?.add_on_id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
