/**
 * DriveMate India - Self-Drive Fleet & Vehicle Management Controller
 * Supports all 9 vehicle database tables:
 * - vehicle_categories
 * - vehicle_models
 * - vehicles
 * - vehicle_images
 * - vehicle_features
 * - vehicle_model_features
 * - vehicle_inspections
 * - inspection_media
 * - vehicle_maintenance_records
 */

const crypto = require('crypto');
const mongoose = require('mongoose');
const {
  VehicleCategory,
  VehicleModel,
  Vehicle,
  VehicleImage,
  VehicleFeature,
  VehicleModelFeature,
  VehicleInspection,
  InspectionMedia,
  VehicleMaintenanceRecord,
  Branch,
  PackageBooking,
  PackageBookingAddOn,
  PackageDepartureSlot,
  DrivingLicense,
  User
} = require('../models');

// Indian Road Trip Scenic Routes Data (Western India & Gujarat Expeditions)
const scenicRoutesData = [
  {
    id: 'ahmedabad-rann-of-kutch',
    title: 'Ahmedabad to Great Rann of Kutch White Desert Odyssey',
    state: 'Gujarat',
    distance: '410 km',
    duration: '7-8 Hours',
    terrain: 'Salt Marshes, Endless White Flats & Desert Trails',
    recommendedVehicle: 'Mahindra Thar Earth Edition 4x4',
    highlights: ['White Desert Sunset Viewpoint', 'Dholavira Harappan Ruins', 'Kalo Dungar (Black Hill)', 'Bhuj Heritage Trail'],
    bestSeason: 'November to February (Rann Utsav Season)'
  },
  {
    id: 'ahmedabad-gir-somnath',
    title: 'Ahmedabad to Gir Forest & Somnath Coastal Circuit',
    state: 'Gujarat',
    distance: '390 km',
    duration: '7 Hours',
    terrain: 'Asiatic Lion Sanctuary Trails, Highway Cruising & Coastline',
    recommendedVehicle: 'Mahindra Thar Earth Edition 4x4',
    highlights: ['Sasan Gir Lion Safari', 'Somnath Temple Waterfront', 'Diu Fortress & Coastal Drive', 'Junagadh Uparkot Fort'],
    bestSeason: 'October to March'
  },
  {
    id: 'ahmedabad-polo-forest',
    title: 'Ahmedabad to Polo Ancient Forest & Idar Granites',
    state: 'Gujarat',
    distance: '150 km',
    duration: '3 Hours',
    terrain: 'Dense Forest Canopies, Ancient Temple Ruins & Riverbeds',
    recommendedVehicle: 'Mahindra Thar Earth Edition 4x4',
    highlights: ['Harnav River Crossing', '15th Century Jain Temples', 'Idar Hill Rocks', 'Modhera Sun Temple'],
    bestSeason: 'July to January (Lush Monsoon & Winter)'
  }
];

// Ahmedabad Hubs
const hubsData = [
  {
    id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
    name: 'Ahmedabad - Billionaire Street',
    address: 'Billionaire Street, SG Highway, Bodakdev, Ahmedabad 380054',
    city: 'Ahmedabad',
    state: 'Gujarat'
  }
];

