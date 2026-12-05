import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DateRangeCalendarComponent } from '../../components/date-range-calendar/date-range-calendar.component';
import { InrPipe, formatInrAmount } from '../../pipes/inr.pipe';
import { AuthService } from '../../services/auth.service';
import {
  FleetAddOnItem,
  FleetService,
  HubItem,
  ProtectionPlanItem,
  VehicleModelItem
} from '../../services/fleet.service';
import { PaymentService } from '../../services/payment.service';

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function getTodayIstIso(): string {
  return IST_DATE_FORMATTER.format(new Date());
}

export function addDaysIstIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T12:00:00+05:30`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return IST_DATE_FORMATTER.format(dt);
}

export function maskDrivingLicense(raw: string | null | undefined): string {
  const clean = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  if (clean.length <= 6) {
    return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  }
  const head = clean.slice(0, 4);
  const tail = clean.slice(-4);
  return `${head}••••••${tail}`;
}

export function computeAgeAtDate(dobStr: string, targetIso: string): number {
  const dob = new Date(dobStr);
  const target = new Date(`${targetIso}T12:00:00+05:30`);
  if (isNaN(dob.getTime()) || isNaN(target.getTime())) return NaN;
  const [dy, dm, dd] = IST_DATE_FORMATTER.format(dob).split('-').map(Number);
  const [ty, tm, td] = IST_DATE_FORMATTER.format(target).split('-').map(Number);
  let age = ty - dy;
  if (tm < dm || (tm === dm && td < dd)) age -= 1;
  return age;
}

function formatDurationChunk(minutes: number): string {
  const clean = Math.max(0, Math.round(minutes));
  const h = Math.floor(clean / 60);
  const m = clean % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? 'hr' : 'hrs'}`);
  if (m > 0) parts.push(`${m} ${m === 1 ? 'min' : 'mins'}`);
  return parts.join(' ') || '0 mins';
}

