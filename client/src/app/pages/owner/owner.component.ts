import { Component, OnInit, AfterViewInit, ViewChild, ElementRef, HostListener, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import {
  OwnerService,
  OwnerAnalytics,
  FleetMeta,
  FleetModelOption,
  FleetBranchOption,
  CreateVehiclePayload,
  BranchPayload
} from '../../services/owner.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-owner',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './owner.component.html',
  styleUrl: './owner.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OwnerComponent implements OnInit, AfterViewInit {
  private ownerService = inject(OwnerService);
  authService = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  activeTab = signal<'overview' | 'fleet' | 'branches' | 'bookings' | 'packages' | 'addons' | 'customers' | 'dispatches'>('overview');
  @ViewChild('tabsContainer') tabsContainer?: ElementRef<HTMLDivElement>;
  canScrollLeft = signal<boolean>(false);
  canScrollRight = signal<boolean>(false);

  analytics = signal<OwnerAnalytics | null>(null);
  fleet = signal<any[]>([]);
  branches = signal<any[]>([]);
  bookings = signal<any[]>([]);
  packages = signal<any[]>([]);
  addons = signal<any[]>([]);
  protectionPlans = signal<any[]>([]);
  pricingAuditLogs = signal<any[]>([]);
  customers = signal<any[]>([]);
  dispatches = signal<any[]>([]);
  originalVehicleBranchId = signal<string>('');
  vehicleTransferReason = signal<string>('');

  // Drag-and-drop state
  draggingPlanId = signal<string | null>(null);
  draggingAddonId = signal<string | null>(null);

  // Protection Plan Modal State
  protectionModalOpen = signal<boolean>(false);
  isEditingProtection = signal<boolean>(false);
  editingProtectionId = signal<string | null>(null);
  editingPlanWasDefault = signal<boolean>(false);
  isSavingProtection = signal<boolean>(false);
  protectionFormError = signal<string | null>(null);

  protectionFormData = {
    name: '',
    short_description: '',
    description: '',
    coverage_bullets_text: '',
    price_per_day: 0 as any,
    is_default: false,
    is_popular: false,
    is_active: true,
    replacement_default_plan_id: ''
  };

  billingGraceMinutes = signal<number>(60);
  isSavingBillingGrace = signal<boolean>(false);

  // Add-ons Catalog Filters & State
  addonSearch = signal<string>('');
  addonCategoryFilter = signal<string>('all');
  addonStatusFilter = signal<string>('all');
  addonModalOpen = signal<boolean>(false);
  isEditingAddon = signal<boolean>(false);
  editingAddonId = signal<string | null>(null);
  isSavingAddon = signal<boolean>(false);
  addonFormError = signal<string | null>(null);
  confirmingDeleteAddonId = signal<string | null>(null);
  isDeletingAddonId = signal<string | null>(null);

  addonFormData = {
    item_name: '',
    category: 'outdoor',
    pricing_type: 'per_day' as 'per_day' | 'flat',
    daily_rental_rate: null as any,
    max_quantity_per_booking: 5 as any,
    low_stock_threshold: 2 as any,
    applicable_vehicle_types_text: '',
    short_description: '',
    description: '',
    image_url: '',
    icon_name: '⛺',
    is_available: true
  };

  // Per-Hub Stock Editor Modal State
  stockModalOpen = signal<boolean>(false);
  stockEditingAddon = signal<any | null>(null);
  stockBranchValues = signal<Record<string, number>>({});
  isSavingStock = signal<boolean>(false);
  stockFormError = signal<string | null>(null);

  // Fleet Control Filters & Metadata
  fleetMeta = signal<FleetMeta>({ models: [], branches: [], categories: [] });
  fleetSearch = signal<string>('');
  fleetStatusFilter = signal<string>('all');
  fleetBranchFilter = signal<string>('all');

  // Branch Control Filters & State
  branchSearch = signal<string>('');
  branchCityFilter = signal<string>('all');
  branchStatusFilter = signal<string>('all');

  hubCities = computed(() => {
    const set = new Set<string>();
    this.branches().forEach(b => {
      if (b.city) set.add(b.city);
    });
    return Array.from(set).sort();
  });

  // Computed Filtered Branches
  filteredBranches = computed(() => {
    let list = this.branches();
    const query = this.branchSearch().toLowerCase().trim();
    const city = this.branchCityFilter();
    const status = this.branchStatusFilter();

    if (query) {
      list = list.filter(b =>
        (b.branch_name && b.branch_name.toLowerCase().includes(query)) ||
        (b.branch_code && b.branch_code.toLowerCase().includes(query)) ||
        (b.city && b.city.toLowerCase().includes(query)) ||
        (b.state && b.state.toLowerCase().includes(query)) ||
        (b.street_address && b.street_address.toLowerCase().includes(query))
      );
    }

    if (city !== 'all') {
      list = list.filter(b => b.city === city);
    }

    if (status !== 'all') {
      const isActive = status === 'active';
      list = list.filter(b => b.is_active === isActive);
    }

    return list;
  });

  // Branch Stats Computed
  branchStats = computed(() => {
    const all = this.branches();
    const totalVehicles = all.reduce((sum, b) => sum + (b.vehicle_count || 0), 0);
    return {
      total: all.length,
      active: all.filter(b => b.is_active).length,
      inactive: all.filter(b => !b.is_active).length,
      total_stationed_vehicles: totalVehicles
    };
  });

  // Branch Modal State
  branchModalOpen = signal<boolean>(false);
  isEditingBranch = signal<boolean>(false);
  editingBranchId = signal<string | null>(null);
  isSavingBranch = signal<boolean>(false);
  branchFormError = signal<string | null>(null);

  branchFormData: BranchPayload = {
    branch_name: '',
    branch_code: '',
    city: '',
    state: '',
    country: 'India',
    street_address: '',
    postal_code: '',
    contact_phone: '+91 7984622267',
    contact_email: '',
    maps_url: '',
    open_time: '08:00',
    close_time: '23:00',
    delivery_fee: 0,
    is_active: true
  };

  // Branch Delete Modal State
  deleteBranchConfirmOpen = signal<boolean>(false);
  branchToDelete = signal<any | null>(null);
  isDeletingBranch = signal<boolean>(false);

  // Bookings Control Filters & State
  bookingSearch = signal<string>('');
  bookingStatusFilter = signal<string>('all');
  bookingHubFilter = signal<string>('all');
  bookingPaymentFilter = signal<string>('all');

  // Computed Filtered Bookings
  filteredBookings = computed(() => {
    let list = this.bookings();
    const query = this.bookingSearch().toLowerCase().trim();
    const status = this.bookingStatusFilter();
    const hub = this.bookingHubFilter();
    const payment = this.bookingPaymentFilter();

    if (query) {
      list = list.filter(b =>
        (b.booking_reference_code && b.booking_reference_code.toLowerCase().includes(query)) ||
        (b.user?.first_name && b.user.first_name.toLowerCase().includes(query)) ||
        (b.user?.last_name && b.user.last_name.toLowerCase().includes(query)) ||
        (b.user?.email && b.user.email.toLowerCase().includes(query)) ||
        (b.user?.phone_number && b.user.phone_number.toLowerCase().includes(query)) ||
        (b.package?.title && b.package.title.toLowerCase().includes(query)) ||
        (b.origin_branch?.branch_name && b.origin_branch.branch_name.toLowerCase().includes(query)) ||
        (b.origin_branch?.city && b.origin_branch.city.toLowerCase().includes(query)) ||
        (b.assigned_vehicle?.registration_plate && b.assigned_vehicle.registration_plate.toLowerCase().includes(query)) ||
        (b.assigned_vehicle?.model_name && b.assigned_vehicle.model_name.toLowerCase().includes(query))
      );
    }

    if (status !== 'all') {
      list = list.filter(b => b.booking_status === status);
    }

    if (hub !== 'all') {
      list = list.filter(b => b.origin_branch_id === hub || b.origin_branch?.id === hub || b.origin_branch?.city === hub);
    }

    if (payment !== 'all') {
      list = list.filter(b => b.payment_status === payment);
    }

    return list;
  });

  // Booking Stats Computed
  bookingStats = computed(() => {
    const all = this.bookings();
    const confirmed = all.filter(b => b.booking_status === 'confirmed').length;
    const inProgress = all.filter(b => b.booking_status === 'in_progress').length;
    const pending = all.filter(b => b.booking_status === 'pending').length;
    const completed = all.filter(b => b.booking_status === 'completed').length;
    const cancelled = all.filter(b => b.booking_status === 'cancelled').length;
    const totalRev = all.filter(b => b.payment_status === 'paid' || b.payment_status === 'completed').reduce((sum, b) => sum + (b.total_package_amount || 0), 0);
    const heldDeposits = all.filter(b => (b.booking_status === 'confirmed' || b.booking_status === 'in_progress') && b.security_deposit_amount).reduce((sum, b) => sum + (b.security_deposit_amount || 0), 0);

    return {
      total: all.length,
      confirmed,
      in_progress: inProgress,
      pending,
      completed,
      cancelled,
      total_revenue: totalRev,
      held_deposits: heldDeposits
    };
  });

  // Booking Dossier & Operations Modal State
  bookingDetailModalOpen = signal<boolean>(false);
  selectedBooking = signal<any | null>(null);
  bookingDetailActiveTab = signal<'dossier' | 'vehicle' | 'dispatch' | 'return' | 'refund' | 'invoice'>('dossier');
  isOperatingBooking = signal<boolean>(false);
  bookingOperationError = signal<string | null>(null);

  // Vehicle Allocation State
  vehicleToAssignId = signal<string>('');

  // Dispatch Form State
  dispatchFormData = {
    dispatch_odometer: 0,
    dispatch_fuel_percentage: 100,
    dispatch_remarks: '',
    dispatch_at: '',
    operator_notes: ''
  };

  // Return Check-In Form State
  returnFormData = {
    return_odometer: 0,
    return_fuel_percentage: 100,
    return_remarks: '',
    returned_at: '',
    excess_km_travelled: 0,
    excess_km_charge_amount: 0,
    late_return_hours: 0,
    late_return_fee_amount: 0,
    damage_deduction_amount: 0,
    damage_deduction_notes: '',
    vehicle_operational_status: 'available',
    operator_notes: ''
  };

  // Refund Settlement Form State
  refundFormData = {
    refund_amount: 0,
    refund_notes: '',
    deposit_settlement_status: 'refunded_full',
    payment_status: 'paid',
    operator_notes: ''
  };

  // Computed Filtered Fleet
  filteredFleet = computed(() => {
    let list = this.fleet();
    const query = this.fleetSearch().toLowerCase().trim();
    const status = this.fleetStatusFilter();
    const branch = this.fleetBranchFilter();

    if (query) {
      list = list.filter(v =>
        (v.registration_number && v.registration_number.toLowerCase().includes(query)) ||
        (v.vin && v.vin.toLowerCase().includes(query)) ||
        (v.model?.brand_name && v.model.brand_name.toLowerCase().includes(query)) ||
        (v.model?.model_name && v.model.model_name.toLowerCase().includes(query)) ||
        (v.category?.name && v.category.name.toLowerCase().includes(query)) ||
        (v.color && v.color.toLowerCase().includes(query))
      );
    }

    if (status !== 'all') {
      list = list.filter(v => v.current_status === status);
    }

    if (branch !== 'all') {
      list = list.filter(v => v.branch_id === branch || v.branch?.id === branch);
    }

    return list;
  });

  // Fleet Stats Computed
  fleetStats = computed(() => {
    const all = this.fleet();
    return {
      total: all.length,
      available: all.filter(v => v.current_status === 'available').length,
      rented: all.filter(v => v.current_status === 'rented').length,
      maintenance: all.filter(v => v.current_status === 'maintenance' || v.current_status === 'inspection').length,
      inactive: all.filter(v => v.current_status === 'inactive' || v.current_status === 'retired').length
    };
  });

  // --- User & Member Management Signals ---
  userSearch = signal<string>('');
  userRoleFilter = signal<string>('all');
  userStatusFilter = signal<string>('all');
  userKycFilter = signal<string>('all');

  // Filtered Users Computed
  filteredUsers = computed(() => {
    let list = this.customers();
    const query = this.userSearch().toLowerCase().trim();
    const role = this.userRoleFilter();
    const status = this.userStatusFilter();
    const kyc = this.userKycFilter();

    if (query) {
      list = list.filter(u =>
        (u.first_name && u.first_name.toLowerCase().includes(query)) ||
        (u.last_name && u.last_name.toLowerCase().includes(query)) ||
        (u.email && u.email.toLowerCase().includes(query)) ||
        (u.phone_number && u.phone_number.toLowerCase().includes(query)) ||
        (u.driving_license?.license_number && u.driving_license.license_number.toLowerCase().includes(query))
      );
    }

    if (role !== 'all') {
      list = list.filter(u => u.role === role);
    }

    if (status !== 'all') {
      list = list.filter(u => (u.account_status || 'active') === status);
    }

    if (kyc !== 'all') {
      list = list.filter(u => (u.kyc_status || 'pending') === kyc);
    }

    return list;
  });

  // User Stats Computed
  userStats = computed(() => {
    const all = this.customers();
    return {
      total: all.length,
      customers: all.filter(u => u.role === 'customer').length,
      staff_admins: all.filter(u => u.role === 'staff' || u.role === 'admin' || u.role === 'owner').length,
      verified_kyc: all.filter(u => u.kyc_status === 'verified').length,
      pending_kyc: all.filter(u => u.kyc_status === 'pending').length,
      rejected_kyc: all.filter(u => u.kyc_status === 'rejected').length,
      suspended_or_blocked: all.filter(u => u.account_status === 'suspended' || u.account_status === 'blocked').length
    };
  });

  // User Modals State
  userCreateModalOpen = signal<boolean>(false);
  userEditModalOpen = signal<boolean>(false);
  userPasswordModalOpen = signal<boolean>(false);
  userDeleteModalOpen = signal<boolean>(false);
  selectedUserForAction = signal<any | null>(null);

  isSavingUser = signal<boolean>(false);
  userFormError = signal<string | null>(null);
  passwordResetSuccess = signal<string | null>(null);

  // User Form Data
  userFormData = {
    first_name: '',
    last_name: '',
    email: '',
    phone_number: '',
    password: '',
    role: 'customer',
    account_status: 'active',
    kyc_status: 'pending',
    assigned_branch_id: ''
  };

  // Password Reset Form Data
  passwordResetData = {
    new_password: '',
    show_password: true
  };

  // --- Trips & Expeditions Management Signals & State ---
  packageSearch = signal<string>('');
  packageRegionFilter = signal<string>('all');
  packageDifficultyFilter = signal<string>('all');
  packageStatusFilter = signal<string>('all');

  // Filtered Packages Computed
  filteredPackages = computed(() => {
    let list = this.packages();
    const query = this.packageSearch().toLowerCase().trim();
    const region = this.packageRegionFilter();
    const difficulty = this.packageDifficultyFilter();
    const status = this.packageStatusFilter();

    if (query) {
      list = list.filter(p =>
        (p.title && p.title.toLowerCase().includes(query)) ||
        (p.destination_region && p.destination_region.toLowerCase().includes(query)) ||
        (p.overview && p.overview.toLowerCase().includes(query))
      );
    }

    if (region !== 'all') {
      list = list.filter(p => p.destination_region === region);
    }

    if (difficulty !== 'all') {
      list = list.filter(p => p.difficulty_level === difficulty);
    }

    if (status !== 'all') {
      const wantActive = status === 'active';
      list = list.filter(p => p.is_active === wantActive);
    }

    return list;
  });

  // Package Stats Computed
  packageStats = computed(() => {
    const all = this.packages();
    const totalSlots = all.reduce((sum, p) => sum + (p.departure_slots_count || p.departure_slots?.length || 0), 0);
    const totalBooked = all.reduce((sum, p) => sum + (p.total_travelers_booked || 0), 0);
    return {
      total: all.length,
      active: all.filter(p => p.is_active).length,
      inactive: all.filter(p => !p.is_active).length,
      featured: all.filter(p => p.is_featured).length,
      total_slots: totalSlots,
      total_travelers_booked: totalBooked
    };
  });

  // Package Regions list for filtering
  packageRegions = computed(() => {
    const set = new Set<string>();
    this.packages().forEach(p => {
      if (p.destination_region) set.add(p.destination_region);
    });
    return Array.from(set);
  });

  // --- Highway SOS Emergency Dispatches Filtering Signals ---
  sosSearch = signal<string>('');
  sosStatusFilter = signal<string>('all');
  sosZoneFilter = signal<string>('all');

  sosStats = computed(() => {
    const list = this.dispatches();
    const total = list.length;
    const active = list.filter(d => !['closed', 'cancelled', 'resolved'].includes(d.case_status || d.status)).length;
    const standardZone = list.filter(d => d.coverage_zone === 'standard' && !['closed', 'cancelled'].includes(d.case_status || d.status)).length;
    const bufferZone = list.filter(d => d.coverage_zone === 'buffer' && !['closed', 'cancelled'].includes(d.case_status || d.status)).length;
    const outOfRange = list.filter(d => d.coverage_zone === 'out_of_range' && !['closed', 'cancelled'].includes(d.case_status || d.status)).length;
    const resolved = list.filter(d => ['closed', 'handover_completed', 'refund_processed', 'resolved'].includes(d.case_status || d.status)).length;
    return { total, active, standardZone, bufferZone, outOfRange, resolved };
  });

  filteredDispatches = computed(() => {
    let list = this.dispatches();
    const query = this.sosSearch().toLowerCase().trim();
    const status = this.sosStatusFilter();
    const zone = this.sosZoneFilter();

    if (query) {
      list = list.filter(d =>
        (d.ticket_number && d.ticket_number.toLowerCase().includes(query)) ||
        (d.ticket_id && d.ticket_id.toLowerCase().includes(query)) ||
        (d.id && d.id.toLowerCase().includes(query)) ||
        (d.customer_name && d.customer_name.toLowerCase().includes(query)) ||
        (d.vehicle_plate && d.vehicle_plate.toLowerCase().includes(query)) ||
        (d.location_description && d.location_description.toLowerCase().includes(query)) ||
        (d.location_address && d.location_address.toLowerCase().includes(query)) ||
        (d.replacement_details?.assigned_employee_name && d.replacement_details.assigned_employee_name.toLowerCase().includes(query)) ||
        (d.mechanic_name && d.mechanic_name.toLowerCase().includes(query))
      );
    }

    if (zone !== 'all') {
      list = list.filter(d => d.coverage_zone === zone);
    }

    if (status !== 'all') {
      list = list.filter(d => (d.case_status || d.status) === status);
    }

    return list;
  });

  // Package Modal State
  packageModalOpen = signal<boolean>(false);
  isEditingPackage = signal<boolean>(false);
  editingPackageId = signal<string | null>(null);
  isSavingPackage = signal<boolean>(false);
  packageFormError = signal<string | null>(null);
  isUploadingPackageCover = signal<boolean>(false);
  packageCoverUploadError = signal<string | null>(null);
  packageModalTab = signal<'basic' | 'itinerary' | 'slots' | 'vehicles' | 'origins'>('basic');

  // Package Form Model
  packageFormData = {
    title: '',
    slug: '',
    destination_region: '',
    duration_days: null as any,
    duration_nights: null as any,
    difficulty_level: 'moderate',
    overview: '',
    inclusions_text: '',
    exclusions_text: '',
    base_price_per_person: null as any,
    min_travelers: 1,
    max_travelers: 10,
    is_featured: false,
    is_active: true,
    cover_image_url: ''
  };

  // Itinerary items in modal
  itineraryDays = signal<Array<{
    day_number: number;
    day_title: string;
    day_description: string;
    start_point: string;
    end_point: string;
    driving_distance_km: number;
    stay_type: string;
    meals_text: string;
  }>>([]);

  // Departure slots in modal
  packageDepartureSlots = signal<Array<{
    id?: string;
    origin_branch_id: string;
    start_date: string;
    end_date: string;
    max_capacity: number;
    booked_count?: number;
    status: string;
  }>>([]);

  // Eligible vehicle model IDs in modal
  selectedVehicleModels = signal<Array<{
    vehicle_model_id: string;
    is_recommended: boolean;
  }>>([]);

  // Origin branches in modal
  selectedOriginBranches = signal<Array<{
    branch_id: string;
    custom_base_price: number;
    estimated_distance_km: number;
  }>>([]);

  // Delete Package Modal State
  deletePackageConfirmOpen = signal<boolean>(false);
  packageToDelete = signal<any | null>(null);
  isDeletingPackage = signal<boolean>(false);
  packageDeleteError = signal<string | null>(null);

  // Add / Edit Vehicle Modal State
  vehicleModalOpen = signal<boolean>(false);
  isEditingVehicle = signal<boolean>(false);
  editingVehicleId = signal<string | null>(null);
  isSavingVehicle = signal<boolean>(false);
  vehicleFormError = signal<string | null>(null);

  // Multiple Vehicle Photos State (ImageKit & URLs)
  vehiclePhotos = signal<Array<{ url: string; is_primary?: boolean; name?: string; fileId?: string }>>([]);
  isUploadingPhotos = signal<boolean>(false);
  photoUploadError = signal<string | null>(null);
  photoLinkInput = signal<string>('');

  // Compliance Document Upload State
  isUploadingDoc = signal<{ [key: string]: boolean }>({});
  docUploadError = signal<string | null>(null);

  vehicleFormData: CreateVehiclePayload = {
    brand: '',
    model_name: '',
    model_year: new Date().getFullYear(),
    category_id: '',
    transmission_type: 'automatic',
    fuel_type: 'diesel',
    drivetrain: '4WD / 4x4',
    seating_capacity: 5,
    base_daily_rate: undefined,
    security_deposit_amount: undefined,
    image_url: '',
    images: [],
    branch_id: '',
    license_plate_number: '',
    vin_number: '',
    color: '',
    current_odometer_reading: 0,
    fuel_level_percentage: 100,
    operational_status: 'available',
    current_yard_location: '',
    // 1. Regulatory & Compliance
    insurance_policy_number: '',
    insurance_expiry_date: '',
    insurance_doc_url: '',
    permit_type: 'AITP (All-India Tourist Permit)',
    permit_number: '',
    permit_expiry_date: '',
    permit_doc_url: '',
    fitness_cert_expiry_date: '',
    fitness_doc_url: '',
    pollution_cert_expiry_date: '',
    puc_doc_url: '',
    rc_doc_url: '',
    // 2. Telematics & Hardware
    gps_device_imei: '',
    gps_vendor: 'Airtel IoT',
    fastag_tag_id: '',
    fastag_bank: 'ICICI Bank FASTag',
    speed_governor_limit_kmh: 80,
    // 3. Rental Pricing & Usage Constraints
    daily_km_limit: 300,
    excess_km_charge: 12,
    late_return_fee_hourly: 250,
    fuel_policy: 'same_to_same',
    // 4. Maintenance & Condition Logs
    next_service_odometer_km: undefined,
    next_service_due_date: '',
    existing_damage_log: ''
  };

  // Delete Confirmation Modal State
  deleteConfirmOpen = signal<boolean>(false);
  vehicleToDelete = signal<any | null>(null);
  isDeletingVehicle = signal<boolean>(false);

  isLoading = signal<boolean>(true);
  actionToast = signal<{ type: 'success' | 'error'; message: string } | null>(null);

  ngOnInit(): void {
    if (!this.authService.isLoggedIn() || !this.authService.isOwnerOrAdmin()) {
      this.router.navigate(['/login']);
      return;
    }

    // Default tab for admin is 'fleet' (operations) since executive analytics is owner-only
    if (this.authService.isAdmin() && this.activeTab() === 'overview') {
      this.activeTab.set('fleet');
    }

    this.route.queryParamMap.subscribe((params) => {
      const tabParam = params.get('tab');
      if (tabParam) {
        const normalized = tabParam.toLowerCase();
        if (normalized === 'fleet') this.activeTab.set('fleet');
        else if (normalized === 'hubs' || normalized === 'branches') this.activeTab.set('branches');
        else if (normalized === 'bookings') this.activeTab.set('bookings');
        else if (normalized === 'expeditions' || normalized === 'packages') this.activeTab.set('packages');
        else if (normalized === 'addons' || normalized === 'gear' || normalized === 'protection') this.activeTab.set('addons');
        else if (normalized === 'users' || normalized === 'customers') this.activeTab.set('customers');
        else if (normalized === 'sos' || normalized === 'dispatches') this.activeTab.set('dispatches');
        else if (normalized === 'overview' && this.authService.isOwner()) this.activeTab.set('overview');
      }
    });

    this.loadAllData();
  }

  navigateToDetail(type: 'fleet' | 'branches' | 'hubs' | 'bookings' | 'packages' | 'expeditions' | 'customers' | 'users' | 'dispatches' | 'sos', id: string, event?: Event): void {
    if (event) {
      event.preventDefault();
    }
    const pathMap: Record<string, string> = {
      fleet: '/owner/fleet',
      branches: '/owner/hubs',
      hubs: '/owner/hubs',
      bookings: '/owner/bookings',
      packages: '/owner/expeditions',
      expeditions: '/owner/expeditions',
      customers: '/owner/users',
      users: '/owner/users',
      dispatches: '/owner/sos',
      sos: '/owner/sos'
    };
    const basePath = pathMap[type] || `/owner/${type}`;
    this.router.navigate([basePath, id]);
  }

  loadAllData(): void {
    this.isLoading.set(true);
    if (this.authService.isOwner()) {
      this.ownerService.getAnalytics().subscribe({
        next: (data) => {
          this.analytics.set(data);
          this.isLoading.set(false);
        },
        error: () => {
          this.isLoading.set(false);
        }
      });
    } else {
      this.isLoading.set(false);
    }

    this.loadFleet();
    this.loadFleetMeta();
    this.loadBranches();
    this.loadBookings();
    this.loadPackages();
    this.loadProtectionPlans();
    this.loadBillingSettings();
    this.loadAddOns();
    this.loadPricingAuditLogs();
    this.loadCustomers();
    this.loadDispatches();
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.checkTabsScroll();
    }, 150);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.checkTabsScroll();
  }

  checkTabsScroll(): void {
    if (!this.tabsContainer?.nativeElement) return;
    const el = this.tabsContainer.nativeElement;
    const canLeft = el.scrollLeft > 6;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 6;
    this.canScrollLeft.set(canLeft);
    this.canScrollRight.set(canRight);
  }

  onTabsScroll(): void {
    this.checkTabsScroll();
  }

  scrollTabs(direction: 'left' | 'right'): void {
    if (!this.tabsContainer?.nativeElement) return;
    const el = this.tabsContainer.nativeElement;
    const scrollAmount = 260;
    el.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
    setTimeout(() => this.checkTabsScroll(), 320);
  }

  switchTab(tab: 'overview' | 'fleet' | 'branches' | 'bookings' | 'packages' | 'addons' | 'customers' | 'dispatches'): void {
    this.activeTab.set(tab);
    setTimeout(() => {
      this.scrollActiveTabIntoView();
      this.checkTabsScroll();
    }, 50);
  }

  scrollActiveTabIntoView(): void {
    if (!this.tabsContainer?.nativeElement) return;
    const activeBtn = this.tabsContainer.nativeElement.querySelector('.owner-tab-btn.active') as HTMLElement;
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }

  loadPackages(): void {
    this.ownerService.getPackages().subscribe({
      next: (data) => this.packages.set(data)
    });
  }

  loadBranches(): void {
    this.ownerService.getBranches().subscribe({
      next: (data) => this.branches.set(data)
    });
  }

  loadFleet(): void {
    this.ownerService.getFleet().subscribe({
      next: (data) => this.fleet.set(data)
    });
  }

  loadFleetMeta(): void {
    this.ownerService.getFleetMeta().subscribe({
      next: (meta) => this.fleetMeta.set(meta)
    });
  }

  // --- Fleet Modal Handlers ---

  openAddVehicleModal(): void {
    this.isEditingVehicle.set(false);
    this.editingVehicleId.set(null);
    this.originalVehicleBranchId.set('');
    this.vehicleTransferReason.set('');
    this.vehicleFormError.set(null);
    this.vehiclePhotos.set([]);
    this.photoUploadError.set(null);
    this.photoLinkInput.set('');
    this.docUploadError.set(null);

    this.vehicleFormData = {
      brand: '',
      model_name: '',
      model_year: new Date().getFullYear(),
      category_id: '',
      transmission_type: 'automatic',
      fuel_type: 'diesel',
      drivetrain: '4WD / 4x4',
      seating_capacity: 5,
      base_daily_rate: undefined,
      security_deposit_amount: undefined,
      image_url: '',
      images: [],
      branch_id: '',
      license_plate_number: '',
      vin_number: '',
      color: '',
      current_odometer_reading: 0,
      fuel_level_percentage: 100,
      operational_status: 'available',
      current_yard_location: '',
      // 1. Regulatory & Compliance
      insurance_policy_number: '',
      insurance_expiry_date: '',
      insurance_doc_url: '',
      permit_type: 'AITP (All-India Tourist Permit)',
      permit_number: '',
      permit_expiry_date: '',
      permit_doc_url: '',
      fitness_cert_expiry_date: '',
      fitness_doc_url: '',
      pollution_cert_expiry_date: '',
      puc_doc_url: '',
      rc_doc_url: '',
      // 2. Telematics & Hardware
      gps_device_imei: '',
      gps_vendor: 'Airtel IoT',
      fastag_tag_id: '',
      fastag_bank: 'ICICI Bank FASTag',
      speed_governor_limit_kmh: 80,
      // 3. Rental Pricing & Usage Constraints
      daily_km_limit: 300,
      excess_km_charge: 12,
      late_return_fee_hourly: 250,
      fuel_policy: 'same_to_same',
      // 4. Maintenance & Condition Logs
      next_service_odometer_km: undefined,
      next_service_due_date: '',
      existing_damage_log: ''
    };

    this.vehicleModalOpen.set(true);
  }

  private formatInputDate(d: any): string {
    if (!d) return '';
    if (typeof d === 'string') {
      const match = d.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) return match[1];
      if (d.includes('T')) return d.split('T')[0];
    }
    try {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return '';
      const year = dt.getFullYear();
      const month = String(dt.getMonth() + 1).padStart(2, '0');
      const day = String(dt.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return '';
    }
  }

  openEditVehicleModal(vehicle: any): void {
    this.isEditingVehicle.set(true);
    this.editingVehicleId.set(vehicle.id);
    this.originalVehicleBranchId.set(vehicle.branch_id || vehicle.branch?.id || '');
    this.vehicleTransferReason.set('');
    this.vehicleFormError.set(null);
    this.photoUploadError.set(null);
    this.photoLinkInput.set('');
    this.docUploadError.set(null);

    let initialPhotos: Array<{ url: string; is_primary?: boolean; name?: string }> = [];
    if (Array.isArray(vehicle.images) && vehicle.images.length > 0) {
      initialPhotos = vehicle.images.map((url: string, idx: number) => ({
        url,
        is_primary: idx === 0,
        name: `Photo #${idx + 1}`
      }));
    } else if (vehicle.model?.images && vehicle.model.images.length > 0) {
      initialPhotos = vehicle.model.images.map((img: any, idx: number) => ({
        url: typeof img === 'string' ? img : (img.image_url || ''),
        is_primary: idx === 0,
        name: `Photo #${idx + 1}`
      }));
    } else if (vehicle.model?.image_url || vehicle.model?.thumbnail_url) {
      initialPhotos = [{
        url: vehicle.model?.image_url || vehicle.model?.thumbnail_url,
        is_primary: true,
        name: 'Cover Photo'
      }];
    }
    this.vehiclePhotos.set(initialPhotos);

    const m = vehicle.model || {};
    const b = vehicle.branch || {};
    const c = vehicle.category || {};

    this.vehicleFormData = {
      model_id: vehicle.model_id || m.id || '',
      brand: vehicle.brand || m.brand || m.brand_name || '',
      model_name: vehicle.model_name || m.model_name || '',
      model_year: vehicle.model_year || m.model_year || new Date().getFullYear(),
      category_id: c.id || vehicle.category_id || m.category_id || '',
      transmission_type: vehicle.transmission_type || m.transmission_type || m.transmission || 'automatic',
      fuel_type: vehicle.fuel_type || m.fuel_type || 'diesel',
      drivetrain: vehicle.drivetrain || m.drivetrain || '4WD / 4x4',
      seating_capacity: vehicle.seating_capacity || m.seating_capacity || 5,
      base_daily_rate: vehicle.base_daily_rate !== undefined ? vehicle.base_daily_rate : (m.base_daily_rate !== undefined ? m.base_daily_rate : (m.daily_rate !== undefined ? m.daily_rate : undefined)),
      security_deposit_amount: vehicle.security_deposit_amount !== undefined ? vehicle.security_deposit_amount : (m.security_deposit_amount !== undefined ? m.security_deposit_amount : 5000),
      image_url: initialPhotos[0]?.url || vehicle.image_url || m.thumbnail_url || m.image_url || m.hero_image_url || '',
      images: initialPhotos.map(p => p.url),
      branch_id: vehicle.branch_id || b.id || '',
      license_plate_number: vehicle.license_plate_number || vehicle.registration_number || '',
      vin_number: vehicle.vin_number || vehicle.vin || '',
      color: vehicle.color || 'Rocky Black',
      current_odometer_reading: vehicle.current_odometer_reading !== undefined ? vehicle.current_odometer_reading : (vehicle.current_odometer_km !== undefined ? vehicle.current_odometer_km : 0),
      fuel_level_percentage: vehicle.fuel_level_percentage !== undefined ? vehicle.fuel_level_percentage : 100,
      operational_status: vehicle.operational_status || vehicle.current_status || 'available',
      current_yard_location: vehicle.current_yard_location || 'Main Hub',
      // 1. Regulatory & Compliance
      insurance_policy_number: vehicle.insurance_policy_number || '',
      insurance_expiry_date: this.formatInputDate(vehicle.insurance_expiry_date || vehicle.insuranceExpiryDate),
      insurance_doc_url: vehicle.insurance_doc_url || '',
      permit_type: vehicle.permit_type || 'AITP (All-India Tourist Permit)',
      permit_number: vehicle.permit_number || vehicle.permitNumber || vehicle.permit_no || '',
      permit_expiry_date: this.formatInputDate(vehicle.permit_expiry_date || vehicle.permitExpiryDate),
      permit_doc_url: vehicle.permit_doc_url || '',
      fitness_cert_expiry_date: this.formatInputDate(vehicle.fitness_cert_expiry_date || vehicle.fitnessCertExpiryDate || vehicle.fitness_expiry_date),
      fitness_doc_url: vehicle.fitness_doc_url || '',
      pollution_cert_expiry_date: this.formatInputDate(vehicle.pollution_cert_expiry_date || vehicle.pollutionCertExpiryDate || vehicle.puc_expiry_date),
      puc_doc_url: vehicle.puc_doc_url || '',
      rc_doc_url: vehicle.rc_doc_url || '',
      // 2. Telematics & Hardware
      gps_device_imei: vehicle.gps_device_imei || '',
      gps_vendor: vehicle.gps_vendor || 'Airtel IoT',
      fastag_tag_id: vehicle.fastag_tag_id || '',
      fastag_bank: vehicle.fastag_bank || 'ICICI Bank FASTag',
      speed_governor_limit_kmh: vehicle.speed_governor_limit_kmh !== undefined ? vehicle.speed_governor_limit_kmh : (m.speed_governor_limit_kmh !== undefined ? m.speed_governor_limit_kmh : 80),
      // 3. Rental Pricing & Usage Constraints
      daily_km_limit: vehicle.daily_km_limit !== undefined ? vehicle.daily_km_limit : (m.daily_km_limit !== undefined ? m.daily_km_limit : 300),
      excess_km_charge: vehicle.excess_km_charge !== undefined ? vehicle.excess_km_charge : (m.excess_km_charge !== undefined ? m.excess_km_charge : 12),
      late_return_fee_hourly: vehicle.late_return_fee_hourly !== undefined ? vehicle.late_return_fee_hourly : (m.late_return_fee_hourly !== undefined ? m.late_return_fee_hourly : 250),
      fuel_policy: vehicle.fuel_policy || m.fuel_policy || 'same_to_same',
      // 4. Maintenance & Condition Logs
      next_service_odometer_km: vehicle.next_service_odometer_km !== undefined ? vehicle.next_service_odometer_km : undefined,
      next_service_due_date: this.formatInputDate(vehicle.next_service_due_date || vehicle.nextServiceDueDate || vehicle.service_due_date),
      existing_damage_log: vehicle.existing_damage_log || vehicle.damage_log || vehicle.remarks || vehicle.inspection_remarks || ''
    };

    this.vehicleModalOpen.set(true);
  }

  closeVehicleModal(): void {
    this.vehicleModalOpen.set(false);
    this.vehicleFormError.set(null);
  }

  // --- Photo Upload Handlers (ImageKit) ---

  onLocalPhotosSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files.length) return;

    this.isUploadingPhotos.set(true);
    this.photoUploadError.set(null);

    const formData = new FormData();
    for (let i = 0; i < input.files.length; i++) {
      formData.append('photos', input.files[i]);
    }

    this.ownerService.uploadLocalPhotos(formData).subscribe({
      next: (res) => {
        this.isUploadingPhotos.set(false);
        const newPhotos = (res.files || []).map((f: any, idx: number) => ({
          url: f.url,
          name: f.name,
          fileId: f.fileId,
          is_primary: this.vehiclePhotos().length === 0 && idx === 0
        }));

        const current = [...this.vehiclePhotos(), ...newPhotos];
        if (current.length > 0 && !current.some(p => p.is_primary)) {
          current[0].is_primary = true;
        }
        this.vehiclePhotos.set(current);
        this.syncPrimaryPhotoToForm();
        this.showToast('success', `${newPhotos.length} photo(s) uploaded to ImageKit!`);
        input.value = '';
      },
      error: (err) => {
        this.isUploadingPhotos.set(false);
        this.photoUploadError.set(err.error?.message || 'Failed to upload photo(s) to ImageKit.');
        input.value = '';
      }
    });
  }

  addPhotoByUrl(): void {
    const raw = this.photoLinkInput().trim();
    if (!raw) return;

    const splitUrls = raw.split(/[\n,]+/).map(u => u.trim()).filter(u => u.length > 0);

    if (!splitUrls.length) {
      this.photoUploadError.set('Please enter valid image URL(s).');
      return;
    }

    this.photoUploadError.set(null);

    const newPhotos = splitUrls.map((u, idx) => ({
      url: u,
      name: `Photo #${this.vehiclePhotos().length + idx + 1}`,
      is_primary: this.vehiclePhotos().length === 0 && idx === 0
    }));

    const current = [...this.vehiclePhotos(), ...newPhotos];
    if (current.length > 0 && !current.some(p => p.is_primary)) {
      current[0].is_primary = true;
    }
    this.vehiclePhotos.set(current);
    this.photoLinkInput.set('');
    this.syncPrimaryPhotoToForm();
    this.showToast('success', `Added ${newPhotos.length} photo URL(s).`);
  }

  setPrimaryPhoto(index: number): void {
    const updated = this.vehiclePhotos().map((p, i) => ({
      ...p,
      is_primary: i === index
    }));
    this.vehiclePhotos.set(updated);
    this.syncPrimaryPhotoToForm();
  }

  removePhoto(index: number): void {
    const list = [...this.vehiclePhotos()];
    const wasPrimary = list[index]?.is_primary;
    list.splice(index, 1);
    if (wasPrimary && list.length > 0) {
      list[0].is_primary = true;
    }
    this.vehiclePhotos.set(list);
    this.syncPrimaryPhotoToForm();
  }

  private syncPrimaryPhotoToForm(): void {
    const photos = this.vehiclePhotos();
    const primary = photos.find(p => p.is_primary) || photos[0];
    this.vehicleFormData.image_url = primary ? primary.url : '';
    this.vehicleFormData.images = photos.map(p => p.url);
  }

  // --- Compliance Document Upload Handlers (ImageKit PDF/Images) ---

  uploadComplianceDoc(event: Event, fieldName: 'rc_doc_url' | 'insurance_doc_url' | 'permit_doc_url' | 'fitness_doc_url' | 'puc_doc_url'): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files.length) return;

    const file = input.files[0];
    this.isUploadingDoc.update(m => ({ ...m, [fieldName]: true }));
    this.docUploadError.set(null);

    const formData = new FormData();
    formData.append('document', file);
    formData.append('doc_type', fieldName);

    this.ownerService.uploadComplianceDocument(formData).subscribe({
      next: (res) => {
        this.isUploadingDoc.update(m => ({ ...m, [fieldName]: false }));
        (this.vehicleFormData as any)[fieldName] = res.url;
        this.showToast('success', `${file.name} uploaded successfully!`);
        input.value = '';
      },
      error: (err) => {
        this.isUploadingDoc.update(m => ({ ...m, [fieldName]: false }));
        this.docUploadError.set(err.error?.message || `Failed to upload ${file.name} to ImageKit.`);
        input.value = '';
      }
    });
  }

  clearComplianceDoc(fieldName: 'rc_doc_url' | 'insurance_doc_url' | 'permit_doc_url' | 'fitness_doc_url' | 'puc_doc_url'): void {
    (this.vehicleFormData as any)[fieldName] = '';
  }

  saveVehicleForm(e: Event): void {
    e.preventDefault();

    if (!this.vehicleFormData.brand || !this.vehicleFormData.brand.trim()) {
      this.vehicleFormError.set('Please enter the vehicle brand (e.g. Tata, Mahindra, Toyota, BMW).');
      return;
    }
    if (!this.vehicleFormData.model_name || !this.vehicleFormData.model_name.trim()) {
      this.vehicleFormError.set('Please enter the vehicle model name (e.g. Safari Dark Edition 4x4, Jimny Alpha, Thar Roxx).');
      return;
    }
    if (!this.vehicleFormData.category_id) {
      this.vehicleFormError.set('Please select a fleet category.');
      return;
    }
    if (!this.vehicleFormData.base_daily_rate || this.vehicleFormData.base_daily_rate <= 0) {
      this.vehicleFormError.set('Please enter a valid daily rental rate (₹/day).');
      return;
    }
    if (!this.vehicleFormData.branch_id) {
      this.vehicleFormError.set('Please select an assigned Indian hub / yard.');
      return;
    }
    if (
      this.isEditingVehicle() &&
      this.originalVehicleBranchId() &&
      this.vehicleFormData.branch_id !== this.originalVehicleBranchId() &&
      !this.vehicleTransferReason().trim()
    ) {
      this.vehicleFormError.set('Please provide a reason for transferring this vehicle to a new Base Hub.');
      return;
    }
    if (!this.vehicleFormData.license_plate_number || !this.vehicleFormData.license_plate_number.trim()) {
      this.vehicleFormError.set('Please enter a registration license plate number (e.g. MH 14 AB 1234).');
      return;
    }
    if (!this.vehicleFormData.vin_number || !this.vehicleFormData.vin_number.trim()) {
      this.vehicleFormError.set('Please enter a vehicle VIN / chassis number.');
      return;
    }

    this.isSavingVehicle.set(true);
    this.vehicleFormError.set(null);

    const photos = this.vehiclePhotos();
    const photoUrls = photos.map(p => p.url).filter(Boolean);
    const primaryPhoto = photos.find(p => p.is_primary) || photos[0];

    const payload: CreateVehiclePayload = {
      ...this.vehicleFormData,
      ...(this.vehicleTransferReason().trim() ? { transfer_reason: this.vehicleTransferReason().trim() } : {}),
      image_url: primaryPhoto ? primaryPhoto.url : (this.vehicleFormData.image_url || ''),
      images: photoUrls.length > 0 ? photoUrls : (this.vehicleFormData.image_url ? [this.vehicleFormData.image_url] : [])
    };
    payload.model_id = undefined;

    if (this.isEditingVehicle() && this.editingVehicleId()) {
      this.ownerService.updateVehicle(this.editingVehicleId()!, payload).subscribe({
        next: (res) => {
          this.isSavingVehicle.set(false);
          this.closeVehicleModal();
          this.showToast('success', res.message || 'Vehicle updated successfully!');
          this.loadFleet();
          this.loadFleetMeta();
          this.refreshAnalytics();
        },
        error: (err) => {
          this.isSavingVehicle.set(false);
          this.vehicleFormError.set(err.error?.message || 'Failed to update vehicle.');
        }
      });
    } else {
      this.ownerService.createVehicle(payload).subscribe({
        next: (res) => {
          this.isSavingVehicle.set(false);
          this.closeVehicleModal();
          this.showToast('success', res.message || 'Vehicle added to fleet successfully!');
          this.loadFleet();
          this.loadFleetMeta();
          this.refreshAnalytics();
        },
        error: (err) => {
          this.isSavingVehicle.set(false);
          this.vehicleFormError.set(err.error?.message || 'Failed to create vehicle.');
        }
      });
    }
  }

  openDeleteConfirm(vehicle: any): void {
    this.vehicleToDelete.set(vehicle);
    this.deleteConfirmOpen.set(true);
  }

  closeDeleteConfirm(): void {
    this.deleteConfirmOpen.set(false);
    this.vehicleToDelete.set(null);
  }

  confirmDeleteVehicle(): void {
    const v = this.vehicleToDelete();
    if (!v) return;

    this.isDeletingVehicle.set(true);
    this.ownerService.deleteVehicle(v.id).subscribe({
      next: (res) => {
        this.isDeletingVehicle.set(false);
        this.closeDeleteConfirm();
        this.showToast('success', res.message || 'Vehicle removed from fleet.');
        this.loadFleet();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isDeletingVehicle.set(false);
        this.showToast('error', err.error?.message || 'Failed to delete vehicle.');
      }
    });
  }

  // --- Branch Modal Handlers ---

  openAddBranchModal(): void {
    this.isEditingBranch.set(false);
    this.editingBranchId.set(null);
    this.branchFormError.set(null);

    this.branchFormData = {
      branch_name: '',
      branch_code: '',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
      street_address: '',
      postal_code: '',
      contact_phone: '+91 7984622267',
      contact_email: '',
      maps_url: '',
      open_time: '08:00',
      close_time: '23:00',
      delivery_fee: 0,
      is_active: true
    };

    this.branchModalOpen.set(true);
  }

  openEditBranchModal(branch: any): void {
    this.isEditingBranch.set(true);
    this.editingBranchId.set(branch.id);
    this.branchFormError.set(null);

    this.branchFormData = {
      branch_name: branch.branch_name || '',
      branch_code: branch.branch_code || '',
      city: branch.city || '',
      state: branch.state || '',
      country: branch.country || 'India',
      street_address: branch.street_address || branch.address || '',
      postal_code: branch.postal_code || '',
      contact_phone: branch.contact_phone || '+91 7984622267',
      contact_email: branch.contact_email || '',
      latitude: branch.latitude,
      longitude: branch.longitude,
      maps_url: branch.maps_url || '',
      open_time: branch.open_time || '08:00',
      close_time: branch.close_time || '23:00',
      delivery_fee: Number(branch.delivery_fee || 0),
      is_active: branch.is_active !== undefined ? branch.is_active : true
    };

    this.branchModalOpen.set(true);
  }

  closeBranchModal(): void {
    this.branchModalOpen.set(false);
    this.branchFormError.set(null);
  }

  saveBranchForm(e: Event): void {
    e.preventDefault();
    if (!this.branchFormData.branch_name) {
      this.branchFormError.set('Please enter a transit hub / branch name.');
      return;
    }
    if (!this.branchFormData.city) {
      this.branchFormError.set('Please enter a city.');
      return;
    }
    if (!this.branchFormData.state) {
      this.branchFormError.set('Please enter a state.');
      return;
    }
    if (!this.branchFormData.street_address) {
      this.branchFormError.set('Please enter a street address / yard location.');
      return;
    }

    this.isSavingBranch.set(true);
    this.branchFormError.set(null);

    if (this.isEditingBranch() && this.editingBranchId()) {
      this.ownerService.updateBranch(this.editingBranchId()!, this.branchFormData).subscribe({
        next: (res) => {
          this.isSavingBranch.set(false);
          this.closeBranchModal();
          this.showToast('success', res.message || 'Branch updated successfully!');
          this.loadBranches();
          this.loadFleetMeta();
        },
        error: (err) => {
          this.isSavingBranch.set(false);
          this.branchFormError.set(err.error?.message || 'Failed to update branch.');
        }
      });
    } else {
      this.ownerService.createBranch(this.branchFormData).subscribe({
        next: (res) => {
          this.isSavingBranch.set(false);
          this.closeBranchModal();
          this.showToast('success', res.message || 'New transit hub registered successfully!');
          this.loadBranches();
          this.loadFleetMeta();
        },
        error: (err) => {
          this.isSavingBranch.set(false);
          this.branchFormError.set(err.error?.message || 'Failed to create branch.');
        }
      });
    }
  }

  openDeleteBranchConfirm(branch: any): void {
    this.branchToDelete.set(branch);
    this.deleteBranchConfirmOpen.set(true);
  }

  closeDeleteBranchConfirm(): void {
    this.deleteBranchConfirmOpen.set(false);
    this.branchToDelete.set(null);
  }

  confirmDeleteBranch(): void {
    const b = this.branchToDelete();
    if (!b) return;

    this.isDeletingBranch.set(true);
    this.ownerService.deleteBranch(b.id).subscribe({
      next: (res) => {
        this.isDeletingBranch.set(false);
        this.closeDeleteBranchConfirm();
        this.showToast('success', res.message || 'Transit hub deleted successfully.');
        this.loadBranches();
        this.loadFleetMeta();
      },
      error: (err) => {
        this.isDeletingBranch.set(false);
        this.showToast('error', err.error?.message || 'Failed to delete branch.');
      }
    });
  }

  toggleBranchActive(branch: any): void {
    const newStatus = !branch.is_active;
    this.ownerService.updateBranch(branch.id, { is_active: newStatus }).subscribe({
      next: () => {
        branch.is_active = newStatus;
        this.showToast('success', `Hub '${branch.branch_name}' marked as ${newStatus ? 'ACTIVE' : 'INACTIVE'}`);
        this.loadFleetMeta();
      },
      error: (err) => this.showToast('error', err.error?.message || 'Failed to update hub status')
    });
  }

  getSelectedModel(): FleetModelOption | undefined {
    return this.fleetMeta().models.find(m => m.id === this.vehicleFormData.model_id);
  }

  changeVehicleStatus(vehicle: any, newStatus: string): void {
    this.ownerService.updateVehicleStatus(vehicle.id, newStatus).subscribe({
      next: () => {
        vehicle.current_status = newStatus;
        this.showToast('success', `Vehicle ${vehicle.registration_number} marked as ${newStatus.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: () => this.showToast('error', 'Failed to update vehicle status')
    });
  }

  loadBookings(): void {
    this.ownerService.getBookings().subscribe({
      next: (data) => {
        this.bookings.set(data);
        if (this.selectedBooking()) {
          const updated = data.find(b => b.id === this.selectedBooking()?.id);
          if (updated) this.selectedBooking.set(updated);
        }
      }
    });
  }

  openBookingDetailModal(b: any, tab: 'dossier' | 'vehicle' | 'dispatch' | 'return' | 'refund' | 'invoice' = 'dossier'): void {
    this.selectedBooking.set(b);
    this.bookingDetailActiveTab.set(tab);
    this.bookingOperationError.set(null);

    // Populate Vehicle Allocation
    this.vehicleToAssignId.set(b.assigned_vehicle_id || '');

    // Populate Pre-Trip Dispatch Form
    this.dispatchFormData = {
      dispatch_odometer: b.dispatch_odometer !== null && b.dispatch_odometer !== undefined ? b.dispatch_odometer : (b.assigned_vehicle?.current_odometer_reading || 0),
      dispatch_fuel_percentage: b.dispatch_fuel_percentage !== null && b.dispatch_fuel_percentage !== undefined ? b.dispatch_fuel_percentage : (b.assigned_vehicle?.fuel_level_percentage || 100),
      dispatch_remarks: b.dispatch_remarks || '',
      dispatch_at: b.dispatch_at ? this.formatInputDate(b.dispatch_at) : new Date().toISOString().split('T')[0],
      operator_notes: b.operator_notes || ''
    };

    // Populate Post-Trip Return Form
    const startOdo = b.dispatch_odometer || b.assigned_vehicle?.current_odometer_reading || 0;
    this.returnFormData = {
      return_odometer: b.return_odometer || (startOdo + (b.package?.duration_days ? b.package.duration_days * 180 : 500)),
      return_fuel_percentage: b.return_fuel_percentage !== null && b.return_fuel_percentage !== undefined ? b.return_fuel_percentage : 95,
      return_remarks: b.return_remarks || '',
      returned_at: b.returned_at ? this.formatInputDate(b.returned_at) : new Date().toISOString().split('T')[0],
      excess_km_travelled: b.excess_km_travelled || 0,
      excess_km_charge_amount: b.excess_km_charge_amount || 0,
      late_return_hours: b.late_return_hours || 0,
      late_return_fee_amount: b.late_return_fee_amount || 0,
      damage_deduction_amount: b.damage_deduction_amount || 0,
      damage_deduction_notes: b.damage_deduction_notes || '',
      vehicle_operational_status: 'available',
      operator_notes: b.operator_notes || ''
    };
    this.calculateReturnMetrics();

    // Populate Refund Settlement Form
    this.refundFormData = {
      refund_amount: b.refund_amount !== undefined && b.refund_amount !== null ? b.refund_amount : (b.security_deposit_amount || 0),
      refund_notes: b.refund_notes || `Security deposit refund for ${b.booking_reference_code}`,
      deposit_settlement_status: b.deposit_settlement_status || 'refunded_full',
      payment_status: b.payment_status || 'paid',
      operator_notes: b.operator_notes || ''
    };
    this.calculateRefundAmount();

    this.bookingDetailModalOpen.set(true);
  }

  closeBookingDetailModal(): void {
    this.bookingDetailModalOpen.set(false);
    this.bookingOperationError.set(null);
  }

  switchBookingTab(tab: 'dossier' | 'vehicle' | 'dispatch' | 'return' | 'refund' | 'invoice'): void {
    this.bookingDetailActiveTab.set(tab);
    this.bookingOperationError.set(null);
    if (tab === 'return') this.calculateReturnMetrics();
    if (tab === 'refund') this.calculateRefundAmount();
  }

  submitAssignVehicle(bookingId: string): void {
    this.isOperatingBooking.set(true);
    this.bookingOperationError.set(null);
    const vId = this.vehicleToAssignId() || null;

    this.ownerService.assignVehicleToBooking(bookingId, vId).subscribe({
      next: (res) => {
        this.isOperatingBooking.set(false);
        this.showToast('success', res.message || 'Vehicle assigned successfully.');
        this.loadBookings();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isOperatingBooking.set(false);
        this.bookingOperationError.set(err.error?.message || 'Failed to assign vehicle to reservation.');
      }
    });
  }

  submitDispatch(bookingId: string): void {
    this.isOperatingBooking.set(true);
    this.bookingOperationError.set(null);

    this.ownerService.dispatchBooking(bookingId, this.dispatchFormData).subscribe({
      next: (res) => {
        this.isOperatingBooking.set(false);
        this.showToast('success', res.message || 'Expedition marked as Dispatched & In-Progress!');
        this.loadBookings();
        this.refreshAnalytics();
        this.closeBookingDetailModal();
      },
      error: (err) => {
        this.isOperatingBooking.set(false);
        this.bookingOperationError.set(err.error?.message || 'Failed to dispatch expedition.');
      }
    });
  }

  calculateReturnMetrics(): void {
    const b = this.selectedBooking();
    if (!b) return;

    const startOdo = b.dispatch_odometer || 0;
    const endOdo = Number(this.returnFormData.return_odometer || 0);
    const totalKm = Math.max(0, endOdo - startOdo);

    const dailyLimit = b.assigned_vehicle?.daily_km_limit !== undefined ? b.assigned_vehicle.daily_km_limit : 300;
    const excessRate = b.assigned_vehicle?.excess_km_charge !== undefined ? b.assigned_vehicle.excess_km_charge : 12;
    const durationDays = b.package?.duration_days || 5;

    let excessKm = 0;
    let excessCharge = 0;

    if (dailyLimit > 0) {
      const allowedKm = dailyLimit * durationDays;
      if (totalKm > allowedKm) {
        excessKm = totalKm - allowedKm;
        excessCharge = excessKm * excessRate;
      }
    }

    this.returnFormData.excess_km_travelled = excessKm;
    this.returnFormData.excess_km_charge_amount = excessCharge;

    const lateHours = Number(this.returnFormData.late_return_hours || 0);
    const lateRate = b.assigned_vehicle?.late_return_fee_hourly !== undefined ? b.assigned_vehicle.late_return_fee_hourly : 250;
    this.returnFormData.late_return_fee_amount = lateHours * lateRate;
  }

  submitReturnCheckIn(bookingId: string): void {
    this.isOperatingBooking.set(true);
    this.bookingOperationError.set(null);
    this.calculateReturnMetrics();

    this.ownerService.checkInBooking(bookingId, this.returnFormData).subscribe({
      next: (res) => {
        this.isOperatingBooking.set(false);
        this.showToast('success', res.message || 'Vehicle return check-in complete. Trip marked Completed.');
        this.loadBookings();
        this.refreshAnalytics();
        // Transition to refund settlement tab
        this.bookingDetailActiveTab.set('refund');
        this.calculateRefundAmount();
      },
      error: (err) => {
        this.isOperatingBooking.set(false);
        this.bookingOperationError.set(err.error?.message || 'Failed to complete return check-in.');
      }
    });
  }

  calculateRefundAmount(): void {
    const b = this.selectedBooking();
    if (!b) return;

    const deposit = Number(b.security_deposit_amount || 0);
    const excessCharge = Number(this.returnFormData.excess_km_charge_amount || b.excess_km_charge_amount || 0);
    const lateFee = Number(this.returnFormData.late_return_fee_amount || b.late_return_fee_amount || 0);
    const damage = Number(this.returnFormData.damage_deduction_amount || b.damage_deduction_amount || 0);

    const totalDeductions = excessCharge + lateFee + damage;
    const netRefund = Math.max(0, deposit - totalDeductions);

    this.refundFormData.refund_amount = netRefund;
    if (netRefund >= deposit) {
      this.refundFormData.deposit_settlement_status = 'refunded_full';
    } else if (netRefund > 0) {
      this.refundFormData.deposit_settlement_status = 'partially_refunded';
    } else {
      this.refundFormData.deposit_settlement_status = 'forfeited';
    }
  }

  submitRefund(bookingId: string): void {
    this.isOperatingBooking.set(true);
    this.bookingOperationError.set(null);

    this.ownerService.processBookingRefund(bookingId, this.refundFormData).subscribe({
      next: (res) => {
        this.isOperatingBooking.set(false);
        this.showToast('success', res.message || 'Security deposit refund settled successfully!');
        this.loadBookings();
        this.refreshAnalytics();
        this.closeBookingDetailModal();
      },
      error: (err) => {
        this.isOperatingBooking.set(false);
        this.bookingOperationError.set(err.error?.message || 'Failed to process refund.');
      }
    });
  }

  changeBookingStatus(booking: any, newStatus: string): void {
    this.ownerService.updateBookingStatus(booking.id, newStatus).subscribe({
      next: () => {
        booking.booking_status = newStatus;
        this.showToast('success', `Booking ${booking.booking_reference_code} updated to ${newStatus.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: () => this.showToast('error', 'Failed to update booking status')
    });
  }

  copyToClipboard(text: string, label: string): void {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        this.showToast('success', `${label} copied to clipboard!`);
      });
    }
  }

  printInvoiceOrAgreement(): void {
    window.print();
  }

  loadCustomers(): void {
    this.ownerService.getCustomers().subscribe({
      next: (data) => this.customers.set(data)
    });
  }

  inspectingCustomer = signal<any | null>(null);

  openInspectKyc(customer: any): void {
    this.inspectingCustomer.set(customer);
  }

  closeInspectKyc(): void {
    this.inspectingCustomer.set(null);
  }

  approveCustomerKyc(customer: any): void {
    this.changeCustomerKyc(customer, 'verified');
    if (this.inspectingCustomer()?.id === customer.id) {
      this.inspectingCustomer.update(c => c ? { ...c, kyc_status: 'verified' } : null);
    }
  }

  rejectCustomerKyc(customer: any): void {
    this.changeCustomerKyc(customer, 'rejected');
    if (this.inspectingCustomer()?.id === customer.id) {
      this.inspectingCustomer.update(c => c ? { ...c, kyc_status: 'rejected' } : null);
    }
  }

  changeCustomerKyc(customer: any, newKyc: string): void {
    this.ownerService.updateCustomerKyc(customer.id, newKyc).subscribe({
      next: () => {
        customer.kyc_status = newKyc;
        this.showToast('success', `KYC for ${customer.first_name} marked as ${newKyc.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: () => this.showToast('error', 'Failed to update KYC status')
    });
  }

  loadDispatches(): void {
    this.ownerService.getDispatches().subscribe({
      next: (data) => this.dispatches.set(data)
    });
  }

  changeDispatchStatus(dispatch: any, newStatus: string): void {
    this.ownerService.updateDispatchStatus(dispatch.id, newStatus).subscribe({
      next: () => {
        dispatch.status = newStatus;
        this.showToast('success', `Emergency SOS dispatch updated to ${newStatus.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: () => this.showToast('error', 'Failed to update dispatch status')
    });
  }

  // --- User & Member Management Handlers ---

  openCreateUserModal(): void {
    this.userFormError.set(null);
    this.userFormData = {
      first_name: '',
      last_name: '',
      email: '',
      phone_number: '',
      password: '',
      role: 'customer',
      account_status: 'active',
      kyc_status: 'pending',
      assigned_branch_id: ''
    };
    this.userCreateModalOpen.set(true);
  }

  closeCreateUserModal(): void {
    this.userCreateModalOpen.set(false);
    this.userFormError.set(null);
  }

  submitCreateUser(e: Event): void {
    e.preventDefault();
    if (!this.userFormData.first_name || !this.userFormData.last_name) {
      this.userFormError.set('Please provide first and last name.');
      return;
    }
    if (!this.userFormData.email) {
      this.userFormError.set('Please provide a valid email address.');
      return;
    }
    if (!this.userFormData.password || this.userFormData.password.length < 8) {
      this.userFormError.set('Password must be at least 8 characters.');
      return;
    }

    this.isSavingUser.set(true);
    this.userFormError.set(null);

    this.ownerService.createUser(this.userFormData).subscribe({
      next: (res) => {
        this.isSavingUser.set(false);
        this.closeCreateUserModal();
        this.showToast('success', res.message || 'User account created successfully!');
        this.loadCustomers();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isSavingUser.set(false);
        this.userFormError.set(err.error?.message || 'Failed to create user account.');
      }
    });
  }

  openEditUserModal(user: any): void {
    this.selectedUserForAction.set(user);
    this.userFormError.set(null);
    this.userFormData = {
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      email: user.email || '',
      phone_number: user.phone_number || '',
      password: '',
      role: user.role || 'customer',
      account_status: user.account_status || 'active',
      kyc_status: user.kyc_status || 'pending',
      assigned_branch_id: user.assigned_branch_id || ''
    };
    this.userEditModalOpen.set(true);
  }

  closeEditUserModal(): void {
    this.userEditModalOpen.set(false);
    this.selectedUserForAction.set(null);
    this.userFormError.set(null);
  }

  submitEditUser(e: Event): void {
    e.preventDefault();
    const user = this.selectedUserForAction();
    if (!user) return;

    if (!this.userFormData.first_name || !this.userFormData.last_name) {
      this.userFormError.set('First name and last name are required.');
      return;
    }
    if (!this.userFormData.email) {
      this.userFormError.set('Email is required.');
      return;
    }

    this.isSavingUser.set(true);
    this.userFormError.set(null);

    this.ownerService.updateUser(user.id, this.userFormData).subscribe({
      next: (res) => {
        this.isSavingUser.set(false);
        this.closeEditUserModal();
        this.showToast('success', res.message || 'User profile updated successfully!');
        this.loadCustomers();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isSavingUser.set(false);
        this.userFormError.set(err.error?.message || 'Failed to update user profile.');
      }
    });
  }

  toggleAccountStatus(user: any, newStatus: string): void {
    this.ownerService.updateUserStatus(user.id, newStatus).subscribe({
      next: (res) => {
        user.account_status = newStatus;
        this.showToast('success', res.message || `Account status changed to ${newStatus.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update account status.');
      }
    });
  }

  changeAccountRole(user: any, newRole: string): void {
    this.ownerService.updateUserRole(user.id, newRole).subscribe({
      next: (res) => {
        user.role = newRole;
        this.showToast('success', res.message || `User role updated to ${newRole.toUpperCase()}`);
        this.refreshAnalytics();
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to update user role.');
      }
    });
  }

  openPasswordResetModal(user: any): void {
    this.selectedUserForAction.set(user);
    this.passwordResetData = {
      new_password: '',
      show_password: true
    };
    this.passwordResetSuccess.set(null);
    this.userFormError.set(null);
    this.userPasswordModalOpen.set(true);
  }

  closePasswordResetModal(): void {
    this.userPasswordModalOpen.set(false);
    this.selectedUserForAction.set(null);
    this.passwordResetSuccess.set(null);
    this.userFormError.set(null);
  }

  submitPasswordReset(e: Event): void {
    e.preventDefault();
    const user = this.selectedUserForAction();
    if (!user) return;

    this.isSavingUser.set(true);
    this.userFormError.set(null);

    this.ownerService.resetUserPassword(user.id, this.passwordResetData.new_password).subscribe({
      next: (res) => {
        this.isSavingUser.set(false);
        this.passwordResetSuccess.set(res.temporary_password || 'Password updated.');
        this.showToast('success', 'Password reset successfully!');
      },
      error: (err) => {
        this.isSavingUser.set(false);
        this.userFormError.set(err.error?.message || 'Failed to reset password.');
      }
    });
  }

  openDeleteUserModal(user: any): void {
    if (!this.authService.isOwner()) {
      this.showToast('error', 'Executive Security: Only an Owner can delete user accounts.');
      return;
    }
    this.selectedUserForAction.set(user);
    this.userFormError.set(null);
    this.userDeleteModalOpen.set(true);
  }

  closeDeleteUserModal(): void {
    this.userDeleteModalOpen.set(false);
    this.selectedUserForAction.set(null);
    this.userFormError.set(null);
  }

  confirmDeleteUser(): void {
    if (!this.authService.isOwner()) {
      this.showToast('error', 'Executive Security: Only an Owner can delete user accounts.');
      return;
    }
    const user = this.selectedUserForAction();
    if (!user) return;

    this.isSavingUser.set(true);
    this.userFormError.set(null);

    this.ownerService.deleteUser(user.id).subscribe({
      next: (res) => {
        this.isSavingUser.set(false);
        this.closeDeleteUserModal();
        this.showToast('success', res.message || 'User account deleted successfully.');
        this.loadCustomers();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isSavingUser.set(false);
        this.userFormError.set(err.error?.message || 'Failed to delete user.');
      }
    });
  }

  refreshAnalytics(): void {
    this.ownerService.getAnalytics().subscribe({
      next: (data) => this.analytics.set(data)
    });
  }

  // --- Trips & Expeditions Management Handlers ---

  openAddPackageModal(): void {
    this.isEditingPackage.set(false);
    this.editingPackageId.set(null);
    this.packageFormError.set(null);
    this.isUploadingPackageCover.set(false);
    this.packageCoverUploadError.set(null);
    this.packageModalTab.set('basic');

    this.packageFormData = {
      title: '',
      slug: '',
      destination_region: '',
      duration_days: null as any,
      duration_nights: null as any,
      difficulty_level: 'moderate',
      overview: '',
      inclusions_text: '',
      exclusions_text: '',
      base_price_per_person: null as any,
      min_travelers: 1,
      max_travelers: 10,
      is_featured: false,
      is_active: true,
      cover_image_url: ''
    };

    this.itineraryDays.set([]);
    this.packageDepartureSlots.set([]);
    this.selectedVehicleModels.set([]);
    this.selectedOriginBranches.set([]);

    this.packageModalOpen.set(true);
  }

  openEditPackageModal(pkg: any): void {
    this.isEditingPackage.set(true);
    this.editingPackageId.set(pkg.id);
    this.packageFormError.set(null);
    this.isUploadingPackageCover.set(false);
    this.packageCoverUploadError.set(null);
    this.packageModalTab.set('basic');

    this.ownerService.getPackageById(pkg.id).subscribe({
      next: (fullPkg) => {
        const p = fullPkg || pkg;
        this.packageFormData = {
          title: p.title || '',
          slug: p.slug || '',
          destination_region: p.destination_region || '',
          duration_days: p.duration_days || 5,
          duration_nights: p.duration_nights !== undefined ? p.duration_nights : Math.max(0, (p.duration_days || 5) - 1),
          difficulty_level: p.difficulty_level || 'moderate',
          overview: p.overview || '',
          inclusions_text: Array.isArray(p.inclusions) ? p.inclusions.join('\n') : '',
          exclusions_text: Array.isArray(p.exclusions) ? p.exclusions.join('\n') : '',
          base_price_per_person: p.base_price_per_person || 14999,
          min_travelers: p.min_travelers || 1,
          max_travelers: p.max_travelers || 10,
          is_featured: Boolean(p.is_featured),
          is_active: p.is_active !== undefined ? Boolean(p.is_active) : true,
          cover_image_url: p.cover_image_url || ''
        };

        if (Array.isArray(p.itineraries) && p.itineraries.length > 0) {
          this.itineraryDays.set(
            p.itineraries.map((it: any) => ({
              day_number: it.day_number,
              day_title: it.day_title,
              day_description: it.day_description || '',
              start_point: it.start_point || '',
              end_point: it.end_point || '',
              driving_distance_km: it.driving_distance_km || 0,
              stay_type: it.stay_type || 'hotel',
              meals_text: Array.isArray(it.meals_included) ? it.meals_included.join(', ') : ''
            }))
          );
        } else {
          this.itineraryDays.set([]);
        }

        if (Array.isArray(p.departure_slots) && p.departure_slots.length > 0) {
          this.packageDepartureSlots.set(
            p.departure_slots.map((s: any) => ({
              id: s.id,
              origin_branch_id: s.origin_branch_id,
              start_date: s.start_date ? this.formatInputDate(s.start_date) : '',
              end_date: s.end_date ? this.formatInputDate(s.end_date) : '',
              max_capacity: s.max_capacity || 10,
              booked_count: s.booked_count || 0,
              status: s.status || 'available'
            }))
          );
        } else {
          this.packageDepartureSlots.set([]);
        }

        if (Array.isArray(p.eligible_vehicles)) {
          this.selectedVehicleModels.set(
            p.eligible_vehicles.map((ev: any) => ({
              vehicle_model_id: ev.vehicle_model_id || ev.id,
              is_recommended: Boolean(ev.is_recommended)
            }))
          );
        } else {
          this.selectedVehicleModels.set([]);
        }

        if (Array.isArray(p.origin_branches)) {
          this.selectedOriginBranches.set(
            p.origin_branches.map((ob: any) => ({
              branch_id: ob.branch_id || ob.id,
              custom_base_price: ob.custom_base_price || p.base_price_per_person || 14999,
              estimated_distance_km: ob.estimated_distance_km || 500
            }))
          );
        } else {
          this.selectedOriginBranches.set([]);
        }

        this.packageModalOpen.set(true);
      },
      error: () => {
        this.showToast('error', 'Failed to load detailed expedition data.');
      }
    });
  }

  closePackageModal(): void {
    this.packageModalOpen.set(false);
    this.packageFormError.set(null);
    this.isUploadingPackageCover.set(false);
    this.packageCoverUploadError.set(null);
  }

  // --- Expedition Cover Photo Upload Handlers (ImageKit) ---

  onPackageCoverSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files.length) return;

    const file = input.files[0];
    this.isUploadingPackageCover.set(true);
    this.packageCoverUploadError.set(null);

    const formData = new FormData();
    formData.append('photos', file);

    this.ownerService.uploadLocalPhotos(formData).subscribe({
      next: (res) => {
        this.isUploadingPackageCover.set(false);
        const uploadedUrl = res.files?.[0]?.url || res.urls?.[0];
        if (uploadedUrl) {
          this.packageFormData.cover_image_url = uploadedUrl;
          this.showToast('success', 'Expedition cover image uploaded successfully!');
        } else {
          this.packageCoverUploadError.set('Upload succeeded but no image URL was returned.');
        }
        input.value = '';
      },
      error: (err) => {
        this.isUploadingPackageCover.set(false);
        this.packageCoverUploadError.set(err.error?.message || 'Failed to upload cover image.');
        input.value = '';
      }
    });
  }

  removePackageCover(): void {
    this.packageFormData.cover_image_url = '';
  }

  onCoverImgError(event: Event): void {
    const img = event.target as HTMLImageElement;
    img.src = '/images/placeholder-expedition.svg';
  }

  switchPackageModalTab(tab: 'basic' | 'itinerary' | 'slots' | 'vehicles' | 'origins'): void {
    this.packageModalTab.set(tab);
  }

  addItineraryDay(): void {
    const nextNum = this.itineraryDays().length + 1;
    this.itineraryDays.update(days => [
      ...days,
      {
        day_number: nextNum,
        day_title: `Day ${nextNum}: Scenic Stage`,
        day_description: '',
        start_point: '',
        end_point: '',
        driving_distance_km: 100,
        stay_type: 'hotel',
        meals_text: 'Breakfast'
      }
    ]);
  }

  removeItineraryDay(index: number): void {
    this.itineraryDays.update(days => {
      const updated = days.filter((_, i) => i !== index);
      return updated.map((d, i) => ({ ...d, day_number: i + 1 }));
    });
  }

  addDepartureSlot(): void {
    const defaultBranchId = this.branches()[0]?.id || '';
    const now = new Date();
    const start = new Date(now.getTime() + (this.packageDepartureSlots().length + 1) * 7 * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + (this.packageFormData.duration_days || 5) * 24 * 60 * 60 * 1000);

    this.packageDepartureSlots.update(slots => [
      ...slots,
      {
        origin_branch_id: defaultBranchId,
        start_date: this.formatInputDate(start),
        end_date: this.formatInputDate(end),
        max_capacity: 10,
        booked_count: 0,
        status: 'available'
      }
    ]);
  }

  removeDepartureSlot(index: number): void {
    this.packageDepartureSlots.update(slots => slots.filter((_, i) => i !== index));
  }

  isVehicleModelSelected(modelId: string): boolean {
    return this.selectedVehicleModels().some(ev => ev.vehicle_model_id === modelId);
  }

  isVehicleModelRecommended(modelId: string): boolean {
    const found = this.selectedVehicleModels().find(ev => ev.vehicle_model_id === modelId);
    return found ? found.is_recommended : false;
  }

  toggleVehicleModelEligibility(modelId: string): void {
    this.selectedVehicleModels.update(list => {
      const exists = list.some(ev => ev.vehicle_model_id === modelId);
      if (exists) {
        return list.filter(ev => ev.vehicle_model_id !== modelId);
      } else {
        return [...list, { vehicle_model_id: modelId, is_recommended: false }];
      }
    });
  }

  toggleVehicleModelRecommended(modelId: string): void {
    this.selectedVehicleModels.update(list =>
      list.map(ev => ev.vehicle_model_id === modelId ? { ...ev, is_recommended: !ev.is_recommended } : ev)
    );
  }

  isOriginBranchSelected(branchId: string): boolean {
    return this.selectedOriginBranches().some(ob => ob.branch_id === branchId);
  }

  toggleOriginBranch(branchId: string): void {
    this.selectedOriginBranches.update(list => {
      const exists = list.some(ob => ob.branch_id === branchId);
      if (exists) {
        return list.filter(ob => ob.branch_id !== branchId);
      } else {
        return [
          ...list,
          {
            branch_id: branchId,
            custom_base_price: this.packageFormData.base_price_per_person || 14999,
            estimated_distance_km: 500
          }
        ];
      }
    });
  }

  getOriginBranchPrice(branchId: string): number {
    const item = this.selectedOriginBranches().find(ob => ob.branch_id === branchId);
    return item ? item.custom_base_price : this.packageFormData.base_price_per_person;
  }

  setOriginBranchPrice(branchId: string, price: any): void {
    const num = Number(price) || 0;
    this.selectedOriginBranches.update(list =>
      list.map(ob => ob.branch_id === branchId ? { ...ob, custom_base_price: num } : ob)
    );
  }

  savePackageForm(e: Event): void {
    e.preventDefault();

    if (!this.packageFormData.title.trim()) {
      this.packageFormError.set('Expedition title is required.');
      this.packageModalTab.set('basic');
      return;
    }
    if (!this.packageFormData.destination_region.trim()) {
      this.packageFormError.set('Destination region is required.');
      this.packageModalTab.set('basic');
      return;
    }
    if (!this.packageFormData.duration_days || this.packageFormData.duration_days < 1) {
      this.packageFormError.set('Duration must be at least 1 day.');
      this.packageModalTab.set('basic');
      return;
    }
    if (this.packageFormData.base_price_per_person === undefined || this.packageFormData.base_price_per_person < 0) {
      this.packageFormError.set('Base price per person must be a valid non-negative number.');
      this.packageModalTab.set('basic');
      return;
    }

    this.isSavingPackage.set(true);
    this.packageFormError.set(null);

    const payload = {
      ...this.packageFormData,
      inclusions: this.packageFormData.inclusions_text ? this.packageFormData.inclusions_text.split('\n').map(s => s.trim()).filter(Boolean) : [],
      exclusions: this.packageFormData.exclusions_text ? this.packageFormData.exclusions_text.split('\n').map(s => s.trim()).filter(Boolean) : [],
      itineraries: this.itineraryDays().map(it => ({
        ...it,
        meals_included: it.meals_text ? it.meals_text.split(',').map(m => m.trim()).filter(Boolean) : []
      })),
      departure_slots: this.packageDepartureSlots().filter(s => s.origin_branch_id && s.start_date && s.end_date),
      eligible_vehicle_model_ids: this.selectedVehicleModels(),
      origin_branch_ids: this.selectedOriginBranches()
    };

    if (this.isEditingPackage() && this.editingPackageId()) {
      this.ownerService.updatePackage(this.editingPackageId()!, payload).subscribe({
        next: (res) => {
          this.isSavingPackage.set(false);
          this.closePackageModal();
          this.showToast('success', res.message || 'Expedition updated successfully!');
          this.loadPackages();
          this.refreshAnalytics();
        },
        error: (err) => {
          this.isSavingPackage.set(false);
          this.packageFormError.set(err.error?.message || 'Failed to update expedition.');
        }
      });
    } else {
      this.ownerService.createPackage(payload).subscribe({
        next: (res) => {
          this.isSavingPackage.set(false);
          this.closePackageModal();
          this.showToast('success', res.message || 'New expedition product created successfully!');
          this.loadPackages();
          this.refreshAnalytics();
        },
        error: (err) => {
          this.isSavingPackage.set(false);
          this.packageFormError.set(err.error?.message || 'Failed to create expedition product.');
        }
      });
    }
  }

  togglePackageStatus(pkg: any): void {
    const newStatus = !pkg.is_active;
    this.ownerService.updatePackageStatus(pkg.id, newStatus).subscribe({
      next: (res) => {
        pkg.is_active = newStatus;
        this.showToast('success', res.message || `Expedition status updated.`);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to toggle status.');
      }
    });
  }

  openDeletePackageConfirm(pkg: any): void {
    this.packageToDelete.set(pkg);
    this.packageDeleteError.set(null);
    this.deletePackageConfirmOpen.set(true);
  }

  closeDeletePackageConfirm(): void {
    this.deletePackageConfirmOpen.set(false);
    this.packageToDelete.set(null);
    this.packageDeleteError.set(null);
  }

  confirmDeletePackage(): void {
    const pkg = this.packageToDelete();
    if (!pkg) return;

    this.isDeletingPackage.set(true);
    this.packageDeleteError.set(null);

    this.ownerService.deletePackage(pkg.id).subscribe({
      next: (res) => {
        this.isDeletingPackage.set(false);
        this.closeDeletePackageConfirm();
        this.showToast('success', res.message || 'Expedition package deleted.');
        this.loadPackages();
        this.refreshAnalytics();
      },
      error: (err) => {
        this.isDeletingPackage.set(false);
        this.packageDeleteError.set(err.error?.message || 'Failed to delete expedition package.');
      }
    });
  }

  formatPhoneNumber(phone?: string): string {
    if (!phone) return '+91 Not Listed';
    const cleaned = phone.replace(/[\s\-\(\)]/g, '');
    if (cleaned.startsWith('+91')) {
      const num = cleaned.slice(3);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      const num = cleaned.slice(2);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.startsWith('0') && cleaned.length === 11) {
      const num = cleaned.slice(1);
      return `+91 ${num.slice(0, 5)} ${num.slice(5)}`.trim();
    }
    if (cleaned.length === 10) {
      return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`.trim();
    }
    return phone.startsWith('+') ? phone : `+91 ${phone}`;
  }

  // --- Computed Filtered Add-ons ---
  filteredAddons = computed(() => {
    let list = this.addons();
    const query = this.addonSearch().toLowerCase().trim();
    const cat = this.addonCategoryFilter();
    const status = this.addonStatusFilter();

    if (query) {
      list = list.filter(a =>
        (a.item_name && a.item_name.toLowerCase().includes(query)) ||
        (a.description && a.description.toLowerCase().includes(query)) ||
        (a.category && a.category.toLowerCase().includes(query))
      );
    }

    if (cat !== 'all') {
      list = list.filter(a => a.category === cat);
    }

    if (status !== 'all') {
      const isAvail = status === 'available';
      list = list.filter(a => a.is_available === isAvail);
    }

    return list;
  });

  addonStats = computed(() => {
    const list = this.addons();
    const total = list.length;
    const active = list.filter(a => a.is_available).length;
    const inactive = total - active;
    const totalRentals = list.reduce((acc, a) => acc + (Number(a.times_booked) || 0), 0);
    const totalUnits = list.reduce((acc, a) => acc + (Number(a.total_units_rented) || 0), 0);
    const totalRevenue = list.reduce((acc, a) => acc + (Number(a.total_revenue_generated) || 0), 0);
    return { total, active, inactive, totalRentals, totalUnits, totalRevenue };
  });

  // --- Add-on Management Methods ---
  loadProtectionPlans(): void {
    this.ownerService.getProtectionPlans().subscribe({
      next: (data) => this.protectionPlans.set(data || []),
      error: () => {}
    });
  }

  loadPricingAuditLogs(): void {
    this.ownerService.getPricingAuditLogs().subscribe({
      next: (logs) => this.pricingAuditLogs.set(logs || []),
      error: () => {}
    });
  }

  loadBillingSettings(): void {
    this.ownerService.getBillingSettings().subscribe({
      next: (settings) => {
        if (settings && settings.grace_minutes !== undefined) {
          this.billingGraceMinutes.set(Number(settings.grace_minutes));
        }
      },
      error: () => {}
    });
  }

  saveBillingGraceMinutes(): void {
    const minutes = Math.max(0, Math.min(360, Math.round(Number(this.billingGraceMinutes()) || 0)));
    this.isSavingBillingGrace.set(true);
    this.ownerService.updateBillingSettings(minutes).subscribe({
      next: (res) => {
        this.isSavingBillingGrace.set(false);
        this.billingGraceMinutes.set(minutes);
        this.loadPricingAuditLogs();
        this.showToast('success', res.message || `Grace period updated to ${minutes} minutes.`);
      },
      error: (err) => {
        this.isSavingBillingGrace.set(false);
        this.showToast('error', err.error?.message || 'Failed to save grace period setting.');
      }
    });
  }

  loadAddOns(): void {
    this.ownerService.getAddOns().subscribe({
      next: (data) => this.addons.set(data),
      error: () => {}
    });
  }

  openCreateProtectionModal(): void {
    this.isEditingProtection.set(false);
    this.editingProtectionId.set(null);
    this.editingPlanWasDefault.set(false);
    this.protectionFormError.set(null);
    this.protectionFormData = {
      name: '',
      short_description: '',
      description: '',
      coverage_bullets_text: '',
      price_per_day: 0,
      is_default: this.protectionPlans().filter(p => p.is_active).length === 0,
      is_popular: false,
      is_active: true,
      replacement_default_plan_id: ''
    };
    this.protectionModalOpen.set(true);
  }

  openEditProtectionModal(plan: any, requireReplacement = false): void {
    this.isEditingProtection.set(true);
    this.editingProtectionId.set(plan.id);
    this.editingPlanWasDefault.set(Boolean(plan.is_default));
    this.protectionFormError.set(requireReplacement ? 'Select a replacement default plan before deactivating or changing the default tier.' : null);
    this.protectionFormData = {
      name: plan.name || '',
      short_description: plan.short_description || '',
      description: plan.description || '',
      coverage_bullets_text: Array.isArray(plan.coverage_bullets) ? plan.coverage_bullets.join('\n') : '',
      price_per_day: Number(plan.price_per_day) || 0,
      is_default: Boolean(plan.is_default),
      is_popular: Boolean(plan.is_popular),
      is_active: requireReplacement ? false : plan.is_active !== false,
      replacement_default_plan_id: ''
    };
    this.protectionModalOpen.set(true);
  }

  closeProtectionModal(): void {
    this.protectionModalOpen.set(false);
    this.editingProtectionId.set(null);
    this.protectionFormError.set(null);
  }

  getReplacementDefaultOptions(): any[] {
    const editingId = this.editingProtectionId();
    return this.protectionPlans().filter(p => p.is_active && p.id !== editingId);
  }

  needsReplacementDefault(): boolean {
    return this.isEditingProtection() &&
      this.editingPlanWasDefault() &&
      (!this.protectionFormData.is_default || !this.protectionFormData.is_active);
  }

  saveProtectionPlan(): void {
    if (!this.protectionFormData.name || !this.protectionFormData.name.trim()) {
      this.protectionFormError.set('Protection plan name is required.');
      return;
    }
    const price = Number(this.protectionFormData.price_per_day);
    if (isNaN(price) || price < 0) {
      this.protectionFormError.set('Price per day must be a valid non-negative number.');
      return;
    }
    if (this.needsReplacementDefault() && !this.protectionFormData.replacement_default_plan_id) {
      this.protectionFormError.set('Please select a replacement active default protection plan.');
      return;
    }

    this.isSavingProtection.set(true);
    this.protectionFormError.set(null);

    const bullets = (this.protectionFormData.coverage_bullets_text || '')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

    const payload: any = {
      name: this.protectionFormData.name.trim(),
      short_description: (this.protectionFormData.short_description || '').trim(),
      description: this.protectionFormData.description.trim(),
      coverage_bullets: bullets,
      price_per_day: price,
      is_default: Boolean(this.protectionFormData.is_default),
      is_popular: Boolean(this.protectionFormData.is_popular),
      is_active: Boolean(this.protectionFormData.is_active)
    };
    if (this.protectionFormData.replacement_default_plan_id) {
      payload.replacement_default_plan_id = this.protectionFormData.replacement_default_plan_id;
    }

    if (this.isEditingProtection() && this.editingProtectionId()) {
      this.ownerService.updateProtectionPlan(this.editingProtectionId()!, payload).subscribe({
        next: (res) => {
          this.isSavingProtection.set(false);
          this.closeProtectionModal();
          this.loadProtectionPlans();
          this.loadPricingAuditLogs();
          this.showToast('success', res.message || 'Protection plan updated.');
        },
        error: (err) => {
          this.isSavingProtection.set(false);
          this.protectionFormError.set(err.error?.message || 'Failed to update protection plan.');
        }
      });
    } else {
      this.ownerService.createProtectionPlan(payload).subscribe({
        next: (res) => {
          this.isSavingProtection.set(false);
          this.closeProtectionModal();
          this.loadProtectionPlans();
          this.loadPricingAuditLogs();
          this.showToast('success', res.message || 'Protection plan created.');
        },
        error: (err) => {
          this.isSavingProtection.set(false);
          this.protectionFormError.set(err.error?.message || 'Failed to create protection plan.');
        }
      });
    }
  }

  toggleProtectionPopular(plan: any): void {
    this.ownerService.updateProtectionPlan(plan.id, { is_popular: !plan.is_popular }).subscribe({
      next: (res) => {
        this.loadProtectionPlans();
        this.showToast('success', res.message || 'Popular badge updated.');
      },
      error: (err) => this.showToast('error', err.error?.message || 'Failed to update popular badge.')
    });
  }

  toggleProtectionActive(plan: any): void {
    if (plan.is_default && plan.is_active) {
      this.openEditProtectionModal(plan, true);
      return;
    }
    this.ownerService.updateProtectionPlan(plan.id, { is_active: !plan.is_active }).subscribe({
      next: (res) => {
        this.loadProtectionPlans();
        this.loadPricingAuditLogs();
        this.showToast('success', res.message || 'Protection plan status updated.');
      },
      error: (err) => this.showToast('error', err.error?.message || 'Failed to toggle protection plan status.')
    });
  }

  onPlanDragStart(planId: string): void {
    this.draggingPlanId.set(planId);
  }

  onPlanDrop(targetPlanId: string): void {
    const draggedId = this.draggingPlanId();
    this.draggingPlanId.set(null);
    if (!draggedId || draggedId === targetPlanId) return;
    const list = [...this.protectionPlans()];
    const fromIdx = list.findIndex(p => p.id === draggedId);
    const toIdx = list.findIndex(p => p.id === targetPlanId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    this.protectionPlans.set(list);
    this.ownerService.reorderProtectionPlans(list.map(p => p.id)).subscribe({
      next: () => this.showToast('success', 'Protection plan order saved.'),
      error: () => this.loadProtectionPlans()
    });
  }

  moveProtectionPlan(planId: string, delta: -1 | 1): void {
    const list = [...this.protectionPlans()];
    const idx = list.findIndex(p => p.id === planId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    this.protectionPlans.set(list);
    this.ownerService.reorderProtectionPlans(list.map(p => p.id)).subscribe({
      next: () => this.showToast('success', 'Protection plan order saved.'),
      error: () => this.loadProtectionPlans()
    });
  }

  onAddonDragStart(addonId: string): void {
    this.draggingAddonId.set(addonId);
  }

  onAddonDrop(targetAddonId: string): void {
    const draggedId = this.draggingAddonId();
    this.draggingAddonId.set(null);
    if (!draggedId || draggedId === targetAddonId) return;
    const list = [...this.addons()];
    const fromIdx = list.findIndex(a => a.id === draggedId);
    const toIdx = list.findIndex(a => a.id === targetAddonId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    this.addons.set(list);
    this.ownerService.reorderAddOns(list.map(a => a.id)).subscribe({
      next: () => this.showToast('success', 'Add-on sort order updated.'),
      error: () => this.loadAddOns()
    });
  }

  moveAddon(addonId: string, delta: -1 | 1): void {
    const list = [...this.addons()];
    const idx = list.findIndex(a => a.id === addonId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    this.addons.set(list);
    this.ownerService.reorderAddOns(list.map(a => a.id)).subscribe({
      next: () => this.showToast('success', 'Add-on sort order updated.'),
      error: () => this.loadAddOns()
    });
  }

  openCreateAddonModal(): void {
    this.isEditingAddon.set(false);
    this.editingAddonId.set(null);
    this.addonFormError.set(null);
    this.addonFormData = {
      item_name: '',
      category: 'outdoor',
      pricing_type: 'per_day',
      daily_rental_rate: null as any,
      max_quantity_per_booking: 5,
      low_stock_threshold: 2,
      applicable_vehicle_types_text: '',
      short_description: '',
      description: '',
      image_url: '',
      icon_name: '⛺',
      is_available: true
    };
    this.addonModalOpen.set(true);
  }

  openEditAddonModal(addon: any): void {
    this.isEditingAddon.set(true);
    this.editingAddonId.set(addon.id);
    this.addonFormError.set(null);
    this.addonFormData = {
      item_name: addon.item_name || '',
      category: addon.category || 'outdoor',
      pricing_type: addon.pricing_type === 'flat' ? 'flat' : 'per_day',
      daily_rental_rate: addon.daily_rental_rate,
      max_quantity_per_booking: addon.max_quantity_per_booking || 5,
      low_stock_threshold: addon.low_stock_threshold ?? 2,
      applicable_vehicle_types_text: Array.isArray(addon.applicable_vehicle_types) ? addon.applicable_vehicle_types.join(', ') : '',
      short_description: addon.short_description || '',
      description: addon.description || '',
      image_url: addon.image_url || '',
      icon_name: addon.icon_name || '⛺',
      is_available: addon.is_available !== false
    };
    this.addonModalOpen.set(true);
  }

  closeAddonModal(): void {
    this.addonModalOpen.set(false);
    this.editingAddonId.set(null);
    this.addonFormError.set(null);
  }

  saveAddon(): void {
    if (!this.addonFormData.item_name || !this.addonFormData.item_name.trim()) {
      this.addonFormError.set('Please provide a name for this add-on item.');
      return;
    }

    if (this.addonFormData.daily_rental_rate === null || this.addonFormData.daily_rental_rate < 0) {
      this.addonFormError.set('Please provide a valid daily rental rate (>= 0).');
      return;
    }

    this.isSavingAddon.set(true);
    this.addonFormError.set(null);

    const typesList = (this.addonFormData.applicable_vehicle_types_text || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const payload = {
      item_name: this.addonFormData.item_name.trim(),
      category: this.addonFormData.category,
      pricing_type: this.addonFormData.pricing_type || 'per_day',
      daily_rental_rate: Number(this.addonFormData.daily_rental_rate),
      max_quantity_per_booking: Math.max(1, parseInt(String(this.addonFormData.max_quantity_per_booking || 5), 10) || 5),
      low_stock_threshold: Math.max(0, parseInt(String(this.addonFormData.low_stock_threshold ?? 2), 10) || 0),
      applicable_vehicle_types: typesList,
      short_description: (this.addonFormData.short_description || '').trim(),
      description: this.addonFormData.description.trim(),
      image_url: (this.addonFormData.image_url || '').trim() || null,
      icon_name: this.addonFormData.icon_name.trim() || '⛺',
      is_available: this.addonFormData.is_available
    };

    if (this.isEditingAddon() && this.editingAddonId()) {
      this.ownerService.updateAddOn(this.editingAddonId()!, payload).subscribe({
        next: (res) => {
          this.isSavingAddon.set(false);
          this.closeAddonModal();
          this.loadAddOns();
          this.loadPricingAuditLogs();
          this.showToast('success', res.message || 'Add-on updated successfully.');
        },
        error: (err) => {
          this.isSavingAddon.set(false);
          this.addonFormError.set(err.error?.message || 'Failed to update add-on.');
        }
      });
    } else {
      this.ownerService.createAddOn(payload).subscribe({
        next: (res) => {
          this.isSavingAddon.set(false);
          this.closeAddonModal();
          this.loadAddOns();
          this.loadPricingAuditLogs();
          this.showToast('success', res.message || 'New add-on added successfully.');
        },
        error: (err) => {
          this.isSavingAddon.set(false);
          this.addonFormError.set(err.error?.message || 'Failed to create add-on.');
        }
      });
    }
  }

  openStockModal(addon: any): void {
    const map: Record<string, number> = {};
    const existingStocks = Array.isArray(addon.branch_stocks) ? addon.branch_stocks : [];
    for (const br of this.branches()) {
      const matched = existingStocks.find((s: any) => s.branch_id === br.id);
      map[br.id] = matched ? Number(matched.total_quantity) || 0 : 0;
    }
    this.stockEditingAddon.set(addon);
    this.stockBranchValues.set(map);
    this.stockFormError.set(null);
    this.stockModalOpen.set(true);
  }

  closeStockModal(): void {
    this.stockModalOpen.set(false);
    this.stockEditingAddon.set(null);
    this.stockFormError.set(null);
  }

  setBranchStockInput(branchId: string, val: any): void {
    const qty = Math.max(0, Math.floor(Number(val) || 0));
    this.stockBranchValues.update(prev => ({ ...prev, [branchId]: qty }));
  }

  getTotalHubStock(addon: any): number {
    if (!addon) return 0;
    if (addon.total_branch_stock !== undefined) return Number(addon.total_branch_stock) || 0;
    if (Array.isArray(addon.branch_stocks)) {
      return addon.branch_stocks.reduce((sum: number, s: any) => sum + (Number(s.total_quantity) || 0), 0);
    }
    return 0;
  }

  saveAllBranchStocks(): void {
    const addon = this.stockEditingAddon();
    if (!addon) return;
    const values = this.stockBranchValues();
    const branchList = this.branches();
    if (branchList.length === 0) {
      this.closeStockModal();
      return;
    }

    this.isSavingStock.set(true);
    this.stockFormError.set(null);
    let pending = branchList.length;
    let firstErr: string | null = null;

    branchList.forEach(br => {
      const qty = Math.max(0, Math.floor(Number(values[br.id]) || 0));
      this.ownerService.updateAddOnStock(addon.id, br.id, qty).subscribe({
        next: () => {
          pending--;
          if (pending === 0) {
            this.isSavingStock.set(false);
            if (!firstErr) {
              this.closeStockModal();
              this.loadAddOns();
              this.loadPricingAuditLogs();
              this.showToast('success', `Hub stock updated for "${addon.item_name}".`);
            }
          }
        },
        error: (err) => {
          if (!firstErr) firstErr = err.error?.message || 'Failed to save hub stock.';
          pending--;
          if (pending === 0) {
            this.isSavingStock.set(false);
            this.stockFormError.set(firstErr);
          }
        }
      });
    });
  }

  toggleAddonStatus(addon: any): void {
    const nextStatus = !addon.is_available;
    this.ownerService.toggleAddOnStatus(addon.id, nextStatus).subscribe({
      next: (res) => {
        this.loadAddOns();
        this.loadPricingAuditLogs();
        this.showToast('success', res.message || `Add-on status changed to ${nextStatus ? 'Available' : 'Unavailable'}.`);
      },
      error: (err) => {
        this.showToast('error', err.error?.message || 'Failed to toggle status.');
      }
    });
  }

  requestDeleteAddon(addon: any): void {
    this.confirmingDeleteAddonId.set(addon?.id || null);
  }

  cancelDeleteAddon(): void {
    if (this.isDeletingAddonId()) return;
    this.confirmingDeleteAddonId.set(null);
  }

  deleteAddon(addon: any): void {
    if (!addon?.id) return;
    this.isDeletingAddonId.set(addon.id);

    this.ownerService.deleteAddOn(addon.id).subscribe({
      next: (res) => {
        this.isDeletingAddonId.set(null);
        this.confirmingDeleteAddonId.set(null);
        this.loadAddOns();
        this.showToast('success', res.message || 'Add-on deleted successfully.');
      },
      error: (err) => {
        this.isDeletingAddonId.set(null);
        this.showToast('error', err.error?.message || 'Failed to delete add-on.');
      }
    });
  }

  showToast(type: 'success' | 'error', message: string): void {
    this.actionToast.set({ type, message });
    setTimeout(() => {
      this.actionToast.set(null);
    }, 4000);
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