// 1. GET /api/fleet - Get all models populated with categories, features, images, and physical fleet availability
exports.getFleet = async (req, res) => {
  try {
    const isDbConnected = mongoose.connection.readyState === 1;

    if (isDbConnected) {
      const models = await VehicleModel.find().lean();
      const categories = await VehicleCategory.find().lean();
      const features = await VehicleFeature.find().lean();
      const modelFeatures = await VehicleModelFeature.find().lean();
      const images = await VehicleImage.find().sort({ display_order: 1 }).lean();
      const physicalVehicles = await Vehicle.find().lean();
      const branches = await Branch.find({ is_active: true }).lean();

      // Assemble rich response
      const enrichedFleet = models.map(m => {
        const cat = categories.find(c => c.id === m.category_id);
        const featIds = modelFeatures.filter(mf => mf.vehicle_model_id === m.id).map(mf => mf.feature_id);
        const mFeatures = features.filter(f => featIds.includes(f.id)).map(f => f.feature_name);
        const mImages = images.filter(img => img.vehicle_model_id === m.id);
        const modelVehicles = physicalVehicles.filter(v => v.model_id === m.id);
        const availableCount = modelVehicles.filter(v => v.operational_status === 'available').length;
        const totalFleetCount = modelVehicles.length;
        const assignedBranchIds = [...new Set(modelVehicles.map(v => v.branch_id).filter(Boolean))];
        const activeBranches = assignedBranchIds.length > 0 ? assignedBranchIds : branches.map(b => b.id);

        return {
          id: m.id,
          name: `${m.brand} ${m.model_name}`,
          brand: m.brand,
          model_name: m.model_name,
          model_year: m.model_year,
          category: cat ? cat.slug : 'suv',
          categoryLabel: cat ? cat.name : 'Self-Drive Vehicle',
          pricePerDay: m.base_daily_rate,
          baseDailyRate: m.base_daily_rate,
          securityDepositAmount: m.security_deposit_amount,
          image: m.thumbnail_url || (mImages[0]?.image_url || '/images/thar_4x4_india.jpg'),
          images: mImages,
          rating: 4.96,
          reviewCount: 120,
          specs: {
            seats: m.seating_capacity,
            drivetrain: m.drivetrain,
            transmission: m.transmission_type.toUpperCase(),
            fuelType: m.fuel_type.toUpperCase(),
            storage: m.luggage_capacity,
            engineCapacityCc: m.engine_capacity_cc
          },
          features: mFeatures,
          availableFleetCount: availableCount,
          totalFleetCount: totalFleetCount,
          availableBranches: activeBranches,
          branchIds: activeBranches,
          badge: m.base_daily_rate > 3500 ? 'Executive Premium' : (m.drivetrain === '4WD' ? 'Trending 4x4' : 'Explorer Choice')
        };
      });

      return res.status(200).json({
        success: true,
        count: enrichedFleet.length,
        data: enrichedFleet
      });
    }

    // Fallback if DB not reachable
    return res.status(200).json({
      success: true,
      count: 0,
      data: []
    });
  } catch (error) {
    console.error('[FleetController] getFleet error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving fleet.' });
  }
};

// 2. GET /api/fleet/categories - List all vehicle categories
exports.getCategories = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const categories = await VehicleCategory.find().lean();
      return res.status(200).json({ success: true, count: categories.length, data: categories });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch categories.' });
  }
};

// 3. GET /api/fleet/features - List all vehicle features
exports.getFeatures = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const features = await VehicleFeature.find().lean();
      return res.status(200).json({ success: true, count: features.length, data: features });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch features.' });
  }
};

// 4. GET /api/fleet/models/:id - Get single vehicle model details
exports.getVehicleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState === 1) {
      const model = await VehicleModel.findOne({ id }).lean();
      if (!model) {
        return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
      }

      const category = await VehicleCategory.findOne({ id: model.category_id }).lean();
      const modelFeatures = await VehicleModelFeature.find({ vehicle_model_id: model.id }).lean();
      const featureIds = modelFeatures.map(mf => mf.feature_id);
      const features = await VehicleFeature.find({ id: { $in: featureIds } }).lean();
      const images = await VehicleImage.find({ vehicle_model_id: model.id }).lean();
      const physicalVehicles = await Vehicle.find({ model_id: model.id }).lean();

      return res.status(200).json({
        success: true,
        data: {
          ...model,
          category,
          features: features.map(f => f.feature_name),
          images,
          physical_vehicles: physicalVehicles
        }
      });
    }
    return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving vehicle.' });
  }
};

// 5. GET /api/fleet/vehicles - List physical vehicle inventory
exports.getPhysicalVehicles = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const vehicles = await Vehicle.find().populate({ path: 'model_id', model: 'VehicleModel' }).lean();
      return res.status(200).json({ success: true, count: vehicles.length, data: vehicles });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch physical fleet.' });
  }
};

// 6. GET /api/fleet/vehicles/:id/inspections - Get inspection history for a vehicle
exports.getVehicleInspections = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState === 1) {
      const inspections = await VehicleInspection.find({ vehicle_id: id }).sort({ created_at: -1 }).lean();
      const inspectionIds = inspections.map(i => i.id);
      const media = await InspectionMedia.find({ inspection_id: { $in: inspectionIds } }).lean();

      const enriched = inspections.map(ins => ({
        ...ins,
        media: media.filter(m => m.inspection_id === ins.id)
      }));

      return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch inspections.' });
  }
};

// 7. GET /api/fleet/vehicles/:id/maintenance - Get maintenance history for a vehicle
exports.getVehicleMaintenance = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState === 1) {
      const maintenance = await VehicleMaintenanceRecord.find({ vehicle_id: id }).sort({ created_at: -1 }).lean();
      return res.status(200).json({ success: true, count: maintenance.length, data: maintenance });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch maintenance records.' });
  }
};

// 8. GET /api/fleet/routes
exports.getRoutes = (req, res) => {
  return res.status(200).json({
    success: true,
    count: scenicRoutesData.length,
    data: scenicRoutesData
  });
};

