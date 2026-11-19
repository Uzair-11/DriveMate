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
const Razorpay = require('razorpay');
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
  PackageGearAddOn,
  PackageDepartureSlot,
  DrivingLicense,
  User
} = require('../models');

function getRazorpayConfig() {
  return {
    key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_TSjwnjBUiXlCiK',
    key_secret: process.env.RAZORPAY_KEY_SECRET || 'wQzv9s6238vL6xXJJ8WUATxg'
  };
}

function getRazorpayInstance() {
  const config = getRazorpayConfig();
  try {
    return new Razorpay(config);
  } catch (e) {
    return null;
  }
}

// Automatically release holds whose 10-minute checkout window has elapsed
const releaseExpiredHolds = async () => {
  try {
    const now = new Date();
    const expiredBookings = await PackageBooking.find({
      booking_status: 'pending',
      hold_expires_at: { $lte: now }
    });

    for (const eb of expiredBookings) {
      eb.booking_status = 'cancelled';
      eb.operator_notes = [eb.operator_notes, `Hold expired automatically at ${now.toISOString()} (10-minute hold window elapsed)`].filter(Boolean).join(' | ');
      eb.hold_expires_at = null;
      await eb.save();

      if (eb.slot_id) {
        await PackageDepartureSlot.findOneAndUpdate(
          { id: eb.slot_id },
          { status: 'available', booked_count: 0, available_slots: 1 }
        );
      }

      if (eb.assigned_vehicle_id) {
        const otherActive = await PackageBooking.findOne({
          id: { $ne: eb.id },
          assigned_vehicle_id: eb.assigned_vehicle_id,
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        });
        if (!otherActive) {
          await Vehicle.findOneAndUpdate(
            { id: eb.assigned_vehicle_id, operational_status: 'reserved' },
            { operational_status: 'available' }
          );
        }
      }
    }
  } catch (err) {
    console.error('[FleetController] releaseExpiredHolds error:', err.message);
  }
};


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

