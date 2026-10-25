const mongoose = require('mongoose');
const crypto = require('crypto');
require('dotenv').config({ path: __dirname + '/../../.env' });
const connectDB = require('../config/db');

async function setup() {
  await connectDB();
  const Branch = mongoose.connection.db.collection('branches');
  const Vehicle = mongoose.connection.db.collection('vehicles');
  const VehicleModel = mongoose.connection.db.collection('vehicle_models');

  // Update Ahmedabad coordinates
  await Branch.updateOne(
    { branch_name: /Ahmedabad/i },
    { $set: { latitude: 23.0300, longitude: 72.5800, is_active: true } }
  );

  // Ensure Mumbai BKC Hub
  const mumbai = await Branch.findOne({ city: 'Mumbai' });
  if (!mumbai) {
    await Branch.insertOne({
      id: crypto.randomUUID(),
      branch_name: 'Mumbai - BKC Transit Hub',
      branch_code: 'MUM-BKC-01',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      street_address: 'G Block, BKC & Terminal 2 Parking, Mumbai',
      postal_code: '400051',
      latitude: 19.0657,
      longitude: 72.8687,
      contact_phone: '+91 9820011001',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });
  } else {
    await Branch.updateOne(
      { _id: mumbai._id },
      { $set: { latitude: 19.0657, longitude: 72.8687, is_active: true } }
    );
  }

  // Ensure Pune Baner Hub
  const pune = await Branch.findOne({ city: 'Pune' });
  if (!pune) {
    await Branch.insertOne({
      id: crypto.randomUUID(),
      branch_name: 'Pune - Baner Main Expedition Yard',
      branch_code: 'PUN-BNR-01',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
      street_address: 'Baner Highstreet, Opp. Westend, Pune',
      postal_code: '411045',
      latitude: 18.5590,
      longitude: 73.7868,
      contact_phone: '+91 9820011002',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });
  } else {
    await Branch.updateOne(
      { _id: pune._id },
      { $set: { latitude: 18.5590, longitude: 73.7868, is_active: true } }
    );
  }

  const allBranches = await Branch.find({}).toArray();
  console.log('[Setup] Active branches with coordinates:');
  allBranches.forEach(b => {
    console.log(` - ${b.branch_name} (${b.city}): Lat ${b.latitude}, Lng ${b.longitude}`);
  });

  // Ensure multiple vehicles exist for replacement testing
  const existingVehicles = await Vehicle.find({}).toArray();
  const models = await VehicleModel.find({}).toArray();

  if (models.length > 0 && existingVehicles.length < 6) {
    const fortunerModel = models.find(m => m.model_name.includes('Fortuner')) || models[0];
    const velarModel = models.find(m => m.model_name.includes('Velar')) || models[0];
    const tharModel = models.find(m => m.model_name.includes('Thar')) || models[0];
    const puneHub = allBranches.find(b => b.city === 'Pune') || allBranches[0];
    const mumbaiHub = allBranches.find(b => b.city === 'Mumbai') || allBranches[0];

    const extraVehicles = [
      {
        id: crypto.randomUUID(),
        model_id: fortunerModel.id,
        branch_id: puneHub.id,
        license_plate_number: 'MH 12 DM 9901',
        vin_number: 'VIN-FTN-2026-9901',
        color: 'Pearl White',
        current_odometer_reading: 14200,
        fuel_level_percentage: 95,
        operational_status: 'available',
        current_yard_location: puneHub.branch_name,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        id: crypto.randomUUID(),
        model_id: velarModel.id,
        branch_id: puneHub.id,
        license_plate_number: 'MH 12 DM 5502',
        vin_number: 'VIN-VLR-2026-5502',
        color: 'Santorini Black',
        current_odometer_reading: 9800,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: puneHub.branch_name,
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        id: crypto.randomUUID(),
        model_id: tharModel.id,
        branch_id: mumbaiHub.id,
        license_plate_number: 'MH 01 DM 4403',
        vin_number: 'VIN-THR-2026-4403',
        color: 'Desert Dune',
        current_odometer_reading: 18500,
        fuel_level_percentage: 90,
        operational_status: 'available',
        current_yard_location: mumbaiHub.branch_name,
        created_at: new Date(),
        updated_at: new Date()
      }
    ];

    for (const ev of extraVehicles) {
      const exists = await Vehicle.findOne({ license_plate_number: ev.license_plate_number });
      if (!exists) {
        await Vehicle.insertOne(ev);
      }
    }
    console.log('[Setup] Seeded available standby replacement vehicles.');
  }

  process.exit(0);
}

setup().catch(err => {
  console.error('[Setup] Error:', err);
  process.exit(1);
});
