import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { vi } from 'vitest';
import { HomeComponent } from './home/home.component';
import { FleetComponent } from './fleet/fleet.component';
import { VehicleDetailComponent } from './vehicle-detail/vehicle-detail.component';
import { PackagesComponent } from './packages/packages.component';
import { PackageDetailComponent } from './package-detail/package-detail.component';
import { AboutComponent } from './about/about.component';
import { LegalComponent } from './legal/legal.component';
import { environment } from '../../environments/environment';

describe('Public Pages (Home, Fleet, Packages, About, Legal)', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    window.scrollTo = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'legal/:slug', component: LegalComponent }]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('HomeComponent initializes and loads fleet, packages, and branches cleanly', () => {
    const fixture = TestBed.createComponent(HomeComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/packages`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/branches`).flush({ success: true, data: [] });

    expect(comp).toBeTruthy();
  });

  it('FleetComponent filters vehicles by category, fuel, transmission, and search query', () => {
    const fixture = TestBed.createComponent(FleetComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({
      success: true,
      data: [
        {
          id: 'm1',
          name: 'Mahindra Thar 4x4',
          brand: 'Mahindra',
          model_name: 'Thar',
          model_year: 2025,
          category: 'suv',
          categoryLabel: '4x4 SUV',
          pricePerDay: 3500,
          baseDailyRate: 3500,
          securityDepositAmount: 5000,
          image: '/a.jpg',
          images: [],
          rating: 4.9,
          reviewCount: 20,
          tripsCount: 50,
          specs: { seats: 4, drivetrain: '4WD', transmission: 'AUTOMATIC', fuelType: 'DIESEL', storage: '4 bags' },
          features: ['Cruise Control', '4x4 Low Range'],
          availableFleetCount: 2,
          totalFleetCount: 2,
          badge: 'Top'
        },
        {
          id: 'm2',
          name: 'Royal Enfield Himalayan 450',
          brand: 'Royal Enfield',
          model_name: 'Himalayan 450',
          model_year: 2025,
          category: 'bike',
          categoryLabel: 'Adventure Bike',
          pricePerDay: 1800,
          baseDailyRate: 1800,
          securityDepositAmount: 2000,
          image: '/b.jpg',
          images: [],
          rating: 4.8,
          reviewCount: 15,
          tripsCount: 30,
          specs: { seats: 2, drivetrain: 'RWD', transmission: 'MANUAL', fuelType: 'PETROL', storage: 'Panniers' },
          features: ['ABS'],
          availableFleetCount: 3,
          totalFleetCount: 3,
          badge: 'Value'
        }
      ]
    });
    httpMock.expectOne(`${environment.apiUrl}/fleet/categories`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({ success: true, data: [] });

    expect(comp.filteredFleet().length).toBe(2);
    comp.selectedCategory.set('bike');
    expect(comp.filteredFleet().map(v => v.id)).toEqual(['m2']);

    comp.selectedCategory.set('all');
    comp.searchQuery.set('Thar');
    expect(comp.filteredFleet().map(v => v.id)).toEqual(['m1']);

    // Hub filter strictly excludes models with zero matching hub assignment
    comp.searchQuery.set('');
    comp.selectedHub.set('hub-pune');
    expect(comp.filteredFleet()).toEqual([]);
  });

  it('FleetComponent distinguishes zero stationed units from booked/unavailable units without false Currently Reserved labels', () => {
    const fixture = TestBed.createComponent(FleetComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({
      success: true,
      data: [
        {
          id: 'm-empty',
          name: 'Mahindra Scorpio-N 4x4 Z8L',
          brand: 'Mahindra',
          model_name: 'Scorpio-N',
          model_year: 2025,
          category: 'suv',
          categoryLabel: '4x4 SUV',
          pricePerDay: 3800,
          baseDailyRate: 3800,
          securityDepositAmount: 5000,
          image: '/scorpio.jpg',
          images: [],
          rating: null,
          reviewCount: 0,
          tripsCount: 0,
          specs: { seats: 7, drivetrain: '4WD', transmission: 'AUTOMATIC', fuelType: 'DIESEL', storage: '5 bags' },
          features: ['4x4'],
          availableFleetCount: 0,
          totalFleetCount: 0,
          badge: 'Top'
        },
        {
          id: 'm-maint',
          name: 'Toyota Fortuner Legender 4x4',
          brand: 'Toyota',
          model_name: 'Fortuner Legender 4x4',
          model_year: 2025,
          category: 'suv',
          categoryLabel: '4x4 SUV',
          pricePerDay: 5000,
          baseDailyRate: 5000,
          securityDepositAmount: 0,
          image: '/fortuner.jpg',
          images: [],
          rating: 4.9,
          reviewCount: 10,
          tripsCount: 20,
          specs: { seats: 7, drivetrain: '4WD', transmission: 'AUTOMATIC', fuelType: 'DIESEL', storage: '5 bags' },
          features: ['4x4'],
          availableFleetCount: 0,
          totalFleetCount: 2,
          stationedBranches: [
            { id: 'hub-amd', name: 'Ahmedabad Yard', branch_code: 'AMD-01', city: 'Ahmedabad', state: 'Gujarat', totalCount: 2, availableCount: 0 }
          ],
          badge: 'Executive Premium'
        }
      ]
    });
    httpMock.expectOne(`${environment.apiUrl}/fleet/categories`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({ success: true, data: [] });

    fixture.detectChanges();
    const domText = fixture.nativeElement.textContent || '';
    expect(domText).not.toContain('Currently Reserved');
    expect(domText).toContain('No Units Stationed');
    expect(domText).toContain('Currently Unavailable');

    comp.pickupDate.set('2026-12-20');
    comp.dropoffDate.set('2026-12-22');
    fixture.detectChanges();
    expect(comp.getAvailabilityLabel(comp.fleetList()[1])).toBe('Booked for Selected Dates');

    comp.selectedHub.set('hub-amd');
    expect(comp.getAvailabilityLabel(comp.fleetList()[0])).toBe('Not Stationed at Hub');
  });

  it('FleetComponent adapts maxPrice ceiling so vehicles priced above ₹5,500 (e.g. ₹25,000 Velar) remain visible', () => {
    const fixture = TestBed.createComponent(FleetComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({
      success: true,
      data: [
        {
          id: 'mod-velar',
          name: 'Land Rover Range Rover Velar Dynamic HSE',
          brand: 'Land Rover',
          model_name: 'Range Rover Velar Dynamic HSE',
          model_year: 2025,
          category: 'suv',
          categoryLabel: 'Luxury SUV',
          pricePerDay: 25000,
          baseDailyRate: 25000,
          securityDepositAmount: 50000,
          image: '/velar.jpg',
          images: [],
          rating: null,
          reviewCount: 0,
          tripsCount: 0,
          specs: { seats: 5, drivetrain: 'AWD', transmission: 'AUTOMATIC', fuelType: 'PETROL', storage: '5 bags' },
          features: ['Meridian Sound'],
          availableFleetCount: 2,
          totalFleetCount: 2,
          badge: 'Executive Premium'
        }
      ]
    });
    httpMock.expectOne(`${environment.apiUrl}/fleet/categories`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({ success: true, data: [] });

    fixture.detectChanges();
    expect(comp.priceCeiling()).toBe(25000);
    expect(comp.maxPrice()).toBe(25000);
    expect(comp.filteredFleet().map(v => v.id)).toEqual(['mod-velar']);

    comp.onMaxPriceChange(10000);
    expect(comp.filteredFleet()).toEqual([]);

    comp.resetFilters();
    expect(comp.maxPrice()).toBe(25000);
    expect(comp.filteredFleet().map(v => v.id)).toEqual(['mod-velar']);
  });

  it('VehicleDetailComponent locks Pick-up Hub to stationed Base Yard and renders read-only Drop-off Hub', async () => {
    const fixture = TestBed.createComponent(VehicleDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({
      success: true,
      data: [
        { id: 'hub-amd', city: 'Ahmedabad', name: 'Ahmedabad - Billionaire Street', address: 'SG Highway', lat: 0, lng: 0, vehicleCount: 2 },
        { id: 'hub-mum', city: 'Mumbai', name: 'Mumbai - BKC Yard', address: 'BKC', lat: 0, lng: 0, vehicleCount: 1 }
      ]
    });
    httpMock.expectOne(`${environment.apiUrl}/fleet/protection-plans`).flush({
      success: true,
      data: [
        { id: 'plan-standard', name: 'Standard Cover', description: 'Included cover', price_per_day: 0, is_default: true, is_popular: false, is_active: true, sort_order: 1 },
        { id: 'plan-zero-dep', name: 'Zero-Dep Adventure', description: 'Zero deductible cover', price_per_day: 499, is_default: false, is_popular: true, is_active: true, sort_order: 2 }
      ]
    });
    httpMock.match(req => req.url.startsWith(`${environment.apiUrl}/fleet/addons`)).forEach(r => r.flush({
      success: true,
      data: [
        { id: 'addon-tent', item_name: 'Roof-Top Tent', category: 'camping', pricing_type: 'per_day', daily_rental_rate: 700, max_quantity_per_booking: 3, is_available: true, available_quantity: 2 },
        { id: 'addon-cam', item_name: 'GoPro Camera', category: 'outdoor', pricing_type: 'per_day', daily_rental_rate: 450, max_quantity_per_booking: 2, is_available: true, available_quantity: 0 }
      ]
    }));
    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({
      success: true,
      data: [
        {
          id: 'mod-velar',
          name: 'Land Rover Range Rover Velar',
          brand: 'Land Rover',
          model_name: 'Range Rover Velar',
          model_year: 2025,
          category: 'suv',
          categoryLabel: 'Luxury SUV',
          pricePerDay: 5500,
          baseDailyRate: 5500,
          securityDepositAmount: 10000,
          image: '/velar.jpg',
          images: [],
          rating: 4.9,
          reviewCount: 40,
          tripsCount: 15,
          specs: { seats: 5, drivetrain: 'AWD', transmission: 'AUTOMATIC', fuelType: 'PETROL', storage: '4 bags' },
          features: [],
          availableFleetCount: 1,
          totalFleetCount: 1,
          availableBranches: ['hub-mum'],
          stationedBranches: [
            { id: 'hub-mum', name: 'Mumbai - BKC Yard', city: 'Mumbai', totalCount: 1, availableCount: 1 }
          ],
          badge: 'Executive'
        }
      ]
    });

    await new Promise(resolve => setTimeout(resolve, 200));

    // Flush any branch-scoped add-ons / quote / availability calendar refreshes triggered after syncLockedBaseHub()
    httpMock.match(req => req.url.startsWith(`${environment.apiUrl}/fleet/addons`)).forEach(r => r.flush({
      success: true,
      data: [
        { id: 'addon-tent', item_name: 'Roof-Top Tent', category: 'camping', pricing_type: 'per_day', daily_rental_rate: 700, max_quantity_per_booking: 3, is_available: true, available_quantity: 2 },
        { id: 'addon-cam', item_name: 'GoPro Camera', category: 'outdoor', pricing_type: 'per_day', daily_rental_rate: 450, max_quantity_per_booking: 2, is_available: true, available_quantity: 0 }
      ]
    }));
    httpMock.match(req => req.url.includes('/availability-calendar')).forEach(r => r.flush({
      success: true,
      unavailable_dates: [],
      date_availability: {}
    }));
    httpMock.match(req => req.url.includes('/availability?')).forEach(r => r.flush({
      success: true,
      available_units: 1,
      total_units: 1,
      hub_availability: [
        { branch_id: 'hub-mum', name: 'Mumbai - BKC Yard', city: 'Mumbai', total_units: 1, available_units: 1, open_time: '08:00', close_time: '23:00', delivery_fee: 0 }
      ]
    }));
    httpMock.match(`${environment.apiUrl}/bookings/quote`).forEach(r => r.flush({
      success: true,
      pricing: { rental_days: 3, daily_rate: 5500, base_rental_total: 16500, addons_total: 0, protection_total: 0, gst_amount: 2970, security_deposit: 10000, grand_total: 29470 }
    }));

    fixture.detectChanges();
    await fixture.whenStable();

    expect(comp.pickupHub()).toBe('hub-mum');
    expect(comp.dropoffHub()).toBe('hub-mum');
    expect(comp.isPickupHubLocked()).toBe(true);
    expect(comp.selectedPlan()?.id).toBe('plan-standard');
    expect(comp.getMaxSelectableQty(comp.availableAddons()[0])).toBe(2);
    expect(comp.getMaxSelectableQty(comp.availableAddons()[1])).toBe(0);

    // Stepper enforces stock cap of 2 on tents even though max_quantity_per_booking is 3
    comp.setAddonQuantity(comp.availableAddons()[0], 3);
    expect(comp.getAddonQuantity('addon-tent')).toBe(2);

    // Changing pick-up/return time slots immediately invalidates stale server quote so label & total never mismatch
    const baseD = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
    const nextD = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];
    comp.pickupDate.set(baseD);
    comp.dropoffDate.set(nextD);
    comp.pickupTime.set('18:00');
    comp.dropoffTime.set('18:00');
    comp.setAddonQuantity(comp.availableAddons()[0], 0);
    // Simulate a stale server quote holding 2-day total before time change
    comp.serverQuote.set({ rental_days: 2, daily_rate: 5500, base_rental_total: 11000, __quoteKey: 'stale-key' });
    expect(comp.effectiveRentalDays()).toBe(1);
    expect(comp.baseRentalTotal()).toBe(5500);

    // Selecting time slot via tray refreshes quote & keeps key synced
    comp.openTimePicker('dropoff');
    comp.selectTimeSlot('20:00');
    expect(comp.dropoffTime()).toBe('20:00');
    expect(comp.effectiveRentalDays()).toBe(2);
    expect(comp.baseRentalTotal()).toBe(11000);

    // Verified KYC applies ₹0 Zero Deposit Waiver cleanly matching Step 3 promise
    comp.kycVerified.set(true);
    comp.resetBookingProgress();
    expect(comp.depositOption()).toBe('zero');
    expect(comp.refundableDeposit()).toBe(0);

    const lockedPickupEl = fixture.nativeElement.querySelector('#locked-pickup-hub');
    const readonlyDropEl = fixture.nativeElement.querySelector('#readonly-dropoff-hub');
    expect(lockedPickupEl?.textContent).toContain('Mumbai - BKC Yard');
    expect(readonlyDropEl?.textContent).toContain('Mumbai - BKC Yard');

    const scheduleSection: HTMLElement | null = fixture.nativeElement.querySelector('.schedule-dates-section');
    const children = scheduleSection ? (Array.from(scheduleSection.children) as HTMLElement[]) : [];
    expect(children[0]?.classList.contains('date-inputs-row')).toBe(true);
    expect(children[1]?.id).toBe('date-boundary-hint');

    comp.wantsDelivery.set(true);
    comp.deliveryAddress.set('Koregaon Park, Pune');
    expect(comp.validateCurrentStep()).toBe(false);
    expect(comp.bookingError()).toMatch(/outside the pick-up hub city/i);

    // Structured pincode validation rejects wrong-city pincodes even when address mentions no city
    comp.deliveryAddress.set('Flat 4B, Bandra Road');
    comp.deliveryPincode.set('411001');
    expect(comp.validateCurrentStep()).toBe(false);
    expect(comp.bookingError()).toMatch(/pincode 411001 is outside/i);
    comp.deliveryPincode.set('400051');
    httpMock.match(() => true).forEach(r => r.flush({ success: true, data: [], unavailable_dates: [], date_availability: {}, hub_availability: [] }));
    comp.ngOnDestroy();
  });

  it('PackagesComponent filters expeditions by region/difficulty and supports resetFilters', () => {
    const fixture = TestBed.createComponent(PackagesComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/packages`).flush({
      success: true,
      data: [
        {
          id: 'p1',
          title: 'Spiti Circuit',
          slug: 'spiti',
          destination_region: 'Himachal Pradesh',
          duration_days: 7,
          duration_nights: 6,
          difficulty_level: 'challenging',
          overview: 'High altitude drive',
          inclusions: [],
          exclusions: [],
          base_price_per_person: 25000,
          min_travelers: 1,
          max_travelers: 6,
          is_featured: true,
          cover_image_url: '',
          available_origins: ['Chandigarh']
        }
      ]
    });

    expect(comp.regions()).toEqual(['Himachal Pradesh']);
    comp.selectedDifficulty.set('easy');
    expect(comp.filteredPackages().length).toBe(0);
    comp.resetFilters();
    expect(comp.filteredPackages().length).toBe(1);
  });

  it('AboutComponent and LegalComponent render cleanly and switch active policy tabs', () => {
    const aboutFixture = TestBed.createComponent(AboutComponent);
    aboutFixture.detectChanges();
    httpMock.expectOne(`${environment.apiUrl}/about`).flush({ success: true, data: null });
    expect(aboutFixture.componentInstance.activeTab()).toBe('fleet');

    const legalFixture = TestBed.createComponent(LegalComponent);
    legalFixture.detectChanges();
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    legalFixture.componentInstance.setTab('fastag-toll');
    expect(legalFixture.componentInstance.activeTab()).toBe('fastag-toll');
    expect(navSpy).toHaveBeenCalledWith(['/legal', 'fastag-toll']);
  });

  it('PackagesComponent shows distinct retry error state when /packages fails', () => {
    const fixture = TestBed.createComponent(PackagesComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/packages`).flush(
      { message: 'Catalog temporarily unavailable' },
      { status: 500, statusText: 'Server Error' }
    );
    fixture.detectChanges();

    expect(comp.isLoading()).toBe(false);
    expect(comp.loadError()).toContain('Catalog temporarily unavailable');
    expect(fixture.nativeElement.textContent).toContain("Couldn't Load Curated Road Trips");
    expect(fixture.nativeElement.textContent).not.toContain('No Expeditions Match Your Search');

    comp.loadPackages();
    httpMock.expectOne(`${environment.apiUrl}/packages`).flush({ success: true, data: [] });
    fixture.detectChanges();
    expect(comp.loadError()).toBe('');
    expect(fixture.nativeElement.textContent).toContain('No Curated Road Trips Published Yet');
  });

  it('PackageDetailComponent shows error recovery UI when package load fails and retries cleanly', () => {
    const fixture = TestBed.createComponent(PackageDetailComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/packages/gear-addons`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/payments/key`).flush({ success: true, key_id: 'rzp_test_1', mode: 'test', mock_payments_enabled: false });

    comp.loadPackageDetails('missing-trip');
    fixture.detectChanges();
    expect(fixture.nativeElement.getAttribute('data-dummy') ?? fixture.nativeElement.textContent).toBeDefined();
    expect(comp.isLoading()).toBe(true);

    httpMock.expectOne(`${environment.apiUrl}/packages/missing-trip`).flush(
      { message: 'Not found' },
      { status: 404, statusText: 'Not Found' }
    );
    fixture.detectChanges();

    expect(comp.isLoading()).toBe(false);
    expect(comp.packageData()).toBeNull();
    expect(comp.loadError()).toContain('could not be found');
    expect(fixture.nativeElement.textContent).toContain('Retry Loading Package');

    comp.retryLoad();
    httpMock.expectOne(`${environment.apiUrl}/packages/missing-trip`).flush({
      success: true,
      data: {
        id: 'pkg-1',
        title: 'Konkan Coastline Cruise',
        slug: 'missing-trip',
        destination_region: 'Maharashtra',
        duration_days: 4,
        duration_nights: 3,
        difficulty_level: 'easy',
        overview: 'Scenic coastal route',
        inclusions: [],
        exclusions: [],
        base_price_per_person: 12000,
        min_travelers: 1,
        max_travelers: 4,
        is_featured: true,
        cover_image_url: '',
        media: [],
        itineraries: [],
        origin_branches: [],
        departure_slots: []
      }
    });
    fixture.detectChanges();

    expect(comp.loadError()).toBe('');
    expect(comp.packageData()?.title).toBe('Konkan Coastline Cruise');
    expect(fixture.nativeElement.textContent).toContain('No upcoming departure slots are open right now');
  });

  it('HomeComponent shows explicit error cards and allows independent section retries', () => {
    const fixture = TestBed.createComponent(HomeComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush(
      { message: 'Fleet DB down' },
      { status: 500, statusText: 'Server Error' }
    );
    httpMock.expectOne(`${environment.apiUrl}/fleet/hubs`).flush({ success: true, data: [] });
    httpMock.expectOne(`${environment.apiUrl}/packages`).flush(
      { message: 'Packages DB down' },
      { status: 500, statusText: 'Server Error' }
    );
    httpMock.expectOne(`${environment.apiUrl}/branches`).flush({ success: true, data: [] });
    fixture.detectChanges();

    expect(comp.isLoading()).toBe(false);
    expect(comp.isPackagesLoading()).toBe(false);
    expect(comp.fleetError()).toContain('Fleet DB down');
    expect(comp.packagesError()).toContain('Packages DB down');
    expect(fixture.nativeElement.textContent).toContain("Couldn't Load Fleet Vehicles");
    expect(fixture.nativeElement.textContent).toContain("Couldn't Load Curated Expeditions");

    comp.retryFleet();
    httpMock.expectOne(`${environment.apiUrl}/fleet`).flush({ success: true, data: [] });
    expect(comp.fleetError()).toBe('');

    comp.retryPackages();
    httpMock.expectOne(`${environment.apiUrl}/packages`).flush({ success: true, data: [] });
    expect(comp.packagesError()).toBe('');
  });
});