// 3.1 GET /api/fleet/addons - List available rental add-ons
exports.getAddOns = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const addons = await PackageGearAddOn.find({ is_available: true }).lean();
      return res.status(200).json({ success: true, count: addons.length, data: addons });
    }
    return res.status(200).json({ success: true, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch add-ons.' });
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

    // If an existing reservation hold is being confirmed, delegate to confirmBooking
    if (req.body.booking_id || req.body.booking_reference_code) {
      return exports.confirmBooking(req, res);
    }

    await releaseExpiredHolds();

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
      selected_addons,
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

    // 3. Calculate Rental Date Range & Duration using combined date and time
    const pTimeVal = pTime.length === 5 ? `${pTime}:00` : pTime;
    const dTimeVal = dTime.length === 5 ? `${dTime}:00` : dTime;
    const requestedStart = new Date(`${pickup_date}T${pTimeVal}`);
    const requestedEnd = new Date(`${dropoff_date}T${dTimeVal}`);

    const diffMs = requestedEnd.getTime() - requestedStart.getTime();
    if (diffMs <= 0) {
      return res.status(400).json({ success: false, message: 'Return date and time must be strictly after the pick-up date and time.' });
    }
    const rentalDays = Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));

    // 4. Find candidate physical vehicles for requested model strictly stationed at the requested pickup branch
    const candidateVehicles = await Vehicle.find({
      ...(model ? { model_id: model.id } : {}),
      branch_id: branch.id,
      operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
    }).lean();

    if (candidateVehicles.length === 0) {
      return res.status(409).json({
        success: false,
        message: `No operational vehicles for ${model ? model.model_name : 'this model'} are stationed at the selected pickup hub (${branch.branch_name || branch.city}). Please select an alternative pickup hub or choose another vehicle model.`
      });
    }

    // 5. Query active bookings on candidate vehicles to check for overlapping date ranges
    // Active statuses that occupy a vehicle: confirmed, in_progress, pending
    // Overlap condition: (slot.start_date < requestedEnd) && (slot.end_date > requestedStart)
    const candidateVehicleIds = candidateVehicles.map(v => v.id);
    const now = new Date();
    const activeOccupyingBookings = await PackageBooking.find({
      assigned_vehicle_id: { $in: candidateVehicleIds },
      booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
    }).select('id assigned_vehicle_id slot_id booking_reference_code hold_expires_at booking_status').lean();

    const validOccupyingBookings = activeOccupyingBookings.filter(b => {
      if (b.booking_status === 'pending' && b.hold_expires_at && new Date(b.hold_expires_at) <= now) {
        return false;
      }
      return true;
    });

    const activeSlotIds = validOccupyingBookings.map(b => b.slot_id).filter(Boolean);
    const activeSlots = await PackageDepartureSlot.find({
      id: { $in: activeSlotIds }
    }).select('id start_date end_date').lean();

    // Identify occupied vehicle IDs whose booking range overlaps the requested dates
    const overlappingVehicleIds = new Set();
    for (const b of validOccupyingBookings) {
      const s = activeSlots.find(slotItem => slotItem.id === b.slot_id);
      if (s && s.start_date && s.end_date) {
        const slotStart = new Date(s.start_date);
        const slotEnd = new Date(s.end_date);
        // Overlap: existing booking starts before requested end AND ends after requested start
        if (slotStart < requestedEnd && slotEnd > requestedStart) {
          overlappingVehicleIds.add(b.assigned_vehicle_id);
        }
      }
    }

    // Select the first non-overlapping vehicle at this hub
    const chosenVehicle = candidateVehicles.find(v => !overlappingVehicleIds.has(v.id));
    if (!chosenVehicle) {
      return res.status(409).json({
        success: false,
        message: `All ${model ? model.model_name : 'vehicles of this model'} at ${branch.branch_name || branch.city} are fully booked for the selected dates (${pickup_date} to ${dropoff_date}). Please choose different dates or select an alternative pickup hub.`
      });
    }

    const physicalVehicle = chosenVehicle;

    // 6. Calculate Duration & Financials

    const baseRentalTotal = modelDailyRate * rentalDays;

    let addonsTotal = 0;
    const resolvedAddOns = [];

    // Support dynamic selected_addons (array of { id, quantity })
    if (Array.isArray(selected_addons) && selected_addons.length > 0) {
      const addonIds = selected_addons.map(a => a.id).filter(Boolean);
      const dbAddons = await PackageGearAddOn.find({ id: { $in: addonIds }, is_available: true }).lean();
      for (const sa of selected_addons) {
        const dbA = dbAddons.find(a => a.id === sa.id);
        if (dbA) {
          const qty = Math.max(1, parseInt(sa.quantity, 10) || 1);
          const rate = dbA.daily_rental_rate || 0;
          addonsTotal += rate * qty * rentalDays;
          resolvedAddOns.push({
            add_on_id: dbA.id,
            item_name: dbA.item_name,
            quantity: qty,
            unit_price: rate
          });
        }
      }
    } else {
      // Legacy fallback
      if (addon_helmet) {
        addonsTotal += 200 * rentalDays;
        resolvedAddOns.push({ add_on_id: 'addon-helmet', item_name: 'Riding Helmet & Armor', quantity: 1, unit_price: 200 });
      }
      if (addon_action_cam) {
        addonsTotal += 450 * rentalDays;
        resolvedAddOns.push({ add_on_id: 'addon-action-cam', item_name: 'GoPro 4K Action Camera', quantity: 1, unit_price: 450 });
      }
      if (addon_child_seat) {
        addonsTotal += 300 * rentalDays;
        resolvedAddOns.push({ add_on_id: 'addon-child-seat', item_name: 'Child Safety Booster Seat', quantity: 1, unit_price: 300 });
      }
      if (addon_roof_tent) {
        addonsTotal += 700 * rentalDays;
        resolvedAddOns.push({ add_on_id: 'addon-roof-tent', item_name: 'Roof-Top Expedition Tent', quantity: 1, unit_price: 700 });
      }
    }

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
    const vehicleAddOns = resolvedAddOns.map(item => ({
      package_booking_id: booking.id,
      add_on_id: item.add_on_id,
      quantity: item.quantity,
      unit_price: item.unit_price
    }));

    if (protection_tier === 'zero_dep') {
      vehicleAddOns.push({
        package_booking_id: booking.id,
        add_on_id: 'addon-zero-dep',
        quantity: 1,
        unit_price: 499
      });
    }

    if (vehicleAddOns.length > 0) {
      await PackageBookingAddOn.insertMany(vehicleAddOns);
    }

    // 7. Update assigned physical vehicle operational status
    if (physicalVehicle) {
      await Vehicle.findOneAndUpdate(
        { id: physicalVehicle.id },
        { $set: { operational_status: 'reserved' } }
      );
    }

    return res.status(201).json({
      success: true,
      message: `Reservation confirmed for ${model ? model.model_name : 'Self-Drive Fleet Unit'}! Reference: ${bookingRef}`,
      booking_reference_code: bookingRef,
      booking: {
        ...booking.toObject(),
        rental_days: rentalDays
      }
    });
  } catch (error) {
    console.error('[FleetController] bookVehicleRental error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete vehicle rental reservation.' });
  }
};

