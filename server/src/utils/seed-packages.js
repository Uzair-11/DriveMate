const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');

dotenv.config({ path: require('path').resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const {
  Branch,
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  VehicleModel,
  Vehicle
} = require('../models');

const seedPackages = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[SeedPackages] MONGODB_URI not defined in .env');
      process.exit(1);
    }

    console.log('[SeedPackages] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('[SeedPackages] Connected to DB:', mongoose.connection.name);

    // 1. Clear Existing Package Collections
    await Promise.all([
      Branch.deleteMany({}),
      Package.deleteMany({}),
      PackageOriginBranch.deleteMany({}),
      PackageItinerary.deleteMany({}),
      PackageEligibleVehicle.deleteMany({}),
      PackageMedia.deleteMany({}),
      PackageDepartureSlot.deleteMany({}),
      PackageBooking.deleteMany({}),
      PackageGearAddOn.deleteMany({}),
      PackageBookingAddOn.deleteMany({})
    ]);
    console.log('[SeedPackages] Cleared existing branch & package collections.');

    // 2. Insert Branches
    const branches = await Branch.create([
      {
        branch_name: 'Mumbai - Bandra Kurla Transit Hub',
        branch_code: 'MUM-001',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        street_address: 'G Block, BKC & Terminal 2 Parking, Mumbai',
        postal_code: '400051',
        latitude: 19.0657,
        longitude: 72.8687,
        contact_phone: '+91 9820011001',
        contact_email: 'mumbai.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Pune - Baner Main Expedition Yard',
        branch_code: 'PUN-001',
        city: 'Pune',
        state: 'Maharashtra',
        country: 'India',
        street_address: 'Baner Highstreet, Opp. Westend, Pune',
        postal_code: '411045',
        latitude: 18.5590,
        longitude: 73.7868,
        contact_phone: '+91 9820011002',
        contact_email: 'pune.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Delhi NCR - Aerocity Transit Hub',
        branch_code: 'DEL-001',
        city: 'New Delhi',
        state: 'Delhi',
        country: 'India',
        street_address: 'Asset 8, Hospitality District, Aerocity, New Delhi',
        postal_code: '110037',
        latitude: 28.5503,
        longitude: 77.1215,
        contact_phone: '+91 9820011003',
        contact_email: 'delhi.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Goa - Panjim Waterfront Hub',
        branch_code: 'GOA-001',
        city: 'Panjim',
        state: 'Goa',
        country: 'India',
        street_address: 'Dayanand Bandodkar Marg, Panjim',
        postal_code: '403001',
        latitude: 15.4989,
        longitude: 73.8278,
        contact_phone: '+91 9820011004',
        contact_email: 'goa.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Bengaluru - Indiranagar Hub',
        branch_code: 'BLR-001',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        street_address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru',
        postal_code: '560038',
        latitude: 12.9784,
        longitude: 77.6408,
        contact_phone: '+91 9820011005',
        contact_email: 'bengaluru.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Manali - Himalayan Base Yard',
        branch_code: 'MAN-001',
        city: 'Manali',
        state: 'Himachal Pradesh',
        country: 'India',
        street_address: 'Mall Road & Solang Valley Highway, Manali',
        postal_code: '175131',
        latitude: 32.2396,
        longitude: 77.1887,
        contact_phone: '+91 9820011006',
        contact_email: 'manali.hub@drivemate.in',
        is_active: true
      },
      {
        branch_name: 'Ahmedabad - SG Highway Hub',
        branch_code: 'AMD-001',
        city: 'Ahmedabad',
        state: 'Gujarat',
        country: 'India',
        street_address: 'Sarkhej - Gandhinagar Hwy, Bodakdev, Ahmedabad',
        postal_code: '380054',
        latitude: 23.0373,
        longitude: 72.5118,
        contact_phone: '+91 9820011007',
        contact_email: 'ahmedabad.hub@drivemate.in',
        is_active: true
      }
    ]);
    console.log(`[SeedPackages] Created ${branches.length} branches.`);

    // Assign branch_id to existing physical vehicles
    const vehicles = await Vehicle.find();
    if (vehicles.length > 0) {
      await Vehicle.updateMany({ license_plate_number: /MH 14|MH 12/ }, { branch_id: branches[1].id }); // Pune
      await Vehicle.updateMany({ license_plate_number: /MH 02|MH 04/ }, { branch_id: branches[0].id }); // Mumbai
      await Vehicle.updateMany({ license_plate_number: /DL 01/ }, { branch_id: branches[2].id }); // Delhi
      await Vehicle.updateMany({ license_plate_number: /GA 03/ }, { branch_id: branches[3].id }); // Goa
      await Vehicle.updateMany({ license_plate_number: /KA 05/ }, { branch_id: branches[4].id }); // Bangalore
      await Vehicle.updateMany({ license_plate_number: /HP 01/ }, { branch_id: branches[5].id }); // Manali
      console.log('[SeedPackages] Updated physical vehicles with assigned branch_ids.');
    }

    const branchMap = {};
    branches.forEach(b => { branchMap[b.branch_code] = b.id; });

    // 3. Insert Road-Trip Packages
    const packages = await Package.create([
      {
        title: 'Manali to Leh Himalayan High-Altitude Odyssey',
        slug: 'manali-leh-himalayan-odyssey',
        destination_region: 'Ladakh & Spiti',
        duration_days: 7,
        duration_nights: 6,
        difficulty_level: 'challenging',
        overview: 'Conquer the legendary highway across Rohtang, Baralacha La, 21 Gata Loops, and Tanglang La to the high plateau of Leh, Nubra Valley sand dunes, and the deep blue Pangong Tso.',
        inclusions: [
          'Self-Drive 4x4 SUV or Royal Enfield Himalayan with fuel allowance',
          'Handpicked boutique hotel & luxury dome camp stays',
          'Inner Line Permits (ILP) for Nubra Valley & Pangong Tso',
          'High-altitude medical oxygen kit & backup vehicle support',
          'Buffet breakfast and dinners included throughout the circuit',
          'All highway FASTag toll clearances and environmental fees'
        ],
        exclusions: [
          'Flights / Transit to Manali origin branch',
          'Personal riding gear / heavy winter apparel',
          'Monastery entry fees & personal shopping'
        ],
        base_price_per_person: 28999,
        min_travelers: 1,
        max_travelers: 8,
        is_featured: true,
        is_active: true
      },
      {
        title: 'Mumbai to Goa Konkan Coastal Highway (NH 66)',
        slug: 'mumbai-goa-konkan-coastal-trail',
        destination_region: 'Konkan & Goa',
        duration_days: 4,
        duration_nights: 3,
        difficulty_level: 'moderate',
        overview: 'Cruise along the Arabian Sea coastline across scenic estuaries, mango orchards, Chiplun Ghats, Ganpatipule beach, and historic sea forts down to the sunny shores of North Goa.',
        inclusions: [
          'DriveMate Self-Drive SUV with unlimited kms & active FASTag',
          'Beachfront heritage resort stays in Kashid, Ganpatipule & Goa',
          'Authentic coastal Malvani & Konkani seafood culinary experiences',
          'Scuba diving / snorkeling pass at Tarkarli & Sindhudurg Fort visit',
          'All-India Tourist Permit (AITP) interstate border clearance'
        ],
        exclusions: [
          'Alcoholic beverages and water sports extras',
          'Toll surcharges beyond pre-cleared routes'
        ],
        base_price_per_person: 14999,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: true,
        is_active: true
      },
      {
        title: 'Bengaluru to Coorg & Wayanad Rainforest Trail',
        slug: 'bengaluru-coorg-wayanad-rainforest',
        destination_region: 'Western Ghats & Coorg',
        duration_days: 3,
        duration_nights: 2,
        difficulty_level: 'easy',
        overview: 'Immerse in aromatic coffee estates, misty cloud forests, Nagarhole wildlife sanctuary safari, and panoramic Western Ghats viewpoints on this rejuvenating southern road trip.',
        inclusions: [
          'Self-drive SUV / EV with FASTag and charging network pass',
          'Plantation bungalow stays in Madikeri and luxury resort in Wayanad',
          'Early morning Nagarhole National Park Jeep Safari ticket',
          'Traditional Kodava plantation lunch and coffee-tasting tour'
        ],
        exclusions: [
          'Personal expenses and spa treatments',
          'Tips to jungle safari guides'
        ],
        base_price_per_person: 11499,
        min_travelers: 2,
        max_travelers: 6,
        is_featured: false,
        is_active: true
      }
    ]);
    console.log(`[SeedPackages] Created ${packages.length} packages.`);

    // 4. Connect Origin Branches
    await PackageOriginBranch.create([
      // Manali-Leh
      { package_id: packages[0].id, branch_id: branchMap['MAN-001'], custom_base_price: 28999, estimated_distance_km: 1150, is_available: true },
      { package_id: packages[0].id, branch_id: branchMap['DEL-001'], custom_base_price: 33499, estimated_distance_km: 2150, is_available: true },
      { package_id: packages[0].id, branch_id: branchMap['AMD-001'], custom_base_price: 36999, estimated_distance_km: 2700, is_available: true },

      // Mumbai-Goa
      { package_id: packages[1].id, branch_id: branchMap['MUM-001'], custom_base_price: 14999, estimated_distance_km: 650, is_available: true },
      { package_id: packages[1].id, branch_id: branchMap['PUN-001'], custom_base_price: 13999, estimated_distance_km: 550, is_available: true },
      { package_id: packages[1].id, branch_id: branchMap['GOA-001'], custom_base_price: 14999, estimated_distance_km: 650, is_available: true },

      // Bengaluru-Coorg
      { package_id: packages[2].id, branch_id: branchMap['BLR-001'], custom_base_price: 11499, estimated_distance_km: 660, is_available: true }
    ]);
    console.log('[SeedPackages] Created package origin branch relations.');

    // 5. Insert Day-by-Day Itineraries
    await PackageItinerary.create([
      // Manali-Leh (7 Days)
      { package_id: packages[0].id, day_number: 1, day_title: 'Manali Departure across Atal Tunnel to Jispa', day_description: 'Begin the expedition passing through the 9.02 km Atal Tunnel, entering the rugged Lahaul Valley alongside the Chandra River.', start_point: 'Manali Hub', end_point: 'Jispa Riverside', driving_distance_km: 138, stay_type: 'resort', meals_included: ['Dinner'] },
      { package_id: packages[0].id, day_number: 2, day_title: 'Jispa to Sarchu via Baralacha La (16,040 ft)', day_description: 'Ascend the dramatic Baralacha La pass, witness the turquoise Deepak Tal and Suraj Tal before descending to the windswept plains of Sarchu.', start_point: 'Jispa', end_point: 'Sarchu', driving_distance_km: 84, stay_type: 'camping', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 3, day_title: 'Sarchu to Leh via 21 Gata Loops & Tanglang La', day_description: 'Navigate the famous 21 Gata Loops, cross More Plains and conquer Tanglang La (17,480 ft), the second highest pass in the world.', start_point: 'Sarchu', end_point: 'Leh City', driving_distance_km: 250, stay_type: 'hotel', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 4, day_title: 'Acclimatization & Khardung La (17,982 ft)', day_description: 'Morning rest in Leh, explore Leh Palace, then drive up to the mighty Khardung La pass with panoramic views of the Karakoram Range.', start_point: 'Leh', end_point: 'Leh', driving_distance_km: 80, stay_type: 'hotel', meals_included: ['Breakfast'] },
      { package_id: packages[0].id, day_number: 5, day_title: 'Leh to Nubra Valley & Hunder Sand Dunes', day_description: 'Descend into the mystical Nubra Valley. Experience double-humped Bactrian camel safaris across the white sand dunes of Hunder.', start_point: 'Leh', end_point: 'Hunder (Nubra)', driving_distance_km: 125, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 6, day_title: 'Nubra to Pangong Tso via Shyok River Trail', day_description: 'Follow the raw river canyons of Shyok to reach the mesmerizing color-changing Pangong Tso lake at 14,270 ft.', start_point: 'Hunder', end_point: 'Pangong Tso', driving_distance_km: 165, stay_type: 'camping', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[0].id, day_number: 7, day_title: 'Pangong Tso to Leh via Chang La Pass (17,688 ft)', day_description: 'Witness a breathtaking sunrise over Pangong lake, conquer Chang La pass, and conclude the expedition back in Leh.', start_point: 'Pangong Tso', end_point: 'Leh Hub', driving_distance_km: 225, stay_type: 'hotel', meals_included: ['Breakfast'] },

      // Mumbai-Goa (4 Days)
      { package_id: packages[1].id, day_number: 1, day_title: 'Mumbai/Pune to Kashid Beach via Coastal Expressway', day_description: 'Depart the metro and cruise past the Western Ghats to the golden shores of Kashid. Sunset beach walk and fresh seafood dinner.', start_point: 'Mumbai / Pune Hub', end_point: 'Kashid', driving_distance_km: 140, stay_type: 'resort', meals_included: ['Dinner'] },
      { package_id: packages[1].id, day_number: 2, day_title: 'Kashid to Ganpatipule via Kashedi Ghat', day_description: 'Scenic highway driving through the heart of Konkan mango orchards and coastal cliffs to the tranquil Ganpatipule temple beach.', start_point: 'Kashid', end_point: 'Ganpatipule', driving_distance_km: 240, stay_type: 'resort', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[1].id, day_number: 3, day_title: 'Ganpatipule to Tarkarli & Sindhudurg Fort', day_description: 'Drive along turquoise backwaters to Tarkarli. Scuba diving and exploration of Chhatrapati Shivaji Maharajs historic Sindhudurg Sea Fort.', start_point: 'Ganpatipule', end_point: 'Tarkarli', driving_distance_km: 160, stay_type: 'homestay', meals_included: ['Breakfast', 'Dinner'] },
      { package_id: packages[1].id, day_number: 4, day_title: 'Tarkarli to North Goa Panjim Waterfront', day_description: 'Cross the Maharashtra-Goa border into Panjim. Conclude the road trip with Latin Quarter heritage walks and beachside dinner.', start_point: 'Tarkarli', end_point: 'Goa Panjim Hub', driving_distance_km: 110, stay_type: 'resort', meals_included: ['Breakfast'] }
    ]);
    console.log('[SeedPackages] Created day-by-day itineraries.');

    // 6. Map Eligible Vehicle Models
    const vModels = await VehicleModel.find();
    if (vModels.length >= 3) {
      await PackageEligibleVehicle.create([
        { package_id: packages[0].id, vehicle_model_id: vModels[0].id, is_recommended: true }, // Thar 4x4
        { package_id: packages[0].id, vehicle_model_id: vModels[1].id, is_recommended: true }, // Fortuner 4x4
        { package_id: packages[0].id, vehicle_model_id: vModels[2].id, is_recommended: true }, // Himalayan 450
        { package_id: packages[1].id, vehicle_model_id: vModels[0].id, is_recommended: true }, // Thar 4x4
        { package_id: packages[1].id, vehicle_model_id: vModels[3].id, is_recommended: false }, // Creta SX
        { package_id: packages[2].id, vehicle_model_id: vModels[3].id, is_recommended: true }  // Creta SX
      ]);
      console.log('[SeedPackages] Created package-eligible vehicle associations.');
    }

    // 7. Insert Package Media
    await PackageMedia.create([
      { package_id: packages[0].id, media_url: '/images/route_alpine_pass.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[0].id, media_url: '/images/himalayan_bike_india.jpg', media_type: 'image', display_order: 2, is_cover_image: false },
      { package_id: packages[1].id, media_url: '/images/scenic_roadtrip_hero.jpg', media_type: 'image', display_order: 1, is_cover_image: true },
      { package_id: packages[1].id, media_url: '/images/thar_4x4_india.jpg', media_type: 'image', display_order: 2, is_cover_image: false },
      { package_id: packages[2].id, media_url: '/images/fortuner_suv_india.jpg', media_type: 'image', display_order: 1, is_cover_image: true }
    ]);
    console.log('[SeedPackages] Created package media records.');

    // 8. Insert Scheduled Departure Slots (2026/2027)
    await PackageDepartureSlot.create([
      // Manali-Leh Slots
      { package_id: packages[0].id, origin_branch_id: branchMap['MAN-001'], start_date: new Date('2026-09-10'), end_date: new Date('2026-09-16'), max_capacity: 10, booked_count: 4, status: 'available' },
      { package_id: packages[0].id, origin_branch_id: branchMap['MAN-001'], start_date: new Date('2026-09-20'), end_date: new Date('2026-09-26'), max_capacity: 10, booked_count: 8, status: 'limited' },
      { package_id: packages[0].id, origin_branch_id: branchMap['DEL-001'], start_date: new Date('2026-10-01'), end_date: new Date('2026-10-07'), max_capacity: 8, booked_count: 2, status: 'available' },

      // Mumbai-Goa Slots
      { package_id: packages[1].id, origin_branch_id: branchMap['MUM-001'], start_date: new Date('2026-09-15'), end_date: new Date('2026-09-18'), max_capacity: 12, booked_count: 6, status: 'available' },
      { package_id: packages[1].id, origin_branch_id: branchMap['PUN-001'], start_date: new Date('2026-10-02'), end_date: new Date('2026-10-05'), max_capacity: 12, booked_count: 10, status: 'limited' },

      // Bengaluru-Coorg Slots
      { package_id: packages[2].id, origin_branch_id: branchMap['BLR-001'], start_date: new Date('2026-09-18'), end_date: new Date('2026-09-20'), max_capacity: 10, booked_count: 3, status: 'available' }
    ]);
    console.log('[SeedPackages] Created scheduled departure slots.');

    // 9. Insert Expedition Gear Add-ons
    await PackageGearAddOn.create([
      { item_name: '4-Person All-Weather Dome Camping Tent', category: 'camping', daily_rental_rate: 450, is_available: true },
      { item_name: 'Sub-Zero Extreme Himalayan Sleeping Bag (-10°C)', category: 'camping', daily_rental_rate: 250, is_available: true },
      { item_name: 'GoPro Hero 12 4K Action Camera Kit with Mounts', category: 'outdoor', daily_rental_rate: 650, is_available: true },
      { item_name: 'Heavy-Duty 12V Tire Inflator & Recovery Trax', category: 'safety', daily_rental_rate: 300, is_available: true },
      { item_name: 'High-Altitude Medical Oxygen Cylinder (300 Liters)', category: 'safety', daily_rental_rate: 400, is_available: true },
      { item_name: 'Garmin InReach Satellite SOS GPS Communicator', category: 'navigation', daily_rental_rate: 750, is_available: true }
    ]);
    console.log('[SeedPackages] Created expedition gear add-ons.');

    console.log('[SeedPackages] ========================================');
    console.log('[SeedPackages] ALL 10 BRANCH & PACKAGE TABLES SEEDED SUCCESSFULLY!');
    console.log('[SeedPackages] ========================================');
    process.exit(0);
  } catch (error) {
    console.error('[SeedPackages] Error seeding database:', error);
    process.exit(1);
  }
};

seedPackages();
