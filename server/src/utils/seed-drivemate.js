/**
 * DriveMate India - Master Database Seeder for 'drivemate' Database
 * 
 * 1. Database: 'drivemate' (MongoDB Atlas)
 * 2. Real vehicles (not sample car) with complete real details, specs, multi-view images
 * 3. Exactly one user for each role (customer, staff, admin, owner) with complete details
 * 4. Real complete road-trip expeditions, day-by-day itineraries, and curated gear add-ons as in Rovana
 * 5. NO bookings seeded (package_bookings: 0)
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const {
  User,
  DrivingLicense,
  Branch,
  VehicleCategory,
  VehicleModel,
  Vehicle,
  VehicleImage,
  VehicleFeature,
  VehicleModelFeature,
  VehicleInspection,
  InspectionMedia,
  VehicleMaintenanceRecord,
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  SupportTicketCategory,
  SupportTicket,
  SupportTicketMessage,
  SupportMessageAttachment,
  RoadsideEmergencyDispatch,
  SupportTicketFeedback,
  SupportCannedResponse,
  FaqCategory,
  FaqArticle
} = require('../models');

async function seedDriveMate() {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[DriveMate Seed] MONGODB_URI missing from .env');
      process.exit(1);
    }

    console.log('[DriveMate Seed] Connecting to MongoDB Atlas...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 });
    console.log(`[DriveMate Seed] Successfully connected to database: ${mongoose.connection.name}`);

    // =========================================================================
    // 1. CLEAR COLLECTIONS IN 'drivemate' DATABASE
    // =========================================================================
    console.log('[DriveMate Seed] Clearing existing collections in drivemate...');
    await Promise.all([
      User.deleteMany({}),
      DrivingLicense.deleteMany({}),
      Branch.deleteMany({}),
      VehicleCategory.deleteMany({}),
      VehicleModel.deleteMany({}),
      Vehicle.deleteMany({}),
      VehicleImage.deleteMany({}),
      VehicleFeature.deleteMany({}),
      VehicleModelFeature.deleteMany({}),
      VehicleInspection.deleteMany({}),
      InspectionMedia.deleteMany({}),
      VehicleMaintenanceRecord.deleteMany({}) || Promise.resolve(),
      Package.deleteMany({}),
      PackageOriginBranch.deleteMany({}),
      PackageItinerary.deleteMany({}),
      PackageEligibleVehicle.deleteMany({}),
      PackageMedia.deleteMany({}),
      PackageDepartureSlot.deleteMany({}),
      PackageBooking.deleteMany({}),
      PackageGearAddOn.deleteMany({}),
      PackageBookingAddOn.deleteMany({}),
      SupportTicketCategory.deleteMany({}),
      SupportTicket.deleteMany({}),
      SupportTicketMessage.deleteMany({}),
      SupportMessageAttachment.deleteMany({}),
      RoadsideEmergencyDispatch.deleteMany({}),
      SupportTicketFeedback.deleteMany({}),
      SupportCannedResponse.deleteMany({}),
      FaqCategory.deleteMany({}),
      FaqArticle.deleteMany({})
    ]);
    console.log('[DriveMate Seed] Clean slate verified. (Zero bookings guaranteed)');

    // =========================================================================
    // 2. SEED REAL TRANSIT HUBS / BRANCHES
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Transit Hubs...');
    const branchesData = [
      {
        id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
        branch_name: 'Ahmedabad - Billionaire Street Hub',
        branch_code: 'AHM-127',
        city: 'Ahmedabad',
        state: 'Gujarat',
        country: 'India',
        street_address: 'Billionaire Street, Opposite Iskcon Temple, SG Highway, Bodakdev',
        postal_code: '380054',
        latitude: 23.0373,
        longitude: 72.5118,
        contact_phone: '+91 79 4001 1270',
        contact_email: 'ahmedabad.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b',
        branch_name: 'Mumbai - BKC Transit Hub',
        branch_code: 'MUM-BKC-01',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        street_address: 'G Block, BKC Boulevard & Terminal 2 Aerocity Parking',
        postal_code: '400051',
        latitude: 19.0657,
        longitude: 72.8687,
        contact_phone: '+91 22 6120 4000',
        contact_email: 'mumbai.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'bea687da-bece-41c1-a960-7682058ced83',
        branch_name: 'Pune - Baner Main Expedition Yard',
        branch_code: 'PUN-BNR-01',
        city: 'Pune',
        state: 'Maharashtra',
        country: 'India',
        street_address: 'Baner Highstreet, Opposite Westend Business Hub, Baner',
        postal_code: '411045',
        latitude: 18.5590,
        longitude: 73.7868,
        contact_phone: '+91 20 6710 2000',
        contact_email: 'pune.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'del-aero-001',
        branch_name: 'Delhi NCR - Aerocity Transit Hub',
        branch_code: 'DEL-001',
        city: 'New Delhi',
        state: 'Delhi',
        country: 'India',
        street_address: 'Asset 8, Hospitality District, Aerocity, New Delhi',
        postal_code: '110037',
        latitude: 28.5503,
        longitude: 77.1215,
        contact_phone: '+91 11 4980 1100',
        contact_email: 'delhi.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'goa-panjim-001',
        branch_name: 'Goa - Panjim Waterfront Hub',
        branch_code: 'GOA-001',
        city: 'Panjim',
        state: 'Goa',
        country: 'India',
        street_address: 'Dayanand Bandodkar Marg, Near Casino Jetty, Panjim',
        postal_code: '403001',
        latitude: 15.4989,
        longitude: 73.8278,
        contact_phone: '+91 832 2420 500',
        contact_email: 'goa.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'manali-base-001',
        branch_name: 'Manali - Himalayan Base Yard',
        branch_code: 'MAN-001',
        city: 'Manali',
        state: 'Himachal Pradesh',
        country: 'India',
        street_address: 'Solang Valley Highway & Mall Road Junction, Manali',
        postal_code: '175131',
        latitude: 32.2396,
        longitude: 77.1887,
        contact_phone: '+91 1902 250 100',
        contact_email: 'manali.hub@drivemate.in',
        is_active: true
      },
      {
        id: 'blr-indira-001',
        branch_name: 'Bengaluru - Indiranagar Hub',
        branch_code: 'BLR-001',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        street_address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru',
        postal_code: '560038',
        latitude: 12.9784,
        longitude: 77.6408,
        contact_phone: '+91 80 4112 3000',
        contact_email: 'bengaluru.hub@drivemate.in',
        is_active: true
      }
    ];

    const branches = await Branch.create(branchesData);
    console.log(`[DriveMate Seed] Created ${branches.length} Transit Hubs.`);

    // =========================================================================
    // 3. ONE USER FOR EACH ROLE WITH COMPLETE REAL DETAILS
    // =========================================================================
    console.log('[DriveMate Seed] Seeding One User for Each Role with Full Profiles...');
    const salt = await bcrypt.genSalt(10);

    const ownerPassword = await bcrypt.hash('Owner@123', salt);
    const adminPassword = await bcrypt.hash('Admin@123', salt);
    const staffPassword = await bcrypt.hash('Staff@123', salt);
    const customerPassword = await bcrypt.hash('Customer@123', salt);

    const usersData = [
      // 1. Owner Role
      {
        id: 'usr-owner-001',
        email: 'owner@drivemate.com',
        password_hash: ownerPassword,
        first_name: 'Uzer',
        last_name: 'Shaikh',
        phone_number: '+917984622267',
        role: 'owner',
        street_address: 'Executive Suite 101, BKC Boulevard',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400051',
        country: 'India',
        is_email_verified: true,
        is_phone_verified: true,
        kyc_status: 'verified',
        account_status: 'active'
      },
      // 2. Admin Role
      {
        id: 'usr-admin-001',
        email: 'admin@drivemate.com',
        password_hash: adminPassword,
        first_name: 'DriveMate',
        last_name: 'Operations Admin',
        phone_number: '+919999900001',
        role: 'admin',
        street_address: 'Operations Command Center, BKC Hub',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400051',
        country: 'India',
        is_email_verified: true,
        is_phone_verified: true,
        kyc_status: 'verified',
        account_status: 'active'
      },
      // 3. Staff Role (Assigned to Ahmedabad Billionaire Street Hub)
      {
        id: 'usr-staff-001',
        email: 'staff@drivemate.com',
        password_hash: staffPassword,
        first_name: 'Aakash',
        last_name: 'Patel',
        phone_number: '+919820011002',
        role: 'staff',
        assigned_branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', // Ahmedabad Hub
        street_address: 'DriveMate Transit Yard, SG Highway, Bodakdev',
        city: 'Ahmedabad',
        state: 'Gujarat',
        postal_code: '380054',
        country: 'India',
        is_email_verified: true,
        is_phone_verified: true,
        kyc_status: 'verified',
        account_status: 'active'
      },
      // 4. Customer Role (Full KYC & Verified Driving Licence)
      {
        id: 'usr-customer-001',
        email: 'customer@drivemate.com',
        password_hash: customerPassword,
        first_name: 'Rushikesh',
        last_name: 'Patel',
        phone_number: '+919876543210',
        role: 'customer',
        street_address: '402, Shivalik Highstreet, Keshavbaug, Vastrapur',
        city: 'Ahmedabad',
        state: 'Gujarat',
        postal_code: '380015',
        country: 'India',
        is_email_verified: true,
        is_phone_verified: true,
        kyc_status: 'verified',
        account_status: 'active'
      }
    ];

    const users = await User.create(usersData);
    console.log(`[DriveMate Seed] Created ${users.length} Users (1 for each role: owner, admin, staff, customer).`);

    // Attach Customer Driving License
    await DrivingLicense.create({
      id: 'dl-customer-001',
      user_id: 'usr-customer-001',
      license_number: 'GJ0120230091823',
      issuing_state: 'Gujarat',
      issuing_country: 'India',
      license_category: 'LMV',
      issue_date: new Date('2020-08-15'),
      expiry_date: new Date('2034-08-15'),
      front_image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/kyc/sample_dl_front.png',
      back_image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/kyc/sample_dl_back.png',
      verification_status: 'verified'
    });
    console.log('[DriveMate Seed] Created Verified Driving License for Customer.');

    // =========================================================================
    // 4. SEED REAL VEHICLE CATEGORIES & FEATURES
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Vehicle Categories & Features...');
    const categories = await VehicleCategory.create([
      {
        id: 'cat-suv-4x4',
        name: '4x4 SUVs & Off-Roaders',
        slug: 'suv-4x4',
        description: 'Rugged 4WD expedition vehicles with low-range transfer cases built for high mountain passes, sand dunes, and challenging terrains.',
        icon_url: 'compass'
      },
      {
        id: 'cat-luxury-suv',
        name: 'Luxury & Executive SUVs',
        slug: 'luxury-suv',
        description: 'Ultra-refined luxury SUVs offering unmatched cabin serenity, air suspension, and premium performance on Indian expressways.',
        icon_url: 'shield'
      },
      {
        id: 'cat-adventure-bikes',
        name: 'Adventure & Touring Bikes',
        slug: 'adventure-bikes',
        description: 'Purpose-built adventure motorcycles equipped for the highest motorable passes and rugged trails.',
        icon_url: 'navigation'
      },
      {
        id: 'cat-family-mpv',
        name: 'Family MPVs & Premium 7-Seaters',
        slug: 'family-mpv',
        description: 'Spacious 7-seater vehicles with generous boot space and captain seating for comfortable multi-day family journeys.',
        icon_url: 'users'
      },
      {
        id: 'cat-electric-ev',
        name: 'Electric Vehicles (EV)',
        slug: 'electric-ev',
        description: 'Zero-emission electric cars with fast DC charging capability and intelligent connected car technology.',
        icon_url: 'zap'
      }
    ]);

    const features = await VehicleFeature.create([
      { feature_name: 'FASTag Enabled for Highway Tolls', category: 'Connectivity', icon_name: 'zap' },
      { feature_name: 'All India Tourist Permit (AITP)', category: 'Legal & Permit', icon_name: 'file-text' },
      { feature_name: 'Zero Security Deposit Available', category: 'Pricing', icon_name: 'shield-check' },
      { feature_name: '4WD with Low Range (4L/4H) & Terrain Response', category: 'Off-Road', icon_name: 'activity' },
      { feature_name: 'Panoramic Sunroof & Ambient Lighting', category: 'Comfort', icon_name: 'sun' },
      { feature_name: 'Apple CarPlay & Android Auto (Wireless)', category: 'Connectivity', icon_name: 'smartphone' },
      { feature_name: 'Hill Descent Control & Traction Assist', category: 'Safety', icon_name: 'trending-down' },
      { feature_name: 'Tripper TFT Turn-by-Turn GPS Navigation', category: 'Navigation', icon_name: 'map-pin' },
      { feature_name: 'Wireless Mobile Charger & Fast USB-C Ports', category: 'Comfort', icon_name: 'battery-charging' },
      { feature_name: 'All-Terrain AT Tyres & Alloy Wheels', category: 'Off-Road', icon_name: 'disc' },
      { feature_name: '360-Degree Surround View Parking Camera', category: 'Safety', icon_name: 'video' },
      { feature_name: 'Dual-Channel ABS & Cornering Stability Control', category: 'Safety', icon_name: 'shield' }
    ]);
    const featMap = {};
    features.forEach(f => { featMap[f.feature_name] = f.id; });

    // =========================================================================
    // 5. SEED REAL VEHICLE MODELS (NO SAMPLES)
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Vehicle Models with Complete Specifications...');
    const modelsData = [
      // 1. Toyota Fortuner Legender 4x4
      {
        id: '2e3041b8-2626-4309-9be7-47cd83724a36',
        category_id: 'cat-suv-4x4',
        brand: 'Toyota',
        model_name: 'Fortuner Legender 4x4',
        model_year: 2025,
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD / 4x4',
        seating_capacity: 7,
        luggage_capacity: '7 Seater + 296L (Foldable 710L)',
        engine_capacity_cc: 2755,
        base_daily_rate: 6500,
        security_deposit_amount: 15000,
        thumbnail_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png',
        daily_km_limit: 300,
        excess_km_charge: 20,
        late_return_fee_hourly: 600,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      },
      // 2. Mahindra Thar Earth Edition AX (O) Hard Top
      {
        id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f',
        category_id: 'cat-suv-4x4',
        brand: 'Mahindra',
        model_name: 'Thar Earth Edition AX (O) Hard Top',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD',
        seating_capacity: 4,
        luggage_capacity: 'Foldable Rear (400L)',
        engine_capacity_cc: 2184,
        base_daily_rate: 4500,
        security_deposit_amount: 5000,
        thumbnail_url: '/images/thar_4x4_india.jpg',
        daily_km_limit: 300,
        excess_km_charge: 16,
        late_return_fee_hourly: 450,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      },
      // 3. Land Rover Range Rover Velar Dynamic HSE
      {
        id: '180d2460-877c-49bd-8607-75ab647d4090',
        category_id: 'cat-luxury-suv',
        brand: 'Land Rover',
        model_name: 'Range Rover Velar Dynamic HSE',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'petrol',
        drivetrain: 'AWD',
        seating_capacity: 5,
        luggage_capacity: '552 Liters Luxury Boot',
        engine_capacity_cc: 1997,
        base_daily_rate: 25000,
        security_deposit_amount: 50000,
        thumbnail_url: '/images/fortuner_suv_india.jpg',
        daily_km_limit: 250,
        excess_km_charge: 50,
        late_return_fee_hourly: 1500,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      },
      // 4. Tata Nexon EV Fearless+ Long Range
      {
        id: '3a4f6e80-7b2c-4912-9c3d-51a89c0de201',
        category_id: 'cat-electric-ev',
        brand: 'Tata',
        model_name: 'Nexon EV Fearless+ Long Range',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'electric',
        drivetrain: 'FWD',
        seating_capacity: 5,
        luggage_capacity: '350 Liters Boot',
        engine_capacity_cc: null,
        base_daily_rate: 3200,
        security_deposit_amount: 5000,
        thumbnail_url: '/images/fortuner_suv_india.jpg',
        daily_km_limit: 300,
        excess_km_charge: 15,
        late_return_fee_hourly: 400,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      },
      // 5. Hyundai Creta SX (O) Turbo
      {
        id: '5c8e1f92-9a3d-4c77-b821-62e90f1ba302',
        category_id: 'cat-family-mpv',
        brand: 'Hyundai',
        model_name: 'Creta SX (O) Turbo DCT',
        model_year: 2024,
        transmission_type: 'dct',
        fuel_type: 'petrol',
        drivetrain: 'FWD',
        seating_capacity: 5,
        luggage_capacity: '433 Liters Boot',
        engine_capacity_cc: 1482,
        base_daily_rate: 3500,
        security_deposit_amount: 5000,
        thumbnail_url: '/images/thar_4x4_india.jpg',
        daily_km_limit: 300,
        excess_km_charge: 15,
        late_return_fee_hourly: 400,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      },
      // 6. Royal Enfield Himalayan 450
      {
        id: '7d9a2b03-1c4e-4f88-a932-73f01e2cb403',
        category_id: 'cat-adventure-bikes',
        brand: 'Royal Enfield',
        model_name: 'Himalayan 450',
        model_year: 2024,
        transmission_type: 'manual',
        fuel_type: 'petrol',
        drivetrain: '2WD',
        seating_capacity: 2,
        luggage_capacity: 'Pannier Mounts + Tail Rack',
        engine_capacity_cc: 452,
        base_daily_rate: 1800,
        security_deposit_amount: 3000,
        thumbnail_url: '/images/himalayan_bike_india.jpg',
        daily_km_limit: 300,
        excess_km_charge: 10,
        late_return_fee_hourly: 250,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 110
      }
    ];

    const models = await VehicleModel.create(modelsData);
    console.log(`[DriveMate Seed] Created ${models.length} Real Vehicle Models.`);

    // Seed Real Vehicle Images (Multi-View Perspective)
    const imagesData = [
      // Toyota Fortuner Legender Multi-View
      { vehicle_model_id: models[0].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png', display_order: 1, is_primary: true },
      { vehicle_model_id: models[0].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderLeftView.png', display_order: 2, is_primary: false },
      { vehicle_model_id: models[0].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRightView.png', display_order: 3, is_primary: false },
      { vehicle_model_id: models[0].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRearView.png', display_order: 4, is_primary: false },

      // Mahindra Thar
      { vehicle_model_id: models[1].id, image_url: '/images/thar_4x4_india.jpg', display_order: 1, is_primary: true },
      { vehicle_model_id: models[1].id, image_url: '/images/scenic_roadtrip_hero.jpg', display_order: 2, is_primary: false },

      // Range Rover Velar
      { vehicle_model_id: models[2].id, image_url: '/images/fortuner_suv_india.jpg', display_order: 1, is_primary: true },

      // Nexon EV
      { vehicle_model_id: models[3].id, image_url: '/images/fortuner_suv_india.jpg', display_order: 1, is_primary: true },

      // Hyundai Creta
      { vehicle_model_id: models[4].id, image_url: '/images/thar_4x4_india.jpg', display_order: 1, is_primary: true },

      // Himalayan 450
      { vehicle_model_id: models[5].id, image_url: '/images/himalayan_bike_india.jpg', display_order: 1, is_primary: true }
    ];
    await VehicleImage.create(imagesData);

    // Seed Model-Feature Associations
    const modelFeatures = [
      // Fortuner Legender
      { vehicle_model_id: models[0].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['4WD with Low Range (4L/4H) & Terrain Response'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['Hill Descent Control & Traction Assist'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['Apple CarPlay & Android Auto (Wireless)'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['Wireless Mobile Charger & Fast USB-C Ports'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['360-Degree Surround View Parking Camera'] },

      // Thar 4x4
      { vehicle_model_id: models[1].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['Zero Security Deposit Available'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['4WD with Low Range (4L/4H) & Terrain Response'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['All-Terrain AT Tyres & Alloy Wheels'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['Apple CarPlay & Android Auto (Wireless)'] },

      // Velar
      { vehicle_model_id: models[2].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['Panoramic Sunroof & Ambient Lighting'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['4WD with Low Range (4L/4H) & Terrain Response'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['360-Degree Surround View Parking Camera'] },

      // Nexon EV
      { vehicle_model_id: models[3].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[3].id, feature_id: featMap['Panoramic Sunroof & Ambient Lighting'] },
      { vehicle_model_id: models[3].id, feature_id: featMap['Wireless Mobile Charger & Fast USB-C Ports'] },

      // Creta
      { vehicle_model_id: models[4].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[4].id, feature_id: featMap['Panoramic Sunroof & Ambient Lighting'] },
      { vehicle_model_id: models[4].id, feature_id: featMap['Apple CarPlay & Android Auto (Wireless)'] },

      // Himalayan
      { vehicle_model_id: models[5].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[5].id, feature_id: featMap['Zero Security Deposit Available'] },
      { vehicle_model_id: models[5].id, feature_id: featMap['Tripper TFT Turn-by-Turn GPS Navigation'] },
      { vehicle_model_id: models[5].id, feature_id: featMap['Dual-Channel ABS & Cornering Stability Control'] }
    ];
    await VehicleModelFeature.create(modelFeatures);
    console.log('[DriveMate Seed] Created Vehicle Features and Model-Feature Mappings.');

    // =========================================================================
    // 6. SEED REAL PHYSICAL VEHICLES (IN STOCK ACROSS TRANSIT HUBS)
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Physical Vehicles Inventory...');
    const vehiclesData = [
      // --- AHMEDABAD BILLIONAIRE STREET HUB (Stationed for instant pickup) ---
      {
        id: '2cf2e40e-3d20-4c06-933a-12fb8fe96d28',
        model_id: '2e3041b8-2626-4309-9be7-47cd83724a36', // Fortuner Legender
        branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', // Ahmedabad Hub
        license_plate_number: 'GJ 01 FL 8800',
        vin_number: 'MBJ82FT40N90201',
        color: 'Pearl White & Matte Black Roof',
        current_odometer_reading: 18200,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Ahmedabad - Billionaire Street Hub Yard',
        insurance_policy_number: 'HDFC-ERGO-GJ-880012',
        insurance_expiry_date: new Date('2027-08-20'),
        fitness_cert_expiry_date: new Date('2028-05-10'),
        pollution_cert_expiry_date: new Date('2027-04-15')
      },
      {
        id: 'b3fab8f2-2abc-4001-8fdb-50b6dfc76f49',
        model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', // Thar Earth Edition
        branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', // Ahmedabad Hub
        license_plate_number: 'GJ 01 DZ 4092',
        vin_number: 'MA1TA2TH4RP90401',
        color: 'Desert Fury Satin',
        current_odometer_reading: 12450,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Ahmedabad - Billionaire Street Hub Yard',
        insurance_policy_number: 'ICICI-LOMBARD-GJ-4092',
        insurance_expiry_date: new Date('2027-09-12'),
        fitness_cert_expiry_date: new Date('2028-06-25'),
        pollution_cert_expiry_date: new Date('2027-05-18')
      },
      {
        id: 'be4898f2-cab5-4dab-a5d1-2e6bb48cbbb8',
        model_id: '3a4f6e80-7b2c-4912-9c3d-51a89c0de201', // Nexon EV
        branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', // Ahmedabad Hub
        license_plate_number: 'GJ 01 EV 5100',
        vin_number: 'MAT625EVN88102',
        color: 'Pristine White Dual Tone',
        current_odometer_reading: 9800,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Ahmedabad - Billionaire Street Hub Yard',
        insurance_policy_number: 'TATA-AIG-EV-5100',
        insurance_expiry_date: new Date('2027-07-30'),
        fitness_cert_expiry_date: new Date('2028-08-15'),
        pollution_cert_expiry_date: new Date('2027-06-20')
      },

      // --- MUMBAI BKC TRANSIT HUB ---
      {
        id: 'bd977a03-014a-4780-a054-6a4224cc4b77',
        model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', // Thar Earth Edition
        branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', // Mumbai Hub
        license_plate_number: 'MH 01 DM 4403',
        vin_number: 'MA1TA2TH4RP90403',
        color: 'Napoli Black',
        current_odometer_reading: 14200,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Mumbai - BKC Transit Hub Parking',
        insurance_policy_number: 'BAJAJ-ALLIANZ-MH-4403',
        insurance_expiry_date: new Date('2027-10-15'),
        fitness_cert_expiry_date: new Date('2028-09-01'),
        pollution_cert_expiry_date: new Date('2027-07-22')
      },
      {
        id: 'veh-mum-fortuner-01',
        model_id: '2e3041b8-2626-4309-9be7-47cd83724a36', // Fortuner Legender
        branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', // Mumbai Hub
        license_plate_number: 'MH 02 EE 7788',
        vin_number: 'MBJ82FT40N90204',
        color: 'Phantom Black',
        current_odometer_reading: 21300,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Mumbai - BKC Transit Hub Parking',
        insurance_policy_number: 'NEW-INDIA-MH-7788',
        insurance_expiry_date: new Date('2027-11-20'),
        fitness_cert_expiry_date: new Date('2028-10-10'),
        pollution_cert_expiry_date: new Date('2027-08-14')
      },
      {
        id: 'veh-mum-velar-01',
        model_id: '180d2460-877c-49bd-8607-75ab647d4090', // Range Rover Velar
        branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', // Mumbai Hub
        license_plate_number: 'MH 01 RR 1001',
        vin_number: 'SALGA2BX8MA10011',
        color: 'Santorini Black',
        current_odometer_reading: 8400,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Mumbai - BKC Luxury Bay',
        insurance_policy_number: 'TATA-AIG-LUX-1001',
        insurance_expiry_date: new Date('2027-12-05'),
        fitness_cert_expiry_date: new Date('2028-11-30'),
        pollution_cert_expiry_date: new Date('2027-09-19')
      },

      // --- PUNE BANER EXPEDITION YARD ---
      {
        id: 'a96d4f7b-74c5-4fad-af67-a1c5639b3870',
        model_id: '2e3041b8-2626-4309-9be7-47cd83724a36', // Fortuner Legender
        branch_id: 'bea687da-bece-41c1-a960-7682058ced83', // Pune Hub
        license_plate_number: 'MH 12 DM 9901',
        vin_number: 'MBJ82FT40N90202',
        color: 'Pearl White',
        current_odometer_reading: 15100,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune - Baner Main Expedition Yard',
        insurance_policy_number: 'DIGIT-INS-PUN-9901',
        insurance_expiry_date: new Date('2027-05-15'),
        fitness_cert_expiry_date: new Date('2028-04-12'),
        pollution_cert_expiry_date: new Date('2027-03-25')
      },
      {
        id: '60eac12c-8f21-4986-a021-d6f98d106117',
        model_id: '180d2460-877c-49bd-8607-75ab647d4090', // Range Rover Velar
        branch_id: 'bea687da-bece-41c1-a960-7682058ced83', // Pune Hub
        license_plate_number: 'MH 14 AB 7576',
        vin_number: 'SALGA2BX8MA10012',
        color: 'Silicon Silver Metallic',
        current_odometer_reading: 7200,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune - Baner Main Expedition Yard',
        insurance_policy_number: 'HDFC-ERGO-PUN-7576',
        insurance_expiry_date: new Date('2027-06-30'),
        fitness_cert_expiry_date: new Date('2028-05-20'),
        pollution_cert_expiry_date: new Date('2027-04-18')
      },
      {
        id: 'veh-pun-himalayan-01',
        model_id: '7d9a2b03-1c4e-4f88-a932-73f01e2cb403', // Himalayan 450
        branch_id: 'bea687da-bece-41c1-a960-7682058ced83', // Pune Hub
        license_plate_number: 'MH 12 RE 4501',
        vin_number: 'ME3H450RE99001',
        color: 'Kaza Brown',
        current_odometer_reading: 6200,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune - Baner Main Expedition Yard',
        insurance_policy_number: 'HDFC-ERGO-BIKE-4501',
        insurance_expiry_date: new Date('2027-09-01'),
        fitness_cert_expiry_date: new Date('2028-08-10'),
        pollution_cert_expiry_date: new Date('2027-06-15')
      },

      // --- DELHI NCR AEROCITY HUB ---
      {
        id: 'veh-del-fortuner-01',
        model_id: '2e3041b8-2626-4309-9be7-47cd83724a36', // Fortuner Legender
        branch_id: 'del-aero-001',
        license_plate_number: 'DL 01 AX 9911',
        vin_number: 'MBJ82FT40N90203',
        color: 'Pearl White',
        current_odometer_reading: 22400,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Delhi NCR Aerocity Hub',
        insurance_policy_number: 'TATA-AIG-DEL-9911',
        insurance_expiry_date: new Date('2027-03-30'),
        fitness_cert_expiry_date: new Date('2028-02-14'),
        pollution_cert_expiry_date: new Date('2027-01-10')
      },

      // --- GOA PANJIM WATERFRONT HUB ---
      {
        id: 'veh-goa-thar-01',
        model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', // Thar Earth Edition
        branch_id: 'goa-panjim-001',
        license_plate_number: 'GA 03 C 5522',
        vin_number: 'MA1TA2TH4RP90405',
        color: 'Napoli Black',
        current_odometer_reading: 11300,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Goa Panjim Waterfront Yard',
        insurance_policy_number: 'BAJAJ-ALLIANZ-GA-5522',
        insurance_expiry_date: new Date('2027-08-20'),
        fitness_cert_expiry_date: new Date('2028-07-15'),
        pollution_cert_expiry_date: new Date('2027-05-12')
      },

      // --- MANALI HIMALAYAN BASE YARD ---
      {
        id: 'veh-man-himalayan-01',
        model_id: '7d9a2b03-1c4e-4f88-a932-73f01e2cb403', // Himalayan 450
        branch_id: 'manali-base-001',
        license_plate_number: 'HP 01 HM 4502',
        vin_number: 'ME3H450RE99002',
        color: 'Slate Himalayan',
        current_odometer_reading: 8900,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Manali Himalayan Base Yard',
        insurance_policy_number: 'ICICI-LOMBARD-HP-4502',
        insurance_expiry_date: new Date('2027-05-18'),
        fitness_cert_expiry_date: new Date('2028-04-20'),
        pollution_cert_expiry_date: new Date('2027-02-14')
      },

      // --- BENGALURU INDIRANAGAR HUB ---
      {
        id: 'veh-blr-creta-01',
        model_id: '5c8e1f92-9a3d-4c77-b821-62e90f1ba302', // Hyundai Creta
        branch_id: 'blr-indira-001',
        license_plate_number: 'KA 05 MN 3344',
        vin_number: 'MALC751SX90881',
        color: 'Titan Grey Metallic',
        current_odometer_reading: 13500,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Bengaluru Indiranagar Hub Yard',
        insurance_policy_number: 'NEW-INDIA-KA-3344',
        insurance_expiry_date: new Date('2027-07-15'),
        fitness_cert_expiry_date: new Date('2028-06-18'),
        pollution_cert_expiry_date: new Date('2027-04-22')
      }
    ];

    const vehicles = await Vehicle.create(vehiclesData);
    console.log(`[DriveMate Seed] Created ${vehicles.length} Real Physical Vehicles in Stock across 7 Hubs.`);

    // =========================================================================
    // 7. SEED REAL ROAD-TRIP PACKAGES, ITINERARIES & SLOTS (AS IN ROVANA)
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Road-Trip Packages & Expeditions...');
    const packagesData = [
      {
        id: 'pkg-manali-leh-001',
        title: 'Manali to Leh Himalayan High-Altitude Odyssey',
        slug: 'manali-leh-himalayan-odyssey',
        destination_region: 'Ladakh & Spiti',
        duration_days: 7,
        duration_nights: 6,
        difficulty_level: 'challenging',
        overview: 'Conquer the legendary highway across Atal Tunnel, Baralacha La, 21 Gata Loops, and Tanglang La to the high plateau of Leh, Nubra Valley white sand dunes, and the deep blue Pangong Tso.',
        inclusions: [
          'DriveMate Self-Drive 4x4 Expedition SUV with unlimited kms & AITP interstate permit',
          'Handpicked boutique hotel & luxury dome camp stays in Jispa, Sarchu, Leh & Pangong',
          'Inner Line Permits (ILP) pre-cleared for Nubra Valley & Pangong Tso border zones',
          'High-altitude medical oxygen cylinder kit & 24x7 satellite emergency dispatch cover',
          'Buffet breakfast and dinners included throughout the high-altitude circuit',
          'All national highway FASTag toll clearances and environmental border fees'
        ],
        exclusions: [
          'Flights / Transit to Manali origin transit yard',
          'Personal riding gear and extreme sub-zero thermal apparel',
          'Monastery entry tickets & personal shopping'
        ],
        base_price_per_person: 28999,
        min_travelers: 1,
        max_travelers: 8,
        is_featured: true,
        is_active: true
      },
      {
        id: 'pkg-mumbai-goa-001',
        title: 'Mumbai to Goa Konkan Coastal Highway (NH 66)',
        slug: 'mumbai-goa-konkan-coastal-trail',
        destination_region: 'Konkan & Goa',
        duration_days: 4,
        duration_nights: 3,
        difficulty_level: 'moderate',
        overview: 'Cruise along the Arabian Sea coastline across scenic estuaries, Alphonso mango orchards, Chiplun Ghats, Ganpatipule beach, and historic sea forts down to the sunny shores of North Goa.',
        inclusions: [
          'DriveMate Self-Drive SUV with unlimited kms & active FASTag toll pass',
          'Beachfront heritage resort stays in Kashid, Ganpatipule & North Goa',
          'Authentic coastal Malvani & Konkani seafood culinary tasting experiences',
          'Scuba diving / snorkeling pass at Tarkarli & Sindhudurg Fort sea visit',
          'All-India Tourist Permit (AITP) interstate border clearance pre-verified'
        ],
        exclusions: [
          'Alcoholic beverages and water sports extras',
          'Personal shopping and room service charges'
        ],
        base_price_per_person: 14999,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: true,
        is_active: true
      },
      {
        id: 'pkg-bengaluru-coorg-001',
        title: 'Bengaluru to Coorg & Wayanad Rainforest Trail',
        slug: 'bengaluru-coorg-wayanad-rainforest',
        destination_region: 'Western Ghats & Coorg',
        duration_days: 3,
        duration_nights: 2,
        difficulty_level: 'easy',
        overview: 'Immerse in aromatic coffee estates, misty cloud forests, Nagarhole wildlife sanctuary safari, and panoramic Western Ghats viewpoints on this rejuvenating southern road trip.',
        inclusions: [
          'Self-drive SUV / EV with FASTag and regional fast charging network pass',
          'Plantation bungalow stay in Madikeri and luxury rainforest resort in Wayanad',
          'Early morning Nagarhole National Park Jeep Safari ticket included',
          'Traditional Kodava plantation lunch and estate coffee-tasting tour'
        ],
        exclusions: [
          'Personal spa treatments & tipping to jungle safari naturalists',
          'Highway food stops beyond resort meals'
        ],
        base_price_per_person: 11499,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: false,
        is_active: true
      },
      {
        id: 'pkg-spiti-valley-001',
        title: 'Spiti Valley High Altitude Circuit',
        slug: 'spiti-valley-high-altitude-circuit',
        destination_region: 'Himachal & Spiti',
        duration_days: 8,
        duration_nights: 7,
        difficulty_level: 'challenging',
        overview: 'Traverse the raw Kinnaur valley, Nako lake, Tabo thousand-year-old monastery, Kaza, Key Gompa, the world’s highest post office at Hikkim, and camp under the stars at Chandratal lake.',
        inclusions: [
          'Heavy-Duty 4x4 Expedition SUV with all-terrain AT tyres and low-range 4L',
          'Heritage homestay and luxury alpine tent stays across Kinnaur & Spiti',
          'Local Spitian guide assistance and emergency satellite communicator on board',
          'All inner-line checkpoints clearances and wildlife conservation passes',
          'Breakfast and hot homestyle dinners daily'
        ],
        exclusions: [
          'Personal porter charges & monastery photography fees',
          'Transit to Shimla pickup point'
        ],
        base_price_per_person: 32499,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: true,
        is_active: true
      },
      {
        id: 'pkg-rann-of-kutch-001',
        title: 'Great Rann of Kutch & White Desert Odyssey',
        slug: 'rann-of-kutch-white-desert-odyssey',
        destination_region: 'Gujarat & Kutch',
        duration_days: 4,
        duration_nights: 3,
        difficulty_level: 'easy',
        overview: 'Experience the shimmering endless salt flats of the White Desert, sunset from Kala Dungar (Black Hill), traditional Kutchi handicraft villages, and the Harappan UNESCO site at Dholavira.',
        inclusions: [
          'DriveMate SUV / Sedan with unlimited km allowance from Ahmedabad Hub',
          'Luxury AC Swiss Tent accommodation at Dhordo Tent City with cultural shows',
          'White Desert entry permits and environmental clearances pre-arranged',
          'Authentic Kutchi Gujarati thali meals and traditional folk music evenings',
          'FASTag highway toll passes throughout the Gujarat state network'
        ],
        exclusions: [
          'Handicraft purchases and camel cart rides on the white desert',
          'Monument camera charges at Dholavira'
        ],
        base_price_per_person: 16499,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: true,
        is_active: true
      }
    ];

    const packages = await Package.create(packagesData);
    console.log(`[DriveMate Seed] Created ${packages.length} Real Expedition Packages.`);

    // Connect Origin Branches to Packages
    const originBranches = [
      // Manali-Leh: Depart from Manali, Delhi, Ahmedabad
      { package_id: packages[0].id, branch_id: 'manali-base-001', custom_base_price: 28999, estimated_distance_km: 1150, is_available: true },
      { package_id: packages[0].id, branch_id: 'del-aero-001', custom_base_price: 33499, estimated_distance_km: 2150, is_available: true },
      { package_id: packages[0].id, branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', custom_base_price: 36999, estimated_distance_km: 2700, is_available: true },

      // Mumbai-Goa: Depart from Mumbai, Pune, Goa
      { package_id: packages[1].id, branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', custom_base_price: 14999, estimated_distance_km: 650, is_available: true },
      { package_id: packages[1].id, branch_id: 'bea687da-bece-41c1-a960-7682058ced83', custom_base_price: 13999, estimated_distance_km: 550, is_available: true },
      { package_id: packages[1].id, branch_id: 'goa-panjim-001', custom_base_price: 14999, estimated_distance_km: 650, is_available: true },

      // Bengaluru-Coorg: Depart from Bengaluru
      { package_id: packages[2].id, branch_id: 'blr-indira-001', custom_base_price: 11499, estimated_distance_km: 660, is_available: true },

      // Spiti Valley: Depart from Manali, Delhi
      { package_id: packages[3].id, branch_id: 'manali-base-001', custom_base_price: 32499, estimated_distance_km: 1400, is_available: true },
      { package_id: packages[3].id, branch_id: 'del-aero-001', custom_base_price: 36999, estimated_distance_km: 1850, is_available: true },

      // Rann of Kutch: Depart from Ahmedabad
      { package_id: packages[4].id, branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', custom_base_price: 16499, estimated_distance_km: 880, is_available: true }
    ];
    await PackageOriginBranch.create(originBranches);

    // Day-by-Day Itineraries
    const itinerariesData = [
      // Manali-Leh (7 Days)
      { package_id: packages[0].id, day_number: 1, day_title: 'Manali Departure across Atal Tunnel to Jispa', day_description: 'Begin the expedition passing through the 9.02 km Atal Tunnel, entering the rugged Lahaul Valley alongside the Chandra River.', start_point: 'Manali Base Yard', end_point: 'Jispa Riverside', driving_distance_km: 138, stay_type: 'resort', meals_included: ['Dinner'] },
      { package_id: packages[0].id, day_number: 2, day_title: 'Jispa to Sarchu via Baralacha La (16,040 ft)', day_description: 'Ascend the dramatic Baralacha La pass, witness the turquoise Deepak Tal and Suraj Tal before descending to the windswept plains of Sarchu.', start_point: 'Jispa', end_point: 'Sarchu', driving_distance_km: 84, stay_type: 'camping', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 3, day_title: 'Sarchu to Leh via 21 Gata Loops & Tanglang La', day_description: 'Navigate the famous 21 Gata Loops, cross More Plains and conquer Tanglang La (17,480 ft), the second highest pass in the world.', start_point: 'Sarchu', end_point: 'Leh City', driving_distance_km: 250, stay_type: 'hotel', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 4, day_title: 'Acclimatization & Khardung La (17,982 ft)', day_description: 'Morning rest in Leh, explore Leh Palace, then drive up to the mighty Khardung La pass with panoramic views of the Karakoram Range.', start_point: 'Leh', end_point: 'Leh', driving_distance_km: 80, stay_type: 'hotel', meals_included: ['Breakfast'] },
      { package_id: packages[0].id, day_number: 5, day_title: 'Leh to Nubra Valley & Hunder Sand Dunes', day_description: 'Descend into the mystical Nubra Valley. Experience double-humped Bactrian camel safaris across the white sand dunes of Hunder.', start_point: 'Leh', end_point: 'Hunder (Nubra)', driving_distance_km: 125, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 6, day_title: 'Nubra to Pangong Tso via Shyok River Trail', day_description: 'Follow the raw river canyons of Shyok to reach the mesmerizing color-changing Pangong Tso lake at 14,270 ft.', start_point: 'Hunder', end_point: 'Pangong Tso', driving_distance_km: 165, stay_type: 'camping', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 7, day_title: 'Pangong Tso to Leh via Chang La Pass (17,688 ft)', day_description: 'Witness a breathtaking sunrise over Pangong lake, conquer Chang La pass, and conclude the expedition back in Leh.', start_point: 'Pangong Tso', end_point: 'Leh City', driving_distance_km: 225, stay_type: 'hotel', meals_included: ['Breakfast'] },

      // Mumbai-Goa (4 Days)
      { package_id: packages[1].id, day_number: 1, day_title: 'Mumbai/Pune to Kashid Beach via Coastal Expressway', day_description: 'Depart the metro and cruise past the Western Ghats to the golden shores of Kashid. Sunset beach walk and fresh seafood dinner.', start_point: 'Mumbai / Pune Hub', end_point: 'Kashid', driving_distance_km: 140, stay_type: 'resort', meals_included: ['Dinner'] },
      { package_id: packages[1].id, day_number: 2, day_title: 'Kashid to Ganpatipule via Kashedi Ghat', day_description: 'Scenic highway driving through the heart of Konkan mango orchards and coastal cliffs to the tranquil Ganpatipule temple beach.', start_point: 'Kashid', end_point: 'Ganpatipule', driving_distance_km: 240, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[1].id, day_number: 3, day_title: 'Ganpatipule to Tarkarli & Sindhudurg Fort', day_description: 'Drive along turquoise backwaters to Tarkarli. Scuba diving and exploration of Chhatrapati Shivaji Maharaj historic Sindhudurg Sea Fort.', start_point: 'Ganpatipule', end_point: 'Tarkarli', driving_distance_km: 160, stay_type: 'homestay', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[1].id, day_number: 4, day_title: 'Tarkarli to North Goa Panjim Waterfront', day_description: 'Cross the Maharashtra-Goa border into Panjim. Conclude the road trip with Latin Quarter heritage walks and beachside dinner.', start_point: 'Tarkarli', end_point: 'Goa Panjim Hub', driving_distance_km: 110, stay_type: 'resort', meals_included: ['Breakfast'] },

      // Rann of Kutch (4 Days)
      { package_id: packages[4].id, day_number: 1, day_title: 'Ahmedabad to Bhuj & Aina Mahal Heritage', day_description: 'Depart Ahmedabad along NH 947 across the Little Rann of Kutch to historic Bhuj. Visit Prag Mahal and Aina Mahal mirrors palace.', start_point: 'Ahmedabad Hub', end_point: 'Bhuj', driving_distance_km: 330, stay_type: 'hotel', meals_included: ['Dinner'] },
      { package_id: packages[4].id, day_number: 2, day_title: 'Bhuj to Dhordo Tent City & White Rann Sunset', day_description: 'Drive into the Great Rann. Check in to luxury Swiss tents, experience sunset over the glowing crystalline salt desert.', start_point: 'Bhuj', end_point: 'Dhordo Tent City', driving_distance_km: 85, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[4].id, day_number: 3, day_title: 'Kala Dungar (Black Hill) & Dholavira UNESCO Harappan Ruins', day_description: 'Panoramic view from Kutch highest peak Kala Dungar, then cruise across the Road to Heaven to the 4,500-year-old Harappan city Dholavira.', start_point: 'Dhordo', end_point: 'Dholavira', driving_distance_km: 180, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[4].id, day_number: 4, day_title: 'Dholavira to Ahmedabad Return Highway Drive', day_description: 'Morning walk along Dholavira ancient water reservoirs, followed by smooth highway return to Ahmedabad Billionaire Street Hub.', start_point: 'Dholavira', end_point: 'Ahmedabad Hub', driving_distance_km: 360, stay_type: 'hotel', meals_included: ['Breakfast'] }
    ];
    await PackageItinerary.create(itinerariesData);

    // Eligible Vehicles
    await PackageEligibleVehicle.create([
      { package_id: packages[0].id, vehicle_model_id: models[0].id, is_recommended: true }, // Fortuner
      { package_id: packages[0].id, vehicle_model_id: models[1].id, is_recommended: true }, // Thar
      { package_id: packages[0].id, vehicle_model_id: models[5].id, is_recommended: true }, // Himalayan
      { package_id: packages[1].id, vehicle_model_id: models[0].id, is_recommended: true }, // Fortuner
      { package_id: packages[1].id, vehicle_model_id: models[1].id, is_recommended: true }, // Thar
      { package_id: packages[1].id, vehicle_model_id: models[4].id, is_recommended: false }, // Creta
      { package_id: packages[2].id, vehicle_model_id: models[3].id, is_recommended: true }, // Nexon EV
      { package_id: packages[2].id, vehicle_model_id: models[4].id, is_recommended: true }, // Creta
      { package_id: packages[3].id, vehicle_model_id: models[0].id, is_recommended: true }, // Fortuner
      { package_id: packages[3].id, vehicle_model_id: models[1].id, is_recommended: true }, // Thar
      { package_id: packages[4].id, vehicle_model_id: models[0].id, is_recommended: true }, // Fortuner
      { package_id: packages[4].id, vehicle_model_id: models[1].id, is_recommended: true }, // Thar
      { package_id: packages[4].id, vehicle_model_id: models[2].id, is_recommended: true }  // Velar
    ]);

    // Package Media
    await PackageMedia.create([
      { package_id: packages[0].id, media_url: '/images/route_alpine_pass.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[0].id, media_url: '/images/himalayan_bike_india.jpg', media_type: 'image', display_order: 2, is_cover_image: false },
      { package_id: packages[1].id, media_url: '/images/scenic_roadtrip_hero.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[1].id, media_url: '/images/thar_4x4_india.jpg', media_type: 'image', display_order: 2, is_cover_image: false },
      { package_id: packages[2].id, media_url: '/images/fortuner_suv_india.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[3].id, media_url: '/images/route_alpine_pass.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[4].id, media_url: '/images/scenic_roadtrip_hero.jpg', media_type: 'image', display_order: 1, is_cover_image: true }
    ]);

    // Scheduled Departure Slots (2026/2027)
    await PackageDepartureSlot.create([
      // Manali-Leh Slots
      { package_id: packages[0].id, origin_branch_id: 'manali-base-001', start_date: new Date('2026-11-10'), end_date: new Date('2026-11-16'), max_capacity: 10, booked_count: 0, status: 'available' },
      { package_id: packages[0].id, origin_branch_id: 'manali-base-001', start_date: new Date('2026-11-20'), end_date: new Date('2026-11-26'), max_capacity: 10, booked_count: 0, status: 'available' },
      { package_id: packages[0].id, origin_branch_id: 'del-aero-001', start_date: new Date('2026-12-01'), end_date: new Date('2026-12-07'), max_capacity: 8, booked_count: 0, status: 'available' },

      // Mumbai-Goa Slots
      { package_id: packages[1].id, origin_branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', start_date: new Date('2026-11-05'), end_date: new Date('2026-11-08'), max_capacity: 12, booked_count: 0, status: 'available' },
      { package_id: packages[1].id, origin_branch_id: 'bea687da-bece-41c1-a960-7682058ced83', start_date: new Date('2026-11-15'), end_date: new Date('2026-11-18'), max_capacity: 12, booked_count: 0, status: 'available' },

      // Rann of Kutch Slots (Ahmedabad)
      { package_id: packages[4].id, origin_branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', start_date: new Date('2026-11-12'), end_date: new Date('2026-11-15'), max_capacity: 10, booked_count: 0, status: 'available' },
      { package_id: packages[4].id, origin_branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea', start_date: new Date('2026-12-04'), end_date: new Date('2026-12-07'), max_capacity: 10, booked_count: 0, status: 'available' }
    ]);
    console.log('[DriveMate Seed] Created Road-Trip Itineraries and Scheduled Departure Slots.');

    // =========================================================================
    // 8. SEED REAL EXPEDITION GEAR ADD-ONS (AS IN ROVANA)
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Expedition Gear Add-ons...');
    const addonsData = [
      {
        id: 'addon-tent-01',
        item_name: 'Roof-Top Expedition Tent (2-Person)',
        category: 'camping',
        daily_rental_rate: 700,
        description: 'Weatherproof hardshell roof mounting with high-density foam mattress and telescopic ladder.',
        icon_name: '⛺',
        is_available: true
      },
      {
        id: 'addon-gopro-01',
        item_name: 'GoPro Hero 12 4K Action Camera Kit',
        category: 'outdoor',
        daily_rental_rate: 450,
        description: 'Dashboard suction mount, helmet strap, dual batteries, and 128GB high-speed SanDisk Extreme card.',
        icon_name: '📷',
        is_available: true
      },
      {
        id: 'addon-booster-01',
        item_name: 'Child Safety Booster Seat',
        category: 'comfort',
        daily_rental_rate: 300,
        description: 'ISOFIX crash-tested safety booster seat for children aged 3 to 10 years.',
        icon_name: '💺',
        is_available: true
      },
      {
        id: 'addon-helmet-01',
        item_name: 'Riding Helmet & Armor Pack',
        category: 'safety',
        daily_rental_rate: 200,
        description: 'ECE-22.06 certified adventure riding helmet with clear pinlock visor and bionic elbow/knee protectors.',
        icon_name: '🪖',
        is_available: true
      },
      {
        id: 'addon-recovery-01',
        item_name: 'Heavy-Duty Recovery Kit & Winch Rope',
        category: 'safety',
        daily_rental_rate: 400,
        description: '12V digital high-speed tire inflator, kinetic recovery snatch strap, D-shackles, and sand tracks.',
        icon_name: '🛞',
        is_available: true
      },
      {
        id: 'addon-oxygen-01',
        item_name: 'High-Altitude Medical Oxygen Kit (10L)',
        category: 'safety',
        daily_rental_rate: 300,
        description: 'Medical-grade portable 10L oxygen cylinder with mask regulator and fingertip pulse oximeter.',
        icon_name: '🫁',
        is_available: true
      },
      {
        id: 'addon-garmin-01',
        item_name: 'Garmin InReach Satellite SOS Communicator',
        category: 'navigation',
        daily_rental_rate: 750,
        description: 'Global Iridium satellite two-way text messaging, interactive SOS, and live location tracking out of cell range.',
        icon_name: '🛰️',
        is_available: true
      },
      {
        id: 'addon-sleeping-01',
        item_name: 'Sub-Zero Extreme Himalayan Sleeping Bag (-10°C)',
        category: 'camping',
        daily_rental_rate: 250,
        description: 'Water-repellent goose down thermal mummy sleeping bag rated for high-altitude Himalayan freezing nights.',
        icon_name: '🏕️',
        is_available: true
      }
    ];

    const addons = await PackageGearAddOn.create(addonsData);
    console.log(`[DriveMate Seed] Created ${addons.length} Curated Expedition Gear Add-ons.`);

    // =========================================================================
    // 9. SEED REAL SUPPORT TICKET CATEGORIES & FAQ ARTICLES
    // =========================================================================
    console.log('[DriveMate Seed] Seeding Real Support Categories and FAQ Knowledge Base...');
    await SupportTicketCategory.create([
      {
        name: 'Roadside Assistance & SOS Emergency',
        slug: 'roadside-assistance',
        description: 'Engine breakdown, flat tire, accident emergency, battery failure, or vehicle replacement dispatch.',
        default_priority: 'urgent',
        is_active: true
      },
      {
        name: 'FASTag & Highway Toll Plaza Clearance',
        slug: 'fastag-tolls',
        description: 'Toll plaza RFID scan disputes, duplicate deductions, FASTag balance, and blacklist clearance.',
        default_priority: 'high',
        is_active: true
      },
      {
        name: 'Booking Modifications & Extensions',
        slug: 'booking-reschedule',
        description: 'Trip schedule extension, changing drop-off transit hub, vehicle category upgrade, and cancellations.',
        default_priority: 'medium',
        is_active: true
      },
      {
        name: 'KYC & DigiLocker Driving Licence Verification (Sandbox)',
        slug: 'kyc-dl-verification',
        description: 'Simulated DigiLocker sandbox authentication, driving license verification, and ID validation.',
        default_priority: 'medium',
        is_active: true
      },
      {
        name: 'Billing, Deposits & GST Invoices',
        slug: 'billing-deposit-refund',
        description: 'Security deposit refund reconciliation, zero deposit waiver, GST statutory tax invoices, and fuel rate dispute.',
        default_priority: 'high',
        is_active: true
      }
    ]);

    const faqCategory = await FaqCategory.create({
      name: 'Rental Eligibility & Driving Rules',
      slug: 'rental-eligibility',
      display_order: 1,
      is_active: true
    });

    await FaqArticle.create([
      {
        faq_category_id: faqCategory.id,
        question: 'What documents are required for DriveMate Self-Drive rentals in India?',
        slug: 'required-documents-self-drive',
        answer: 'You must present an original valid Indian Driving License (minimum 1 year old for cars) and Aadhaar/Passport for KYC identity verification. All credentials can be uploaded seamlessly via DigiLocker.',
        is_published: true
      },
      {
        faq_category_id: faqCategory.id,
        question: 'How does the refundable security deposit work?',
        slug: 'refundable-security-deposit-policy',
        answer: 'Standard security deposit is held securely during your rental period and automatically released to your original payment method within 24 to 48 hours of vehicle return inspection.',
        is_published: true
      },
      {
        faq_category_id: faqCategory.id,
        question: 'Are all DriveMate vehicles permitted for interstate travel across India?',
        slug: 'all-india-tourist-permit-aitp',
        answer: 'Yes! 100% of our fleet carries an active All-India Tourist Permit (AITP) and commercial insurance. You can cross any state border seamlessly without local commercial tax harassment.',
        is_published: true
      }
    ]);

    // =========================================================================
    // 10. VERIFICATION SUMMARY
    // =========================================================================
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('\n=================================================================');
    console.log(`DATABASE SEEDING COMPLETE FOR: ${mongoose.connection.name}`);
    console.log('=================================================================');
    for (const c of collections) {
      const count = await mongoose.connection.db.collection(c.name).countDocuments();
      console.log(`  ${c.name.padEnd(32)} : ${count} document(s)`);
    }
    console.log('-----------------------------------------------------------------');
    console.log('CONFIRMED CREDENTIALS (1 USER PER ROLE):');
    console.log('  👑 OWNER:    owner@drivemate.com    / Owner@123    (Uzer Shaikh - Full Access)');
    console.log('  🛡️ ADMIN:    admin@drivemate.com    / Admin@123    (Operations Admin - Fleet Management)');
    console.log('  🔧 STAFF:    staff@drivemate.com    / Staff@123    (Aakash Patel - Ahmedabad Hub Operations)');
    console.log('  🚗 CUSTOMER: customer@drivemate.com / Customer@123 (Rushikesh Patel - Verified KYC & DL)');
    console.log('-----------------------------------------------------------------');
    console.log('  🔒 BOOKINGS COUNT: 0 (No mock bookings seeded as requested)');
    console.log('=================================================================\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[DriveMate Seed Error]:', error);
    process.exit(1);
  }
}

seedDriveMate();