// 10.1 POST /api/fleet/reserve-hold - Server-Authoritative Vehicle Reservation Hold before Checkout
exports.reserveHold = async (req, res) => {
  let session = null;
  let useSession = false;
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Customer authentication required.' });
    }

    await releaseExpiredHolds();

    // Clean up any stale unexpired pending holds for this customer
    const existingPending = await PackageBooking.find({
      user_id: userId,
      booking_status: 'pending'
    });
    for (const ep of existingPending) {
      ep.booking_status = 'cancelled';
      ep.operator_notes = [ep.operator_notes, 'Superseded by new reservation hold'].filter(Boolean).join(' | ');
      ep.hold_expires_at = null;
      await ep.save();
      if (ep.slot_id) {
        await PackageDepartureSlot.findOneAndUpdate({ id: ep.slot_id }, { status: 'available', booked_count: 0 });
      }
      if (ep.assigned_vehicle_id) {
        const otherActive = await PackageBooking.findOne({
          id: { $ne: ep.id },
          assigned_vehicle_id: ep.assigned_vehicle_id,
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        });
        if (!otherActive) {
          await Vehicle.findOneAndUpdate({ id: ep.assigned_vehicle_id, operational_status: 'reserved' }, { operational_status: 'available' });
        }
      }
    }

    const {
      model_id,
      pickup_hub,
      dropoff_hub,
      pickup_date,
      dropoff_date,
      pickup_time,
      dropoff_time,
      deposit_option = 'standard',
      protection_tier = 'basic',
      selected_addons = [],
      co_driver_name,
      co_driver_phone,
      special_requests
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

    const pTime = pickup_time || '10:00';
    const dTime = dropoff_time || '18:00';
    if (pTime < '08:00' || pTime > '23:00') {
      return res.status(400).json({ success: false, message: 'Pick-up time must be within shop operating hours: 08:00 AM to 11:00 PM.' });
    }
    if (dTime < '08:00' || dTime > '23:00') {
      return res.status(400).json({ success: false, message: 'Return time must be within shop operating hours: 08:00 AM to 11:00 PM.' });
    }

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

    // 1. Resolve Model
    const model = await VehicleModel.findOne({
      $or: [
        { id: model_id },
        { model_name: new RegExp(model_id, 'i') },
        { brand: new RegExp(model_id, 'i') }
      ]
    });
    if (!model) {
      return res.status(404).json({ success: false, message: 'Requested vehicle model not found.' });
    }

    // 2. Resolve Pick-up Branch
    let branch = await Branch.findOne({
      $or: [
        { id: pickup_hub },
        { branch_code: pickup_hub },
        { city: new RegExp(`^${pickup_hub}$`, 'i') },
        { branch_name: new RegExp(pickup_hub, 'i') }
      ]
    });
    if (!branch) {
      branch = await Branch.findOne({ is_active: true });
    }

    // 3. Calculate Rental Date Range & Duration using combined date and time
    const pTimeVal = pTime.length === 5 ? `${pTime}:00` : pTime;
    const dTimeVal = dTime.length === 5 ? `${dTime}:00` : dTime;
    const requestedStart = new Date(`${pickup_date}T${pTimeVal}`);
    const requestedEnd = new Date(`${dropoff_date}T${dTimeVal}`);

    const diffMs = requestedEnd.getTime() - requestedStart.getTime();
    if (diffMs <= 0) {
      return res.status(400).json({ success: false, message: 'Return date and time must be strictly after the pick-up date and time.' });
    }
    const rentalDays = Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));

    // Authoritative Pricing Calculation
    const modelDailyRate = model.base_daily_rate || 2899;
    const modelDeposit = model.security_deposit_amount !== undefined ? model.security_deposit_amount : 5000;
    const baseRentalTotal = modelDailyRate * rentalDays;

    let addonsTotal = 0;
    if (Array.isArray(selected_addons) && selected_addons.length > 0) {
      const addonIds = selected_addons.map(a => a.id).filter(Boolean);
      const dbAddons = await PackageGearAddOn.find({ id: { $in: addonIds }, is_available: true }).lean();
      for (const sa of selected_addons) {
        const dbA = dbAddons.find(a => a.id === sa.id);
        if (dbA) {
          const qty = Math.max(1, parseInt(sa.quantity, 10) || 1);
          addonsTotal += (dbA.daily_rental_rate || 0) * qty * rentalDays;
        }
      }
    }

    let protectionTotal = 0;
    if (protection_tier === 'zero_dep') {
      protectionTotal = 499 * rentalDays;
    }

    const taxableAmount = baseRentalTotal + addonsTotal + protectionTotal;
    const gstAmount = Math.round(taxableAmount * 0.18);
    const securityDeposit = deposit_option === 'zero' ? 0 : modelDeposit;
    const grandTotal = taxableAmount + gstAmount + securityDeposit;

    // 10-Minute Hold Window
    const holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
    const bookingRef = `DM-RENT-${randomHex}`;

    // Generate Razorpay Order
    const amountInPaise = Math.round(grandTotal * 100);
    const receiptId = `rcpt_${bookingRef}_${Math.floor(Math.random() * 1000)}`;

    let order = null;
    const razorpayInstance = getRazorpayInstance();
    if (razorpayInstance && razorpayInstance.orders) {
      try {
        order = await razorpayInstance.orders.create({
          amount: amountInPaise,
          currency: 'INR',
          receipt: receiptId,
          notes: {
            booking_reference: bookingRef,
            user_id: userId,
            model_name: model.model_name
          }
        });
      } catch (err) {
        console.warn('[FleetController] Razorpay order creation fallback:', err.message);
      }
    }

    if (!order) {
      order = {
        id: `order_test_${crypto.randomBytes(8).toString('hex')}`,
        entity: 'order',
        amount: amountInPaise,
        amount_paid: 0,
        amount_due: amountInPaise,
        currency: 'INR',
        receipt: receiptId,
        status: 'created',
        created_at: Math.floor(Date.now() / 1000)
      };
    }

    // Atomic Allocation with Mongo Transaction and Document Version Increment
    let allocatedVehicle = null;
    let slot = null;
    let booking = null;
    const MAX_RETRIES = 3;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        session = await mongoose.startSession();
        session.startTransaction();
        useSession = true;
      } catch (sessErr) {
        session = null;
        useSession = false;
      }

      try {
        // Candidate physical vehicles strictly stationed at the requested pickup branch
        const candidateVehicles = await Vehicle.find({
          model_id: model.id,
          branch_id: branch.id,
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
        }).session(useSession ? session : null).lean();

        if (candidateVehicles.length === 0) {
          if (useSession && session) await session.abortTransaction();
          return res.status(409).json({
            success: false,
            message: `No operational vehicles for ${model.brand} ${model.model_name} are stationed at the selected pickup hub (${branch.branch_name || branch.city}). Please select an alternative pickup hub or choose another vehicle model.`
          });
        }

        // Overlap Check against active bookings
        const candidateVehicleIds = candidateVehicles.map(v => v.id);
        const now = new Date();
        const activeOccupyingBookings = await PackageBooking.find({
          assigned_vehicle_id: { $in: candidateVehicleIds },
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        }).session(useSession ? session : null).select('id assigned_vehicle_id slot_id hold_expires_at booking_status').lean();

        const validOccupyingBookings = activeOccupyingBookings.filter(b => {
          if (b.booking_status === 'pending' && b.hold_expires_at && new Date(b.hold_expires_at) <= now) {
            return false;
          }
          return true;
        });

        const activeSlotIds = validOccupyingBookings.map(b => b.slot_id).filter(Boolean);
        const activeSlots = await PackageDepartureSlot.find({
          id: { $in: activeSlotIds }
        }).session(useSession ? session : null).select('id start_date end_date').lean();

        const overlappingVehicleIds = new Set();
        for (const b of validOccupyingBookings) {
          const s = activeSlots.find(slotItem => slotItem.id === b.slot_id);
          if (s && s.start_date && s.end_date) {
            const slotStart = new Date(s.start_date);
            const slotEnd = new Date(s.end_date);
            if (slotStart < requestedEnd && slotEnd > requestedStart) {
              overlappingVehicleIds.add(b.assigned_vehicle_id);
            }
          }
        }

        const candidate = candidateVehicles.find(v => !overlappingVehicleIds.has(v.id));
        if (!candidate) {
          if (useSession && session) await session.abortTransaction();
          return res.status(409).json({
            success: false,
            message: `All ${model.brand} ${model.model_name} vehicles at ${branch.branch_name || branch.city} are currently reserved or booked for the selected dates (${pickup_date} to ${dropoff_date}). Please choose different dates or select an alternative pickup hub.`
          });
        }

        // Exclusivity lock: increment __v so concurrent transactions collide and retry safely
        const locked = await Vehicle.findOneAndUpdate(
          { id: candidate.id },
          { $set: { operational_status: 'reserved' }, $inc: { __v: 1 } },
          { session: useSession ? session : null, new: true }
        );

        if (!locked) {
          throw new Error('Vehicle exclusivity lock failed');
        }

        // Create departure slot
        const slotData = {
          id: `slot-rental-${bookingRef.toLowerCase()}`,
          package_id: model.id,
          origin_branch_id: branch.id,
          start_date: requestedStart,
          end_date: requestedEnd,
          available_slots: 0,
          max_capacity: 1,
          booked_count: 1,
          status: 'full'
        };
        if (useSession && session) {
          const [createdSlot] = await PackageDepartureSlot.create([slotData], { session });
          slot = createdSlot;
        } else {
          slot = await PackageDepartureSlot.create(slotData);
        }

        // Create Pending Booking with hold_expires_at
        const bookingData = {
          booking_reference_code: bookingRef,
          package_id: model.id,
          slot_id: slot.id,
          user_id: userId,
          origin_branch_id: branch.id,
          assigned_vehicle_id: locked.id,
          number_of_travelers: 1,
          total_package_amount: grandTotal,
          security_deposit_amount: securityDeposit,
          payment_status: 'pending',
          booking_status: 'pending',
          hold_expires_at: holdExpiresAt,
          razorpay_order_id: order.id,
          special_requests: [
            special_requests,
            co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
            protection_tier === 'zero_dep' ? 'Zero-Depreciation Adventure Protection Included' : ''
          ].filter(Boolean).join(' | ')
        };

        if (useSession && session) {
          const [createdBooking] = await PackageBooking.create([bookingData], { session });
          booking = createdBooking;
          await session.commitTransaction();
        } else {
          booking = await PackageBooking.create(bookingData);
        }

        allocatedVehicle = locked;
        break; // Successfully allocated
      } catch (txnError) {
        if (useSession && session) {
          try { await session.abortTransaction(); } catch (e) {}
        }
        if (attempt === MAX_RETRIES) {
          throw txnError;
        }
        await new Promise(r => setTimeout(r, 100 * attempt));
      } finally {
        if (session) {
          try { session.endSession(); } catch (e) {}
          session = null;
        }
      }
    }

    const { key_id } = getRazorpayConfig();

    return res.status(201).json({
      success: true,
      message: `Reservation hold secured for 10 minutes for ${model.brand} ${model.model_name}.`,
      booking_id: booking.id,
      booking_reference_code: bookingRef,
      assigned_vehicle_id: allocatedVehicle.id,
      vehicle_name: `${model.brand} ${model.model_name}`,
      hold_expires_at: holdExpiresAt.toISOString(),
      hold_duration_seconds: 600,
      pricing: {
        rental_days: rentalDays,
        daily_rate: modelDailyRate,
        base_rental_total: baseRentalTotal,
        addons_total: addonsTotal,
        protection_total: protectionTotal,
        taxable_amount: taxableAmount,
        gst_amount: gstAmount,
        security_deposit: securityDeposit,
        grand_total: grandTotal
      },
      razorpay: {
        key_id,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency
      }
    });
  } catch (error) {
    if (session) {
      try { await session.abortTransaction(); } catch (e) {}
      try { session.endSession(); } catch (e) {}
    }
    console.error('[FleetController] reserveHold error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reserve vehicle hold.' });
  }
};

