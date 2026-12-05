/**
 * Idempotently seeds DriveMate hubs, categories, features, the 3 ImageKit vehicle models
 * (Toyota Fortuner Legender, Mahindra Thar Earth Edition, Land Rover Range Rover Velar),
 * 9 physical vehicles with complete Indian specs/telematics, and synthetic private PDF
 * compliance documents (isPrivateFile: true in ImageKit /drivemate/compliance_docs).
 *
 * Preserves existing users and bookings; updates staff@drivemate.com hub assignment if unset.
 */
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const imagekit = require('../config/imagekit');
const { detectFileTypeFromBuffer } = require('../services/upload-security.service');
const {
  Branch,
  VehicleCategory,
  VehicleFeature,
  VehicleModel,
  VehicleImage,
  VehicleModelFeature,
  Vehicle,
  User
} = require('../models');

function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid synthetic PDF 1.4 document buffer (%PDF- magic bytes) for compliance docs.
 */
function buildSyntheticCompliancePdfBuffer({
  docTitle,
  plate,
  vehicleTitle,
  vin,
  refNumber,
  issueDate,
  expiryDate,
  hubName,
  issuer,
  notes
}) {
  const lines = [
    'DRIVEMATE INDIA - FLEET COMPLIANCE CERTIFICATE (SYNTHETIC)',
    `Document Type : ${docTitle}`,
    `Registration  : ${plate}`,
    `Vehicle Model : ${vehicleTitle}`,
    `Chassis / VIN : ${vin}`,
    `Reference No. : ${refNumber}`,
    `Issuing Auth  : ${issuer}`,
    `Issue Date    : ${issueDate}`,
    `Valid Until   : ${expiryDate}`,
    `Assigned Hub  : ${hubName}`,
    `Notes         : ${notes}`,
    'Status        : VERIFIED ACTIVE (SYNTHETIC DEMO RECORD)'
  ];

  const textOps = [
    'BT',
    '/F1 13 Tf',
    '50 760 Td',
    `(${escapePdfText(lines[0])}) Tj`,
    '/F1 10 Tf',
    '0 -28 Td',
    ...lines.slice(1).flatMap(line => [`(${escapePdfText(line)}) Tj`, '0 -18 Td']),
    'ET'
  ].join('\n');

  const streamLen = Buffer.byteLength(textOps, 'utf8');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const BRANCHES = [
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
  }
];

const CATEGORIES = [
  {
    id: 'cat-suv-4x4',
    name: '4x4 SUVs & Off-Roaders',
    slug: 'suv-4x4',
    description: 'Rugged 4WD expedition vehicles with low-range transfer cases built for high mountain passes and desert trails.',
    icon_url: 'compass'
  },
  {
    id: 'cat-luxury-suv',
    name: 'Luxury & Executive SUVs',
    slug: 'luxury-suv',
    description: 'Ultra-refined luxury SUVs offering unmatched cabin serenity, air suspension, and premium performance on expressways.',
    icon_url: 'shield'
  }
];

const FEATURE_NAMES = [
  { feature_name: 'FASTag Enabled for Highway Tolls', category: 'Connectivity', icon_name: 'zap' },
  { feature_name: 'All India Tourist Permit (AITP)', category: 'Legal & Permit', icon_name: 'file-text' },
  { feature_name: 'Zero Security Deposit Available', category: 'Pricing', icon_name: 'shield-check' },
  { feature_name: '4WD with Low Range (4L/4H) & Terrain Response', category: 'Off-Road', icon_name: 'activity' },
  { feature_name: 'Panoramic Sunroof & Ambient Lighting', category: 'Comfort', icon_name: 'sun' },
  { feature_name: 'Apple CarPlay & Android Auto (Wireless)', category: 'Connectivity', icon_name: 'smartphone' },
  { feature_name: 'Hill Descent Control & Traction Assist', category: 'Safety', icon_name: 'trending-down' },
  { feature_name: 'All-Terrain AT Tyres & Alloy Wheels', category: 'Off-Road', icon_name: 'disc' },
  { feature_name: '360-Degree Surround View Parking Camera', category: 'Safety', icon_name: 'video' }
];