// 9. GET /api/fleet/hubs
exports.getHubs = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const branches = await Branch.find({ is_active: true }).lean();
      if (branches.length > 0) {
        const formatted = branches.map(b => ({
          id: b.id,
          name: b.branch_name,
          address: b.address || `${b.city}, ${b.state}`,
          city: b.city,
          state: b.state
        }));
        return res.status(200).json({
          success: true,
          count: formatted.length,
          data: formatted
        });
      }
    }
    return res.status(200).json({
      success: true,
      count: hubsData.length,
      data: hubsData
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve transit hubs.' });
  }
};

// 10. POST /api/fleet/book - Customer Standalone Vehicle Rental Booking Flow
exports.bookVehicleRental = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Customer authentication required.' });
    }

    const {
      model_id,
      pickup_hub,
      dropoff_hub,
      pickup_date,
      dropoff_date,
      pickup_time,
      dropoff_time,
      deposit_option,
      protection_tier,
      addon_helmet,
      addon_action_cam,
      addon_child_seat,
      addon_roof_tent,
      driving_license,
      co_driver_name,
      co_driver_phone,
      special_requests,
      payment_method,
      payment_id,
      razorpay_order_id,
      razorpay_signature
    } = req.body;

    if (!model_id || !pickup_date || !dropoff_date) {
      return res.status(400).json({ success: false, message: 'Vehicle Model, Pick-up date, and Return date are required.' });
    }

    // Validate Dates: Pick-up <= 30 days from today, Return <= 90 days from pickup
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const maxPickup = new Date(today);
    maxPickup.setDate(maxPickup.getDate() + 30);

    const pDate = new Date(pickup_date);
    pDate.setHours(0, 0, 0, 0);

    const dDate = new Date(dropoff_date);
    dDate.setHours(0, 0, 0, 0);

    if (pDate < today) {
      return res.status(400).json({ success: false, message: 'Pick-up date cannot be in the past.' });
    }

    if (pDate > maxPickup) {
      return res.status(400).json({ success: false, message: 'Bookings are permitted only up to 30 days in advance.' });
    }

    if (dDate <= pDate) {
      return res.status(400).json({ success: false, message: 'Return date must be strictly after the pick-up date.' });
    }

    const maxDropoff = new Date(pDate);
    maxDropoff.setDate(maxDropoff.getDate() + 90);
    if (dDate > maxDropoff) {
      return res.status(400).json({ success: false, message: 'Maximum rental duration cannot exceed 3 months (90 days).' });
    }

    // Validate Operating Hours: 08:00 AM to 11:00 PM (08:00 to 23:00)
    const pTime = pickup_time || '10:00';
    const dTime = dropoff_time || '18:00';
    if (pTime < '08:00' || pTime > '23:00') {
      return res.status(400).json({ success: false, message: 'Pick-up time must be within shop operating hours: 08:00 AM to 11:00 PM.' });
    }
    if (dTime < '08:00' || dTime > '23:00') {
      return res.status(400).json({ success: false, message: 'Return time must be within shop operating hours: 08:00 AM to 11:00 PM.' });
    }

    // Validate: If pick-up date is today, pick-up time must not be less than current time
    const todayDateStr = new Date().toISOString().split('T')[0];
    const requestedPickupDateStr = new Date(pickup_date).toISOString().split('T')[0];
    if (requestedPickupDateStr === todayDateStr) {
      const now = new Date();
      const nowH = now.getHours().toString().padStart(2, '0');
      const nowM = now.getMinutes().toString().padStart(2, '0');
      const currentTimeStr = `${nowH}:${nowM}`;
      if (pTime <= currentTimeStr) {
        return res.status(400).json({
          success: false,
          message: `Pick-up time (${pTime}) cannot be in the past for today's reservation. Current time is ${currentTimeStr}. Please choose an upcoming slot.`
        });
      }
    }

    // 1. Resolve Vehicle Model
    let model = await VehicleModel.findOne({
      $or: [
        { id: model_id },
        { model_name: new RegExp(model_id, 'i') },
        { brand: new RegExp(model_id, 'i') }
      ]
    });

    const modelDailyRate = model ? (model.base_daily_rate || 2899) : 2899;
    const modelDeposit = model ? (model.security_deposit_amount || 5000) : 5000;

    // 2. Resolve Pick-up Hub / Branch
    let branch = await Branch.findOne({
      $or: [
        { id: pickup_hub },
        { branch_code: pickup_hub },
        { city: new RegExp(pickup_hub, 'i') },
        { branch_name: new RegExp(pickup_hub, 'i') }
      ]
    });
    if (!branch) {
      branch = await Branch.findOne({ is_active: true }) || { id: 'hub-baner-main', branch_name: 'Pune Baner Main Yard', city: 'Pune' };
    }

    // 3. Find and reserve physical vehicle from fleet inventory
    const physicalVehicle = await Vehicle.findOne({
      ...(model ? { model_id: model.id } : {}),
      operational_status: 'available'
    });

    if (physicalVehicle) {
      physicalVehicle.operational_status = 'reserved';
      await physicalVehicle.save();
    }

    // 4. Calculate Duration & Financials
    const start = new Date(pickup_date).getTime();
    const end = new Date(dropoff_date).getTime();
    const rentalDays = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));

    const baseRentalTotal = modelDailyRate * rentalDays;

    let addonsTotal = 0;
    if (addon_helmet) addonsTotal += 200 * rentalDays;
    if (addon_action_cam) addonsTotal += 450 * rentalDays;
    if (addon_child_seat) addonsTotal += 300 * rentalDays;
    if (addon_roof_tent) addonsTotal += 700 * rentalDays;
    if (protection_tier === 'zero_dep') addonsTotal += 499 * rentalDays;

    const taxableAmount = baseRentalTotal + addonsTotal;
    const gstAmount = Math.round(taxableAmount * 0.18);
    const securityDeposit = deposit_option === 'zero' ? 0 : modelDeposit;
    const grandTotal = taxableAmount + gstAmount + securityDeposit;

    // 5. Upsert Driver License Record if submitted
    if (driving_license && driving_license.license_number) {
      await DrivingLicense.findOneAndUpdate(
        { user_id: userId },
        {
          $set: {
            license_number: driving_license.license_number,
            issuing_state: driving_license.issuing_state || 'Maharashtra',
            expiry_date: driving_license.expiry_date ? new Date(driving_license.expiry_date) : new Date('2032-12-31'),
            front_image_url: driving_license.front_image_url || '',
            back_image_url: driving_license.back_image_url || '',
            verification_status: 'verified'
          }
        },
        { upsert: true, new: true }
      );
      await User.findOneAndUpdate({ id: userId }, { $set: { kyc_status: 'verified' } });
    }

    // 6. Create Booking Reference: DM-RENT-XXXX
    const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
    const bookingRef = `DM-RENT-${randomHex}`;

    // Create departure slot for calendar consistency
    const startDate = new Date(pickup_date + (pickup_time ? `T${pickup_time}:00` : 'T10:00:00'));
    const endDate = new Date(dropoff_date + (dropoff_time ? `T${dropoff_time}:00` : 'T18:00:00'));

    let slot = await PackageDepartureSlot.create({
      id: `slot-rental-${bookingRef.toLowerCase()}`,
      package_id: model ? model.id : 'pkg-rental',
      origin_branch_id: branch.id,
      start_date: startDate,
      end_date: endDate,
      available_slots: 0,
      max_capacity: 1,
      booked_count: 1,
      status: 'full'
    });

    const booking = await PackageBooking.create({
      booking_reference_code: bookingRef,
      package_id: model ? model.id : null,
      slot_id: slot.id,
      user_id: userId,
      origin_branch_id: branch.id,
      assigned_vehicle_id: physicalVehicle ? physicalVehicle.id : null,
      number_of_travelers: 1,
      total_package_amount: grandTotal,
      security_deposit_amount: securityDeposit,
      payment_status: 'paid',
      payment_id: payment_id || null,
      razorpay_order_id: razorpay_order_id || null,
      razorpay_signature: razorpay_signature || null,
      booking_status: 'confirmed',
      special_requests: [
        special_requests,
        co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
        protection_tier === 'zero_dep' ? 'Zero-Depreciation Adventure Protection Included' : '',
        payment_id ? `Razorpay TXN: ${payment_id}` : ''
      ].filter(Boolean).join(' | ')
    });

    // Create itemized booking add-on records
    const vehicleAddOns = [];
    if (addon_roof_tent) {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-roof-tent',
        quantity: 1,
        unit_price: 700
      });
    }
    if (addon_action_cam) {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-action-cam',
        quantity: 1,
        unit_price: 450
      });
    }
    if (addon_child_seat) {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-child-seat',
        quantity: 1,
        unit_price: 300
      });
    }
    if (addon_helmet) {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-helmet',
        quantity: 1,
        unit_price: 200
      });
    }
    if (protection_tier === 'zero_dep') {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-zero-dep',
        quantity: 1,
        unit_price: 499
      });
    }

    if (vehicleAddOns.length > 0) {
      await PackageBookingAddOn.create(vehicleAddOns);
    }

    return res.status(201).json({
      success: true,
      message: `Reservation confirmed for ${model ? model.model_name : 'Self-Drive Fleet Unit'}! Reference: ${bookingRef}`,
      booking_reference_code: bookingRef,
      booking
    });
  } catch (error) {
    console.error('[FleetController] bookVehicleRental error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete vehicle rental reservation.' });
  }
};