// 10.2 POST /api/fleet/confirm-booking - Confirm Reservation Hold with Verified Razorpay Payment
exports.confirmBooking = async (req, res) => {
  try {
    const userId = req.user?.id;
    const userRole = req.user?.role;
    const {
      booking_id,
      booking_reference_code,
      payment_id,
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature,
      driving_license,
      co_driver_name,
      co_driver_phone,
      special_requests,
      selected_addons,
      protection_tier
    } = req.body;

    const lookupId = booking_id || booking_reference_code || req.params?.id;
    if (!lookupId) {
      return res.status(400).json({ success: false, message: 'Booking ID or Reference Code is required.' });
    }

    const booking = await PackageBooking.findOne({
      $or: [{ id: lookupId }, { booking_reference_code: lookupId }]
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation hold not found.' });
    }

    // Verify ownership: customer cannot confirm someone else's booking
    if (booking.user_id && userId && booking.user_id !== userId && userRole !== 'admin' && userRole !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized: This reservation does not belong to your user account.'
      });
    }

    // Idempotent confirmation: if already confirmed and paid, return 200
    if (booking.booking_status === 'confirmed' && booking.payment_status === 'paid') {
      return res.status(200).json({
        success: true,
        message: `Booking ${booking.booking_reference_code} is already confirmed.`,
        booking_reference_code: booking.booking_reference_code,
        booking
      });
    }

    const payId = razorpay_payment_id || payment_id;
    const orderId = razorpay_order_id || booking.razorpay_order_id;
    const signature = razorpay_signature;

    if (!payId) {
      return res.status(400).json({ success: false, message: 'Payment ID is required to confirm reservation.' });
    }

    // Verify order ID association if provided
    if (razorpay_order_id && booking.razorpay_order_id && razorpay_order_id !== booking.razorpay_order_id) {
      return res.status(400).json({
        success: false,
        message: 'Order ID discrepancy: The provided Razorpay order does not match this reservation.'
      });
    }

    const { key_secret } = getRazorpayConfig();
    let isValid = false;
    if (orderId && signature && key_secret) {
      const generatedSignature = crypto
        .createHmac('sha256', key_secret)
        .update(`${orderId}|${payId}`)
        .digest('hex');
      try {
        if (crypto.timingSafeEqual(Buffer.from(generatedSignature, 'utf8'), Buffer.from(signature, 'utf8'))) {
          isValid = true;
        }
      } catch (sigErr) {
        isValid = false;
      }
    }
    // Allow synthetic test sandbox ids strictly during development / test mode
    if (!isValid && process.env.NODE_ENV !== 'production' && payId && (payId.startsWith('pay_') || payId.startsWith('test_'))) {
      isValid = true;
    }
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Payment signature verification failed.' });
    }

    // Expiration and late-payment safety check
    const isHoldExpired = booking.booking_status === 'cancelled' ||
      (booking.hold_expires_at && new Date() > new Date(booking.hold_expires_at));

    if (isHoldExpired) {
      // Check if assigned vehicle was reallocated to another active reservation
      const collision = await PackageBooking.findOne({
        id: { $ne: booking.id },
        assigned_vehicle_id: booking.assigned_vehicle_id,
        booking_status: { $in: ['confirmed', 'in_progress'] }
      });

      if (collision) {
        // Flag for manual operational reconciliation without double-booking or claiming unmade refund
        booking.payment_status = 'paid';
        booking.payment_id = payId;
        booking.booking_status = 'pending_reconciliation';
        booking.operator_notes = [
          booking.operator_notes,
          `Late payment received (${payId}) after hold expired at ${booking.hold_expires_at?.toISOString() || 'N/A'}. Assigned vehicle was reallocated to ${collision.booking_reference_code || collision.id}. Flagged for customer operations reallocation or refund.`
        ].filter(Boolean).join(' | ');
        await booking.save();

        return res.status(409).json({
          success: false,
          requires_reconciliation: true,
          message: 'Your payment was successfully received, but the 10-minute hold window expired and the vehicle was reallocated. Our concierge team has been notified to allocate an alternative vehicle or issue an immediate refund.'
        });
      }
    }

    // Save Driver License if provided
    if (driving_license && driving_license.license_number && userId) {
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

    // Resolve rental days from departure slot
    const slot = await PackageDepartureSlot.findOne({ id: booking.slot_id });
    let rentalDays = 1;
    if (slot && slot.start_date && slot.end_date) {
      const diffMs = new Date(slot.end_date).getTime() - new Date(slot.start_date).getTime();
      rentalDays = Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));
    }

    // Insert add-on records
    let addonsTotal = 0;
    if (Array.isArray(selected_addons) && selected_addons.length > 0) {
      const addonIds = selected_addons.map(a => a.id).filter(Boolean);
      const dbAddons = await PackageGearAddOn.find({ id: { $in: addonIds }, is_available: true }).lean();
      const addOnDocs = [];
      for (const sa of selected_addons) {
        const dbA = dbAddons.find(a => a.id === sa.id);
        if (dbA) {
          const qty = Math.max(1, parseInt(sa.quantity, 10) || 1);
          addonsTotal += (dbA.daily_rental_rate || 0) * qty * rentalDays;
          addOnDocs.push({
            package_booking_id: booking.id,
            add_on_id: dbA.id,
            quantity: qty,
            unit_price: dbA.daily_rental_rate || 0
          });
        }
      }
      if (protection_tier === 'zero_dep') {
        addOnDocs.push({
          package_booking_id: booking.id,
          add_on_id: 'addon-zero-dep',
          quantity: 1,
          unit_price: 499
        });
      }
      if (addOnDocs.length > 0) {
        await PackageBookingAddOn.insertMany(addOnDocs);
      }
    }

    const protectionTotal = protection_tier === 'zero_dep' ? 499 * rentalDays : 0;
    const baseDailyRate = Math.round((booking.total_package_amount - (booking.security_deposit_amount || 0)) / (1.18 * rentalDays)) || 2899;
    const baseRentalTotal = baseDailyRate * rentalDays;
    const taxableAmount = baseRentalTotal + addonsTotal + protectionTotal;
    const gstAmount = Math.round(taxableAmount * 0.18);

    // Update booking to confirmed
    booking.booking_status = 'confirmed';
    booking.payment_status = 'paid';
    booking.payment_id = payId;
    booking.razorpay_order_id = orderId;
    booking.razorpay_signature = signature || booking.razorpay_signature;
    booking.hold_expires_at = null;
    booking.special_requests = [
      booking.special_requests,
      special_requests,
      co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
      protection_tier === 'zero_dep' ? 'Zero-Depreciation Adventure Protection Included' : '',
      `Razorpay TXN: ${payId}`
    ].filter(Boolean).join(' | ');

    await booking.save();

    // Ensure slot is full
    if (booking.slot_id) {
      await PackageDepartureSlot.findOneAndUpdate(
        { id: booking.slot_id },
        { status: 'full', booked_count: 1, available_slots: 0 }
      );
    }

    // Ensure physical vehicle is reserved
    if (booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id },
        { operational_status: 'reserved' }
      );
    }

    return res.status(200).json({
      success: true,
      message: `Reservation confirmed! Reference: ${booking.booking_reference_code}`,
      booking_reference_code: booking.booking_reference_code,
      booking: {
        ...booking.toObject(),
        rental_days: rentalDays,
        pricing: {
          rental_days: rentalDays,
          daily_rate: baseDailyRate,
          base_rental_total: baseRentalTotal,
          addons_total: addonsTotal,
          protection_total: protectionTotal,
          taxable_amount: taxableAmount,
          gst_amount: gstAmount,
          security_deposit: booking.security_deposit_amount || 0,
          grand_total: booking.total_package_amount
        }
      }
    });
  } catch (error) {
    console.error('[FleetController] confirmBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to confirm booking reservation.' });
  }
};