const MODELS = [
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
    speed_governor_limit_kmh: 120,
    gallery: [
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderLeftView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRightView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRearView.png'
    ],
    features: [
      'FASTag Enabled for Highway Tolls',
      'All India Tourist Permit (AITP)',
      '4WD with Low Range (4L/4H) & Terrain Response',
      'Hill Descent Control & Traction Assist',
      'Apple CarPlay & Android Auto (Wireless)',
      '360-Degree Surround View Parking Camera'
    ]
  },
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
    thumbnail_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/TharFrontView_1787254672284_nAqHz3bS8.png',
    daily_km_limit: 300,
    excess_km_charge: 16,
    late_return_fee_hourly: 450,
    fuel_policy: 'same_to_same',
    speed_governor_limit_kmh: 120,
    gallery: [
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/TharFrontView_1787254672284_nAqHz3bS8.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/TharLeftView_1787254672285_ENpSVUtKe.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/TharRightView_1787254672287_CBiu7mqJY.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/TharRearView_1787254672286_QALzbuJc4.png'
    ],
    features: [
      'FASTag Enabled for Highway Tolls',
      'All India Tourist Permit (AITP)',
      'Zero Security Deposit Available',
      '4WD with Low Range (4L/4H) & Terrain Response',
      'All-Terrain AT Tyres & Alloy Wheels',
      'Apple CarPlay & Android Auto (Wireless)'
    ]
  },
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
    thumbnail_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/RangeRoverVelarFrontView.png',
    daily_km_limit: 250,
    excess_km_charge: 50,
    late_return_fee_hourly: 1500,
    fuel_policy: 'same_to_same',
    speed_governor_limit_kmh: 120,
    gallery: [
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/RangeRoverVelarFrontView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/RangeRoverVelarLeftView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/RangeRoverVelarRightView.png',
      'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/RangeRoverVelarRearView.png'
    ],
    features: [
      'FASTag Enabled for Highway Tolls',
      'All India Tourist Permit (AITP)',
      'Panoramic Sunroof & Ambient Lighting',
      '4WD with Low Range (4L/4H) & Terrain Response',
      '360-Degree Surround View Parking Camera'
    ]
  }
];

