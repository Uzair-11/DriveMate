const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const { VehicleModel, VehicleImage } = require('../models');

const legenderImages = [
  {
    url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png',
    order: 1,
    isPrimary: true
  },
  {
    url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderLeftView.png',
    order: 2,
    isPrimary: false
  },
  {
    url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRightView.png',
    order: 3,
    isPrimary: false
  },
  {
    url: 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderRearView.png',
    order: 4,
    isPrimary: false
  }
];

const updateFortunerLegender = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[Error] MONGODB_URI not found in .env');
      process.exit(1);
    }

    console.log('[Connecting] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 15000 });
    console.log('[Connected] DB:', mongoose.connection.name);

    // Find Fortuner model
    let model = await VehicleModel.findOne({ brand: 'Toyota', model_name: { $regex: /Fortuner/i } });
    if (!model) {
      // Find by brand only if needed
      model = await VehicleModel.findOne({ brand: 'Toyota' });
    }

    if (!model) {
      console.error('[Error] Toyota Fortuner model not found in DB!');
      process.exit(1);
    }

    console.log(`[Found] Toyota Model: ${model.brand} ${model.model_name} (ID: ${model.id})`);

    // Update Model details
    model.model_name = 'Fortuner Legender 4x4';
    model.thumbnail_url = 'https://ik.imagekit.io/Shaikh11/drivemate/vehicles/FortunerLegenderFrontView.png';
    model.base_daily_rate = 4999;
    model.luggage_capacity = '7 Seater + 296L (Foldable 710L)';
    await model.save();
    console.log(`[Updated] Model details updated to "Fortuner Legender 4x4" with front view thumbnail.`);

    // Remove existing images for this model
    const delRes = await VehicleImage.deleteMany({ vehicle_model_id: model.id });
    console.log(`[Deleted] Removed ${delRes.deletedCount} old images for this model.`);

    // Insert new 4 view images
    const newImages = legenderImages.map(img => ({
      vehicle_model_id: model.id,
      image_url: img.url,
      display_order: img.order,
      is_primary: img.isPrimary
    }));

    const created = await VehicleImage.insertMany(newImages);
    console.log(`[Inserted] Successfully seeded ${created.length} Fortuner Legender images:`);
    created.forEach(img => {
      console.log(`  - Order ${img.display_order} [Primary: ${img.is_primary}]: ${img.image_url}`);
    });

    console.log('\n[Success] Fortuner Legender images and model details updated successfully!');
  } catch (err) {
    console.error('[Failed]', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('[Disconnected]');
  }
};

updateFortunerLegender();