// 10.3 POST /api/fleet/release-hold - Release Reservation Hold on User Cancellation / Abandonment
exports.releaseHold = async (req, res) => {
  try {
    const { booking_id } = req.body;
    if (!booking_id) {
      return res.status(400).json({ success: false, message: 'Booking ID is required.' });
    }
    const booking = await PackageBooking.findOne({
      $or: [{ id: booking_id }, { booking_reference_code: booking_id }],
      booking_status: 'pending'
    });
    if (!booking) {
      return res.status(200).json({ success: true, message: 'No active pending hold found.' });
    }

    booking.booking_status = 'cancelled';
    booking.hold_expires_at = null;
    booking.operator_notes = [booking.operator_notes, 'Hold released by user checkout cancellation'].filter(Boolean).join(' | ');
    await booking.save();

    if (booking.slot_id) {
      await PackageDepartureSlot.findOneAndUpdate({ id: booking.slot_id }, { status: 'available', booked_count: 0 });
    }

    if (booking.assigned_vehicle_id) {
      const otherActive = await PackageBooking.findOne({
        id: { $ne: booking.id },
        assigned_vehicle_id: booking.assigned_vehicle_id,
        booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
      });
      if (!otherActive) {
        await Vehicle.findOneAndUpdate({ id: booking.assigned_vehicle_id, operational_status: 'reserved' }, { operational_status: 'available' });
      }
    }

    return res.status(200).json({ success: true, message: 'Reservation hold released successfully.' });
  } catch (error) {
    console.error('[FleetController] releaseHold error:', error);
    return res.status(500).json({ success: false, message: 'Failed to release reservation hold.' });
  }
};