const PHYSICAL_VEHICLES = [
  {
    id: '2cf2e40e-3d20-4c06-933a-12fb8fe96d28',
    model_id: '2e3041b8-2626-4309-9be7-47cd83724a36',
    branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
    license_plate_number: 'GJ01FL8800',
    vin_number: 'MBJ82FT40N90201',
    color: 'Platinum White Pearl & Gloss Black Roof',
    current_odometer_reading: 18200,
    fuel_level_percentage: 100,
    current_yard_location: 'Ahmedabad - Billionaire Street Hub Yard',
    insurance_policy_number: 'HDFC-ERGO-GJ-880012',
    insurance_expiry_date: '2027-08-20',
    permit_number: 'AITP-GJ01-2025-8800',
    permit_expiry_date: '2027-08-20',
    fitness_cert_expiry_date: '2028-05-10',
    pollution_cert_expiry_date: '2027-04-15',
    gps_device_imei: '864205051188001',
    fastag_tag_id: '34161FA820328A88001'
  },
  {
    id: 'veh-mum-fortuner-01',
    model_id: '2e3041b8-2626-4309-9be7-47cd83724a36',
    branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b',
    license_plate_number: 'MH02EE7788',
    vin_number: 'MBJ82FT40N90204',
    color: 'Platinum White Pearl & Gloss Black Roof',
    current_odometer_reading: 21300,
    fuel_level_percentage: 100,
    current_yard_location: 'Mumbai - BKC Transit Hub Parking',
    insurance_policy_number: 'NEW-INDIA-MH-7788',
    insurance_expiry_date: '2027-11-20',
    permit_number: 'AITP-MH02-2025-7788',
    permit_expiry_date: '2027-11-20',
    fitness_cert_expiry_date: '2028-10-10',
    pollution_cert_expiry_date: '2027-08-14',
    gps_device_imei: '864205051177882',
    fastag_tag_id: '34161FA820328A77882'
  },
  {
    id: 'a96d4f7b-74c5-4fad-af67-a1c5639b3870',
    model_id: '2e3041b8-2626-4309-9be7-47cd83724a36',
    branch_id: 'bea687da-bece-41c1-a960-7682058ced83',
    license_plate_number: 'MH12DM9901',
    vin_number: 'MBJ82FT40N90202',
    color: 'Platinum White Pearl',
    current_odometer_reading: 15100,
    fuel_level_percentage: 100,
    current_yard_location: 'Pune - Baner Main Expedition Yard',
    insurance_policy_number: 'DIGIT-INS-PUN-9901',
    insurance_expiry_date: '2027-05-15',
    permit_number: 'AITP-MH12-2025-9901',
    permit_expiry_date: '2027-05-15',
    fitness_cert_expiry_date: '2028-04-12',
    pollution_cert_expiry_date: '2027-03-25',
    gps_device_imei: '864205051199013',
    fastag_tag_id: '34161FA820328A99013'
  },
  {
    id: 'veh-del-fortuner-01',
    model_id: '2e3041b8-2626-4309-9be7-47cd83724a36',
    branch_id: 'del-aero-001',
    license_plate_number: 'DL01AX9911',
    vin_number: 'MBJ82FT40N90203',
    color: 'Platinum White Pearl',
    current_odometer_reading: 22400,
    fuel_level_percentage: 100,
    current_yard_location: 'Delhi NCR Aerocity Hub',
    insurance_policy_number: 'TATA-AIG-DEL-9911',
    insurance_expiry_date: '2027-03-30',
    permit_number: 'AITP-DL01-2025-9911',
    permit_expiry_date: '2027-03-30',
    fitness_cert_expiry_date: '2028-02-14',
    pollution_cert_expiry_date: '2027-01-10',
    gps_device_imei: '864205051199114',
    fastag_tag_id: '34161FA820328A99114'
  },
  {
    id: 'b3fab8f2-2abc-4001-8fdb-50b6dfc76f49',
    model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f',
    branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
    license_plate_number: 'GJ01DZ4092',
    vin_number: 'MA1TA2TH4RP90401',
    color: 'Desert Fury Satin',
    current_odometer_reading: 12450,
    fuel_level_percentage: 100,
    current_yard_location: 'Ahmedabad - Billionaire Street Hub Yard',
    insurance_policy_number: 'ICICI-LOMBARD-GJ-4092',
    insurance_expiry_date: '2027-09-12',
    permit_number: 'AITP-GJ01-2025-4092',
    permit_expiry_date: '2027-09-12',
    fitness_cert_expiry_date: '2028-06-25',
    pollution_cert_expiry_date: '2027-05-18',
    gps_device_imei: '864205051140925',
    fastag_tag_id: '34161FA820328A40925'
  },
  {
    id: 'bd977a03-014a-4780-a054-6a4224cc4b77',
    model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f',
    branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b',
    license_plate_number: 'MH01DM4403',
    vin_number: 'MA1TA2TH4RP90403',
    color: 'Desert Fury Satin',
    current_odometer_reading: 14200,
    fuel_level_percentage: 100,
    current_yard_location: 'Mumbai - BKC Transit Hub Parking',
    insurance_policy_number: 'BAJAJ-ALLIANZ-MH-4403',
    insurance_expiry_date: '2027-10-15',
    permit_number: 'AITP-MH01-2025-4403',
    permit_expiry_date: '2027-10-15',
    fitness_cert_expiry_date: '2028-09-01',
    pollution_cert_expiry_date: '2027-07-22',
    gps_device_imei: '864205051144036',
    fastag_tag_id: '34161FA820328A44036'
  },
  {
    id: 'veh-goa-thar-01',
    model_id: 'cb30ff30-0b30-44be-82b0-6c76ecd1552f',
    branch_id: 'goa-panjim-001',
    license_plate_number: 'GA03C5522',
    vin_number: 'MA1TA2TH4RP90405',
    color: 'Desert Fury Satin',
    current_odometer_reading: 11300,
    fuel_level_percentage: 100,
    current_yard_location: 'Goa Panjim Waterfront Yard',
    insurance_policy_number: 'BAJAJ-ALLIANZ-GA-5522',
    insurance_expiry_date: '2027-08-20',
    permit_number: 'AITP-GA03-2025-5522',
    permit_expiry_date: '2027-08-20',
    fitness_cert_expiry_date: '2028-07-15',
    pollution_cert_expiry_date: '2027-05-12',
    gps_device_imei: '864205051155227',
    fastag_tag_id: '34161FA820328A55227'
  },
  {
    id: 'veh-mum-velar-01',
    model_id: '180d2460-877c-49bd-8607-75ab647d4090',
    branch_id: 'c14c6137-5014-4cbb-bafb-de2ad6f72a0b',
    license_plate_number: 'MH01RR1001',
    vin_number: 'SALGA2BX8MA10011',
    color: 'Silicon Silver Metallic',
    current_odometer_reading: 8400,
    fuel_level_percentage: 100,
    current_yard_location: 'Mumbai - BKC Luxury Bay',
    insurance_policy_number: 'TATA-AIG-LUX-1001',
    insurance_expiry_date: '2027-12-05',
    permit_number: 'AITP-MH01-2025-1001',
    permit_expiry_date: '2027-12-05',
    fitness_cert_expiry_date: '2028-11-30',
    pollution_cert_expiry_date: '2027-09-19',
    gps_device_imei: '864205051110018',
    fastag_tag_id: '34161FA820328A10018'
  },
  {
    id: '60eac12c-8f21-4986-a021-d6f98d106117',
    model_id: '180d2460-877c-49bd-8607-75ab647d4090',
    branch_id: 'bea687da-bece-41c1-a960-7682058ced83',
    license_plate_number: 'MH14AB7576',
    vin_number: 'SALGA2BX8MA10012',
    color: 'Silicon Silver Metallic',
    current_odometer_reading: 7200,
    fuel_level_percentage: 100,
    current_yard_location: 'Pune - Baner Main Expedition Yard',
    insurance_policy_number: 'HDFC-ERGO-PUN-7576',
    insurance_expiry_date: '2027-06-30',
    permit_number: 'AITP-MH14-2025-7576',
    permit_expiry_date: '2027-06-30',
    fitness_cert_expiry_date: '2028-05-20',
    pollution_cert_expiry_date: '2027-04-18',
    gps_device_imei: '864205051175769',
    fastag_tag_id: '34161FA820328A75769'
  }
];