@Component({
  selector: 'app-vehicle-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, InrPipe, DateRangeCalendarComponent],
  templateUrl: './vehicle-detail.component.html',
  styleUrl: './vehicle-detail.component.css'
})
export class VehicleDetailComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private fleetService = inject(FleetService);
  public authService = inject(AuthService);
  private paymentService = inject(PaymentService);

  vehicleId = signal<string>('');
  vehicle = signal<VehicleModelItem | null>(null);
  allFleetModels = signal<VehicleModelItem[]>([]);
  hubs = signal<HubItem[]>([]);
  protectionPlans = signal<ProtectionPlanItem[]>([]);
  selectedPlanId = signal<string>('');
  availableAddons = signal<FleetAddOnItem[]>([]);
  selectedAddonQuantities = signal<Record<string, number>>({});
  serverQuote = signal<any | null>(null);
  isQuoting = signal<boolean>(false);
  isLoading = signal<boolean>(true);
  loadError = signal<string | null>(null);

  // Availability Calendar & Live Hub Stock Signals
  unavailableDates = signal<string[]>([]);
  dateAvailability = signal<Record<string, number>>({});
  liveHubAvailability = signal<any[]>([]);
  calendarValidationError = signal<string | null>(null);
  showDateCalendar = signal<boolean>(true);

  // Draft State
  isDraftRestored = signal<boolean>(false);
  draftNotice = signal<string | null>(null);
  draftRestoredItems = signal<string[]>([]);
  private isInitialized = false;
  private quoteTimer: any = null;
  private addonsTimer: any = null;
  private availabilityTimer: any = null;
  private holdCountdownTimer: any = null;

  // Payment Gateway Mode ('test' | 'live')
  paymentMode = signal<'test' | 'live'>('test');
  mockPaymentsEnabled = signal<boolean>(false);
  showSandboxBadge = computed(() => this.paymentMode() !== 'live' || this.mockPaymentsEnabled());

  // Gallery State & Lightbox
  activeImageUrl = signal<string>('');
  activeImageIndex = signal<number>(0);
  lightboxOpen = signal<boolean>(false);

  galleryImages = computed(() => {
    const v = this.vehicle();
    if (!v) return [] as Array<{ image_url: string; alt_text: string }>;
    const raw = Array.isArray(v.images) && v.images.length > 0
      ? v.images
      : (v.image ? [{ image_url: v.image, alt_text: `${v.brand} ${v.model_name}` }] : []);
    const seen = new Set<string>();
    const result: Array<{ image_url: string; alt_text: string }> = [];
    for (let i = 0; i < raw.length; i++) {
      const url = String(raw[i]?.image_url || '').trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      result.push({
        image_url: url,
        alt_text: raw[i]?.alt_text || `${v.brand} ${v.model_name} view ${result.length + 1}`
      });
    }
    return result;
  });

  // Stepper State (1: Hub & Dates, 2: Coverage & Gear, 3: Driver KYC [skipped if KYC approved], 4: Review & Pay, 5: Confirmed)
  currentStep = signal<number>(1);

  // Date Boundaries (IST)
  minPickupDate = computed(() => getTodayIstIso());
  maxPickupDate = computed(() => addDaysIstIso(getTodayIstIso(), 30));
  minDropoffDate = computed(() => this.pickupDate() || this.minPickupDate());
  maxDropoffDate = computed(() => {
    const base = this.pickupDate() || getTodayIstIso();
    return addDaysIstIso(base, 90);
  });

  // Time Slot Picker Signals
  activeTimePicker = signal<'pickup' | 'dropoff' | null>(null);
  activeTimePeriodTab = signal<'all' | 'morning' | 'afternoon' | 'evening'>('all');

  timeSlotsMorning = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'];
  timeSlotsAfternoon = ['12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  timeSlotsEvening = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'];

  private getAllowedBranchWindow(): { open: string; close: string } {
    const hub = this.pickupHubObj() as any;
    const open = typeof hub?.open_time === 'string' && /^\d{2}:\d{2}$/.test(hub.open_time) ? hub.open_time : '08:00';
    const close = typeof hub?.close_time === 'string' && /^\d{2}:\d{2}$/.test(hub.close_time) ? hub.close_time : '23:00';
    return { open, close };
  }

  filteredTimeSlots = computed(() => {
    const period = this.activeTimePeriodTab();
    const { open, close } = this.getAllowedBranchWindow();
    const rawAll = [...this.timeSlotsMorning, ...this.timeSlotsAfternoon, ...this.timeSlotsEvening];
    const inHours = rawAll.filter(t => t >= open && t <= close);
    if (period === 'morning') return inHours.filter(t => t < '12:00');
    if (period === 'afternoon') return inHours.filter(t => t >= '12:00' && t < '17:00');
    if (period === 'evening') return inHours.filter(t => t >= '17:00');
    return inHours;
  });

  formatTime12(timeStr: string): string {
    if (!timeStr) return '10:00 AM';
    const [hStr, mStr] = timeStr.split(':');
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return timeStr;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${mStr || '00'} ${ampm}`;
  }

  pickupTime12 = computed(() => this.formatTime12(this.pickupTime()));
  dropoffTime12 = computed(() => this.formatTime12(this.dropoffTime()));

  // Step 1: Hub & Schedule Signals
  selectedPhysicalVehicleId = signal<string>('');
  stationedHubsForVehicle = computed<HubItem[]>(() => {
    const v = this.vehicle();
    const allHubs = this.hubs();
    const live = this.liveHubAvailability();
    if (!v) return [];

    const enrichHub = (base: any, fallbackCounts?: { totalCount?: number; availableCount?: number }): HubItem => {
      const liveEntry = live.find((l: any) => l.branch_id === base.id);
      return {
        ...base,
        open_time: liveEntry?.open_time || base.open_time || '08:00',
        close_time: liveEntry?.close_time || base.close_time || '23:00',
        delivery_fee: Number(liveEntry?.delivery_fee ?? base.delivery_fee ?? 0),
        maps_url: liveEntry?.maps_url ?? base.maps_url ?? null,
        contact_phone: liveEntry?.contact_phone || base.contact_phone || '+91 79846 22267',
        vehicleCount: Number(liveEntry?.total_units ?? fallbackCounts?.totalCount ?? base.vehicleCount ?? 1),
        availableCount: Number(liveEntry?.available_units ?? fallbackCounts?.availableCount ?? base.availableCount ?? base.vehicleCount ?? 1)
      } as any;
    };

    if (v.stationedBranches && v.stationedBranches.length > 0) {
      return v.stationedBranches.map(sb => {
        const full = allHubs.find(h => h.id === sb.id) || (sb as any);
        return enrichHub({
          ...full,
          id: sb.id,
          name: sb.name || full.name,
          city: sb.city || full.city,
          address: sb.address || full.address
        }, sb);
      });
    }

    const branchIds = v.availableBranches || [];
    if (branchIds.length === 0) return [];
    return allHubs.filter(h => branchIds.includes(h.id)).map(h => enrichHub(h));
  });

  pickupHub = signal<string>('');
  pickupHubObj = computed(() => {
    const hubId = this.pickupHub();
    return this.stationedHubsForVehicle().find(h => h.id === hubId || (h as any).branch_code === hubId) ||
      this.hubs().find(h => h.id === hubId || (h as any).branch_code === hubId) ||
      this.stationedHubsForVehicle()[0] ||
      this.hubs()[0] || null;
  });

  pickupHubName = computed(() => {
    const found = this.pickupHubObj();
    return found ? (found.name || (found as any).branch_name || found.city) : 'Assigned Base Yard';
  });
  pickupHubCity = computed(() => this.pickupHubObj()?.city || '');
  pickupHubHoursLabel = computed(() => {
    const h: any = this.pickupHubObj();
    const open = h?.open_time || '08:00';
    const close = h?.close_time || '23:00';
    return `${this.formatTime12(open)} – ${this.formatTime12(close)} IST`;
  });
  pickupHubMapsLink = computed(() => {
    const h: any = this.pickupHubObj();
    if (!h) return null;
    if (h.maps_url) return h.maps_url;
    const lat = h.latitude ?? h.lat;
    const lng = h.longitude ?? h.lng;
    if (lat && lng) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    const q = encodeURIComponent(`${h.name || ''} ${h.address || ''} ${h.city || ''} India`.trim());
    return `https://www.google.com/maps/search/?api=1&query=${q}`;
  });
  pickupHubDeliveryFee = computed(() => Math.max(0, Number((this.pickupHubObj() as any)?.delivery_fee || 0)));

  isPickupHubLocked = computed(() => Boolean(this.selectedPhysicalVehicleId()) || this.stationedHubsForVehicle().length <= 1);
  dropoffHub = signal<string>('');
  wantsDelivery = signal<boolean>(false);
  deliveryPincode = signal<string>('');
  deliveryAddress = signal<string>('');
  pickupDate = signal<string>('');
  dropoffDate = signal<string>('');
  pickupTime = signal<string>('10:00');
  dropoffTime = signal<string>('18:00');

  otherVehiclesAtHub = computed(() => {
    const current = this.vehicle();
    const hubId = this.pickupHub();
    const all = this.allFleetModels();
    if (!current || !hubId || !all.length) return [];
    return all
      .filter(m =>
        m.id !== current.id &&
        ((m.availableBranches || []).includes(hubId) ||
         (m.stationedBranches || []).some(sb => sb.id === hubId))
      )
      .slice(0, 4);
  });

  selectedHubAvailableUnits = computed<number | null>(() => {
    const h: any = this.pickupHubObj();
    if (!h) return null;
    if (h.availableCount !== undefined) return Number(h.availableCount);
    return this.vehicle()?.availableFleetCount ?? null;
  });

  // Policy Accordion & Mobile Drawer State
  openPolicyAccordion = signal<'fuel' | 'cancellation' | 'eligibility' | null>('cancellation');
  mobileSummaryExpanded = signal<boolean>(false);

  // Time Helpers
  getCurrentTimeString(): string {
    const now = new Date();
    const istStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false });
    const [h, m] = istStr.split(':');
    return `${h}:${m}`;
  }

  isPickupToday(): boolean {
    if (!this.pickupDate()) return false;
    return this.pickupDate() === getTodayIstIso();
  }

  getNextValidTimeSlot(dateStr: string): string {
    const slots = this.filteredTimeSlots();
    const fallback = slots[0] || '08:00';
    if (!dateStr || dateStr !== getTodayIstIso()) {
      return slots.includes('10:00') ? '10:00' : fallback;
    }
    const now = new Date();
    const minValid = new Date(now.getTime() + 60 * 60000);
    const minStr = minValid.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).slice(0, 5);
    const validSlot = slots.find(s => s >= minStr);
    return validSlot || fallback;
  }

  isTimeSlotDisabled(slot: string, type: 'pickup' | 'dropoff' | null): boolean {
    if (!type) return false;
    if (type === 'pickup' && this.isPickupToday()) {
      const now = new Date();
      const minValid = new Date(now.getTime() + 60 * 60000);
      const minStr = minValid.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).slice(0, 5);
      return slot < minStr;
    }
    if (type === 'dropoff' && this.pickupDate() === this.dropoffDate()) {
      return slot <= this.pickupTime();
    }
    return false;
  }

  openTimePicker(type: 'pickup' | 'dropoff'): void {
    const currentVal = type === 'pickup' ? this.pickupTime() : this.dropoffTime();
    if (currentVal < '12:00') {
      this.activeTimePeriodTab.set('morning');
    } else if (currentVal < '17:00') {
      this.activeTimePeriodTab.set('afternoon');
    } else {
      this.activeTimePeriodTab.set('evening');
    }
    this.activeTimePicker.set(type);
  }

  closeTimePicker(): void {
    this.activeTimePicker.set(null);
  }

  selectTimeSlot(timeVal: string): void {
    const type = this.activeTimePicker();
    if (type === 'pickup') {
      this.pickupTime.set(timeVal);
      if (this.pickupDate() === this.dropoffDate() && this.dropoffTime() <= timeVal) {
        const nextIdx = this.filteredTimeSlots().indexOf(timeVal) + 2;
        const slots = this.filteredTimeSlots();
        this.dropoffTime.set(slots[Math.min(nextIdx, slots.length - 1)] || '20:00');
      }
    } else if (type === 'dropoff') {
      this.dropoffTime.set(timeVal);
    }
    this.activeTimePicker.set(null);
    this.scheduleQuoteRefresh();
  }

  // Step 2: Deposit, Dynamic Protection Plan & Add-on Equipment Quantities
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
  driverDob = signal<string>('');
  drivingLicenseNumber = signal<string>('');
  profileDlMasked = signal<string>('');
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

  maskedDlDisplay = computed(() => {
    return this.profileDlMasked() || maskDrivingLicense(this.drivingLicenseNumber());
  });

  visibleStepperItems = computed(() => {
    if (this.isKycApproved()) {
      return [
        { id: 1, label: 'Dates & Hub', displayNum: 1 },
        { id: 2, label: 'Coverage & Gear', displayNum: 2 },
        { id: 4, label: 'Review & Pay', displayNum: 3 }
      ];
    }
    return [
      { id: 1, label: 'Dates & Hub', displayNum: 1 },
      { id: 2, label: 'Coverage & Gear', displayNum: 2 },
      { id: 3, label: 'Driver KYC', displayNum: 3 },
      { id: 4, label: 'Review & Pay', displayNum: 4 }
    ];
  });

  showCoDriver = signal<boolean>(false);
  coDriverName = signal<string>('');
  coDriverPhone = signal<string>('');
  specialRequests = signal<string>('');
  termsAccepted = signal<boolean>(false);

  // Step 4: Payment & Active Hold Resilience
  paymentMethod = signal<string>('upi');
  isSubmitting = signal<boolean>(false);
  bookingError = signal<string | null>(null);

  activeHold = signal<any | null>(null);
  holdRemainingSeconds = signal<number>(0);
  expiredHoldNotice = signal<string | null>(null);
  paymentDismissedMessage = signal<string | null>(null);

  holdCountdownDisplay = computed(() => {
    const secs = Math.max(0, this.holdRemainingSeconds());
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  });

  // Step 5: Confirmed Pass
  showSuccessModal = signal<boolean>(false);
  bookingReferenceNumber = signal<string>('');
  confirmedBooking = signal<any | null>(null);

  // Local Duration & Grace Period Analysis (synced to backend quote when present)
  localDurationStats = computed(() => {
    const grace = Number(this.activeServerQuote()?.grace_minutes ?? 60);
    if (!this.pickupDate() || !this.dropoffDate()) {
      return {
        billableDays: 3,
        actualHours: 72,
        actualText: '3 days',
        billingReason: '3 days -> billed as 3 days',
        graceMinutes: grace
      };
    }
    const start = new Date(`${this.pickupDate()}T${this.pickupTime() || '10:00'}:00+05:30`).getTime();
    const end = new Date(`${this.dropoffDate()}T${this.dropoffTime() || '18:00'}:00+05:30`).getTime();
    const diffMs = Math.max(0, end - start);
    const diffMins = Math.round(diffMs / 60000);
    const actualHours = Math.round((diffMs / 3600000) * 100) / 100;
    const wholeDays = Math.floor(diffMins / 1440);
    const overrunMins = diffMins % 1440;

    let billableDays = 1;
    let actualText = '';
    let reason = '';

    if (wholeDays < 1) {
      billableDays = 1;
      actualText = formatDurationChunk(diffMins);
      reason = `${actualText} -> billed as 1 day (minimum 1-day rental)`;
    } else if (overrunMins === 0) {
      billableDays = Math.min(90, Math.max(1, wholeDays));
      actualText = `${wholeDays} ${wholeDays === 1 ? 'day' : 'days'}`;
      reason = `${actualText} -> billed as ${billableDays} ${billableDays === 1 ? 'day' : 'days'}`;
    } else if (overrunMins <= grace) {
      billableDays = Math.min(90, Math.max(1, wholeDays));
      actualText = `${wholeDays} ${wholeDays === 1 ? 'day' : 'days'} ${formatDurationChunk(overrunMins)}`;
      reason = `${actualText} -> billed as ${billableDays} ${billableDays === 1 ? 'day' : 'days'} (within ${grace}-min grace period)`;
    } else {
      billableDays = Math.min(90, Math.max(1, wholeDays + 1));
      actualText = `${wholeDays} ${wholeDays === 1 ? 'day' : 'days'} ${formatDurationChunk(overrunMins)}`;
      reason = `${actualText} -> billed as ${billableDays} ${billableDays === 1 ? 'day' : 'days'} (+1 day after ${grace}-min grace)`;
    }

    return {
      billableDays,
      actualHours,
      actualText,
      billingReason: reason,
      graceMinutes: grace
    };
  });

  rentalDays = computed(() => this.localDurationStats().billableDays);

  currentQuoteKey = computed(() => {
    const addonsKey = Object.entries(this.selectedAddonQuantities())
      .filter(([, q]) => q > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, q]) => `${id}:${q}`)
      .join(',');

    return [
      this.vehicle()?.id || this.vehicleId() || '',
      this.selectedPhysicalVehicleId() || '',
      this.pickupHub() || '',
      this.dropoffHub() || '',
      this.pickupDate() || '',
      this.dropoffDate() || '',
      this.pickupTime() || '10:00',
      this.dropoffTime() || '18:00',
      this.selectedPlanId() || this.protectionTier() || '',
      this.depositOption() || 'standard',
      this.wantsDelivery() ? 'delivery' : 'hub',
      addonsKey
    ].join('|');
  });

  activeServerQuote = computed(() => {
    const q = this.serverQuote();
    if (!q || q.__quoteKey !== this.currentQuoteKey()) return null;
    return q;
  });

  effectiveRentalDays = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.rental_days !== undefined) return Number(quoted.rental_days);
    return this.rentalDays();
  });

  durationBillingSummary = computed(() => {
    const quoted = this.activeServerQuote();
    const local = this.localDurationStats();
    const days = this.effectiveRentalDays();
    const grace = Number(quoted?.grace_minutes ?? local.graceMinutes ?? 60);
    const reason = quoted?.billing_reason || local.billingReason;
    return {
      days,
      actualText: local.actualText,
      actualHours: quoted?.actual_hours ?? local.actualHours,
      graceMinutes: grace,
      reason
    };
  });

  effectiveDailyRate = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.daily_rate !== undefined) return Number(quoted.daily_rate);
    return this.vehicle()?.pricePerDay || 2899;
  });

  selectedPlan = computed<ProtectionPlanItem | null>(() => {
    const plans = this.protectionPlans();
    if (!plans.length) return null;
    const id = this.selectedPlanId();
    if (id) {
      const found = plans.find(p => p.id === id);
      if (found) return found;
    }
    return plans.find(p => p.is_default) || plans[0];
  });

  selectedAddonItems = computed(() => {
    const qtyMap = this.selectedAddonQuantities();
    const addons = this.availableAddons();
    const days = this.effectiveRentalDays();
    return Object.entries(qtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const meta = addons.find(a => a.id === id);
        if (!meta) return null;
        const unitPrice = Number(meta.daily_rental_rate ?? meta.price ?? 0);
        const pricingType = meta.pricing_type === 'flat' ? 'flat' : 'per_day';
        const lineTotal = pricingType === 'flat' ? unitPrice * qty : unitPrice * qty * days;
        return { ...meta, quantity: qty, unitPrice, pricingType, lineTotal };
      })
      .filter(Boolean) as Array<FleetAddOnItem & { quantity: number; unitPrice: number; pricingType: 'per_day' | 'flat'; lineTotal: number }>;
  });

  baseRentalTotal = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.base_rental_total !== undefined) return quoted.base_rental_total;
    return this.effectiveDailyRate() * this.effectiveRentalDays();
  });

  protectionAmount = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.protection_total !== undefined) return quoted.protection_total;
    const plan = this.selectedPlan();
    if (!plan) return 0;
    return Number(plan.price_per_day || 0) * this.effectiveRentalDays();
  });

  addonsTotal = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.addons_total !== undefined) return quoted.addons_total;
    return this.selectedAddonItems().reduce((sum, item) => sum + item.lineTotal, 0);
  });

  deliveryFeeAmount = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.delivery_fee !== undefined) return Number(quoted.delivery_fee) || 0;
    return this.wantsDelivery() ? this.pickupHubDeliveryFee() : 0;
  });

  selectProtectionPlan(plan: ProtectionPlanItem): void {
    this.selectedPlanId.set(plan.id);
    this.protectionTier.set(Number(plan.price_per_day) > 0 || plan.code === 'zero_dep' ? 'zero_dep' : 'basic');
    this.scheduleQuoteRefresh();
  }

  getAddonQuantity(addonId: string): number {
    return this.selectedAddonQuantities()[addonId] || 0;
  }

  getMaxSelectableQty(addon: FleetAddOnItem): number {
    const maxPerBooking = Number(addon.max_quantity_per_booking || 5);
    if (addon.available_quantity !== undefined && addon.available_quantity !== null) {
      return Math.max(0, Math.min(maxPerBooking, Number(addon.available_quantity)));
    }
    return maxPerBooking;
  }

  isAddonLowStock(addon: FleetAddOnItem): boolean {
    const avail = Number(addon.available_quantity ?? 99);
    const threshold = Number(addon.low_stock_threshold ?? 2);
    return avail > 0 && avail <= threshold;
  }

  setAddonQuantity(addon: FleetAddOnItem, nextQty: number): void {
    const maxAllowed = this.getMaxSelectableQty(addon);
    const cleanQty = Math.max(0, Math.min(maxAllowed, Math.floor(Number(nextQty) || 0)));
    const nextMap = { ...this.selectedAddonQuantities() };
    if (cleanQty <= 0) {
      delete nextMap[addon.id];
    } else {
      nextMap[addon.id] = cleanQty;
    }
    this.selectedAddonQuantities.set(nextMap);
    this.scheduleQuoteRefresh();
  }

  stepAddonQuantity(addon: FleetAddOnItem, delta: number, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const curr = this.getAddonQuantity(addon.id);
    this.setAddonQuantity(addon, curr + delta);
  }

  toggleAddon(addonId: string): void {
    const found = this.availableAddons().find(a => a.id === addonId);
    if (!found) {
      const curr = this.getAddonQuantity(addonId);
      const next = { ...this.selectedAddonQuantities() };
      if (curr > 0) delete next[addonId];
      else next[addonId] = 1;
      this.selectedAddonQuantities.set(next);
      return;
    }
    const curr = this.getAddonQuantity(addonId);
    this.setAddonQuantity(found, curr > 0 ? 0 : 1);
  }

  isAddonSelected(addonId: string): boolean {
    return this.getAddonQuantity(addonId) > 0;
  }

  gstAmount = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.gst_amount !== undefined) return quoted.gst_amount;
    const taxable = this.baseRentalTotal() + this.addonsTotal() + this.protectionAmount() + this.deliveryFeeAmount();
    return Math.round(taxable * 0.18);
  });

  refundableDeposit = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.security_deposit !== undefined) return quoted.security_deposit;
    if (this.depositOption() === 'zero') return 0;
    return this.vehicle()?.securityDepositAmount || 5000;
  });

  grandTotal = computed(() => {
    const quoted = this.activeServerQuote();
    if (quoted && quoted.grand_total !== undefined) return quoted.grand_total;
    return this.baseRentalTotal() + this.addonsTotal() + this.protectionAmount() + this.deliveryFeeAmount() + this.gstAmount() + this.refundableDeposit();
  });

  primaryStepActionLabel = computed(() => {
    const step = this.currentStep();
    if (step === 1) return 'Continue to Protection & Gear';
    if (step === 2) return this.isKycApproved() ? 'Review Itinerary & Pay' : 'Continue to Driver KYC';
    if (step === 3) return 'Review Itinerary & Pay';
    return `Pay ${formatInrAmount(this.grandTotal())}`;
  });

  constructor() {
    effect(() => {
      if (this.isInitialized && this.vehicleId() && this.currentStep() < 5) {
        const draftKey = `dm_booking_draft_${this.vehicleId()}`;
        const draftPayload = {
          currentStep: this.currentStep(),
          pickupHub: this.pickupHub(),
          dropoffHub: this.dropoffHub(),
          wantsDelivery: this.wantsDelivery(),
          deliveryPincode: this.deliveryPincode(),
          deliveryAddress: this.deliveryAddress(),
          pickupDate: this.pickupDate(),
          dropoffDate: this.dropoffDate(),
          pickupTime: this.pickupTime(),
          dropoffTime: this.dropoffTime(),
          depositOption: this.depositOption(),
          selectedPlanId: this.selectedPlanId(),
          selectedAddonQuantities: this.selectedAddonQuantities(),
          protectionTier: this.protectionTier(),
          addonHelmet: this.addonHelmet(),
          addonActionCam: this.addonActionCam(),
          addonChildSeat: this.addonChildSeat(),
          addonRoofTent: this.addonRoofTent(),
          showCoDriver: this.showCoDriver(),
          coDriverName: this.coDriverName(),
          coDriverPhone: this.coDriverPhone(),
          specialRequests: this.specialRequests()
        };
        try {
          localStorage.setItem(draftKey, JSON.stringify(draftPayload));
        } catch {
          // Ignore storage quota errors
        }
      }
    });
  }

  restoreDraft(vId: string): boolean {
    const draftKey = `dm_booking_draft_${vId}`;
    try {
      const savedStr = localStorage.getItem(draftKey);
      if (savedStr) {
        const saved = JSON.parse(savedStr);
        const todayStr = getTodayIstIso();
        let hadPastDates = false;
        const restoredLabels: string[] = [];

        if (saved.pickupHub) {
          this.pickupHub.set(saved.pickupHub);
          this.dropoffHub.set(saved.pickupHub);
          restoredLabels.push('hub');
        }
        if (saved.wantsDelivery !== undefined) this.wantsDelivery.set(Boolean(saved.wantsDelivery));
        if (saved.deliveryPincode) this.deliveryPincode.set(saved.deliveryPincode);
        if (saved.deliveryAddress) this.deliveryAddress.set(saved.deliveryAddress);

        if (saved.pickupDate && saved.dropoffDate) {
          if (saved.pickupDate < todayStr || saved.dropoffDate < saved.pickupDate) {
            hadPastDates = true;
            const nextStart = addDaysIstIso(todayStr, 1);
            const nextEnd = addDaysIstIso(todayStr, 3);
            this.pickupDate.set(nextStart);
            this.dropoffDate.set(nextEnd);
            this.pickupTime.set('10:00');
            this.dropoffTime.set('18:00');
          } else {
            this.pickupDate.set(saved.pickupDate);
            this.dropoffDate.set(saved.dropoffDate);
            if (saved.pickupTime) {
              const pickupIsToday = saved.pickupDate === todayStr;
              if (pickupIsToday) {
                const now = new Date();
                const minValid = new Date(now.getTime() + 60 * 60000);
                const minStr = minValid.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).slice(0, 5);
                this.pickupTime.set(saved.pickupTime < minStr ? this.getNextValidTimeSlot(saved.pickupDate) : saved.pickupTime);
              } else {
                this.pickupTime.set(saved.pickupTime);
              }
            }
            if (saved.dropoffTime) this.dropoffTime.set(saved.dropoffTime);
            restoredLabels.push('dates');
          }
        }

        if (saved.depositOption && !this.isKycApproved()) {
          this.depositOption.set(saved.depositOption);
        }
        if (saved.selectedPlanId) {
          const plans = this.protectionPlans();
          const activePlan = plans.find(p => p.id === saved.selectedPlanId && p.is_active !== false);
          if (plans.length === 0 || activePlan) {
            this.selectedPlanId.set(saved.selectedPlanId);
            restoredLabels.push('coverage');
          }
        }
        if (saved.selectedAddonQuantities && typeof saved.selectedAddonQuantities === 'object') {
          this.selectedAddonQuantities.set(saved.selectedAddonQuantities);
          if (Object.keys(saved.selectedAddonQuantities).length > 0) {
            restoredLabels.push('gear');
          }
        }
        if (saved.protectionTier) this.protectionTier.set(saved.protectionTier);
        if (saved.showCoDriver !== undefined) this.showCoDriver.set(Boolean(saved.showCoDriver));
        if (saved.coDriverName) this.coDriverName.set(saved.coDriverName);
        if (saved.coDriverPhone) this.coDriverPhone.set(saved.coDriverPhone);
        if (saved.specialRequests) this.specialRequests.set(saved.specialRequests);

        if (hadPastDates) {
          this.currentStep.set(1);
          this.isDraftRestored.set(true);
          this.draftRestoredItems.set(restoredLabels);
          this.draftNotice.set('Your saved trip dates had already passed — dates reset to upcoming available dates at Step 1.');
        } else if (saved.currentStep && saved.currentStep >= 1 && saved.currentStep <= 4) {
          const targetStep = saved.currentStep === 3 && this.isKycApproved() ? 4 : saved.currentStep;
          this.currentStep.set(targetStep);
          this.isDraftRestored.set(true);
          this.draftRestoredItems.set(restoredLabels);
          const itemStr = restoredLabels.length ? ` (${restoredLabels.join(', ')})` : '';
          this.draftNotice.set(`Restored your previous booking draft${itemStr}.`);
        }
        return true;
      }
    } catch {
      // Ignore parse failures
    }
    return false;
  }

  dismissDraftBanner(): void {
    this.isDraftRestored.set(false);
    this.draftNotice.set(null);
  }

  clearDraft(vId?: string): void {
    const id = vId || this.vehicleId();
    if (!id) return;
    try {
      localStorage.removeItem(`dm_booking_draft_${id}`);
    } catch {}
  }

  resetBookingProgress(): void {
    this.clearDraft();
    this.isDraftRestored.set(false);
    this.draftNotice.set(null);
    this.draftRestoredItems.set([]);
    this.currentStep.set(1);
    const todayStr = getTodayIstIso();
    this.pickupDate.set(addDaysIstIso(todayStr, 1));
    this.dropoffDate.set(addDaysIstIso(todayStr, 3));
    this.pickupTime.set('10:00');
    this.dropoffTime.set('18:00');
    this.wantsDelivery.set(false);
    this.deliveryPincode.set('');
    this.deliveryAddress.set('');
    this.depositOption.set(this.isKycApproved() ? 'zero' : 'standard');
    const plans = this.protectionPlans();
    const defPlan = plans.find(p => p.is_default) || plans[0];
    if (defPlan) this.selectedPlanId.set(defPlan.id);
    this.selectedAddonQuantities.set({});
    this.protectionTier.set('basic');
    this.addonHelmet.set(false);
    this.addonActionCam.set(false);
    this.addonChildSeat.set(false);
    this.addonRoofTent.set(false);
    this.showCoDriver.set(false);
    this.coDriverName.set('');
    this.coDriverPhone.set('');
    this.specialRequests.set('');
    this.termsAccepted.set(false);
    this.bookingError.set(null);
    this.scheduleQuoteRefresh();
  }

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }

    const todayStr = getTodayIstIso();
    this.pickupDate.set(addDaysIstIso(todayStr, 1));
    this.dropoffDate.set(addDaysIstIso(todayStr, 3));
    this.pickupTime.set('10:00');
    this.dropoffTime.set('18:00');

    // Hydrate profile & KYC
    if (this.authService.isLoggedIn()) {
      const currentUser = this.authService.currentUser();
      if (currentUser) {
        this.driverFullName.set(`${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim());
        this.driverEmail.set(currentUser.email || '');
        if (currentUser.phone_number) this.driverPhone.set(currentUser.phone_number);
        if (currentUser.date_of_birth) this.driverDob.set(String(currentUser.date_of_birth).slice(0, 10));
        if (currentUser.kyc_status === 'verified') {
          this.kycVerified.set(true);
          this.depositOption.set('zero');
        }
      }

      this.authService.getMe().subscribe({
        next: (data: any) => {
          if (data?.user) {
            this.driverFullName.set(`${data.user.first_name || ''} ${data.user.last_name || ''}`.trim());
            this.driverEmail.set(data.user.email || '');
            if (data.user.phone_number) this.driverPhone.set(data.user.phone_number);
            if (data.user.date_of_birth) {
              this.driverDob.set(String(data.user.date_of_birth).slice(0, 10));
            }
            if (data.user.kyc_status === 'verified') {
              this.kycVerified.set(true);
              this.depositOption.set('zero');
            }
          }
          if (data?.driving_license_masked) {
            this.profileDlMasked.set(data.driving_license_masked);
          }
          if (data?.driving_license?.license_number) {
            const dl = data.driving_license;
            this.drivingLicenseNumber.set(dl.license_number);
            if (!this.profileDlMasked()) {
              this.profileDlMasked.set(dl.license_number_masked || maskDrivingLicense(dl.license_number));
            }
            if (dl.expiry_date) {
              this.drivingLicenseExpiry.set(String(dl.expiry_date).split('T')[0]);
            }
            if (dl.issuing_state) this.drivingLicenseState.set(dl.issuing_state);
            if (dl.front_image_url) this.dlFrontUrl.set(dl.front_image_url);
            if (dl.back_image_url) this.dlBackUrl.set(dl.back_image_url);
            if (dl.license_number && dl.verification_status === 'verified') {
              this.kycVerified.set(true);
              this.depositOption.set('zero');
            }
            this.isProfileKycLoaded.set(true);
          }
        },
        error: () => {}
      });
    }

    const qParams = this.route.snapshot.queryParamMap;
    const preVehicleId = qParams.get('vehicleId') || qParams.get('vehicle_id') || '';
    const preHub = qParams.get('hubId') || qParams.get('hub') || '';
    const preStart = qParams.get('pickupDate') || qParams.get('from') || '';
    const preEnd = qParams.get('dropoffDate') || qParams.get('to') || '';
    if (preVehicleId) this.selectedPhysicalVehicleId.set(preVehicleId);
    if (preStart && preStart >= todayStr) this.pickupDate.set(preStart);
    if (preEnd && preEnd >= (this.pickupDate() || todayStr)) this.dropoffDate.set(preEnd);

    const id = this.route.snapshot.paramMap.get('id') || '';
    this.vehicleId.set(id);

    if (id) {
      const restored = this.restoreDraft(id);
      if (!restored && preHub) {
        this.pickupHub.set(preHub);
        this.dropoffHub.set(preHub);
      }
      this.paymentService.getPublicKey().subscribe({
        next: (res) => {
          this.mockPaymentsEnabled.set(Boolean(res?.mock_payments_enabled));
          this.paymentMode.set(res?.mode || (res?.key_id?.startsWith('rzp_live_') && !res?.mock_payments_enabled ? 'live' : 'test'));
        },
        error: () => {}
      });
    }

    this.loadVehicleData(id);

    this.fleetService.getHubs().subscribe({
      next: (hubs) => {
        this.hubs.set(hubs);
        this.syncLockedBaseHub();
      },
      error: () => {}
    });

    this.fleetService.getProtectionPlans().subscribe({
      next: (plans) => {
        const activePlans = (plans || []).filter(p => p.is_active !== false);
        this.protectionPlans.set(activePlans);
        const currentSel = this.selectedPlanId();
        const existingValid = currentSel ? activePlans.find(p => p.id === currentSel) : null;
        if (!existingValid) {
          const defPlan = activePlans.find(p => p.is_default) || activePlans[0];
          if (defPlan) {
            this.selectedPlanId.set(defPlan.id);
          }
          if (currentSel && this.isDraftRestored()) {
            this.draftNotice.set('Previously saved protection plan was deactivated, so we reset you to Standard Cover.');
          }
        }
        this.scheduleQuoteRefresh();
      },
      error: () => {}
    });

    this.loadDynamicAddonsForSelection();

    setTimeout(() => {
      this.isInitialized = true;
      if (id) {
        this.logFunnel('step_viewed', this.currentStep());
        if (this.authService.isLoggedIn()) {
          this.checkExistingActiveHold(id);
        }
      }
    }, 300);
  }

  private logFunnel(eventType: 'step_viewed' | 'quote_failed' | 'hold_created' | 'payment_dismissed' | 'paid', step?: number, metadata?: Record<string, any>): void {
    const mId = this.vehicle()?.id || this.vehicleId();
    if (!mId) return;
    this.fleetService.logFunnelEvent({
      event_type: eventType,
      model_id: mId,
      branch_id: this.pickupHub() || null,
      booking_id: this.activeHold()?.booking_id || null,
      step: step ?? this.currentStep(),
      metadata
    }).subscribe({ error: () => {} });
  }

  private checkExistingActiveHold(modelId: string): void {
    this.fleetService.getActiveHold(modelId).subscribe({
      next: (res) => {
        if (res?.active_hold) {
          this.applyActiveHold(res.active_hold);
        } else if (res?.expired_hold) {
          this.expiredHoldNotice.set(
            `Your previous 10-minute hold (${res.expired_hold.booking_reference_code}) expired. Tap Rebook to start a fresh reservation.`
          );
        }
      },
      error: () => {}
    });
  }

  private applyActiveHold(hold: any): void {
    this.activeHold.set(hold);
    this.expiredHoldNotice.set(null);
    if (hold.hold_expires_at) {
      this.startHoldCountdown(hold.hold_expires_at);
    } else if (hold.remaining_seconds) {
      this.startHoldCountdown(new Date(Date.now() + Number(hold.remaining_seconds) * 1000).toISOString());
    }
  }

  private startHoldCountdown(expiresAtIso: string): void {
    this.stopHoldCountdown();
    const updateTick = () => {
      const rem = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000));
      this.holdRemainingSeconds.set(rem);
      if (rem <= 0) {
        this.stopHoldCountdown();
        const oldHold = this.activeHold();
        if (oldHold) {
          this.activeHold.set(null);
          this.expiredHoldNotice.set(
            `Your 10-minute reservation hold (${oldHold.booking_reference_code}) has expired. Tap Rebook Same Selection to reserve again.`
          );
        }
      }
    };
    updateTick();
    if (typeof window !== 'undefined') {
      this.holdCountdownTimer = setInterval(updateTick, 1000);
    }
  }

  private stopHoldCountdown(): void {
    if (this.holdCountdownTimer) {
      clearInterval(this.holdCountdownTimer);
      this.holdCountdownTimer = null;
    }
  }

  syncLockedBaseHub(): void {
    const stationed = this.stationedHubsForVehicle();
    if (stationed.length === 0) return;

    const current = this.pickupHub();
    const matched = stationed.find(h => h.id === current || (h as any).branch_code === current);
    const chosen = matched ? matched.id : stationed[0].id;

    if (this.pickupHub() !== chosen) {
      this.pickupHub.set(chosen);
    }
    this.dropoffHub.set(chosen);
    this.loadDynamicAddonsForSelection();
    this.scheduleAvailabilityCalendarFetch();
    this.scheduleQuoteRefresh();
  }

  scheduleAvailabilityCalendarFetch(): void {
    const mId = this.vehicle()?.id;
    if (!mId) return;
    if (this.availabilityTimer) clearTimeout(this.availabilityTimer);
    this.availabilityTimer = setTimeout(() => this.loadModelAvailabilityData(), 60);
  }

  loadModelAvailabilityData(): void {
    const mId = this.vehicle()?.id;
    if (!mId) return;
    const hubId = this.pickupHub() || undefined;
    const from = getTodayIstIso();
    const to = addDaysIstIso(from, 90);

    this.fleetService.getAvailabilityCalendar(mId, { hubId, from, to }).subscribe({
      next: (res) => {
        if (res?.success) {
          this.unavailableDates.set(res.unavailable_dates || []);
          this.dateAvailability.set(res.date_availability || {});
        }
      },
      error: () => {}
    });

    this.fleetService.getModelDateAvailability(mId, {
      hub: hubId,
      from: this.pickupDate(),
      to: this.dropoffDate(),
      pickupTime: this.pickupTime(),
      dropoffTime: this.dropoffTime()
    }).subscribe({
      next: (res) => {
        if (res?.success && Array.isArray(res.hub_availability)) {
          this.liveHubAvailability.set(res.hub_availability);
        }
      },
      error: () => {}
    });
  }

  onCalendarRangeSelected(range: { startDate: string; endDate: string }): void {
    this.calendarValidationError.set(null);
    this.bookingError.set(null);
    this.onPickupDateChange(range.startDate);
    this.dropoffDate.set(range.endDate);
    this.scheduleAddonsRefresh();
    this.scheduleQuoteRefresh();
    this.scheduleAvailabilityCalendarFetch();
  }

  onCalendarValidationMessage(msg: string | null): void {
    this.calendarValidationError.set(msg);
  }

  scheduleAddonsRefresh(): void {
    if (this.addonsTimer) clearTimeout(this.addonsTimer);
    this.addonsTimer = setTimeout(() => this.loadDynamicAddonsForSelection(), 120);
  }

  loadDynamicAddonsForSelection(): void {
    const branchId = this.pickupHub() || undefined;
    const pDate = this.pickupDate();
    const dDate = this.dropoffDate();
    const pTime = this.pickupTime() || '10:00';
    const dTime = this.dropoffTime() || '18:00';
    const from = pDate ? `${pDate}T${pTime}:00+05:30` : undefined;
    const to = dDate ? `${dDate}T${dTime}:00+05:30` : undefined;
    const v = this.vehicle();
    const vehicleType = v?.category || undefined;

    this.fleetService.getAddOns({ branchId, from, to, vehicleType }).subscribe({
      next: (addons) => {
        const activeAddons = (addons || []).filter(a => a.is_available !== false);
        this.availableAddons.set(activeAddons);

        const currQty = { ...this.selectedAddonQuantities() };
        let changed = false;
        let droppedNames = false;
        for (const [id, qty] of Object.entries(currQty)) {
          const item = activeAddons.find(a => a.id === id);
          if (!item) {
            delete currQty[id];
            changed = true;
            droppedNames = true;
            continue;
          }
          const maxAllowed = this.getMaxSelectableQty(item);
          if (qty > maxAllowed) {
            if (maxAllowed <= 0) delete currQty[id];
            else currQty[id] = maxAllowed;
            changed = true;
          }
        }
        if (changed) {
          this.selectedAddonQuantities.set(currQty);
          if (droppedNames && this.isDraftRestored()) {
            this.draftNotice.set('Some add-ons in your saved draft were unavailable and were updated.');
          }
        }
        this.scheduleQuoteRefresh();
      },
      error: () => {}
    });
  }

  scheduleQuoteRefresh(): void {
    if (this.quoteTimer) clearTimeout(this.quoteTimer);
    this.quoteTimer = setTimeout(() => this.refreshServerQuote(), 80);
  }

  refreshServerQuote(): void {
    const v = this.vehicle();
    const branchId = this.pickupHub();
    const pDate = this.pickupDate();
    const dDate = this.dropoffDate();
    if (!v || !branchId || !pDate || !dDate || dDate < pDate) return;
    if (pDate === dDate && (this.dropoffTime() || '18:00') <= (this.pickupTime() || '10:00')) return;

    const quoteKey = this.currentQuoteKey();
    const addonsPayload = Object.entries(this.selectedAddonQuantities())
      .filter(([, q]) => q > 0)
      .map(([addon_id, quantity]) => ({ addon_id, quantity }));

    this.isQuoting.set(true);
    this.fleetService.quoteBooking({
      ...(this.selectedPhysicalVehicleId() ? { vehicle_id: this.selectedPhysicalVehicleId() } : {}),
      model_id: v.id,
      pickup_hub: branchId,
      pickup_date: pDate,
      dropoff_date: dDate,
      pickup_time: this.pickupTime() || '10:00',
      dropoff_time: this.dropoffTime() || '18:00',
      plan_id: this.selectedPlanId() || undefined,
      protection_tier: this.protectionTier(),
      deposit_option: this.depositOption(),
      wantsDelivery: this.wantsDelivery(),
      delivery_address: this.wantsDelivery() ? this.deliveryAddress() : '',
      addons: addonsPayload
    }).subscribe({
      next: (res) => {
        this.isQuoting.set(false);
        if (res.success && res.pricing && quoteKey === this.currentQuoteKey()) {
          this.serverQuote.set({ ...res.pricing, __quoteKey: quoteKey });
        }
      },
      error: (err) => {
        this.isQuoting.set(false);
        if (err?.status >= 400) {
          this.logFunnel('quote_failed', this.currentStep(), { message: err?.error?.message || 'Quote failed' });
        }
      }
    });
  }

  onPickupHubChange(hubId: string): void {
    this.pickupHub.set(hubId);
    this.dropoffHub.set(hubId);
    this.serverQuote.set(null);
    this.bookingError.set(null);
    this.loadDynamicAddonsForSelection();
    this.scheduleAvailabilityCalendarFetch();
    this.scheduleQuoteRefresh();
  }

  loadVehicleData(id: string): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.fleetService.getFleet().subscribe({
      next: (fleet) => {
        this.allFleetModels.set(fleet || []);
        const found = fleet.find(v => v.id === id || v.name.toLowerCase().includes(id.toLowerCase()));
        if (found) {
          this.vehicle.set(found);
          this.vehicleId.set(found.id);
          const firstImg = this.galleryImages()[0]?.image_url || found.image || '';
          this.activeImageUrl.set(firstImg);
          this.activeImageIndex.set(0);
          this.syncLockedBaseHub();
        } else {
          this.loadError.set('Vehicle could not be found in the active fleet.');
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.loadError.set('Unable to load vehicle details right now. Please check your connection and retry.');
      }
    });
  }

  retryLoad(): void {
    this.loadVehicleData(this.vehicleId());
  }

  previousImage(): void {
    const imgs = this.galleryImages();
    if (!imgs.length) return;
    const nextIdx = (this.activeImageIndex() - 1 + imgs.length) % imgs.length;
    this.activeImageIndex.set(nextIdx);
    this.activeImageUrl.set(imgs[nextIdx].image_url);
  }

  nextImage(): void {
    const imgs = this.galleryImages();
    if (!imgs.length) return;
    const nextIdx = (this.activeImageIndex() + 1) % imgs.length;
    this.activeImageIndex.set(nextIdx);
    this.activeImageUrl.set(imgs[nextIdx].image_url);
  }

  selectImage(idx: number): void {
    const imgs = this.galleryImages();
    if (!imgs.length || !imgs[idx]) return;
    this.activeImageIndex.set(idx);
    this.activeImageUrl.set(imgs[idx].image_url);
  }

  openLightbox(idx?: number): void {
    if (idx !== undefined) {
      this.selectImage(idx);
    }
    this.lightboxOpen.set(true);
  }

  closeLightbox(): void {
    this.lightboxOpen.set(false);
  }

  togglePolicyAccordion(panel: 'fuel' | 'cancellation' | 'eligibility'): void {
    this.openPolicyAccordion.set(this.openPolicyAccordion() === panel ? null : panel);
  }

  onPickupDateChange(newPickupDate: string): void {
    if (!newPickupDate) return;
    this.pickupDate.set(newPickupDate);

    if (newPickupDate === getTodayIstIso()) {
      const nextValid = this.getNextValidTimeSlot(newPickupDate);
      const currTime = this.pickupTime();
      if (this.isTimeSlotDisabled(currTime, 'pickup')) {
        this.pickupTime.set(nextValid);
      }
    }

    if (!this.dropoffDate() || this.dropoffDate() < newPickupDate) {
      this.dropoffDate.set(addDaysIstIso(newPickupDate, 2));
    }

    if (this.dropoffDate() === newPickupDate && this.dropoffTime() <= this.pickupTime()) {
      this.dropoffTime.set('22:00');
    }

    this.scheduleAddonsRefresh();
    this.scheduleAvailabilityCalendarFetch();
    this.scheduleQuoteRefresh();
  }

  onDropoffDateChange(newDropoffDate: string): void {
    if (!newDropoffDate) return;
    this.dropoffDate.set(newDropoffDate);
    if (newDropoffDate === this.pickupDate() && this.dropoffTime() <= this.pickupTime()) {
      const slots = this.filteredTimeSlots();
      const idx = slots.indexOf(this.pickupTime());
      this.dropoffTime.set(slots[Math.min(idx + 2, slots.length - 1)] || '22:00');
    }
    this.scheduleAddonsRefresh();
    this.scheduleAvailabilityCalendarFetch();
    this.scheduleQuoteRefresh();
  }

  goToStep(step: number): void {
    if (step > 1 && !this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }

    const mappedStep = (step === 3 && this.isKycApproved()) ? 4 : step;

    if (mappedStep <= this.currentStep()) {
      this.currentStep.set(mappedStep);
      this.bookingError.set(null);
      if (mappedStep > 1 && this.isDraftRestored()) {
        this.dismissDraftBanner();
      }
      this.logFunnel('step_viewed', mappedStep);
      return;
    }
    if (this.validateCurrentStep()) {
      this.currentStep.set(mappedStep);
      this.bookingError.set(null);
      if (mappedStep > 1 && this.isDraftRestored()) {
        this.dismissDraftBanner();
      }
      this.logFunnel('step_viewed', mappedStep);
    }
  }

  nextStep(): void {
    if (!this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }

    if (this.validateCurrentStep()) {
      this.bookingError.set(null);
      const curr = this.currentStep();
      let target = curr + 1;
      if (curr === 2 && this.isKycApproved()) {
        target = 4; // Verified drivers go straight from Add-ons to Review & Pay
      }
      this.currentStep.set(Math.min(4, target));
      if (this.isDraftRestored()) {
        this.dismissDraftBanner();
      }
      this.logFunnel('step_viewed', this.currentStep());
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 180, behavior: 'smooth' });
      }
    }
  }

  prevStep(): void {
    const curr = this.currentStep();
    if (curr === 4 && this.isKycApproved()) {
      this.currentStep.set(2);
    } else {
      this.currentStep.update(s => Math.max(1, s - 1));
    }
    this.bookingError.set(null);
  }

  private getCityFromPincodePrefix(pin: string): string | null {
    const clean = (pin || '').trim();
    if (!/^\d{6}$/.test(clean)) return null;
    if (clean.startsWith('380') || clean.startsWith('382')) return 'Ahmedabad';
    if (clean.startsWith('400')) return 'Mumbai';
    if (clean.startsWith('411')) return 'Pune';
    if (clean.startsWith('302')) return 'Jaipur';
    if (clean.startsWith('110')) return 'Delhi';
    if (clean.startsWith('122')) return 'Gurugram';
    if (clean.startsWith('201')) return 'Noida';
    if (clean.startsWith('560')) return 'Bengaluru';
    if (clean.startsWith('500')) return 'Hyderabad';
    if (clean.startsWith('600')) return 'Chennai';
    if (clean.startsWith('403')) return 'Goa';
    return null;
  }

  validateDriverEligibility(): string | null {
    const dob = this.driverDob().trim();
    if (!dob) {
      return 'Date of birth is required to verify you meet the minimum driver age (21+ years).';
    }
    const age = computeAgeAtDate(dob, this.pickupDate() || getTodayIstIso());
    if (isNaN(age) || age < 21) {
      return 'Driver must be at least 21 years old on the pick-up date.';
    }
    const expiry = this.drivingLicenseExpiry().trim();
    const retDate = this.dropoffDate().trim();
    if (expiry && retDate && expiry < retDate) {
      return 'Your driving licence expires before the return date. Please update a valid licence covering the full rental period.';
    }
    return null;
  }

  validateCurrentStep(): boolean {
    const step = this.currentStep();
    this.bookingError.set(null);

    if (step === 1) {
      if (!this.pickupHub()) {
        this.bookingError.set('Please select a pick-up Transit Hub.');
        return false;
      }
      if (this.calendarValidationError()) {
        this.bookingError.set(this.calendarValidationError());
        return false;
      }
      if (this.wantsDelivery()) {
        const hubCity = this.pickupHubCity();
        const addr = (this.deliveryAddress() || '').trim();
        if (!addr || addr.length < 5) {
          this.bookingError.set('Please enter your complete local street address in the pick-up hub city.');
          return false;
        }
        const lower = addr.toLowerCase();
        const knownOtherCities = [
          ...this.hubs().map(h => h.city),
          'Ahmedabad', 'Mumbai', 'Pune', 'Jaipur', 'Delhi', 'Gurugram', 'Noida',
          'Bengaluru', 'Bangalore', 'Hyderabad', 'Chennai', 'Goa', 'Manali',
          'Leh', 'Udaipur', 'Chandigarh', 'Kolkata', 'Surat', 'Kochi'
        ].filter(Boolean);
        const conflictingCity = knownOtherCities.find(
          c => c.toLowerCase() !== hubCity.toLowerCase() && lower.includes(c.toLowerCase())
        );
        if (conflictingCity) {
          this.bookingError.set(`Address mentions ${conflictingCity}, outside the pick-up hub city (${hubCity}).`);
          return false;
        }
        const pin = (this.deliveryPincode() || '').trim();
        if (!/^\d{6}$/.test(pin)) {
          this.bookingError.set('Enter a valid 6-digit pincode inside your pick-up hub city for doorstep delivery.');
          return false;
        }
        const pinCity = this.getCityFromPincodePrefix(pin);
        if (pinCity && hubCity && pinCity.toLowerCase() !== hubCity.toLowerCase()) {
          this.bookingError.set(
            `Delivery pincode ${pin} is outside ${hubCity}. Local doorstep delivery is only available within ${hubCity}.`
          );
          return false;
        }
      }
      if (!this.pickupDate() || !this.dropoffDate()) {
        this.bookingError.set('Please select both pick-up and return dates.');
        return false;
      }
      const start = new Date(`${this.pickupDate()}T${this.pickupTime() || '10:00'}:00+05:30`);
      const end = new Date(`${this.dropoffDate()}T${this.dropoffTime() || '18:00'}:00+05:30`);
      if (end <= start) {
        this.bookingError.set('Return date and time must be after pick-up date and time.');
        return false;
      }
      const unavail = new Set(this.unavailableDates());
      let cursor = this.pickupDate();
      let spanGuard = 0;
      while (cursor <= this.dropoffDate() && spanGuard < 95) {
        spanGuard += 1;
        if (unavail.has(cursor)) {
          this.bookingError.set(`Selected window includes unavailable date (${cursor}). Please adjust your dates.`);
          return false;
        }
        cursor = addDaysIstIso(cursor, 1);
      }
      if (this.rentalDays() > 90) {
        this.bookingError.set('Maximum rental duration is 90 days.');
        return false;
      }
      return true;
    }

    if (step === 2) {
      for (const item of this.selectedAddonItems()) {
        if (item.available_quantity !== undefined && item.quantity > Number(item.available_quantity)) {
          this.bookingError.set(`Only ${item.available_quantity} unit(s) of ${item.item_name} remain available at this hub for your dates.`);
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

      if (!this.driverFullName().trim() || !this.driverPhone().trim()) {
        this.bookingError.set('Please enter Driver Name and Contact Phone Number.');
        return false;
      }
      const eligErr = this.validateDriverEligibility();
      if (eligErr) {
        this.bookingError.set(eligErr);
        return false;
      }
      const dlCleaned = this.drivingLicenseNumber().trim().toUpperCase().replace(/[\s\-_\/]/g, '');
      const dlRegex = /^[A-Z]{2}[0-9]{2}[0-9A-Z]{4,14}$/;
      if (!dlRegex.test(dlCleaned)) {
        this.bookingError.set('Enter a valid Indian Driving Licence number (e.g., GJ0120201234567).');
        return false;
      }
      if (!this.dlFrontUrl()) {
        this.bookingError.set('Please upload your Driving Licence Front side photo.');
        return false;
      }
      return true;
    }

    if (step === 4) {
      const eligErr = this.validateDriverEligibility();
      if (eligErr) {
        this.bookingError.set(eligErr);
        return false;
      }
      if (!this.termsAccepted()) {
        this.bookingError.set('Please accept the rental agreement, cancellation & security policy to continue.');
        return false;
      }
      return true;
    }

    return true;
  }

  uploadDlPhoto(event: Event, type: 'front' | 'back'): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files.length) return;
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
        if (res.success && res.url) {
          if (type === 'front') this.dlFrontUrl.set(res.url);
          else this.dlBackUrl.set(res.url);
        }
        if (type === 'front') this.isUploadingFront.set(false);
        else this.isUploadingBack.set(false);
      },
      error: (err) => {
        this.bookingError.set(err.error?.message || `Failed to upload DL ${type} image.`);
        if (type === 'front') this.isUploadingFront.set(false);
        else this.isUploadingBack.set(false);
      }
    });
  }

  @HostListener('document:keydown.escape')
  handleEscapeKey(): void {
    if (this.lightboxOpen()) {
      this.closeLightbox();
    } else if (this.activeTimePicker()) {
      this.closeTimePicker();
    } else if (this.mobileSummaryExpanded()) {
      this.mobileSummaryExpanded.set(false);
    } else if (this.showSuccessModal()) {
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
    this.stopHoldCountdown();
    if (this.quoteTimer) clearTimeout(this.quoteTimer);
    if (this.addonsTimer) clearTimeout(this.addonsTimer);
    if (this.availabilityTimer) clearTimeout(this.availabilityTimer);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  async cancelActiveHold(): Promise<void> {
    const hold = this.activeHold();
    if (!hold?.booking_id) {
      this.activeHold.set(null);
      this.stopHoldCountdown();
      return;
    }
    this.isSubmitting.set(true);
    try {
      await firstValueFrom(this.fleetService.releaseHold(hold.booking_id));
    } catch {
      // ignore if already expired
    }
    this.isSubmitting.set(false);
    this.stopHoldCountdown();
    this.activeHold.set(null);
    this.paymentDismissedMessage.set(null);
    this.bookingError.set(null);
  }

  async rebookExpiredSelection(): Promise<void> {
    this.expiredHoldNotice.set(null);
    this.paymentDismissedMessage.set(null);
    this.bookingError.set(null);
    await this.handleBookingSubmit(false);
  }

  async resumeExistingHoldPayment(useSandbox: boolean = false): Promise<void> {
    const hold = this.activeHold();
    if (!hold) {
      await this.handleBookingSubmit(useSandbox);
      return;
    }
    if (this.holdRemainingSeconds() <= 0) {
      await this.rebookExpiredSelection();
      return;
    }

    this.isSubmitting.set(true);
    this.bookingError.set(null);
    this.paymentDismissedMessage.set(null);
    await this.executePaymentForHold(hold, useSandbox);
  }

  async handleBookingSubmit(useSandbox: boolean = false): Promise<void> {
    if (!this.authService.isLoggedIn()) {
      const vId = this.vehicleId();
      this.router.navigate(['/login'], { queryParams: { returnUrl: `/fleet/${vId}` } });
      return;
    }

    this.currentStep.set(4);
    if (!this.validateCurrentStep()) return;

    // If an active hold still has remaining time, reuse it instead of creating a duplicate hold
    if (this.activeHold() && this.holdRemainingSeconds() > 0) {
      await this.resumeExistingHoldPayment(useSandbox);
      return;
    }

    this.isSubmitting.set(true);
    this.bookingError.set(null);
    this.expiredHoldNotice.set(null);
    this.paymentDismissedMessage.set(null);

    const holdPayload = {
      ...(this.selectedPhysicalVehicleId() ? { vehicle_id: this.selectedPhysicalVehicleId() } : {}),
      model_id: this.vehicle()?.id || this.vehicleId(),
      pickup_hub: this.pickupHub(),
      pickup_city: this.pickupHubCity(),
      drop_hub: this.pickupHub(),
      delivery_pincode: this.wantsDelivery() ? this.deliveryPincode() : '',
      delivery_address: this.wantsDelivery() ? this.deliveryAddress() : '',
      wantsDelivery: this.wantsDelivery(),
      pickup_date: this.pickupDate(),
      dropoff_date: this.dropoffDate(),
      pickup_time: this.pickupTime() || '10:00',
      dropoff_time: this.dropoffTime() || '18:00',
      deposit_option: this.depositOption(),
      protection_tier: this.protectionTier(),
      plan_id: this.selectedPlanId(),
      addons: this.selectedAddonItems().map(i => ({ addon_id: i.id, quantity: i.quantity })),
      selected_addons: this.selectedAddonItems().map(i => ({ addon_id: i.id, quantity: i.quantity })),
      date_of_birth: this.driverDob() || undefined,
      driving_license: {
        license_number: this.drivingLicenseNumber(),
        expiry_date: this.drivingLicenseExpiry(),
        issuing_state: this.drivingLicenseState(),
        front_image_url: this.dlFrontUrl(),
        back_image_url: this.dlBackUrl()
      },
      co_driver_name: this.showCoDriver() ? this.coDriverName() : undefined,
      co_driver_phone: this.showCoDriver() ? this.coDriverPhone() : undefined,
      special_requests: this.specialRequests()
    };

    try {
      const holdRes = await firstValueFrom(this.fleetService.reserveHold(holdPayload));
      this.applyActiveHold(holdRes);
      await this.executePaymentForHold(holdRes, useSandbox);
    } catch (holdErr: any) {
      this.isSubmitting.set(false);
      this.bookingError.set(holdErr.error?.message || 'Selected vehicle could not be reserved at this time. Please check availability.');
    }
  }

  private async executePaymentForHold(holdRes: any, useSandbox: boolean): Promise<void> {
    const vehicleTitle = `${this.vehicle()?.brand || ''} ${this.vehicle()?.model_name || 'DriveMate Vehicle'}`.trim();
    const authoritativeTotal = holdRes?.pricing?.grand_total || this.grandTotal();
    const razorpayOrderId = holdRes?.razorpay?.order_id;
    let paymentResponse: any;

    try {
      if (useSandbox) {
        paymentResponse = await this.paymentService.simulateTestPayment({
          amount: authoritativeTotal,
          order_id: razorpayOrderId,
          description: `Self-Drive Rental: ${vehicleTitle}`
        });
      } else {
        paymentResponse = await this.paymentService.launchRazorpayCheckout({
          amount: authoritativeTotal,
          description: `Self-Drive Rental: ${vehicleTitle}`,
          order_id: razorpayOrderId || undefined,
          prefill: {
            name: this.driverFullName() || undefined,
            email: this.driverEmail() || undefined,
            contact: this.driverPhone() || undefined
          },
          notes: {
            booking_reference: holdRes.booking_reference_code,
            vehicle: vehicleTitle,
            hub: this.pickupHub(),
            duration_days: holdRes.pricing?.rental_days || this.effectiveRentalDays()
          }
        });
      }
    } catch (payErr: any) {
      // Do NOT auto-release hold! Keep the 10-min hold alive with countdown + Retry/Resume button.
      this.isSubmitting.set(false);
      const errMsg = payErr?.message || 'Payment window dismissed or failed before completion.';
      this.paymentDismissedMessage.set(errMsg);
      this.bookingError.set(null);
      this.logFunnel('payment_dismissed', 4, { reason: errMsg, amount: authoritativeTotal });
      return;
    }

    try {
      const confirmPayload = {
        booking_id: holdRes.booking_id,
        booking_reference_code: holdRes.booking_reference_code,
        payment_id: paymentResponse.razorpay_payment_id,
        razorpay_payment_id: paymentResponse.razorpay_payment_id,
        razorpay_order_id: paymentResponse.razorpay_order_id || razorpayOrderId,
        razorpay_signature: paymentResponse.razorpay_signature,
        date_of_birth: this.driverDob() || undefined,
        driving_license: {
          license_number: this.drivingLicenseNumber(),
          expiry_date: this.drivingLicenseExpiry(),
          issuing_state: this.drivingLicenseState(),
          front_image_url: this.dlFrontUrl(),
          back_image_url: this.dlBackUrl()
        },
        co_driver_name: this.showCoDriver() ? this.coDriverName() : undefined,
        co_driver_phone: this.showCoDriver() ? this.coDriverPhone() : undefined,
        special_requests: this.specialRequests()
      };

      const confirmRes = await firstValueFrom(this.fleetService.confirmBooking(confirmPayload));

      this.isSubmitting.set(false);
      this.stopHoldCountdown();
      this.activeHold.set(null);
      this.confirmedBooking.set(confirmRes.booking);
      this.bookingReferenceNumber.set(confirmRes.booking_reference_code || confirmRes.booking?.booking_reference_code || holdRes.booking_reference_code);
      this.currentStep.set(5);
      this.showSuccessModal.set(true);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = 'hidden';
      }
      this.clearDraft();
      this.isDraftRestored.set(false);
    } catch (err: any) {
      this.isSubmitting.set(false);
      this.bookingError.set(err.error?.message || err.message || 'Booking confirmation encountered an error. Support has been alerted.');
    }
  }

  downloadBookingCalendarIcs(): void {
    const v = this.vehicle();
    const hub = this.pickupHubObj();
    const ref = this.bookingReferenceNumber() || 'DRIVEMATE';
    const startDt = new Date(`${this.pickupDate()}T${this.pickupTime() || '10:00'}:00+05:30`);
    const endDt = new Date(`${this.dropoffDate()}T${this.dropoffTime() || '18:00'}:00+05:30`);

    const toIcsUtc = (d: Date): string => {
      return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    };

    const escapeIcs = (str: string) =>
      String(str || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//DriveMate//Self-Drive Reservation//EN',
      'BEGIN:VEVENT',
      `UID:${ref}@drivemate.in`,
      `DTSTAMP:${toIcsUtc(new Date())}`,
      `DTSTART:${toIcsUtc(startDt)}`,
      `DTEND:${toIcsUtc(endDt)}`,
      `SUMMARY:${escapeIcs(`DriveMate Rental: ${v?.brand || ''} ${v?.model_name || ''} (${ref})`.trim())}`,
      `LOCATION:${escapeIcs(`${hub?.name || ''} - ${hub?.address || ''}, ${hub?.city || ''}`.trim())}`,
      `DESCRIPTION:${escapeIcs(`Booking Ref: ${ref}\\nHub Hours: ${this.pickupHubHoursLabel()}\\nCoverage: ${this.selectedPlan()?.name || 'Standard Cover'}\\nDL: ${this.maskedDlDisplay()}`)}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ];

    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `drivemate-${ref}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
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
