const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');

dotenv.config({ path: require('path').resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const {
  VehicleCategory,
  VehicleModel,
  Vehicle,
  VehicleImage,
  VehicleFeature,
  VehicleModelFeature,
  VehicleInspection,
  InspectionMedia,
  VehicleMaintenanceRecord
} = require('../models');

const seedFleet = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[Seed] MONGODB_URI not defined in .env');
      process.exit(1);
    }

    console.log('[Seed] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('[Seed] Connected to MongoDB:', mongoose.connection.name);

    // 1. Clear Existing Vehicle Data
    await Promise.all([
      VehicleCategory.deleteMany({}),
      VehicleModel.deleteMany({}),
      Vehicle.deleteMany({}),
      VehicleImage.deleteMany({}),
      VehicleFeature.deleteMany({}),
      VehicleModelFeature.deleteMany({}),
      VehicleInspection.deleteMany({}),
      InspectionMedia.deleteMany({}),
      VehicleMaintenanceRecord.deleteMany({})
    ]);
    console.log('[Seed] Cleared existing vehicle collections.');

    // 2. Insert Vehicle Categories
    const categories = await VehicleCategory.create([
      {
        name: '4x4 SUVs & Off-Roaders',
        slug: 'suv-4x4',
        description: 'Rugged 4WD vehicles purpose-built for mountain passes, ghats, and adventurous terrain across India.',
        icon_url: 'compass'
      },
      {
        name: 'Adventure & Touring Bikes',
        slug: 'adventure-bikes',
        description: 'Single and twin-cylinder adventure motorcycles built for Himalayan expeditions and coastal trails.',
        icon_url: 'navigation'
      },
      {
        name: 'Family Cruisers & 7-Seaters',
        slug: 'family-mpv',
        description: 'Spacious 7-seater MPVs and premium SUVs for comfortable multi-day family road trips.',
        icon_url: 'users'
      },
      {
        name: 'Premium Highway Sedans',
        slug: 'premium-sedans',
        description: 'Refined executive sedans offering maximum driving dynamics on Indian expressways.',
        icon_url: 'shield'
      },
      {
        name: 'Electric Vehicles (EV)',
        slug: 'electric-ev',
        description: 'Zero-emission electric cars with fast DC highway charging capabilities.',
        icon_url: 'zap'
      }
    ]);
    console.log(`[Seed] Created ${categories.length} vehicle categories.`);

    const catMap = {};
    categories.forEach(c => { catMap[c.slug] = c.id; });

    // 3. Insert Reusable Vehicle Features
    const features = await VehicleFeature.create([
      { feature_name: 'FASTag Enabled for Highway Tolls', category: 'Connectivity', icon_name: 'zap' },
      { feature_name: 'All India Tourist Permit (AITP)', category: 'Legal & Permit', icon_name: 'file-text' },
      { feature_name: 'Zero Security Deposit Available', category: 'Pricing', icon_name: 'shield-check' },
      { feature_name: '4WD with Low Range (4L/4H)', category: 'Off-Road', icon_name: 'activity' },
      { feature_name: 'Dual-Channel ABS & Ride Modes', category: 'Safety', icon_name: 'shield' },
      { feature_name: 'Apple CarPlay & Android Auto', category: 'Connectivity', icon_name: 'smartphone' },
      { feature_name: 'Hill Descent Control & Traction Assist', category: 'Safety', icon_name: 'trending-down' },
      { feature_name: 'Tripper TFT Turn-by-Turn GPS Navigation', category: 'Navigation', icon_name: 'map-pin' },
      { feature_name: 'Panoramic Sunroof', category: 'Comfort', icon_name: 'sun' },
      { feature_name: 'Wireless Mobile Charger', category: 'Comfort', icon_name: 'battery-charging' },
      { feature_name: 'All-Terrain AT Tyres & Alloy Wheels', category: 'Off-Road', icon_name: 'disc' }
    ]);
    console.log(`[Seed] Created ${features.length} vehicle features.`);

    const featMap = {};
    features.forEach(f => { featMap[f.feature_name] = f.id; });

    // 4. Insert Vehicle Models
    const models = await VehicleModel.create([
      {
        category_id: catMap['suv-4x4'],
        brand: 'Mahindra',
        model_name: 'Thar 4x4 Hardtop',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD',
        seating_capacity: 4,
        luggage_capacity: 'Foldable Rear (400L)',
        engine_capacity_cc: 2184,
        base_daily_rate: 2899,
        security_deposit_amount: 0,
        thumbnail_url: '/images/thar_4x4_india.jpg'
      },
      {
        category_id: catMap['suv-4x4'],
        brand: 'Toyota',
        model_name: 'Fortuner Legender 4x4',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'diesel',
        drivetrain: '4WD',
        seating_capacity: 7,
        luggage_capacity: '7 Seater + 296L (Foldable 710L)',
        engine_capacity_cc: 2755,
        base_daily_rate: 4999,
        security_deposit_amount: 5000,
        thumbnail_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png'
      },
      {
        category_id: catMap['adventure-bikes'],
        brand: 'Royal Enfield',
        model_name: 'Himalayan 450',
        model_year: 2024,
        transmission_type: 'manual',
        fuel_type: 'petrol',
        drivetrain: '2WD',
        seating_capacity: 2,
        luggage_capacity: 'Pannier Mounts + Tail Rack',
        engine_capacity_cc: 452,
        base_daily_rate: 1499,
        security_deposit_amount: 0,
        thumbnail_url: '/images/himalayan_bike_india.jpg'
      },
      {
        category_id: catMap['family-mpv'],
        brand: 'Hyundai',
        model_name: 'Creta SX (O) Turbo',
        model_year: 2024,
        transmission_type: 'dct',
        fuel_type: 'petrol',
        drivetrain: 'FWD',
        seating_capacity: 5,
        luggage_capacity: '433 Liters Boot',
        engine_capacity_cc: 1482,
        base_daily_rate: 2299,
        security_deposit_amount: 0,
        thumbnail_url: '/images/thar_4x4_india.jpg'
      },
      {
        category_id: catMap['electric-ev'],
        brand: 'Tata',
        model_name: 'Nexon EV Long Range',
        model_year: 2024,
        transmission_type: 'automatic',
        fuel_type: 'electric',
        drivetrain: 'FWD',
        seating_capacity: 5,
        luggage_capacity: '350 Liters Boot',
        engine_capacity_cc: null,
        base_daily_rate: 2499,
        security_deposit_amount: 0,
        thumbnail_url: '/images/fortuner_suv_india.jpg'
      }
    ]);
    console.log(`[Seed] Created ${models.length} vehicle models.`);

    // 5. Connect Features to Models (Junction Table)
    const modelFeatures = [
      // Thar 4x4
      { vehicle_model_id: models[0].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['Zero Security Deposit Available'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['4WD with Low Range (4L/4H)'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['All-Terrain AT Tyres & Alloy Wheels'] },
      { vehicle_model_id: models[0].id, feature_id: featMap['Apple CarPlay & Android Auto'] },

      // Fortuner 4x4
      { vehicle_model_id: models[1].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['4WD with Low Range (4L/4H)'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['Hill Descent Control & Traction Assist'] },
      { vehicle_model_id: models[1].id, feature_id: featMap['Apple CarPlay & Android Auto'] },

      // Himalayan 450
      { vehicle_model_id: models[2].id, feature_id: featMap['All India Tourist Permit (AITP)'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['Zero Security Deposit Available'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['Tripper TFT Turn-by-Turn GPS Navigation'] },
      { vehicle_model_id: models[2].id, feature_id: featMap['Dual-Channel ABS & Ride Modes'] },

      // Creta SX
      { vehicle_model_id: models[3].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[3].id, feature_id: featMap['Panoramic Sunroof'] },
      { vehicle_model_id: models[3].id, feature_id: featMap['Wireless Mobile Charger'] },
      { vehicle_model_id: models[3].id, feature_id: featMap['Apple CarPlay & Android Auto'] },

      // Nexon EV
      { vehicle_model_id: models[4].id, feature_id: featMap['FASTag Enabled for Highway Tolls'] },
      { vehicle_model_id: models[4].id, feature_id: featMap['Wireless Mobile Charger'] },
      { vehicle_model_id: models[4].id, feature_id: featMap['Apple CarPlay & Android Auto'] }
    ];
    await VehicleModelFeature.create(modelFeatures);
    console.log(`[Seed] Created ${modelFeatures.length} vehicle-model-feature relations.`);

    // 6. Insert Model Images
    const modelImages = [
      { vehicle_model_id: models[0].id, image_url: '/images/thar_4x4_india.jpg', display_order: 1, is_primary: true },
      // Toyota Fortuner Legender (Multi-view showcase)
      { vehicle_model_id: models[1].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png', display_order: 1, is_primary: true },
      { vehicle_model_id: models[1].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderLeftView.png', display_order: 2, is_primary: false },
      { vehicle_model_id: models[1].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRightView.png', display_order: 3, is_primary: false },
      { vehicle_model_id: models[1].id, image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRearView.png', display_order: 4, is_primary: false },
      { vehicle_model_id: models[2].id, image_url: '/images/himalayan_bike_india.jpg', display_order: 1, is_primary: true },
      { vehicle_model_id: models[3].id, image_url: '/images/thar_4x4_india.jpg', display_order: 1, is_primary: true },
      { vehicle_model_id: models[4].id, image_url: '/images/fortuner_suv_india.jpg', display_order: 1, is_primary: true }
    ];
    await VehicleImage.create(modelImages);
    console.log(`[Seed] Created ${modelImages.length} model image records.`);

    // 7. Insert Physical Vehicles (Fleet Inventory)
    const vehicles = await Vehicle.create([
      // Mahindra Thar Fleet
      {
        model_id: models[0].id,
        license_plate_number: 'MH 14 JM 4040',
        vin_number: 'MA1TA2TH4RP90401',
        color: 'Napoli Black',
        current_odometer_reading: 14250,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune Hub - Baner Yard',
        insurance_policy_number: 'HDFC-ERGO-89210492',
        insurance_expiry_date: new Date('2027-04-15'),
        pollution_cert_expiry_date: new Date('2027-01-20')
      },
      {
        model_id: models[0].id,
        license_plate_number: 'MH 02 EE 7788',
        vin_number: 'MA1TA2TH4RP90402',
        color: 'Rocky Beige',
        current_odometer_reading: 18500,
        fuel_level_percentage: 95,
        operational_status: 'available',
        current_yard_location: 'Mumbai Airport Hub (T2)',
        insurance_policy_number: 'ICICI-LOMBARD-4491022',
        insurance_expiry_date: new Date('2027-06-10'),
        pollution_cert_expiry_date: new Date('2027-03-15')
      },
      {
        model_id: models[0].id,
        license_plate_number: 'GA 03 C 5522',
        vin_number: 'MA1TA2TH4RP90403',
        color: 'Napoli Black',
        current_odometer_reading: 9800,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Goa Panjim Hub',
        insurance_policy_number: 'BAJAJ-ALLIANZ-309101',
        insurance_expiry_date: new Date('2027-08-20'),
        pollution_cert_expiry_date: new Date('2027-05-12')
      },

      // Toyota Fortuner Fleet
      {
        model_id: models[1].id,
        license_plate_number: 'DL 01 AX 9911',
        vin_number: 'MBJ82FT40N90201',
        color: 'Pearl White',
        current_odometer_reading: 22100,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Delhi NCR Aerocity Hub',
        insurance_policy_number: 'TATA-AIG-99881122',
        insurance_expiry_date: new Date('2027-03-30'),
        pollution_cert_expiry_date: new Date('2027-01-10')
      },
      {
        model_id: models[1].id,
        license_plate_number: 'KA 05 MN 3344',
        vin_number: 'MBJ82FT40N90202',
        color: 'Phantom Black',
        current_odometer_reading: 16400,
        fuel_level_percentage: 90,
        operational_status: 'available',
        current_yard_location: 'Bengaluru Indiranagar Hub',
        insurance_policy_number: 'NEW-INDIA-55443322',
        insurance_expiry_date: new Date('2027-07-15'),
        pollution_cert_expiry_date: new Date('2027-04-22')
      },

      // Royal Enfield Himalayan Fleet
      {
        model_id: models[2].id,
        license_plate_number: 'MH 12 RE 4501',
        vin_number: 'ME3H450RE99001',
        color: 'Kaza Brown',
        current_odometer_reading: 6200,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune Hub - Baner Yard',
        insurance_policy_number: 'HDFC-ERGO-BIKE-112',
        insurance_expiry_date: new Date('2027-09-01'),
        pollution_cert_expiry_date: new Date('2027-06-15')
      },
      {
        model_id: models[2].id,
        license_plate_number: 'HP 01 HM 4502',
        vin_number: 'ME3H450RE99002',
        color: 'Slate Himalayan',
        current_odometer_reading: 8900,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Manali Mall Road Hub',
        insurance_policy_number: 'ICICI-LOMBARD-BIKE-331',
        insurance_expiry_date: new Date('2027-05-18'),
        pollution_cert_expiry_date: new Date('2027-02-14')
      },

      // Hyundai Creta
      {
        model_id: models[3].id,
        license_plate_number: 'MH 14 CT 1234',
        vin_number: 'MALC751SX90881',
        color: 'Titan Grey',
        current_odometer_reading: 11300,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Pune Hub - Baner Yard',
        insurance_policy_number: 'DIGIT-INS-77665544',
        insurance_expiry_date: new Date('2027-10-12'),
        pollution_cert_expiry_date: new Date('2027-07-05')
      },

      // Nexon EV
      {
        model_id: models[4].id,
        license_plate_number: 'MH 04 NX 9000',
        vin_number: 'MAT623EV90441',
        color: 'Empowered Teal',
        current_odometer_reading: 8400,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Mumbai Airport Hub (T2)',
        insurance_policy_number: 'TATA-AIG-EV-441199',
        insurance_expiry_date: new Date('2027-11-20'),
        pollution_cert_expiry_date: new Date('2027-08-30')
      }
    ]);
    console.log(`[Seed] Created ${vehicles.length} physical fleet vehicles with Indian registration.`);

    // 8. Insert Sample Vehicle Inspections
    const inspection = await VehicleInspection.create({
      vehicle_id: vehicles[0].id,
      inspection_type: 'pre_rental',
      odometer_reading: 14250,
      fuel_level_percentage: 100,
      exterior_cleanliness_rating: 5,
      interior_cleanliness_rating: 5,
      has_scratches_or_damage: false,
      notes: 'Full 50-point pre-delivery inspection cleared. FASTag active, tyres at 32 PSI, cabin sanitized.'
    });

    await InspectionMedia.create([
      {
        inspection_id: inspection.id,
        media_url: '/images/thar_4x4_india.jpg',
        media_type: 'image',
        tag: 'front'
      },
      {
        inspection_id: inspection.id,
        media_url: '/images/thar_4x4_india.jpg',
        media_type: 'image',
        tag: 'odometer'
      }
    ]);
    console.log('[Seed] Created sample inspection & media records.');

    // 9. Insert Sample Vehicle Maintenance Record
    await VehicleMaintenanceRecord.create({
      vehicle_id: vehicles[0].id,
      service_type: 'routine_service',
      status: 'completed',
      odometer_at_service: 10000,
      service_cost: 3850,
      work_description: '10,000 km Scheduled Service: Engine oil (mHawk Diesel synthetic) replaced, oil filter replaced, wheel alignment and brake pads inspected.',
      started_at: new Date('2026-06-01'),
      completed_at: new Date('2026-06-01')
    });
    console.log('[Seed] Created sample maintenance record.');

    console.log('[Seed] ========================================');
    console.log('[Seed] ALL 9 VEHICLE TABLES SEEDED SUCCESSFULLY!');
    console.log('[Seed] ========================================');
    process.exit(0);
  } catch (error) {
    console.error('[Seed] Error seeding vehicle fleet database:', error);
    process.exit(1);
  }
};

seedFleet();