async function uploadSyntheticDocsForVehicle(veh, model, branch) {
  const vehicleTitle = `${model.brand} ${model.model_name}`;
  const docSpecs = [
    {
      field: 'rc_doc_url',
      docTitle: 'Registration Certificate (RC - Form 23)',
      refNumber: veh.license_plate_number,
      issueDate: '2025-01-15',
      expiryDate: '2040-01-14',
      issuer: 'Regional Transport Office (MoRTH India)',
      notes: 'Commercial self-drive black-on-yellow plate'
    },
    {
      field: 'insurance_doc_url',
      docTitle: 'Comprehensive Motor Insurance Policy',
      refNumber: veh.insurance_policy_number,
      issueDate: '2026-01-01',
      expiryDate: veh.insurance_expiry_date,
      issuer: 'DriveMate Motor Insurance Partner',
      notes: 'Zero depreciation self-drive rental endorsement'
    },
    {
      field: 'permit_doc_url',
      docTitle: 'All-India Tourist Permit (AITP)',
      refNumber: veh.permit_number,
      issueDate: '2026-01-01',
      expiryDate: veh.permit_expiry_date,
      issuer: 'State Transport Authority (India)',
      notes: 'Authorized for interstate self-drive touring'
    },
    {
      field: 'fitness_doc_url',
      docTitle: 'Commercial Vehicle Fitness Certificate (Form 38)',
      refNumber: `FIT-${veh.license_plate_number}`,
      issueDate: '2026-01-10',
      expiryDate: veh.fitness_cert_expiry_date,
      issuer: 'Automated Inspection & Certification Centre',
      notes: 'Speed governor 120 km/h & safety checks passed'
    },
    {
      field: 'puc_doc_url',
      docTitle: 'Pollution Under Control Certificate (PUCC)',
      refNumber: `PUC-${veh.license_plate_number}`,
      issueDate: '2026-06-01',
      expiryDate: veh.pollution_cert_expiry_date,
      issuer: 'MoRTH Vahan Emission Testing Station',
      notes: `Fuel: ${model.fuel_type.toUpperCase()} BS-VI compliant`
    }
  ];

  const uploads = await Promise.all(docSpecs.map(async (spec) => {
    const pdfBuf = buildSyntheticCompliancePdfBuffer({
      docTitle: spec.docTitle,
      plate: veh.license_plate_number,
      vehicleTitle,
      vin: veh.vin_number,
      refNumber: spec.refNumber,
      issueDate: spec.issueDate,
      expiryDate: spec.expiryDate,
      hubName: branch.branch_name,
      issuer: spec.issuer,
      notes: spec.notes
    });

    const magic = detectFileTypeFromBuffer(pdfBuf);
    if (!magic || magic.mime !== 'application/pdf') {
      throw new Error(`Invalid synthetic PDF generated for ${veh.license_plate_number} ${spec.field}`);
    }

    const res = await imagekit.upload({
      file: pdfBuf,
      fileName: `${spec.field}_${veh.license_plate_number}.pdf`,
      folder: '/drivemate/compliance_docs',
      useUniqueFileName: true,
      isPrivateFile: true
    });
    return [spec.field, res.url];
  }));

  return Object.fromEntries(uploads);
}

