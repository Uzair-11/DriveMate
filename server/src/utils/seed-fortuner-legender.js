const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');
const crypto = require('crypto');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const {
  VehicleModel,
  Vehicle,
  VehicleImage,
  VehicleFeature,
  VehicleModelFeature
} = require('../models');

const seedFortunerLegender = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[Error] MONGODB_URI not found in .env');
      process.exit(1);
    }

    console.log('[Connecting] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 });
    console.log('[Connected] DB:', mongoose.connection.name);

    // 1. Ensure / Find category (4x4 SUVs)
    const categoryId = 'cat-suv-4x4';

    // 2. Upsert or Create Toyota Fortuner Legender Model
    let fortunerModel = await VehicleModel.findOne({ brand: 'Toyota', model_name: { $regex: /Fortuner/i } });
    
    const fortunerModelData = {
      category_id: categoryId,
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
    };

    if (fortunerModel) {
      Object.assign(fortunerModel, fortunerModelData);
      await fortunerModel.save();
      console.log(`[Updated Model] Existing Fortuner updated: ID ${fortunerModel.id}`);
    } else {
      fortunerModel = await VehicleModel.create({
        id: crypto.randomUUID(),
        ...fortunerModelData
      });
      console.log(`[Created Model] Fortuner Legender created: ID ${fortunerModel.id}`);
    }

    // 3. Seed the 4 Multi-View Perspective Images
    await VehicleImage.deleteMany({ vehicle_model_id: fortunerModel.id });
    console.log(`[Cleaned] Cleared old images for model ${fortunerModel.id}`);

    const imagesToInsert = [
      {
        id: crypto.randomUUID(),
        vehicle_model_id: fortunerModel.id,
        image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png',
        display_order: 1,
        is_primary: true
      },
      {
        id: crypto.randomUUID(),
        vehicle_model_id: fortunerModel.id,
        image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderLeftView.png',
        display_order: 2,
        is_primary: false
      },
      {
        id: crypto.randomUUID(),
        vehicle_model_id: fortunerModel.id,
        image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRightView.png',
        display_order: 3,
        is_primary: false
      },
      {
        id: crypto.randomUUID(),
        vehicle_model_id: fortunerModel.id,
        image_url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRearView.png',
        display_order: 4,
        is_primary: false
      }
    ];

    const insertedImages = await VehicleImage.insertMany(imagesToInsert);
    console.log(`[Seeded Images] Successfully added ${insertedImages.length} images:`);
    insertedImages.forEach(img => {
      console.log(`  - Order ${img.display_order} [Primary: ${img.is_primary}]: ${img.image_url}`);
    });

    // 4. Seed Standard Off-Road & Luxury Features if not already present
    const featureDefinitions = [
      { feature_name: 'FASTag Enabled for Highway Tolls', category: 'Connectivity', icon_name: 'zap' },
      { feature_name: 'All India Tourist Permit (AITP)', category: 'Legal & Permit', icon_name: 'file-text' },
      { feature_name: '4WD with Low Range (4L/4H)', category: 'Off-Road', icon_name: 'activity' },
      { feature_name: 'Apple CarPlay & Android Auto', category: 'Connectivity', icon_name: 'smartphone' },
      { feature_name: 'Hill Descent Control & Traction Assist', category: 'Safety', icon_name: 'trending-down' },
      { feature_name: 'Ventilated Front Seats & JBL Audio', category: 'Comfort', icon_name: 'music' }
    ];

    const existingFeatures = await VehicleFeature.find();
    const featMap = {};
    for (const def of featureDefinitions) {
      let f = existingFeatures.find(ef => ef.feature_name === def.feature_name);
      if (!f) {
        f = await VehicleFeature.create(def);
      }
      featMap[def.feature_name] = f.id;
    }

    // Connect features to Fortuner Legender model
    await VehicleModelFeature.deleteMany({ vehicle_model_id: fortunerModel.id });
    const modelFeatures = Object.values(featMap).map(fId => ({
      vehicle_model_id: fortunerModel.id,
      feature_id: fId
    }));
    await VehicleModelFeature.insertMany(modelFeatures);
    console.log(`[Features] Linked ${modelFeatures.length} premium features to Fortuner Legender.`);

    // 5. Ensure Physical Vehicle in Fleet Inventory (Ahmedabad Yard)
    let physicalVehicle = await Vehicle.findOne({ model_id: fortunerModel.id });
    if (!physicalVehicle) {
      physicalVehicle = await Vehicle.create({
        id: crypto.randomUUID(),
        model_id: fortunerModel.id,
        branch_id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
        license_plate_number: 'GJ 01 FL 8800',
        vin_number: 'MBJ82FT40LEG90201',
        color: 'Dual Tone White & Black Roof',
        current_odometer_reading: 12500,
        fuel_level_percentage: 100,
        operational_status: 'available',
        current_yard_location: 'Main Hub',
        insurance_policy_number: 'TATA-AIG-LEG-99881122',
        insurance_expiry_date: new Date('2027-08-30'),
        permit_type: 'AITP (All-India Tourist Permit)',
        permit_number: 'GJ/AITP/2026/8800',
        permit_expiry_date: new Date('2028-12-31'),
        pollution_cert_expiry_date: new Date('2027-06-15'),
        fastag_bank: 'ICICI Bank FASTag',
        fastag_tag_id: '34161FA820328910839202BB',
        daily_km_limit: 300,
        excess_km_charge: 20,
        late_return_fee_hourly: 600,
        fuel_policy: 'same_to_same',
        speed_governor_limit_kmh: 120
      });
      console.log(`[Fleet Inventory] Created physical vehicle record: Plate "${physicalVehicle.license_plate_number}" (Status: ${physicalVehicle.operational_status})`);
    } else {
      console.log(`[Fleet Inventory] Physical vehicle already exists: Plate "${physicalVehicle.license_plate_number}"`);
    }

    console.log('\n[SUCCESS] Toyota Fortuner Legender 4x4 and all 4 multi-angle views seeded successfully!');
  } catch (err) {
    console.error('[Error during seeding]', err);
  } finally {
    await mongoose.disconnect();
    console.log('[Disconnected] Database connection closed.');
  }
};

seedFortunerLegender();
