import { Component, OnInit, inject, signal, computed, effect, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PackageService, PackageDetailData, PackageGearAddOnItem } from '../../services/package.service';
import { AuthService } from '../../services/auth.service';
import { PaymentService } from '../../services/payment.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-package-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './package-detail.component.html',
  styleUrl: './package-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PackageDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private packageService = inject(PackageService);
  private paymentService = inject(PaymentService);
  authService = inject(AuthService);

  packageData = signal<PackageDetailData | null>(null);
  gearAddOnsList = signal<PackageGearAddOnItem[]>([]);
  isLoading = signal<boolean>(true);
  loadError = signal<string>('');
  activePackageId = signal<string>('');
  isDraftRestored = signal<boolean>(false);
  private isInitialized = false;

  // Active Media Display
  activeMediaUrl = signal<string>('');

  // Itinerary Expanded Days Accordion State
  expandedDay = signal<number>(1);

  // 5-Step Guided Stepper
  currentStep = signal<number>(1); // 1: Slot & Hub, 2: Expedition Gear, 3: Driver KYC, 4: Summary & Pay, 5: Boarding Pass

  // Step 1: Slot & Branch Selection
  selectedSlotId = signal<string>('');
  selectedOriginBranchId = signal<string>('');
  numTravelers = signal<number>(2);

  // Step 2: Gear Add-ons
  selectedGearQuantities = signal<{ [key: string]: number }>({});

  // Step 3: Driver Information & KYC
  drivingLicenseNumber = signal<string>('');
  drivingLicenseState = signal<string>('Maharashtra');
  drivingLicenseExpiry = signal<string>('');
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
  driverFullName = signal<string>('');
  driverPhone = signal<string>('');
  driverEmail = signal<string>('');
  coDriverName = signal<string>('');
  coDriverPhone = signal<string>('');
  specialRequests = signal<string>('');

  // Step 4: Payment
  paymentMethod = signal<string>('upi');
  isSubmitting = signal<boolean>(false);
  bookingError = signal<string | null>(null);
  mockPaymentsEnabled = signal<boolean>(false);
  paymentMode = signal<'test' | 'live'>('test');
  showSandboxBadge = computed(() => this.paymentMode() !== 'live' || this.mockPaymentsEnabled());

  // Step 5: Confirmed Boarding Pass
  bookingSuccess = signal<boolean>(false);
  confirmedReferenceCode = signal<string>('');
  confirmedBooking = signal<any | null>(null);

  // Computed Financials (INR ₹)
  selectedOriginBranch = computed(() => {
    const pkg = this.packageData();
    if (!pkg || !this.selectedOriginBranchId()) return null;
    return pkg.origin_branches.find(ob => ob.branch_id === this.selectedOriginBranchId()) || null;
  });

  selectedSlot = computed(() => {
    const pkg = this.packageData();
    if (!pkg || !this.selectedSlotId()) return null;
    return pkg.departure_slots.find(s => s.id === this.selectedSlotId()) || null;
  });

  pricePerPerson = computed(() => {
    const customOrigin = this.selectedOriginBranch();
    if (customOrigin) return customOrigin.custom_base_price;
    return this.packageData()?.base_price_per_person || 0;
  });

  basePackageTotal = computed(() => {
    return this.pricePerPerson() * this.numTravelers();
  });

  gearAddOnsTotal = computed(() => {
    const pkg = this.packageData();
    if (!pkg) return 0;
    const days = pkg.duration_days;
    const quantities = this.selectedGearQuantities();
    let total = 0;

    this.gearAddOnsList().forEach(gear => {
      const qty = quantities[gear.id] || 0;
      if (qty > 0) {
        total += gear.daily_rental_rate * days * qty;
      }
    });
    return total;
  });

  gstAmount = computed(() => {
    const taxable = this.basePackageTotal() + this.gearAddOnsTotal();
    return Math.round(taxable * 0.18); // 18% GST in India
  });

  refundableDeposit = computed(() => {
    return 5000; // Flat expedition security deposit
  });

  grandTotal = computed(() => {
    return this.basePackageTotal() + this.gearAddOnsTotal() + this.gstAmount() + this.refundableDeposit();
  });

  constructor() {
    effect(() => {
      const pkg = this.packageData();
      const pkgId = pkg?.id;
      const step = this.currentStep();
      const slotId = this.selectedSlotId();
      const branchId = this.selectedOriginBranchId();
      const travelers = this.numTravelers();
      const gear = this.selectedGearQuantities();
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

      if (!this.isInitialized || !pkgId || step >= 5) return;

      const draft = {
        packageId: pkgId,
        currentStep: step,
        selectedSlotId: slotId,
        selectedOriginBranchId: branchId,
        numTravelers: travelers,
        selectedGearQuantities: gear,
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
        localStorage.setItem(`drivemate_package_draft_${pkgId}`, JSON.stringify(draft));
      } catch (e) {}
    });
  }

  restoreDraft(pkgId: string): boolean {
    try {
      const key = `drivemate_package_draft_${pkgId}`;
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const draft = JSON.parse(raw);
      if (!draft) return false;

      // Expire draft older than 48 hours
      if (draft.savedAt && (Date.now() - draft.savedAt > 48 * 60 * 60 * 1000)) {
        this.clearDraft(pkgId);
        return false;
      }

      if (draft.selectedSlotId) this.selectedSlotId.set(draft.selectedSlotId);
      if (draft.selectedOriginBranchId) this.selectedOriginBranchId.set(draft.selectedOriginBranchId);
      if (draft.numTravelers) this.numTravelers.set(draft.numTravelers);
      if (draft.selectedGearQuantities) this.selectedGearQuantities.set(draft.selectedGearQuantities);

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

  clearDraft(pkgId?: string): void {
    const id = pkgId || this.packageData()?.id;
    if (id) {
      localStorage.removeItem(`drivemate_package_draft_${id}`);
    }
    this.isDraftRestored.set(false);
  }

  resetBookingProgress(): void {
    this.clearDraft();
    this.currentStep.set(1);
    this.selectedGearQuantities.set({});
    this.bookingError.set(null);
  }

  ngOnInit(): void {
    // Fetch profile KYC details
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
      if (id) {
        this.loadPackageDetails(id);
      } else {
        this.isLoading.set(false);
        this.loadError.set('No road-trip package ID was provided in the link.');
      }
    });

    this.packageService.getGearAddOns().subscribe({
      next: (gear) => this.gearAddOnsList.set(gear),
      error: () => {}
    });

    this.paymentService.getPublicKey().subscribe({
      next: (res) => {
        this.mockPaymentsEnabled.set(Boolean(res?.mock_payments_enabled));
        this.paymentMode.set(res?.mode || (res?.key_id?.startsWith('rzp_live_') && !res?.mock_payments_enabled ? 'live' : 'test'));
      },
      error: () => {}
    });
  }

  loadPackageDetails(id: string): void {
    this.activePackageId.set(id);
    this.loadError.set('');
    this.isLoading.set(true);
    this.packageService.getPackageById(id).subscribe({
      next: (data) => {
        this.packageData.set(data);
        this.loadError.set('');
        this.isLoading.set(false);

        if (data.media && data.media.length > 0) {
          const cover = data.media.find(m => m.is_cover_image) || data.media[0];
          this.activeMediaUrl.set(cover.media_url);
        } else if (data.cover_image_url) {
          this.activeMediaUrl.set(data.cover_image_url);
        }

        const restored = this.restoreDraft(id);
        if (!restored) {
          // Set default origin branch
          if (data.origin_branches && data.origin_branches.length > 0) {
            this.selectedOriginBranchId.set(data.origin_branches[0].branch_id);
          }

          // Set default departure slot
          if (data.departure_slots && data.departure_slots.length > 0) {
            this.selectedSlotId.set(data.departure_slots[0].id);
          }
        }
        this.isInitialized = true;
      },
      error: (err) => {
        this.isLoading.set(false);
        this.packageData.set(null);
        this.loadError.set(
          err?.status === 404
            ? 'This curated road-trip package could not be found or has been archived.'
            : (err?.error?.message || 'Unable to load road-trip details right now. Please try again.')
        );
      }
    });
  }

  retryLoad(): void {
    const id = this.activePackageId();
    if (id) {
      this.loadPackageDetails(id);
    }
  }

  setActiveMedia(url: string): void {
    this.activeMediaUrl.set(url);
  }

  toggleDayAccordion(dayNum: number): void {
    if (this.expandedDay() === dayNum) {
      this.expandedDay.set(0);
    } else {
      this.expandedDay.set(dayNum);
    }
  }

  toggleDay(dayNum: number): void {
    this.toggleDayAccordion(dayNum);
  }

  updateGearQuantity(gearId: string, delta: number): void {
    const current = { ...this.selectedGearQuantities() };
    const qty = (current[gearId] || 0) + delta;
    if (qty <= 0) {
      delete current[gearId];
    } else if (qty <= 5) {
      current[gearId] = qty;
    }
    this.selectedGearQuantities.set(current);
  }

  getGearQty(gearId: string): number {
    return this.selectedGearQuantities()[gearId] || 0;
  }

  // Stepper Controls
  goToStep(step: number): void {
    if (step > this.currentStep() && !this.validateCurrentStep()) {
      return;
    }
    this.currentStep.set(step);
    this.bookingError.set(null);
  }

  nextStep(): void {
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
      if (!this.selectedSlotId() || !this.selectedOriginBranchId()) {
        this.bookingError.set('Please select an Origin Branch and Departure Slot.');
        return false;
      }
      return true;
    }

    if (step === 3) {
      if (!this.authService.isLoggedIn()) {
        this.router.navigate(['/login']);
        return false;
      }
      if (!this.drivingLicenseNumber().trim()) {
        this.bookingError.set('Driving License Number is mandatory for expedition lead driver.');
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

  async handlePackageBooking(useSandbox: boolean = false): Promise<void> {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    if (!this.selectedSlotId() || !this.selectedOriginBranchId()) {
      this.currentStep.set(1);
      this.bookingError.set('Please select a departure slot and origin branch.');
      return;
    }

    if (!this.drivingLicenseNumber().trim()) {
      this.currentStep.set(3);
      this.bookingError.set('Please enter your Driving License number before checkout.');
      return;
    }

    this.isSubmitting.set(true);
    this.bookingError.set(null);

    const pkgTitle = this.packageData()?.title || 'Overland Expedition';
    const totalInr = this.grandTotal();
    const gearArray = Object.keys(this.selectedGearQuantities()).map(id => ({
      add_on_id: id,
      quantity: this.selectedGearQuantities()[id]
    }));

    try {
      // 1. Create Authoritative Server-Computed Razorpay Order on Backend
      let orderId = '';
      let serverAmountInr = totalInr;
      try {
        const orderRes = await firstValueFrom(
          this.paymentService.createOrder({
            booking_type: 'package',
            package_id: this.packageData()?.id,
            slot_id: this.selectedSlotId(),
            origin_branch_id: this.selectedOriginBranchId(),
            number_of_travelers: this.numTravelers(),
            gear_add_ons: gearArray,
            deposit_option: 'standard'
          })
        );
        if (orderRes && orderRes.order_id) {
          orderId = orderRes.order_id;
          if (orderRes.amount) {
            serverAmountInr = Math.round(orderRes.amount / 100);
          }
        }
      } catch (err: any) {
        this.isSubmitting.set(false);
        this.bookingError.set(err.error?.message || 'Unable to initialize payment order from server.');
        return;
      }

      // 2. Launch Razorpay Standard Checkout Popup, or Instant Sandbox Simulator
      let paymentResponse: any;
      if (useSandbox) {
        paymentResponse = await this.paymentService.simulateTestPayment({
          amount: serverAmountInr,
          order_id: orderId || undefined,
          description: `Expedition: ${pkgTitle}`
        });
      } else {
        try {
          paymentResponse = await this.paymentService.launchRazorpayCheckout({
            amount: serverAmountInr,
            description: `Expedition: ${pkgTitle}`,
            order_id: orderId || undefined,
            prefill: {
              name: this.driverFullName(),
              email: this.driverEmail(),
              contact: this.driverPhone()
            },
            notes: {
              package_title: pkgTitle,
              travelers: this.numTravelers()
            }
          });
        } catch (payErr: any) {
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

      // 3. Confirm Expedition Booking in Database with verified Razorpay receipt
      const payload = {
        package_id: this.packageData()!.id,
        slot_id: this.selectedSlotId(),
        origin_branch_id: this.selectedOriginBranchId(),
        number_of_travelers: this.numTravelers(),
        gear_add_ons: gearArray,
        deposit_option: 'standard',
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
        payment_method: 'razorpay',
        payment_id: paymentResponse.razorpay_payment_id,
        razorpay_order_id: paymentResponse.razorpay_order_id,
        razorpay_signature: paymentResponse.razorpay_signature
      };

      this.packageService.bookPackage(payload).subscribe({
        next: (res) => {
          this.isSubmitting.set(false);
          this.confirmedBooking.set(res.data);
          this.confirmedReferenceCode.set(res.booking_reference_code || res.data?.booking_reference_code || 'DM-EXP-CONFIRMED');
          this.bookingSuccess.set(true);
          this.clearDraft();
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.bookingError.set(err.error?.message || 'Payment received, but failed to record expedition reservation. Please contact support.');
        }
      });
    } catch (err: any) {
      this.isSubmitting.set(false);
      this.bookingError.set(err.message || 'Payment checkout was canceled or failed.');
    }
  }

  printReceipt(): void {
    window.print();
  }

  trackById(index: number, item: any): any {
    return item?.id || item?._id || item?.day_number || item?.branch_id || index;
  }

  trackByIndex(index: number): number {
    return index;
  }

  trackByValue(index: number, item: any): any {
    return item;
  }
}