async function run() {
  const mongoUri = (process.env.MONGODB_URI && process.env.MONGODB_URI.trim()) ||
    'mongodb://127.0.0.1:27017/drivemate';

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 12000 });
  console.log(`[SeedVehicles] Connected to MongoDB: ${mongoose.connection.name}`);

  for (const b of BRANCHES) {
    await Branch.findOneAndUpdate({ id: b.id }, { $set: b }, { upsert: true, new: true });
  }
  console.log(`[SeedVehicles] Upserted ${BRANCHES.length} transit hubs.`);

  for (const c of CATEGORIES) {
    await VehicleCategory.findOneAndUpdate({ id: c.id }, { $set: c }, { upsert: true, new: true });
  }

  const featureMap = {};
  for (const feat of FEATURE_NAMES) {
    const doc = await VehicleFeature.findOneAndUpdate(
      { feature_name: feat.feature_name },
      { $set: feat, $setOnInsert: { id: crypto.randomUUID() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    featureMap[feat.feature_name] = doc.id;
  }

  const modelMap = {};
  const branchMap = Object.fromEntries(BRANCHES.map(b => [b.id, b]));

  for (const m of MODELS) {
    const { gallery, features, ...modelDoc } = m;
    await VehicleModel.findOneAndUpdate(
      { id: modelDoc.id },
      { $set: modelDoc },
      { upsert: true, new: true }
    );
    modelMap[modelDoc.id] = modelDoc;

    await VehicleImage.deleteMany({ vehicle_model_id: modelDoc.id });
    await VehicleImage.create(
      gallery.map((url, idx) => ({
        vehicle_model_id: modelDoc.id,
        image_url: url,
        display_order: idx + 1,
        is_primary: idx === 0
      }))
    );

    await VehicleModelFeature.deleteMany({ vehicle_model_id: modelDoc.id });
    await VehicleModelFeature.create(
      features.map(fname => ({
        vehicle_model_id: modelDoc.id,
        feature_id: featureMap[fname]
      }))
    );
  }
  console.log(`[SeedVehicles] Upserted ${MODELS.length} vehicle models, 12 studio images, and feature links.`);

  const seededSummary = [];
  for (const v of PHYSICAL_VEHICLES) {
    const model = modelMap[v.model_id];
    const branch = branchMap[v.branch_id];
    const complianceUrls = await uploadSyntheticDocsForVehicle(v, model, branch);

    const payload = {
      id: v.id,
      model_id: v.model_id,
      branch_id: v.branch_id,
      license_plate_number: v.license_plate_number,
      vin_number: v.vin_number,
      color: v.color,
      current_odometer_reading: v.current_odometer_reading,
      fuel_level_percentage: v.fuel_level_percentage,
      operational_status: 'available',
      current_yard_location: v.current_yard_location,
      insurance_policy_number: v.insurance_policy_number,
      insurance_expiry_date: new Date(v.insurance_expiry_date),
      insurance_doc_url: complianceUrls.insurance_doc_url,
      permit_type: 'AITP (All-India Tourist Permit)',
      permit_number: v.permit_number,
      permit_expiry_date: new Date(v.permit_expiry_date),
      permit_doc_url: complianceUrls.permit_doc_url,
      fitness_cert_expiry_date: new Date(v.fitness_cert_expiry_date),
      fitness_doc_url: complianceUrls.fitness_doc_url,
      pollution_cert_expiry_date: new Date(v.pollution_cert_expiry_date),
      puc_doc_url: complianceUrls.puc_doc_url,
      rc_doc_url: complianceUrls.rc_doc_url,
      gps_device_imei: v.gps_device_imei,
      gps_vendor: 'Airtel IoT',
      fastag_tag_id: v.fastag_tag_id,
      fastag_bank: 'ICICI Bank FASTag',
      speed_governor_limit_kmh: model.speed_governor_limit_kmh,
      daily_km_limit: model.daily_km_limit,
      excess_km_charge: model.excess_km_charge,
      late_return_fee_hourly: model.late_return_fee_hourly,
      fuel_policy: model.fuel_policy
    };

    await Vehicle.findOneAndUpdate({ id: payload.id }, { $set: payload }, { upsert: true, new: true });
    seededSummary.push({
      plate: v.license_plate_number,
      model: `${model.brand} ${model.model_name}`,
      hub: branch.city,
      docs: 5
    });
  }

  // Assign seeded staff@drivemate.com to Ahmedabad Billionaire Street Hub if unassigned
  await User.updateOne(
    { email: 'staff@drivemate.com', $or: [{ assigned_branch_id: null }, { assigned_branch_id: { $exists: false } }] },
    { $set: { assigned_branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea' } }
  );

  console.log('[SeedVehicles] Seeded physical vehicles with private PDF compliance docs:');
  console.table(seededSummary);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch(err => {
  console.error('[SeedVehicles] Error:', err);
  process.exit(1);
});