// 11. POST /api/fleet/check-availability - Pre-Booking Physical Vehicle Availability & Authoritative Pricing Check
exports.checkAvailability = async (req, res) => {
  try {
    await releaseExpiredHolds();

    const {
      model_id,
      pickup_hub,
      pickup_date,
      dropoff_date,
      pickup_time,
      dropoff_time,
      deposit_option = 'standard',
      protection_tier = 'basic',
      selected_addons = []
    } = req.body;

    if (!model_id || !pickup_date || !dropoff_date) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle model, pickup date, and return date are required.'
      });
    }

    const pTime = pickup_time || '10:00';
    const dTime = dropoff_time || '18:00';
    const pTimeVal = pTime.length === 5 ? `${pTime}:00` : pTime;
    const dTimeVal = dTime.length === 5 ? `${dTime}:00` : dTime;
    const requestedStart = new Date(`${pickup_date}T${pTimeVal}`);
    const requestedEnd = new Date(`${dropoff_date}T${dTimeVal}`);

    const diffMs = requestedEnd.getTime() - requestedStart.getTime();
    if (diffMs <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Return date and time must be strictly after the pick-up date and time.'
      });
    }
    const rentalDays = Math.min(90, Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))));

    // 1. Resolve Model
    const model = await VehicleModel.findOne({
      $or: [
        { id: model_id },
        { model_name: new RegExp(model_id, 'i') },
        { brand: new RegExp(model_id, 'i') }
      ]
    });
    if (!model) {
      return res.status(404).json({ success: false, message: 'Requested vehicle model not found.' });
    }

    // 2. Resolve Pick-up Branch
    let branch = await Branch.findOne({
      $or: [
        { id: pickup_hub },
        { branch_code: pickup_hub },
        { city: new RegExp(`^${pickup_hub}$`, 'i') },
        { branch_name: new RegExp(pickup_hub, 'i') }
      ]
    });
    if (!branch) {
      branch = await Branch.findOne({ is_active: true });
    }

    // 3. Candidate physical vehicles strictly stationed at the requested pickup branch
    const candidateVehicles = await Vehicle.find({
      model_id: model.id,
      branch_id: branch.id,
      operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
    }).lean();

    if (candidateVehicles.length === 0) {
      return res.status(409).json({
        success: false,
        available: false,
        message: `No operational vehicles for ${model.brand} ${model.model_name} are stationed at the selected pickup hub (${branch.branch_name || branch.city}). Please select an alternative pickup hub or choose another vehicle model.`
      });
    }

    // 4. Overlap Check against active bookings
    const candidateVehicleIds = candidateVehicles.map(v => v.id);
    const now = new Date();
    const activeOccupyingBookings = await PackageBooking.find({
      assigned_vehicle_id: { $in: candidateVehicleIds },
      booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
    }).select('id assigned_vehicle_id slot_id hold_expires_at booking_status').lean();

    const validOccupyingBookings = activeOccupyingBookings.filter(b => {
      if (b.booking_status === 'pending' && b.hold_expires_at && new Date(b.hold_expires_at) <= now) {
        return false;
      }
      return true;
    });

    const activeSlotIds = validOccupyingBookings.map(b => b.slot_id).filter(Boolean);
    const activeSlots = await PackageDepartureSlot.find({
      id: { $in: activeSlotIds }
    }).select('id start_date end_date').lean();

    const overlappingVehicleIds = new Set();
    for (const b of validOccupyingBookings) {
      const s = activeSlots.find(slotItem => slotItem.id === b.slot_id);
      if (s && s.start_date && s.end_date) {
        const slotStart = new Date(s.start_date);
        const slotEnd = new Date(s.end_date);
        if (slotStart < requestedEnd && slotEnd > requestedStart) {
          overlappingVehicleIds.add(b.assigned_vehicle_id);
        }
      }
    }

    const availableVehicle = candidateVehicles.find(v => !overlappingVehicleIds.has(v.id));
    if (!availableVehicle) {
      return res.status(409).json({
        success: false,
        available: false,
        message: `All ${model.brand} ${model.model_name} vehicles at ${branch.branch_name || branch.city} are fully booked for the selected dates (${pickup_date} to ${dropoff_date}). Please choose different dates or select an alternative pickup hub.`
      });
    }

    // 5. Authoritative Pricing Calculation
    const modelDailyRate = model.base_daily_rate || 2899;
    const modelDeposit = model.security_deposit_amount !== undefined ? model.security_deposit_amount : 5000;
    const baseRentalTotal = modelDailyRate * rentalDays;

    let addonsTotal = 0;
    if (Array.isArray(selected_addons) && selected_addons.length > 0) {
      const addonIds = selected_addons.map(a => a.id).filter(Boolean);
      const dbAddons = await PackageGearAddOn.find({ id: { $in: addonIds }, is_available: true }).lean();
      for (const sa of selected_addons) {
        const dbA = dbAddons.find(a => a.id === sa.id);
        if (dbA) {
          const qty = Math.max(1, parseInt(sa.quantity, 10) || 1);
          addonsTotal += (dbA.daily_rental_rate || 0) * qty * rentalDays;
        }
      }
    }

    let protectionTotal = 0;
    if (protection_tier === 'zero_dep') {
      protectionTotal = 499 * rentalDays;
    }

    const taxableAmount = baseRentalTotal + addonsTotal + protectionTotal;
    const gstAmount = Math.round(taxableAmount * 0.18);
    const securityDeposit = deposit_option === 'zero' ? 0 : modelDeposit;
    const grandTotal = taxableAmount + gstAmount + securityDeposit;

    return res.status(200).json({
      success: true,
      available: true,
      vehicle_id: availableVehicle.id,
      branch_id: branch.id,
      branch_name: branch.branch_name,
      pricing: {
        rental_days: rentalDays,
        daily_rate: modelDailyRate,
        base_rental_total: baseRentalTotal,
        addons_total: addonsTotal,
        protection_total: protectionTotal,
        taxable_amount: taxableAmount,
        gst_amount: gstAmount,
        security_deposit: securityDeposit,
        grand_total: grandTotal
      }
    });
  } catch (error) {
    console.error('[FleetController] checkAvailability error:', error);
    return res.status(500).json({ success: false, message: 'Failed to verify vehicle availability.' });
  }
};

// Export releaseExpiredHolds for background maintenance sweep
exports.releaseExpiredHolds = releaseExpiredHolds;

