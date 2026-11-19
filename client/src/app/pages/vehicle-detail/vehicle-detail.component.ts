import { Component, OnInit, OnDestroy, HostListener, inject, signal, computed, effect, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { FleetService, VehicleModelItem, HubItem, FleetAddOnItem } from '../../services/fleet.service';
import { AuthService } from '../../services/auth.service';
import { PaymentService } from '../../services/payment.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-vehicle-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './vehicle-detail.component.html',
  styleUrl: './vehicle-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class VehicleDetailComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private fleetService = inject(FleetService);
  private paymentService = inject(PaymentService);
  authService = inject(AuthService);

  vehicleId = signal<string>('');
  vehicle = signal<VehicleModelItem | null>(null);
  hubs = signal<HubItem[]>([]);
  availableAddons = signal<FleetAddOnItem[]>([]);
  selectedAddonMap = signal<{ [addonId: string]: boolean }>({});
  isLoading = signal<boolean>(true);
  isDraftRestored = signal<boolean>(false);
  private isInitialized = false;

  // Gallery Active Image & Navigation
  activeImageUrl = signal<string>('');
  activeImageIndex = signal<number>(0);

  galleryImages = computed(() => {
    const v = this.vehicle();
    if (!v) return [];
    if (v.images && v.images.length > 0) {
      return v.images.map(img => img.image_url);
    }
    return [v.image || '/images/thar_4x4_india.jpg'];
  });

  // 5-Step Guided Booking Stepper
  currentStep = signal<number>(1); // 1: Hub & Dates, 2: Add-ons & Protection, 3: Driver KYC, 4: Summary & Pay, 5: Confirmed Pass

  // Date Boundaries
  minPickupDate = computed(() => new Date().toISOString().split('T')[0]);
  maxPickupDate = computed(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30); // Max booking within 30 days
    return d.toISOString().split('T')[0];
  });

  minDropoffDate = computed(() => this.pickupDate() || this.minPickupDate());
  maxDropoffDate = computed(() => {
    const base = this.pickupDate() ? new Date(this.pickupDate()) : new Date();
    base.setDate(base.getDate() + 90); // Max return date within 3 months (90 days)
    return base.toISOString().split('T')[0];
  });

  // Executive Time Matrix (08:00 AM to 11:00 PM Operating Hours)
  activeTimePicker = signal<'pickup' | 'dropoff' | null>(null);
  activeTimePeriodTab = signal<'all' | 'morning' | 'afternoon' | 'evening'>('all');

  timeSlotsMorning = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'];
  timeSlotsAfternoon = ['12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  timeSlotsEvening = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'];

  allTimeSlots = [
    ...this.timeSlotsMorning,
    ...this.timeSlotsAfternoon,
    ...this.timeSlotsEvening
  ];

  // Helper to format 24h string into clean 12h label
  formatTime12(timeStr: string): string {
    if (!timeStr) return '10:00 AM';
    const [hStr, mStr] = timeStr.split(':');
    const h = parseInt(hStr, 10) || 10;
    const m = mStr || '00';
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 === 0 ? 12 : h % 12;
    return `${displayH.toString().padStart(2, '0')}:${m} ${period}`;
  }

  pickupTime12 = computed(() => this.formatTime12(this.pickupTime()));
  dropoffTime12 = computed(() => this.formatTime12(this.dropoffTime()));

  // Step 1: Trip Itinerary & Schedule
  pickupHub = signal<string>('a2166e77-40cd-4759-84ab-d3db769136ea');
  pickupHubName = computed(() => {
    const hubId = this.pickupHub();
    const found = this.hubs().find(h => h.id === hubId || (h as any).branch_code === hubId);
    return found ? (found.name || (found as any).branch_name || found.city) : 'Ahmedabad - Billionaire Street';
  });
  dropoffHub = signal<string>('a2166e77-40cd-4759-84ab-d3db769136ea');
  pickupDate = signal<string>('');
  dropoffDate = signal<string>('');
  pickupTime = signal<string>('10:00');
  dropoffTime = signal<string>('18:00');

  getCurrentTimeString(): string {
    const now = new Date();
    const hh = now.getHours().toString().padStart(2, '0');
    const mm = now.getMinutes().toString().padStart(2, '0');
    return `${hh}:${mm}`;
  }

  isPickupToday(): boolean {
    return this.pickupDate() === this.minPickupDate();
  }

  getNextValidTimeSlot(dateStr: string): string {
    const todayStr = this.minPickupDate();
    if (dateStr !== todayStr) {
      return '10:00';
    }
    const currentTime = this.getCurrentTimeString();
    const nextSlot = this.allTimeSlots.find(slot => slot > currentTime);
    return nextSlot || '23:00';
  }

  isTimeSlotDisabled(slot: string, type: 'pickup' | 'dropoff' | null): boolean {
    if (!type || type !== 'pickup') return false;
    if (this.isPickupToday()) {
      return slot <= this.getCurrentTimeString();
    }
    return false;
  }

  // Interactive Time Tray Handlers
  openTimePicker(type: 'pickup' | 'dropoff'): void {
    if (this.activeTimePicker() === type) {
      this.activeTimePicker.set(null);
    } else {
      this.activeTimePicker.set(type);
      // Auto switch to corresponding tab based on current selected time
      const current = type === 'pickup' ? this.pickupTime() : this.dropoffTime();
      const hour = parseInt((current || '10:00').split(':')[0], 10);
      if (hour < 12) this.activeTimePeriodTab.set('morning');
      else if (hour < 17) this.activeTimePeriodTab.set('afternoon');
      else this.activeTimePeriodTab.set('evening');
    }
  }

  selectTimeSlot(timeVal: string): void {
    const active = this.activeTimePicker();
    if (active === 'pickup') {
      if (this.isTimeSlotDisabled(timeVal, 'pickup')) {
        this.bookingError.set(`Pick-up time (${this.formatTime12(timeVal)}) cannot be in the past for today's reservation.`);
        return;
      }
      this.pickupTime.set(timeVal);
      this.activeTimePicker.set(null);
    } else if (active === 'dropoff') {
      this.dropoffTime.set(timeVal);
      this.activeTimePicker.set(null);
    }
    this.bookingError.set(null);
  }

  // Step 2: Protection & Add-ons
  depositOption = signal<'zero' | 'standard'>('standard');
  protectionTier = signal<'basic' | 'zero_dep'>('basic');
  addonHelmet = signal<boolean>(false);
  addonActionCam = signal<boolean>(false);
  addonChildSeat = signal<boolean>(false);
  addonRoofTent = signal<boolean>(false);

  // Step 3: Driver KYC & Verification
  driverFullName = signal<string>('');
  driverPhone = signal<string>('');
  driverEmail = signal<string>('');
  drivingLicenseNumber = signal<string>('');
  drivingLicenseExpiry = signal<string>('');
  drivingLicenseState = signal<string>('Gujarat');
  dlFrontUrl = signal<string>('');
  dlBackUrl = signal<string>('');
  isUploadingFront = signal<boolean>(false);
  isUploadingBack = signal<boolean>(false);
  isProfileKycLoaded = signal<boolean>(false);
  isEditingKyc = signal<boolean>(false);
  kycVerified = signal<boolean>(false);
  isKycApproved = computed(() => {
    return this.kycVerified() || this.authService.currentUser()?.kyc_status === 'verified';
  });
  showCoDriver = signal<boolean>(false);
  coDriverName = signal<string>('');
  coDriverPhone = signal<string>('');
  specialRequests = signal<string>('');

  // Step 4: Payment
  paymentMethod = signal<string>('upi');
  isSubmitting = signal<boolean>(false);
  bookingError = signal<string | null>(null);

  // Step 5: Confirmed Booking Pass
  showSuccessModal = signal<boolean>(false);
  bookingReferenceNumber = signal<string>('');
  confirmedBooking = signal<any | null>(null);

  // Auto-calculated Duration (Days)
  rentalDays = computed(() => {
    if (!this.pickupDate() || !this.dropoffDate()) return 3;
    const start = new Date(this.pickupDate() + 'T' + (this.pickupTime() || '10:00') + ':00').getTime();
    const end = new Date(this.dropoffDate() + 'T' + (this.dropoffTime() || '18:00') + ':00').getTime();
    const diffMs = end - start;
    if (diffMs <= 0) return 1;
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    return Math.min(90, Math.max(1, diffDays));
  });

  // Financial Calculations (in INR ₹)
  baseRentalTotal = computed(() => {
    const rate = this.vehicle()?.pricePerDay || 2899;
    return rate * this.rentalDays();
  });

  protectionAmount = computed(() => {
    return this.protectionTier() === 'zero_dep' ? 499 * this.rentalDays() : 0;
  });

  addonsTotal = computed(() => {
    let sum = 0;
    const days = this.rentalDays();
    const map = this.selectedAddonMap();
    const addons = this.availableAddons();

    if (addons.length > 0) {
      addons.forEach(a => {
        if (map[a.id]) {
          sum += (a.daily_rental_rate || 0) * days;
        }
      });
    } else {
      // Legacy fallback
      if (this.addonHelmet()) sum += 200 * days;
      if (this.addonActionCam()) sum += 450 * days;
      if (this.addonChildSeat()) sum += 300 * days;
      if (this.addonRoofTent()) sum += 700 * days;
    }
    return sum;
  });

  toggleAddon(addonId: string): void {
    this.selectedAddonMap.update(current => {
      const next = { ...current };
      next[addonId] = !next[addonId];
      return next;
    });
  }

  isAddonSelected(addonId: string): boolean {
    return !!this.selectedAddonMap()[addonId];
  }

  gstAmount = computed(() => {
    const taxable = this.baseRentalTotal() + this.addonsTotal() + this.protectionAmount();
    return Math.round(taxable * 0.18); // 18% GST in India
  });

  refundableDeposit = computed(() => {
    if (this.depositOption() === 'zero') return 0;
    return this.vehicle()?.securityDepositAmount || 5000;
  });

  grandTotal = computed(() => {
    return this.baseRentalTotal() + this.addonsTotal() + this.protectionAmount() + this.gstAmount() + this.refundableDeposit();
  });

  constructor() {
    effect(() => {
      const vId = this.vehicleId();
      const step = this.currentStep();
      const pDate = this.pickupDate();
      const dDate = this.dropoffDate();
      const pTime = this.pickupTime();
      const dTime = this.dropoffTime();
      const pHub = this.pickupHub();
      const dHub = this.dropoffHub();
      const dep = this.depositOption();
      const prot = this.protectionTier();
      const h = this.addonHelmet();
      const c = this.addonActionCam();
      const cs = this.addonChildSeat();
      const rt = this.addonRoofTent();
      const name = this.driverFullName();
      const phone = this.driverPhone();
      const email = this.driverEmail();
      const dl = this.drivingLicenseNumber();
      const exp = this.drivingLicenseExpiry();
      const st = this.drivingLicenseState();
      const fUrl = this.dlFrontUrl();
      const bUrl = this.dlBackUrl();
      const showCo = this.showCoDriver();
      const coName = this.coDriverName();
      const coPhone = this.coDriverPhone();
      const req = this.specialRequests();

      if (!this.isInitialized || !vId || step >= 5) return;

      const draft = {
        vehicleId: vId,
        currentStep: step,
        pickupDate: pDate,
        dropoffDate: dDate,
        pickupTime: pTime,
        dropoffTime: dTime,
        pickupHub: pHub,
        dropoffHub: dHub,
        depositOption: dep,
        protectionTier: prot,
        addonHelmet: h,
        addonActionCam: c,
        addonChildSeat: cs,
        addonRoofTent: rt,
        driverFullName: name,
        driverPhone: phone,
        driverEmail: email,
        drivingLicenseNumber: dl,
        drivingLicenseExpiry: exp,
        drivingLicenseState: st,
        dlFrontUrl: fUrl,
        dlBackUrl: bUrl,
        showCoDriver: showCo,
        coDriverName: coName,
        coDriverPhone: coPhone,
        specialRequests: req,
        savedAt: Date.now()
      };

      try {
        localStorage.setItem(`drivemate_booking_draft_${vId}`, JSON.stringify(draft));
      } catch (e) {}
    });
  }

  restoreDraft(vId: string): boolean {
    try {
      const key = `drivemate_booking_draft_${vId}`;
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const draft = JSON.parse(raw);
      if (!draft) return false;

      // Expire drafts older than 48 hours
      if (draft.savedAt && (Date.now() - draft.savedAt > 48 * 60 * 60 * 1000)) {
        this.clearDraft(vId);
        return false;
      }

      const todayStr = this.minPickupDate();
      if (draft.pickupDate && draft.pickupDate >= todayStr) {
        this.pickupDate.set(draft.pickupDate);
      } else {
        this.pickupDate.set(todayStr);
      }

      if (draft.dropoffDate && draft.dropoffDate > this.pickupDate()) {
        this.dropoffDate.set(draft.dropoffDate);
      } else {
        const d = new Date(this.pickupDate());
        d.setDate(d.getDate() + 3);
        this.dropoffDate.set(d.toISOString().split('T')[0]);
      }

      if (draft.pickupTime) {
        if (this.isPickupToday() && draft.pickupTime <= this.getCurrentTimeString()) {
          this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
        } else {
          this.pickupTime.set(draft.pickupTime);
        }
      } else if (this.isPickupToday()) {
        this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
      }

      if (draft.dropoffTime) this.dropoffTime.set(draft.dropoffTime);
      if (draft.pickupHub) this.pickupHub.set(draft.pickupHub);
      if (draft.dropoffHub) this.dropoffHub.set(draft.dropoffHub);

      if (draft.depositOption) this.depositOption.set(draft.depositOption);
      if (draft.protectionTier) this.protectionTier.set(draft.protectionTier);
      if (draft.addonHelmet !== undefined) this.addonHelmet.set(draft.addonHelmet);
      if (draft.addonActionCam !== undefined) this.addonActionCam.set(draft.addonActionCam);
      if (draft.addonChildSeat !== undefined) this.addonChildSeat.set(draft.addonChildSeat);
      if (draft.addonRoofTent !== undefined) this.addonRoofTent.set(draft.addonRoofTent);

      if (draft.driverFullName) this.driverFullName.set(draft.driverFullName);
      if (draft.driverPhone) this.driverPhone.set(draft.driverPhone);
      if (draft.driverEmail) this.driverEmail.set(draft.driverEmail);
      if (draft.drivingLicenseNumber) this.drivingLicenseNumber.set(draft.drivingLicenseNumber);
      if (draft.drivingLicenseExpiry) this.drivingLicenseExpiry.set(draft.drivingLicenseExpiry);
      if (draft.drivingLicenseState) this.drivingLicenseState.set(draft.drivingLicenseState);
      if (draft.dlFrontUrl) this.dlFrontUrl.set(draft.dlFrontUrl);
      if (draft.dlBackUrl) this.dlBackUrl.set(draft.dlBackUrl);
      if (draft.showCoDriver !== undefined) this.showCoDriver.set(draft.showCoDriver);
      if (draft.coDriverName) this.coDriverName.set(draft.coDriverName);
      if (draft.coDriverPhone) this.coDriverPhone.set(draft.coDriverPhone);
      if (draft.specialRequests) this.specialRequests.set(draft.specialRequests);

      if (draft.currentStep && draft.currentStep >= 1 && draft.currentStep <= 4) {
        this.currentStep.set(draft.currentStep);
      }

      this.isDraftRestored.set(true);
      return true;
    } catch (e) {
      return false;
    }
  }

  clearDraft(vId?: string): void {
    const id = vId || this.vehicleId();
    if (id) {
      localStorage.removeItem(`drivemate_booking_draft_${id}`);
    }
    this.isDraftRestored.set(false);
  }

  resetBookingProgress(): void {
    this.clearDraft();
    this.currentStep.set(1);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    const threeDaysLater = new Date(today);
    threeDaysLater.setDate(today.getDate() + 3);
    this.pickupDate.set(todayStr);
    this.dropoffDate.set(threeDaysLater.toISOString().split('T')[0]);
    this.pickupTime.set(this.getNextValidTimeSlot(todayStr));
    this.dropoffTime.set('18:00');
    this.depositOption.set('standard');
    this.protectionTier.set('basic');
    this.addonHelmet.set(false);
    this.addonActionCam.set(false);
    this.addonChildSeat.set(false);
    this.addonRoofTent.set(false);
    this.bookingError.set(null);
  }

  ngOnInit(): void {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    const threeDaysLater = new Date(today);
    threeDaysLater.setDate(today.getDate() + 3);

    this.pickupDate.set(todayStr);
    this.dropoffDate.set(threeDaysLater.toISOString().split('T')[0]);
    this.pickupTime.set(this.getNextValidTimeSlot(todayStr));

    // Fetch user profile details and existing Driving License record
    if (this.authService.isLoggedIn()) {
      const currentUser = this.authService.currentUser();
      if (currentUser) {
        this.driverFullName.set(`${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim());
        this.driverEmail.set(currentUser.email || '');
        this.driverPhone.set(currentUser.phone_number || '');
      }

      this.authService.getMe().subscribe({
        next: (data: any) => {
          if (data && data.user) {
            this.driverFullName.set(`${data.user.first_name || ''} ${data.user.last_name || ''}`.trim());
            this.driverEmail.set(data.user.email || '');
            if (data.user.phone_number) {
              this.driverPhone.set(data.user.phone_number);
            }
          }
          if (data && data.driving_license && data.driving_license.license_number) {
            const dl = data.driving_license;
            this.drivingLicenseNumber.set(dl.license_number);
            if (dl.issuing_state) this.drivingLicenseState.set(dl.issuing_state);
            if (dl.expiry_date) {
              try {
                this.drivingLicenseExpiry.set(new Date(dl.expiry_date).toISOString().split('T')[0]);
              } catch (e) {
                this.drivingLicenseExpiry.set(dl.expiry_date);
              }
            }
            if (dl.front_image_url) this.dlFrontUrl.set(dl.front_image_url);
            if (dl.back_image_url) this.dlBackUrl.set(dl.back_image_url);
            this.isProfileKycLoaded.set(true);
            this.kycVerified.set(dl.status === 'verified' || data.user?.kyc_status === 'verified');
          } else {
            this.isProfileKycLoaded.set(false);
          }
        },
        error: () => {}
      });
    }

    this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      this.vehicleId.set(id);
      this.loadVehicleData(id);

      // Attempt to restore user's saved draft progress
      this.restoreDraft(id);
      this.isInitialized = true;
    });

    this.route.queryParamMap.subscribe(qp => {
      const pDate = qp.get('pickupDate');
      const dDate = qp.get('dropoffDate');
      const pTime = qp.get('pickupTime');
      const dTime = qp.get('dropoffTime');
      const hub = qp.get('pickupHub') || qp.get('hub');
      if (pDate) {
        this.pickupDate.set(pDate);
      }
      if (dDate) this.dropoffDate.set(dDate);
      if (pTime) {
        if (this.isPickupToday() && pTime <= this.getCurrentTimeString()) {
          this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
        } else {
          this.pickupTime.set(pTime);
        }
      } else if (this.isPickupToday()) {
        this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
      }
      if (dTime) this.dropoffTime.set(dTime);
      if (hub) {
        this.pickupHub.set(hub);
        this.dropoffHub.set(hub);
      }
    });

    this.fleetService.getHubs().subscribe({
      next: (hubs) => {
        this.hubs.set(hubs);
        if (hubs.length > 0 && !this.pickupHub()) {
          this.pickupHub.set(hubs[0].id);
          this.dropoffHub.set(hubs[0].id);
        }
      },
      error: () => {}
    });

    this.fleetService.getAddOns().subscribe({
      next: (addons) => {
        this.availableAddons.set(addons);
      },
      error: () => {}
    });
  }

  loadVehicleData(id: string): void {
    this.isLoading.set(true);
    this.fleetService.getFleet().subscribe({
      next: (fleet) => {
        const found = fleet.find(v => v.id === id || v.name.toLowerCase().includes(id.toLowerCase()));
        if (found) {
          this.vehicle.set(found);
          this.activeImageUrl.set(found.image);
        } else if (fleet.length > 0) {
          this.vehicle.set(fleet[0]);
          this.activeImageUrl.set(fleet[0].image);
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  // Gallery Navigation (Left/Right Arrows & Thumbnail Click)
  previousImage(): void {
    const imgs = this.galleryImages();
    if (imgs.length <= 1) return;
    const prevIdx = (this.activeImageIndex() - 1 + imgs.length) % imgs.length;
    this.activeImageIndex.set(prevIdx);
    this.activeImageUrl.set(imgs[prevIdx]);
  }

  nextImage(): void {
    const imgs = this.galleryImages();
    if (imgs.length <= 1) return;
    const nextIdx = (this.activeImageIndex() + 1) % imgs.length;
    this.activeImageIndex.set(nextIdx);
    this.activeImageUrl.set(imgs[nextIdx]);
  }

  selectImage(idx: number): void {
    const imgs = this.galleryImages();
    if (idx >= 0 && idx < imgs.length) {
      this.activeImageIndex.set(idx);
      this.activeImageUrl.set(imgs[idx]);
    }
  }

  // Date Change Handlers with 30-day booking & 90-day return boundary auto-adjustment
  onPickupDateChange(newPickupDate: string): void {
    this.pickupDate.set(newPickupDate);
    this.bookingError.set(null);

    if (this.isPickupToday()) {
      const current = this.getCurrentTimeString();
      if (this.pickupTime() <= current) {
        this.pickupTime.set(this.getNextValidTimeSlot(this.pickupDate()));
      }
    }

    const start = new Date(newPickupDate);
    const maxEnd = new Date(newPickupDate);
    maxEnd.setDate(maxEnd.getDate() + 90);

    const currentEnd = this.dropoffDate() ? new Date(this.dropoffDate()) : null;

    if (!currentEnd || currentEnd <= start || currentEnd > maxEnd) {
      const autoEnd = new Date(newPickupDate);
      autoEnd.setDate(autoEnd.getDate() + 3);
      this.dropoffDate.set(autoEnd.toISOString().split('T')[0]);
    }
  }

  onDropoffDateChange(newDropoffDate: string): void {
    this.dropoffDate.set(newDropoffDate);
    this.bookingError.set(null);
  }

  // Stepper Controls
  goToStep(step: number): void {
    if (step > 1 && !this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }
    if (step > this.currentStep() && !this.validateCurrentStep()) {
      return;
    }
    this.currentStep.set(step);
    this.bookingError.set(null);
  }

  nextStep(): void {
    if (!this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }
    if (this.validateCurrentStep()) {
      this.currentStep.update(s => Math.min(4, s + 1));
      this.bookingError.set(null);
    }
  }

  prevStep(): void {
    this.currentStep.update(s => Math.max(1, s - 1));
    this.bookingError.set(null);
  }

  validateCurrentStep(): boolean {
    const step = this.currentStep();
    if (step === 1) {
      if (!this.pickupDate() || !this.dropoffDate()) {
        this.bookingError.set('Please select both pick-up and drop-off dates.');
        return false;
      }

      const todayStr = this.minPickupDate();
      const maxPickupStr = this.maxPickupDate();
      const maxDropoffStr = this.maxDropoffDate();

      if (this.pickupDate() < todayStr) {
        this.bookingError.set('Pick-up date cannot be in the past.');
        return false;
      }

      if (this.pickupDate() > maxPickupStr) {
        this.bookingError.set('Bookings are permitted only up to 30 days in advance.');
        return false;
      }

      if (this.dropoffDate() <= this.pickupDate()) {
        this.bookingError.set('Return date must be strictly after the pick-up date.');
        return false;
      }

      if (this.dropoffDate() > maxDropoffStr) {
        this.bookingError.set('Maximum rental duration cannot exceed 3 months (90 days).');
        return false;
      }

      if (this.pickupTime() < '08:00' || this.pickupTime() > '23:00') {
        this.bookingError.set('Pick-up time must be within shop operating hours: 08:00 AM to 11:00 PM.');
        return false;
      }

      if (this.dropoffTime() < '08:00' || this.dropoffTime() > '23:00') {
        this.bookingError.set('Return time must be within shop operating hours: 08:00 AM to 11:00 PM.');
        return false;
      }

      // Check: If pickup date is today, pickup time MUST NOT be less than current time
      if (this.isPickupToday()) {
        const currentTimeStr = this.getCurrentTimeString();
        if (this.pickupTime() <= currentTimeStr) {
          this.bookingError.set(`Pick-up time (${this.pickupTime12()}) cannot be earlier than current time (${this.formatTime12(currentTimeStr)}) for today's reservation. Please select an upcoming time slot.`);
          return false;
        }
      }

      return true;
    }

    if (step === 3) {
      if (!this.authService.isLoggedIn()) {
        const vId = this.vehicleId();
        this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
        return false;
      }
      if (!this.drivingLicenseNumber().trim()) {
        this.bookingError.set('Valid Driving License Number is mandatory to reserve self-drive vehicle.');
        return false;
      }
      return true;
    }

    return true;
  }

  // Upload DL Scan via ImageKit
  uploadDlPhoto(event: Event, type: 'front' | 'back'): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const file = input.files[0];
    const formData = new FormData();
    formData.append('document', file);
    formData.append('document_type', `driving_license_${type}`);

    if (type === 'front') this.isUploadingFront.set(true);
    else this.isUploadingBack.set(true);

    const token = this.authService.token();
    const headers = new HttpHeaders({
      Authorization: token ? `Bearer ${token}` : ''
    });

    this.http.post<{ success: boolean; url: string; message: string }>(
      `${environment.apiUrl}/upload/document`,
      formData,
      { headers }
    ).subscribe({
      next: (res) => {
        if (type === 'front') {
          this.dlFrontUrl.set(res.url);
          this.isUploadingFront.set(false);
        } else {
          this.dlBackUrl.set(res.url);
          this.isUploadingBack.set(false);
        }
      },
      error: () => {
        if (type === 'front') this.isUploadingFront.set(false);
        else this.isUploadingBack.set(false);
        this.bookingError.set(`Failed to upload DL ${type} scan. Please check file format and retry.`);
      }
    });
  }

  @HostListener('document:keydown.escape')
  handleEscapeKey(): void {
    if (this.showSuccessModal()) {
      this.closeSuccessModal();
    }
  }

  closeSuccessModal(): void {
    this.showSuccessModal.set(false);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  async handleBookingSubmit(useSandbox: boolean = false): Promise<void> {
    if (!this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }

    if (!this.drivingLicenseNumber().trim()) {
      this.currentStep.set(3);
      this.bookingError.set('Please enter your Driving License number before proceeding to payment.');
      return;
    }

    this.isSubmitting.set(true);
    this.bookingError.set(null);

    const holdPayload = {
      model_id: this.vehicle()?.id || this.vehicleId(),
      pickup_hub: this.pickupHub(),
      dropoff_hub: this.dropoffHub(),
      pickup_date: this.pickupDate(),
      dropoff_date: this.dropoffDate(),
      pickup_time: this.pickupTime(),
      dropoff_time: this.dropoffTime(),
      deposit_option: this.depositOption(),
      protection_tier: this.protectionTier(),
      co_driver_name: this.coDriverName(),
      co_driver_phone: this.coDriverPhone(),
      special_requests: this.specialRequests(),
      selected_addons: Object.keys(this.selectedAddonMap())
        .filter(id => this.selectedAddonMap()[id])
        .map(id => ({ id, quantity: 1 }))
    };

    let holdRes: any = null;

    try {
      // 1. Server-Authoritative Reservation Hold (Secures physical vehicle in DB for 10 minutes)
      try {
        holdRes = await firstValueFrom(this.fleetService.reserveHold(holdPayload));
      } catch (holdErr: any) {
        this.isSubmitting.set(false);
        this.bookingError.set(holdErr.error?.message || 'Selected vehicle could not be reserved at this time. Please select alternative dates or hubs.');
        return;
      }

      if (!holdRes || !holdRes.success) {
        this.isSubmitting.set(false);
        this.bookingError.set(holdRes?.message || 'Selected vehicle could not be reserved at this time.');
        return;
      }

      const vehicleTitle = holdRes.vehicle_name || this.vehicle()?.name || 'Self-Drive Vehicle';
      const authoritativeTotal = holdRes.pricing?.grand_total || this.grandTotal();
      const razorpayOrderId = holdRes.razorpay?.order_id;

      // 2. Launch Razorpay Standard Checkout Popup using authoritative server-held order, or Instant Sandbox
      let paymentResponse: any;
      if (useSandbox) {
        paymentResponse = await this.paymentService.simulateTestPayment({
          amount: authoritativeTotal,
          order_id: razorpayOrderId,
          description: `Self-Drive Rental: ${vehicleTitle}`
        });
      } else {
        try {
          paymentResponse = await this.paymentService.launchRazorpayCheckout({
            amount: authoritativeTotal,
            description: `Self-Drive Rental: ${vehicleTitle}`,
            order_id: razorpayOrderId || undefined,
            prefill: {
              name: this.driverFullName(),
              email: this.driverEmail(),
              contact: this.driverPhone()
            },
            notes: {
              booking_id: holdRes.booking_id,
              booking_reference: holdRes.booking_reference_code,
              vehicle: vehicleTitle,
              hub: this.pickupHub(),
              duration_days: holdRes.pricing?.rental_days || this.rentalDays()
            }
          });
        } catch (payErr: any) {
          // Payment canceled or dismissed by customer: release hold immediately
          if (holdRes?.booking_id) {
            try {
              await firstValueFrom(this.fleetService.releaseHold(holdRes.booking_id));
            } catch (relErr) {
              console.warn('[DriveMate] Release hold warning:', relErr);
            }
          }
          this.isSubmitting.set(false);
          const rawMsg = payErr.message || '';
          if (rawMsg.toLowerCase().includes('failed to fetch') || rawMsg.toLowerCase().includes('connect')) {
            this.bookingError.set('Unable to connect to Razorpay payment gateway (Failed to fetch). This is commonly caused by an ad-blocker (e.g. Brave Shields, uBlock Origin) or network firewall blocking api.razorpay.com. Please disable ad-blockers for this site or use the Instant Sandbox Test Payment option below.');
          } else {
            this.bookingError.set(rawMsg || 'Payment checkout was canceled or failed.');
          }
          return;
        }
      }

      // 3. Confirm Reservation Hold with verified Razorpay payment receipt
      const confirmPayload = {
        booking_id: holdRes.booking_id,
        booking_reference_code: holdRes.booking_reference_code,
        payment_id: paymentResponse.razorpay_payment_id,
        razorpay_payment_id: paymentResponse.razorpay_payment_id,
        razorpay_order_id: paymentResponse.razorpay_order_id || razorpayOrderId,
        razorpay_signature: paymentResponse.razorpay_signature,
        driving_license: {
          license_number: this.drivingLicenseNumber(),
          issuing_state: this.drivingLicenseState(),
          expiry_date: this.drivingLicenseExpiry() || '2032-12-31',
          front_image_url: this.dlFrontUrl(),
          back_image_url: this.dlBackUrl()
        },
        co_driver_name: this.coDriverName(),
        co_driver_phone: this.coDriverPhone(),
        special_requests: this.specialRequests(),
        protection_tier: this.protectionTier(),
        selected_addons: holdPayload.selected_addons
      };

      const confirmRes = await firstValueFrom(this.fleetService.confirmBooking(confirmPayload));

      this.isSubmitting.set(false);
      this.confirmedBooking.set(confirmRes.booking);
      this.bookingReferenceNumber.set(confirmRes.booking_reference_code || confirmRes.booking?.booking_reference_code || holdRes.booking_reference_code);
      this.currentStep.set(5);
      this.showSuccessModal.set(true);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = 'hidden';
      }
      this.clearDraft();

    } catch (err: any) {
      this.isSubmitting.set(false);
      this.bookingError.set(err.error?.message || err.message || 'Payment received, but failed to complete reservation. Please contact customer support.');
    }
  }

  printReceipt(): void {
    window.print();
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByValue(index: number, item: any): any {
    return item;
  }
}

