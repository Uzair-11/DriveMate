const path = require('path');
const crypto = require('crypto');
const dns = require('dns');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {
  // Ignore if DNS override is restricted
}

const {
  Branch,
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageBooking,
  VehicleModel
} = require('../models');

const ROADTRIP_SEED_DATA = [
  {
    slug: 'manali-leh-himalayan-odyssey',
    title: 'Delhi to Leh–Ladakh High-Altitude Himalayan Odyssey',
    destination_region: 'Ladakh & Himalayas',
    duration_days: 7,
    duration_nights: 6,
    difficulty_level: 'challenging',
    overview:
      'Drive from Delhi NCR across the Himalayan crest via Atal Tunnel, Baralacha La (16,040 ft), 21 Gata Loops, and Tanglang La (17,480 ft) to reach Leh, Khardung La, Nubra Valley dunes, and the turquoise waters of Pangong Tso.',
    inclusions: [
      'AITP-licensed 4x4 SUV allocation with winter-ready all-terrain tyres & active FASTag',
      'Boutique mountain hotel & heated luxury camp stays across Jispa, Leh, Nubra, and Pangong',
      'Inner Line Permits (ILP) & wildlife conservation clearances for Nubra and Pangong Tso',
      'Portable medical oxygen cylinder, satellite SOS support & experienced lead convoy pilot',
      'Daily buffet breakfast and freshly cooked Himalayan expedition dinners',
      'Pre-departure high-altitude driving briefing at Delhi NCR Aerocity / Ahmedabad hubs'
    ],
    exclusions: [
      'Personal winter layering, thermal footwear, and high-UV eyewear',
      'Monastery entrance tickets, rafting/camel ride fees, and personal lunches',
      'Highway fuel beyond standard starter tank allowance'
    ],
    base_price_per_person: 22999,
    min_travelers: 1,
    max_travelers: 8,
    is_featured: true,
    is_active: true,
    origins: [
      { cityMatch: 'new delhi', fallbackId: 'del-aero-001', custom_base_price: 22999, estimated_distance_km: 2150 },
      { cityMatch: 'ahmedabad', fallbackId: 'a2166e77-40cd-4759-84ab-d3db769136ea', custom_base_price: 24999, estimated_distance_km: 2720 }
    ],
    eligibleModels: [
      { modelMatch: 'fortuner legender', fallbackId: '2e3041b8-2626-4309-9be7-47cd83724a36', is_recommended: true },
      { modelMatch: 'thar earth', fallbackId: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', is_recommended: true }
    ],
    media: [
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/ladakh/leh-highway-canyon.jpg',
        is_cover_image: true,
        display_order: 1
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/ladakh/leh-pangong-tso.jpg',
        is_cover_image: false,
        display_order: 2
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/ladakh/leh-mountain-pass.jpg',
        is_cover_image: false,
        display_order: 3
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/ladakh/leh-nubra-hunder-dunes.jpg',
        is_cover_image: false,
        display_order: 4
      }
    ],
    itineraries: [
      {
        day_number: 1,
        day_title: 'Delhi NCR Flag-Off via Chandigarh & Bilaspur to Manali',
        day_description:
          'Collect your expedition 4x4 at the Aerocity hub, sync convoy radios, and cruise smoothly up the Kiratpur–Ner Chowk express tunnels along the Beas River to Manali base camp.',
        start_point: 'Delhi NCR Aerocity Hub',
        end_point: 'Manali Valley',
        driving_distance_km: 525,
        stay_type: 'hotel',
        meals_included: ['Dinner']
      },
      {
        day_number: 2,
        day_title: 'Manali to Jispa via 9.02 km Atal Tunnel & Lahaul Valley',
        day_description:
          'Cross Rohtang beneath the Pir Panjal range through the Atal Tunnel, trace the emerald Chandra–Bhaga confluence past Tandi, and settle beside Bhaga riverbanks in Jispa.',
        start_point: 'Manali',
        end_point: 'Jispa',
        driving_distance_km: 138,
        stay_type: 'resort',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 3,
        day_title: 'Jispa to Sarchu across Deepak Tal, Suraj Tal & Baralacha La (16,040 ft)',
        day_description:
          'Engage 4H traction climbing the hairpin bends of Baralacha La past glacial lakes Deepak Tal and Suraj Tal before descending onto the dramatic tented plateau at Sarchu.',
        start_point: 'Jispa',
        end_point: 'Sarchu',
        driving_distance_km: 84,
        stay_type: 'camping',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 4,
        day_title: 'Sarchu to Leh via 21 Gata Loops, More Plains & Tanglang La (17,480 ft)',
        day_description:
          'Conquer the iconic 21 Gata Loops switchbacks, sprint across the 40 km flat expanse of More Plains flanked by sculpted canyons, summit Tanglang La, and roll into Leh town.',
        start_point: 'Sarchu',
        end_point: 'Leh City',
        driving_distance_km: 250,
        stay_type: 'hotel',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 5,
        day_title: 'Leh to Nubra Valley via Khardung La (17,982 ft) & Hunder Dunes',
        day_description:
          'Acclimatized morning departure over mighty Khardung La top with panoramic views of the Karakoram peaks, descending into Shyok river valley and silver sand dunes of Hunder.',
        start_point: 'Leh',
        end_point: 'Hunder (Nubra Valley)',
        driving_distance_km: 126,
        stay_type: 'resort',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 6,
        day_title: 'Nubra to Pangong Tso (14,270 ft) via Shyok River Trail',
        day_description:
          'Navigate rugged Shyok river gorges and water crossings into high-altitude Changthang plateau to catch sunset hues shifting across the 134 km Pangong Tso alpine lake.',
        start_point: 'Hunder',
        end_point: 'Pangong Tso',
        driving_distance_km: 165,
        stay_type: 'camping',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 7,
        day_title: 'Pangong Tso Sunrise to Leh via Chang La Pass (17,688 ft)',
        day_description:
          'Watch first golden light over the Tibetan border mountains at Pangong, ascend Chang La pass, visit Thiksey Monastery en route, and wrap the expedition at Leh finish dinner.',
        start_point: 'Pangong Tso',
        end_point: 'Leh',
        driving_distance_km: 160,
        stay_type: 'hotel',
        meals_included: ['Breakfast']
      }
    ],
    slots: [
      { cityMatch: 'new delhi', start_date: '2026-12-18', end_date: '2026-12-24', max_capacity: 10, booked_count: 8, status: 'limited' },
      { cityMatch: 'new delhi', start_date: '2027-01-08', end_date: '2027-01-14', max_capacity: 10, booked_count: 3, status: 'available' },
      { cityMatch: 'ahmedabad', start_date: '2027-01-24', end_date: '2027-01-30', max_capacity: 8, booked_count: 2, status: 'available' }
    ]
  },
  {
    slug: 'mumbai-goa-konkan-coastal-trail',
    title: 'Mumbai & Pune to Goa Konkan Coastal Highway (NH-66)',
    destination_region: 'Konkan & Goa',
    duration_days: 4,
    duration_nights: 3,
    difficulty_level: 'moderate',
    overview:
      'Drive along the Konkan coast past cliffside sea forts, mango and betel-nut orchards, coastal ferry crossings, pristine white-sand coves at Ganpatipule and Tarkarli, culminating in South & North Goa.',
    inclusions: [
      'AITP self-drive SUV with unlimited km, active FASTag toll wallet & ferry priority access',
      'Boutique sea-facing stays in Kashid/Murud, Ganpatipule, Tarkarli, and Panjim',
      'Curated Malvani & Goan coastal tasting dinners featuring fresh catch & Solkadhi',
      'Sindhudurg Sea Fort island boat pass & Tarkarli coral-reef snorkel session',
      '24x7 highway roadside support across Maharashtra & Goa corridors'
    ],
    exclusions: [
      'Vehicle fuel, personal beach water-sports upgrades, and beverages',
      'Extra ferry charges for optional island extensions'
    ],
    base_price_per_person: 12999,
    min_travelers: 2,
    max_travelers: 6,
    is_featured: true,
    is_active: true,
    origins: [
      { cityMatch: 'mumbai', fallbackId: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', custom_base_price: 12999, estimated_distance_km: 640 },
      { cityMatch: 'pune', fallbackId: 'bea687da-bece-41c1-a960-7682058ced83', custom_base_price: 11999, estimated_distance_km: 540 },
      { cityMatch: 'panjim', fallbackId: 'goa-panjim-001', custom_base_price: 12499, estimated_distance_km: 580 }
    ],
    eligibleModels: [
      { modelMatch: 'thar earth', fallbackId: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', is_recommended: true },
      { modelMatch: 'fortuner legender', fallbackId: '2e3041b8-2626-4309-9be7-47cd83724a36', is_recommended: true },
      { modelMatch: 'range rover velar', fallbackId: '180d2460-877c-49bd-8607-75ab647d4090', is_recommended: false }
    ],
    media: [
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/konkan-goa/konkan-goa-palolem-cove.jpg',
        is_cover_image: true,
        display_order: 1
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/konkan-goa/konkan-ganpatipule-coast.jpg',
        is_cover_image: false,
        display_order: 2
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/konkan-goa/goa-chapora-fort-view.jpg',
        is_cover_image: false,
        display_order: 3
      }
    ],
    itineraries: [
      {
        day_number: 1,
        day_title: 'Mumbai / Pune Departure to Alibaug & Kashid Coastal Cliffs',
        day_description:
          'Leave the city behind through Pen or Tamhini Ghat, winding beside Revdanda creek to check into your seaside cottages at Kashid and sunset drive along Murud-Janjira headland.',
        start_point: 'Mumbai BKC / Pune Hub',
        end_point: 'Kashid Coast',
        driving_distance_km: 145,
        stay_type: 'resort',
        meals_included: ['Dinner']
      },
      {
        day_number: 2,
        day_title: 'Kashid to Ganpatipule via Harihareshwar & Guhagar Ferry Loop',
        day_description:
          'Roll onto the Dabhol or Jaigad Ro-Ro car ferry across Konkan estuaries before following dramatic cliffside coastal roads straight onto the vast sands of Ganpatipule.',
        start_point: 'Kashid',
        end_point: 'Ganpatipule',
        driving_distance_km: 235,
        stay_type: 'resort',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 3,
        day_title: 'Ganpatipule to Tarkarli Backwaters & Sindhudurg Sea Fort',
        day_description:
          'Cruise past Ratnadurg lighthouse and Pawas orchard trails down to crystal-clear Tarkarli, with a guided boat excursion to Chhatrapati Shivaji Maharaj’s island fort of Sindhudurg.',
        start_point: 'Ganpatipule',
        end_point: 'Tarkarli / Malvan',
        driving_distance_km: 165,
        stay_type: 'homestay',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 4,
        day_title: 'Malvan to Chapora Cliffs, Panjim Latin Quarter & Palolem Finale',
        day_description:
          'Cross Tiracol Creek into Goa, walk historic red-laterite ramparts of Chapora Fort overlooking Arabian Sea palms, explore Fontainhas heritage lanes, and wrap at our Panjim hub.',
        start_point: 'Tarkarli',
        end_point: 'Goa Panjim Hub',
        driving_distance_km: 115,
        stay_type: 'resort',
        meals_included: ['Breakfast']
      }
    ],
    slots: [
      { cityMatch: 'mumbai', start_date: '2026-12-19', end_date: '2026-12-22', max_capacity: 10, booked_count: 8, status: 'limited' },
      { cityMatch: 'pune', start_date: '2026-12-28', end_date: '2026-12-31', max_capacity: 12, booked_count: 4, status: 'available' },
      { cityMatch: 'panjim', start_date: '2027-01-15', end_date: '2027-01-18', max_capacity: 10, booked_count: 2, status: 'available' }
    ]
  },
  {
    slug: 'ahmedabad-rann-of-kutch-white-desert',
    title: 'Ahmedabad to Great Rann of Kutch & Dwarka Coast Odyssey',
    destination_region: 'Kutch & Saurashtra',
    duration_days: 4,
    duration_nights: 3,
    difficulty_level: 'moderate',
    overview:
      'Set off from Ahmedabad across Little Rann of Kutch wildlife salt pans, ascend Kala Dungar overlooking the endless White Rann, camp beneath starlit desert skies at Dhordo, and trace Gujarat’s Arabian coastline through Mandvi and Somnath.',
    inclusions: [
      '4x4 Thar or Fortuner Legender prepped for desert tracks with sand recovery kit',
      'Luxury Kutchi Bhunga desert tent stay at Dhordo & heritage beach resort in Mandvi',
      'Rann Utsav entry & BSF border permits for Kala Dungar and White Salt Flats',
      'Guided Little Rann open-gypsy wildlife sighting & local Kutchi folk evening',
      'Daily breakfast & traditional Kathiyawadi / Kutchi thali dinners'
    ],
    exclusions: [
      'Fuel expenses, camel cart transfers inside salt flats, and personal shopping',
      'Camera fees at heritage monuments & sanctuary gates'
    ],
    base_price_per_person: 13499,
    min_travelers: 2,
    max_travelers: 6,
    is_featured: true,
    is_active: true,
    origins: [
      { cityMatch: 'ahmedabad', fallbackId: 'a2166e77-40cd-4759-84ab-d3db769136ea', custom_base_price: 13499, estimated_distance_km: 1080 }
    ],
    eligibleModels: [
      { modelMatch: 'thar earth', fallbackId: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', is_recommended: true },
      { modelMatch: 'fortuner legender', fallbackId: '2e3041b8-2626-4309-9be7-47cd83724a36', is_recommended: true }
    ],
    media: [
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/kutch/kutch-kala-dungar-white-rann.jpg',
        is_cover_image: true,
        display_order: 1
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/kutch/kutch-white-desert-sunset.jpg',
        is_cover_image: false,
        display_order: 2
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/kutch/kutch-mandvi-harbor.jpg',
        is_cover_image: false,
        display_order: 3
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/kutch/saurashtra-somnath-coast.jpg',
        is_cover_image: false,
        display_order: 4
      }
    ],
    itineraries: [
      {
        day_number: 1,
        day_title: 'Ahmedabad Flag-Off to Little Rann of Kutch & Bhuj',
        day_description:
          'Depart Billionaire Street Hub at dawn for the shimmering flats of Little Rann (Zainabad) to spot endangered Asiatic Wild Ass and desert flamingos before continuing to Bhuj.',
        start_point: 'Ahmedabad Hub',
        end_point: 'Bhuj / Dhordo',
        driving_distance_km: 345,
        stay_type: 'camping',
        meals_included: ['Dinner']
      },
      {
        day_number: 2,
        day_title: 'Kala Dungar Summit Ridge & Sunset Walk on the White Rann',
        day_description:
          'Drive up to Kutch’s highest ridge at Kala Dungar (458m) overlooking the northern white salt sea, visit artisan Rogan-painting villages of Nirona, and enjoy sunset across Dhordo salt desert.',
        start_point: 'Dhordo Camp',
        end_point: 'Kala Dungar & White Rann',
        driving_distance_km: 120,
        stay_type: 'camping',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 3,
        day_title: 'Dhordo to Mandvi Historic Shipyard & Vijay Vilas Coastline',
        day_description:
          'Cruise south to the Gulf of Kutch to witness centuries-old wooden dhow shipbuilders along Rukmavati Creek, private golden dunes of Vijay Vilas Palace, and twilight wind turbines.',
        start_point: 'Dhordo',
        end_point: 'Mandvi Coast',
        driving_distance_km: 140,
        stay_type: 'resort',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 4,
        day_title: 'Saurashtra Coastal Trail (Triveni Ghat) & Ahmedabad Express Return',
        day_description:
          'Follow the Saurashtra highway along Arabian Sea vistas and historic Triveni coastal ghats before cruising back to the Ahmedabad Billionaire Street hub by evening.',
        start_point: 'Mandvi',
        end_point: 'Ahmedabad Hub',
        driving_distance_km: 390,
        stay_type: 'hotel',
        meals_included: ['Breakfast']
      }
    ],
    slots: [
      { cityMatch: 'ahmedabad', start_date: '2026-12-20', end_date: '2026-12-23', max_capacity: 10, booked_count: 8, status: 'limited' },
      { cityMatch: 'ahmedabad', start_date: '2027-01-09', end_date: '2027-01-12', max_capacity: 10, booked_count: 3, status: 'available' },
      { cityMatch: 'ahmedabad', start_date: '2027-01-23', end_date: '2027-01-26', max_capacity: 10, booked_count: 4, status: 'available' }
    ]
  },
  {
    slug: 'rajasthan-royal-desert-trail',
    title: 'Delhi & Ahmedabad to Rajasthan Royal Desert Circuit',
    destination_region: 'Rajasthan & Thar Desert',
    duration_days: 5,
    duration_nights: 4,
    difficulty_level: 'moderate',
    overview:
      'Traverse royal Rajputana in luxury—from Amber Fort and Nahargarh Aravalli ridges in Jaipur to the blue lanes of Jodhpur beneath Mehrangarh Fort, finishing with sunset dune trails in Jaisalmer’s Thar Desert.',
    inclusions: [
      'Flagship Range Rover Velar, Fortuner Legender, or Thar 4x4 with all-India permits',
      'Heritage haveli stays in Jaipur & Jodhpur plus luxury Swiss desert camp in Jaisalmer',
      'Guided sunrise Aravalli fort drive & Mehrangarh Rampart audio heritage passes',
      'Evening desert campfire folk dinner & 4x4 sand-dune sunset trail at Sam',
      'Dedicated highway concierge and FASTag expressway clearances'
    ],
    exclusions: [
      'Fuel expenses, palace museum camera tickets, and lunch stops',
      'Optional hot-air balloon or paramotoring activities in Pushkar/Jaisalmer'
    ],
    base_price_per_person: 17999,
    min_travelers: 2,
    max_travelers: 8,
    is_featured: true,
    is_active: true,
    origins: [
      { cityMatch: 'new delhi', fallbackId: 'del-aero-001', custom_base_price: 17999, estimated_distance_km: 1420 },
      { cityMatch: 'ahmedabad', fallbackId: 'a2166e77-40cd-4759-84ab-d3db769136ea', custom_base_price: 18499, estimated_distance_km: 1480 }
    ],
    eligibleModels: [
      { modelMatch: 'fortuner legender', fallbackId: '2e3041b8-2626-4309-9be7-47cd83724a36', is_recommended: true },
      { modelMatch: 'range rover velar', fallbackId: '180d2460-877c-49bd-8607-75ab647d4090', is_recommended: true },
      { modelMatch: 'thar earth', fallbackId: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', is_recommended: false }
    ],
    media: [
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/rajasthan/rajasthan-jaisalmer-sam-dunes.jpg',
        is_cover_image: true,
        display_order: 1
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/rajasthan/rajasthan-jaipur-amber-fort.jpg',
        is_cover_image: false,
        display_order: 2
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/rajasthan/rajasthan-jodhpur-mehrangarh.jpg',
        is_cover_image: false,
        display_order: 3
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/rajasthan/rajasthan-nahargarh-aravalli.jpg',
        is_cover_image: false,
        display_order: 4
      }
    ],
    itineraries: [
      {
        day_number: 1,
        day_title: 'Delhi / Ahmedabad to Jaipur via NE-4 Expressway & Nahargarh Summit',
        day_description:
          'Take the fast Delhi–Mumbai Expressway spur into the Pink City, stop at Amber Fort beside Maota Lake, and climb the winding Aravalli stone road to Nahargarh Fort at sunset.',
        start_point: 'Delhi NCR / Ahmedabad Hub',
        end_point: 'Jaipur Heritage Hotel',
        driving_distance_km: 280,
        stay_type: 'hotel',
        meals_included: ['Dinner']
      },
      {
        day_number: 2,
        day_title: 'Jaipur to Pushkar Lakes & Blue City Jodhpur via Aravalli Foothills',
        day_description:
          'Cruise west past Kishangarh and sacred Pushkar Lake before rolling into Marwar’s capital beneath the towering sandstone cliffs of Mehrangarh Fort.',
        start_point: 'Jaipur',
        end_point: 'Jodhpur',
        driving_distance_km: 340,
        stay_type: 'hotel',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 3,
        day_title: 'Mehrangarh Morning & Pokhran Desert Highway to Jaisalmer Dunes',
        day_description:
          'Explore the carved red-sandstone courtyards of Mehrangarh Fort, then open up the throttle on arrow-straight Thar highways past Pokhran to your Sam Sand Dunes desert camp.',
        start_point: 'Jodhpur',
        end_point: 'Jaisalmer (Sam Dunes)',
        driving_distance_km: 315,
        stay_type: 'camping',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 4,
        day_title: 'Jaisalmer Golden Fort, Longewala Border Museum & Sunset Ridge',
        day_description:
          'Drive the atmospheric Longewala highway through sweeping golden Thar dunes, explore Sonar Qila’s living fort ramparts, and watch the Milky Way rise above Sam ridge.',
        start_point: 'Sam Dunes',
        end_point: 'Jaisalmer',
        driving_distance_km: 195,
        stay_type: 'camping',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 5,
        day_title: 'Thar Desert Morning & Express Highway Return to Origin Hub',
        day_description:
          'Final desert sunrise espresso before sweeping southeast via Barmer or Bikaner corridor back to your DriveMate return hub.',
        start_point: 'Jaisalmer',
        end_point: 'Delhi / Ahmedabad Hub',
        driving_distance_km: 520,
        stay_type: 'hotel',
        meals_included: ['Breakfast']
      }
    ],
    slots: [
      { cityMatch: 'new delhi', start_date: '2026-12-21', end_date: '2026-12-25', max_capacity: 10, booked_count: 5, status: 'available' },
      { cityMatch: 'ahmedabad', start_date: '2027-01-10', end_date: '2027-01-14', max_capacity: 10, booked_count: 8, status: 'limited' },
      { cityMatch: 'new delhi', start_date: '2027-02-05', end_date: '2027-02-09', max_capacity: 10, booked_count: 2, status: 'available' }
    ]
  },
  {
    slug: 'pune-mumbai-sahyadri-kaas-trail',
    title: 'Pune & Mumbai to Sahyadri Ghats, Kaas Plateau & Mahabaleshwar',
    destination_region: 'Western Ghats & Sahyadris',
    duration_days: 3,
    duration_nights: 2,
    difficulty_level: 'easy',
    overview:
      'A crisp weekend escape through mist-draped Western Ghats bends—combining Lonavala’s cliff ridges, the dramatic Konkan drop at Mahabaleshwar’s Arthur Seat, Panchgani strawberries, and the tranquil Kaas & Koyna backwaters.',
    inclusions: [
      'Luxury Range Rover Velar or Fortuner Legender with FASTag & hillside assist',
      'Boutique valley-view estate stays in Panchgani & Mahabaleshwar ridge resorts',
      'Guided sunrise drive to Arthur’s Seat & sunset kayak / viewpoint pass at Koyna lake',
      'Farm-to-table Maharashtrian breakfast & gourmet dinner experience',
      'Sanctuary green-tax permits and forest checkpoint clearances included'
    ],
    exclusions: [
      'Fuel expenses, boat rentals, and personal strawberry farm shopping',
      'Peak-season Kaas biosphere walk entry permit (~₹150 at gate)'
    ],
    base_price_per_person: 9999,
    min_travelers: 2,
    max_travelers: 6,
    is_featured: false,
    is_active: true,
    origins: [
      { cityMatch: 'pune', fallbackId: 'bea687da-bece-41c1-a960-7682058ced83', custom_base_price: 9999, estimated_distance_km: 410 },
      { cityMatch: 'mumbai', fallbackId: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b', custom_base_price: 10999, estimated_distance_km: 540 }
    ],
    eligibleModels: [
      { modelMatch: 'range rover velar', fallbackId: '180d2460-877c-49bd-8607-75ab647d4090', is_recommended: true },
      { modelMatch: 'fortuner legender', fallbackId: '2e3041b8-2626-4309-9be7-47cd83724a36', is_recommended: true },
      { modelMatch: 'thar earth', fallbackId: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f', is_recommended: false }
    ],
    media: [
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/western-ghats/sahyadri-kaas-backwaters.jpg',
        is_cover_image: true,
        display_order: 1
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/western-ghats/sahyadri-mahabaleshwar-cliffs.jpg',
        is_cover_image: false,
        display_order: 2
      },
      {
        url: 'https://ik.imagekit.io/Shaikh11/drivemate/roadtrips/western-ghats/sahyadri-lonavala-ridge.jpg',
        is_cover_image: false,
        display_order: 3
      }
    ],
    itineraries: [
      {
        day_number: 1,
        day_title: 'Pune / Mumbai to Lonavala Ridge, Pasarni Ghat & Panchgani Table Land',
        day_description:
          'Cruise past Sahyadri cliff overlooks near Lonavala, climb the sweeping Pasarni Ghat hairpins past Wai stone temples, and check into your valley-view resort in Panchgani.',
        start_point: 'Pune Baner / Mumbai BKC',
        end_point: 'Panchgani',
        driving_distance_km: 135,
        stay_type: 'resort',
        meals_included: ['Dinner']
      },
      {
        day_number: 2,
        day_title: 'Arthur’s Seat Escarpment, Mahabaleshwar Pines & Strawberry Estates',
        day_description:
          'Morning drive along pine-lined ridge roads to Arthur’s Seat, towering 1,470m above dense Savitri valley gorges, followed by Venna lakefront drive and fresh cream-berry farm tasting.',
        start_point: 'Panchgani',
        end_point: 'Mahabaleshwar',
        driving_distance_km: 75,
        stay_type: 'resort',
        meals_included: ['Breakfast', 'Dinner']
      },
      {
        day_number: 3,
        day_title: 'Mahabaleshwar to Kaas Plateau Biosphere & Koyna Backwaters Return',
        day_description:
          'Wind south to Bamnoli lake and Kaas UNESCO biodiversity plateau overlooking shimmering Sahyadri backwaters before cruising north back to Pune / Mumbai hubs.',
        start_point: 'Mahabaleshwar',
        end_point: 'Pune / Mumbai Hub',
        driving_distance_km: 205,
        stay_type: 'hotel',
        meals_included: ['Breakfast']
      }
    ],
    slots: [
      { cityMatch: 'pune', start_date: '2026-12-18', end_date: '2026-12-20', max_capacity: 10, booked_count: 3, status: 'available' },
      { cityMatch: 'mumbai', start_date: '2026-12-26', end_date: '2026-12-28', max_capacity: 10, booked_count: 8, status: 'limited' },
      { cityMatch: 'pune', start_date: '2027-01-16', end_date: '2027-01-18', max_capacity: 10, booked_count: 2, status: 'available' }
    ]
  }
];

function resolveBranch(branches, { cityMatch, fallbackId }) {
  const byCity = branches.find(b => String(b.city || '').toLowerCase().includes(cityMatch) && b.is_active !== false);
  if (byCity) return byCity;
  const byId = branches.find(b => b.id === fallbackId);
  return byId || branches[0];
}

function resolveModel(models, { modelMatch, fallbackId }) {
  const byId = models.find(m => m.id === fallbackId);
  if (byId) return byId;
  const byName = models.find(m => `${m.brand || ''} ${m.model_name || ''}`.toLowerCase().includes(modelMatch));
  return byName || null;
}

async function seedPackages() {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('[SeedPackages] MONGODB_URI not defined in .env');
    process.exit(1);
  }

  console.log('[SeedPackages] Connecting to MongoDB (non-destructive roadtrip seed)...');
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 });
  console.log('[SeedPackages] Connected to DB:', mongoose.connection.name);

  const [branches, vehicleModels, bookings] = await Promise.all([
    Branch.find({ is_active: true }).lean(),
    VehicleModel.find().lean(),
    PackageBooking.find({ package_id: { $exists: true, $ne: null } }).select('package_id slot_id').lean()
  ]);

  if (branches.length === 0) {
    throw new Error('No active branches found in DB. Run fleet/branch seed before seeding roadtrips.');
  }

  const protectedSlotIds = new Set(bookings.map(b => b.slot_id).filter(Boolean));
  const summary = [];

  for (const spec of ROADTRIP_SEED_DATA) {
    let existing = await Package.findOne({ slug: spec.slug });
    const pkgId = existing ? existing.id : crypto.randomUUID();

    if (existing) {
      await Package.updateOne(
        { id: pkgId },
        {
          $set: {
            title: spec.title,
            destination_region: spec.destination_region,
            duration_days: spec.duration_days,
            duration_nights: spec.duration_nights,
            difficulty_level: spec.difficulty_level,
            overview: spec.overview,
            inclusions: spec.inclusions,
            exclusions: spec.exclusions,
            base_price_per_person: spec.base_price_per_person,
            min_travelers: spec.min_travelers,
            max_travelers: spec.max_travelers,
            is_featured: spec.is_featured,
            is_active: spec.is_active
          }
        }
      );
    } else {
      await Package.create({
        id: pkgId,
        title: spec.title,
        slug: spec.slug,
        destination_region: spec.destination_region,
        duration_days: spec.duration_days,
        duration_nights: spec.duration_nights,
        difficulty_level: spec.difficulty_level,
        overview: spec.overview,
        inclusions: spec.inclusions,
        exclusions: spec.exclusions,
        base_price_per_person: spec.base_price_per_person,
        min_travelers: spec.min_travelers,
        max_travelers: spec.max_travelers,
        is_featured: spec.is_featured,
        is_active: spec.is_active
      });
    }

    // Refresh sub-relations for this roadtrip while preserving any slots tied to bookings
    await Promise.all([
      PackageOriginBranch.deleteMany({ package_id: pkgId }),
      PackageItinerary.deleteMany({ package_id: pkgId }),
      PackageEligibleVehicle.deleteMany({ package_id: pkgId }),
      PackageMedia.deleteMany({ package_id: pkgId }),
      PackageDepartureSlot.deleteMany({
        package_id: pkgId,
        ...(protectedSlotIds.size > 0 ? { id: { $nin: Array.from(protectedSlotIds) } } : {})
      })
    ]);

    const seenBranchIds = new Set();
    const originDocs = [];
    for (const o of spec.origins) {
      const br = resolveBranch(branches, o);
      if (br && !seenBranchIds.has(br.id)) {
        seenBranchIds.add(br.id);
        originDocs.push({
          id: crypto.randomUUID(),
          package_id: pkgId,
          branch_id: br.id,
          custom_base_price: o.custom_base_price,
          estimated_distance_km: o.estimated_distance_km,
          is_available: true
        });
      }
    }
    if (originDocs.length > 0) await PackageOriginBranch.insertMany(originDocs);

    const itineraryDocs = spec.itineraries.map(it => ({
      id: crypto.randomUUID(),
      package_id: pkgId,
      ...it
    }));
    if (itineraryDocs.length > 0) await PackageItinerary.insertMany(itineraryDocs);

    const seenModelIds = new Set();
    const eligibleDocs = [];
    for (const em of spec.eligibleModels) {
      const mod = resolveModel(vehicleModels, em);
      if (mod && !seenModelIds.has(mod.id)) {
        seenModelIds.add(mod.id);
        eligibleDocs.push({
          id: crypto.randomUUID(),
          package_id: pkgId,
          vehicle_model_id: mod.id,
          is_recommended: Boolean(em.is_recommended)
        });
      }
    }
    if (eligibleDocs.length > 0) await PackageEligibleVehicle.insertMany(eligibleDocs);

    const mediaDocs = spec.media.map(m => ({
      id: crypto.randomUUID(),
      package_id: pkgId,
      media_url: m.url,
      media_type: 'image',
      display_order: m.display_order,
      is_cover_image: Boolean(m.is_cover_image)
    }));
    if (mediaDocs.length > 0) await PackageMedia.insertMany(mediaDocs);

    const slotDocs = spec.slots.map(s => {
      const br = resolveBranch(branches, { cityMatch: s.cityMatch, fallbackId: originDocs[0]?.branch_id });
      return {
        id: crypto.randomUUID(),
        package_id: pkgId,
        origin_branch_id: br.id,
        start_date: new Date(`${s.start_date}T00:00:00.000Z`),
        end_date: new Date(`${s.end_date}T00:00:00.000Z`),
        max_capacity: s.max_capacity,
        booked_count: s.booked_count,
        status: s.status
      };
    });
    if (slotDocs.length > 0) await PackageDepartureSlot.insertMany(slotDocs);

    summary.push({
      id: pkgId,
      slug: spec.slug,
      title: spec.title,
      origins: originDocs.length,
      itineraries: itineraryDocs.length,
      media: mediaDocs.length,
      eligibleVehicles: eligibleDocs.length,
      slots: slotDocs.length
    });
  }

  console.log('[SeedPackages] Seeded roadtrips cleanly (existing branches, vehicles, protection plans, and add-ons preserved):');
  console.table(summary);
  await mongoose.disconnect();
}

seedPackages()
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error('[SeedPackages] Error:', err);
    try { await mongoose.disconnect(); } catch (e) {}
    process.exit(1);
  });
