const mongoose = require('mongoose');
const crypto = require('crypto');
require('dotenv').config({ path: __dirname + '/../../.env' });
const connectDB = require('../config/db');
const {
  RoadsideEmergencyDispatch,
  SupportTicket,
  PackageBooking,
  Vehicle,
  VehicleModel,
  Branch,
  User
} = require('../models');

async function seedScenarios() {
  await connectDB();

  console.log('[SeedSOS] Cleaning existing SOS dispatches for clean testing...');
  await RoadsideEmergencyDispatch.deleteMany({});

  const user = await User.findOne({ role: 'customer' }) || await User.findOne();
  if (!user) {
    console.error('[SeedSOS] No user found.');
    process.exit(1);
  }

  const branches = await Branch.find({ is_active: true }).lean();
  const mumbaiHub = branches.find(b => b.city === 'Mumbai') || branches[0];
  const puneHub = branches.find(b => b.city === 'Pune') || branches[0];
  const vehicles = await Vehicle.find().lean();
  const models = await VehicleModel.find().lean();

  const fortunerModel = models.find(m => m.model_name.includes('Fortuner')) || models[0];
  const tharModel = models.find(m => m.model_name.includes('Thar')) || models[0];
  const velarModel = models.find(m => m.model_name.includes('Velar')) || models[0];

  const fortunerVeh = vehicles.find(v => v.model_id === fortunerModel.id) || vehicles[0];
  const tharVeh = vehicles.find(v => v.model_id === tharModel.id) || vehicles[1];
  const velarVeh = vehicles.find(v => v.model_id === velarModel.id) || vehicles[2];

  // Helper for creating support ticket
  async function makeTicket(ticketNumber, subject, desc) {
    return await SupportTicket.create({
      ticket_number: ticketNumber,
      user_id: user.id,
      category_id: 'roadside-cat',
      subject,
      description: desc,
      channel: 'web',
      priority: 'urgent',
      status: 'in_progress'
    });
  }

  // --- SCENARIO 1: Standard Coverage (0-50 km) ---
  // Mumbai-Pune Expressway KM 38 near Khalapur (approx 36.8 km from Mumbai BKC hub)
  const ticket1 = 'SOS-2026-STD001';
  await makeTicket(ticket1, '🚨 HIGHWAY SOS: ENGINE FAILURE Reported', 'Coolant pipe burst near Khalapur toll plaza. Temperature gauge peaked.');
  await RoadsideEmergencyDispatch.create({
    ticket_number: ticket1,
    user_id: user.id,
    reported_by_user_id: user.id,
    vehicle_id: fortunerVeh ? fortunerVeh.id : null,
    assigned_branch_id: mumbaiHub.id,
    incident_type: 'engine_failure',
    incident_description: 'Engine overheated with white smoke from radiator. Parked safely on Khalapur rest stop shoulder.',
    location_description: 'Mumbai-Pune Expressway (KM 38) near Khalapur Food Mall',
    location_address: 'Khalapur Expressway Rest Zone, Maharashtra',
    gps_latitude: 18.8250,
    gps_longitude: 73.2920,
    is_gps_unavailable: false,
    distance_km: 36.8,
    coverage_zone: 'standard',
    operational_review: {
      status: 'none'
    },
    replacement_details: {
      target_category_id: fortunerModel.category_id,
      target_seating_capacity: 7,
      assigned_replacement_vehicle_id: null,
      assigned_employee_name: '',
      assigned_employee_phone: '',
      estimated_arrival_minutes: 40,
      estimated_arrival_time: new Date(Date.now() + 40 * 60000)
    },
    refund_details: {
      is_refund_required: false,
      status: 'none'
    },
    dispatch_status: 'location_verified',
    case_status: 'location_verified',
    timeline: [
      {
        event: 'SOS_RAISED',
        title: 'Emergency SOS Raised by Driver',
        description: 'Customer reported engine failure at Khalapur Expressway rest stop.',
        performed_by: `${user.first_name} (Driver)`,
        timestamp: new Date(Date.now() - 30 * 60000)
      },
      {
        event: 'DISTANCE_CALCULATED',
        title: 'Location Verified: STANDARD ZONE',
        description: `Within Standard Assistance Coverage (36.8 km from ${mumbaiHub.branch_name}). Replacement vehicle check initiated.`,
        performed_by: 'System Telemetry Radar',
        timestamp: new Date(Date.now() - 29 * 60000)
      }
    ]
  });

  // --- SCENARIO 2: Buffer Zone (50-60 km) ---
  // Khandala Ghat Overpass (approx 55.4 km from Pune Baner hub)
  const ticket2 = 'SOS-2026-BUF002';
  await makeTicket(ticket2, '🚨 HIGHWAY SOS: TYRE PUNCTURE Reported', 'Double tyre blowout on sharp rocks near Khandala overpass.');
  await RoadsideEmergencyDispatch.create({
    ticket_number: ticket2,
    user_id: user.id,
    reported_by_user_id: user.id,
    vehicle_id: tharVeh ? tharVeh.id : null,
    assigned_branch_id: puneHub.id,
    incident_type: 'tyre_puncture',
    incident_description: 'Left rear tyre ripped and front tyre punctured simultaneously after driving over debris.',
    location_description: 'Old Mumbai-Pune Highway, Khandala Ghat Hairpin Bend #4',
    location_address: 'Khandala Ghat, Lonavala, Maharashtra',
    gps_latitude: 18.7610,
    gps_longitude: 73.3750,
    is_gps_unavailable: false,
    distance_km: 55.4,
    coverage_zone: 'buffer',
    operational_review: {
      status: 'pending',
      review_notes: 'Awaiting operational approval from Baner Fleet Dispatcher for 55.4 km run.'
    },
    replacement_details: {
      target_category_id: tharModel.category_id,
      target_seating_capacity: 4,
      assigned_replacement_vehicle_id: null,
      assigned_employee_name: '',
      assigned_employee_phone: '',
      estimated_arrival_minutes: 60,
      estimated_arrival_time: new Date(Date.now() + 60 * 60000)
    },
    refund_details: {
      is_refund_required: false,
      status: 'none'
    },
    dispatch_status: 'review_pending',
    case_status: 'review_pending',
    timeline: [
      {
        event: 'SOS_RAISED',
        title: 'Emergency SOS Raised by Driver',
        description: 'Customer reported dual tyre punctures on Khandala ghat section.',
        performed_by: `${user.first_name} (Driver)`,
        timestamp: new Date(Date.now() - 45 * 60000)
      },
      {
        event: 'DISTANCE_CALCULATED',
        title: 'Location Verified: BUFFER ZONE',
        description: `Buffer Zone (55.4 km from ${puneHub.branch_name}). Sent to Operations for employee availability and travel time review.`,
        performed_by: 'System Telemetry Radar',
        timestamp: new Date(Date.now() - 44 * 60000)
      }
    ]
  });

  // --- SCENARIO 3: Outside Coverage (>60 km) ---
  // Mahabaleshwar Hill Pass (approx 112.5 km from Pune Baner hub)
  const ticket3 = 'SOS-2026-OUT003';
  await makeTicket(ticket3, '🚨 HIGHWAY SOS: TRANSMISSION FAILURE Reported', 'Automatic gearbox limp mode engaged in remote high ghat pass.');
  await RoadsideEmergencyDispatch.create({
    ticket_number: ticket3,
    user_id: user.id,
    reported_by_user_id: user.id,
    vehicle_id: velarVeh ? velarVeh.id : null,
    assigned_branch_id: puneHub.id,
    incident_type: 'other',
    incident_description: 'Transmission locked in 2nd gear. Vehicle unable to climb hill grade near Panchgani.',
    location_description: 'Pasarni Ghat, Wai-Panchgani Road (KM 18)',
    location_address: 'Pasarni Ghat, Mahabaleshwar Road, Maharashtra',
    gps_latitude: 17.9350,
    gps_longitude: 73.8150,
    is_gps_unavailable: false,
    distance_km: 112.5,
    coverage_zone: 'out_of_range',
    operational_review: {
      status: 'none'
    },
    replacement_details: {
      target_category_id: velarModel.category_id,
      target_seating_capacity: 5
    },
    refund_details: {
      is_refund_required: true,
      status: 'pending',
      rental_refund_amount: 5798,
      compensation_amount: 2500,
      total_refund_amount: 8298,
      refund_reason: 'Outside 60km standard assistance coverage area (112.5 km from nearest hub)',
      transaction_reference: '',
      communication_notes: 'Case pending finance approval for 2-day unused rental refund + ₹2,500 travel allowance.'
    },
    dispatch_status: 'refund_pending',
    case_status: 'refund_pending',
    timeline: [
      {
        event: 'SOS_RAISED',
        title: 'Emergency SOS Raised by Driver',
        description: 'Customer reported gearbox lock near Pasarni Ghat.',
        performed_by: `${user.first_name} (Driver)`,
        timestamp: new Date(Date.now() - 60 * 60000)
      },
      {
        event: 'DISTANCE_CALCULATED',
        title: 'Location Verified: OUTSIDE COVERAGE ZONE',
        description: `Customer is 112.5 km from ${puneHub.branch_name} (exceeds 60 km limit). Policy routed to Refund & Inconvenience Compensation workflow.`,
        performed_by: 'Policy Telemetry Radar',
        timestamp: new Date(Date.now() - 59 * 60000)
      },
      {
        event: 'OUT_OF_RANGE_FLAGGED',
        title: 'Out-of-Range Resolution Initialized',
        description: 'Customer notified of coverage perimeter policy. Operations calculating rental refund and inconvenience compensation.',
        performed_by: 'Policy Engine',
        timestamp: new Date(Date.now() - 58 * 60000)
      }
    ]
  });

  // Ensure active rental booking exists for customer testing
  const existingActiveBooking = await PackageBooking.findOne({
    user_id: user.id,
    booking_status: { $in: ['confirmed', 'in_progress'] }
  });

  if (!existingActiveBooking && fortunerVeh) {
    const bookingCode = 'DM-RENT-ACT01';
    await PackageBooking.create({
      booking_reference_code: bookingCode,
      package_id: fortunerModel.id,
      slot_id: 'slot-active-demo',
      user_id: user.id,
      origin_branch_id: mumbaiHub.id,
      assigned_vehicle_id: fortunerVeh.id,
      number_of_travelers: 1,
      total_package_amount: 8500,
      security_deposit_amount: 5000,
      payment_status: 'paid',
      booking_status: 'confirmed',
      special_requests: 'Active Highway Rental for SOS Testing'
    });
    console.log('[SeedSOS] Created active rental booking for customer:', bookingCode);
  }

  console.log('[SeedSOS] Successfully seeded 3 realistic test SOS cases across all 3 business zones:');
  console.log(` - Standard (0-50 km): ${ticket1} (36.8 km)`);
  console.log(` - Buffer (50-60 km): ${ticket2} (55.4 km)`);
  console.log(` - Outside Coverage (>60 km): ${ticket3} (112.5 km)`);

  process.exit(0);
}

seedScenarios().catch(err => {
  console.error('[SeedSOS] Error seeding scenarios:', err);
  process.exit(1);
});
