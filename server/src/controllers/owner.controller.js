const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  User,
  UserEmergencyContact,
  UserDocument,
  DrivingLicense,
  UserSession,
  UserVerificationToken,
  Vehicle,
  VehicleModel,
  VehicleCategory,
  VehicleImage,
  Branch,
  Package,
  PackageItinerary,
  PackageDepartureSlot,
  PackageEligibleVehicle,
  PackageMedia,
  PackageOriginBranch,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  SupportTicket,
  RoadsideEmergencyDispatch
} = require('../models');

// 1. GET /api/owner/analytics - Aggregated Real-time Business Intelligence
exports.getAnalytics = async (req, res) => {
  try {
    const [
      totalVehicles,
      availableVehicles,
      rentedVehicles,
      maintenanceVehicles,
      totalUsers,
      verifiedKycUsers,
      pendingKycUsers,
      totalBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      openTickets,
      activeDispatches,
      paidBookings,
      recentBookings
    ] = await Promise.all([
      Vehicle.countDocuments(),
      Vehicle.countDocuments({ operational_status: 'available' }),
      Vehicle.countDocuments({ operational_status: 'rented' }),
      Vehicle.countDocuments({ operational_status: 'maintenance' }),
      User.countDocuments(),
      User.countDocuments({ kyc_status: 'verified' }),
      User.countDocuments({ kyc_status: 'pending' }),
      PackageBooking.countDocuments(),
      PackageBooking.countDocuments({ booking_status: 'confirmed' }),
      PackageBooking.countDocuments({ booking_status: 'completed' }),
      PackageBooking.countDocuments({ booking_status: 'cancelled' }),
      SupportTicket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      RoadsideEmergencyDispatch.countDocuments({ dispatch_status: { $ne: 'resolved' } }),
      PackageBooking.find({ payment_status: 'paid' }).select('total_package_amount').lean(),
      PackageBooking.find().sort({ created_at: -1 }).limit(8).lean()
    ]);

    const totalRevenue = paidBookings.reduce((sum, b) => sum + (b.total_package_amount || 0), 0);

    // Enrich recent bookings
    const userIds = recentBookings.map(b => b.user_id).filter(Boolean);
    const pkgIds = recentBookings.map(b => b.package_id).filter(Boolean);
    const [users, packages] = await Promise.all([
      User.find({ id: { $in: userIds } }).lean(),
      Package.find({ id: { $in: pkgIds } }).lean()
    ]);

    const enrichedRecent = recentBookings.map(b => ({
      ...b,
      user: users.find(u => u.id === b.user_id) || { first_name: 'Customer', last_name: '', email: 'user@drivemate.in' },
      package: packages.find(p => p.id === b.package_id) || { title: 'Expedition Road Trip' }
    }));

    return res.status(200).json({
      success: true,
      analytics: {
        financials: {
          total_revenue: totalRevenue,
          average_trip_value: totalBookings > 0 ? Math.round(totalRevenue / totalBookings) : 0
        },
        fleet: {
          total: totalVehicles,
          available: availableVehicles,
          rented: rentedVehicles,
          maintenance: maintenanceVehicles,
          operational_rate: totalVehicles > 0 ? Math.round(((availableVehicles + rentedVehicles) / totalVehicles) * 100) : 100
        },
        bookings: {
          total: totalBookings,
          confirmed: confirmedBookings,
          completed: completedBookings,
          cancelled: cancelledBookings
        },
        customers: {
          total: totalUsers,
          verified_kyc: verifiedKycUsers,
          pending_kyc: pendingKycUsers,
          kyc_rate: totalUsers > 0 ? Math.round((verifiedKycUsers / totalUsers) * 100) : 100
        },
        support: {
          open_tickets: openTickets,
          active_sos_dispatches: activeDispatches
        },
        recent_bookings: enrichedRecent
      }
    });
  } catch (error) {
    console.error('[OwnerController] getAnalytics error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve owner analytics.' });
  }
};

// 2. GET /api/owner/fleet - Complete Fleet Inventory
exports.getFleet = async (req, res) => {
  try {
    const vehicles = await Vehicle.find().sort({ created_at: -1 }).lean();
    const modelIds = vehicles.map(v => v.model_id).filter(Boolean);
    const branchIds = vehicles.map(v => v.branch_id).filter(Boolean);

    const [models, branches, allImages] = await Promise.all([
      VehicleModel.find({ id: { $in: modelIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      VehicleImage.find({ vehicle_model_id: { $in: modelIds } }).sort({ display_order: 1 }).lean()
    ]);

    const categoryIds = models.map(m => m.category_id).filter(Boolean);
    const categories = await VehicleCategory.find({ id: { $in: categoryIds } }).lean();

    const enrichedFleet = vehicles.map(v => {
      const model = models.find(m => m.id === v.model_id);
      const branch = branches.find(b => b.id === v.branch_id);
      const category = model ? categories.find(c => c.id === model.category_id) : null;
      const modelImages = allImages.filter(img => img.vehicle_model_id === v.model_id);
      const photoUrls = modelImages.map(img => img.image_url);
      if (model?.thumbnail_url && !photoUrls.includes(model.thumbnail_url)) {
        photoUrls.unshift(model.thumbnail_url);
      }

      return {
        ...v,
        images: photoUrls,
        model_images: modelImages,
        registration_number: v.license_plate_number || 'MH-REG-PENDING',
        vin: v.vin_number || 'N/A',
        current_status: v.operational_status || 'available',
        current_odometer_km: v.current_odometer_reading || 0,
        model: model ? {
          ...model,
          brand_name: model.brand || 'DriveMate',
          brand: model.brand || 'DriveMate',
          model_name: model.model_name || 'Fleet Vehicle',
          model_year: model.model_year || 2025,
          category_id: model.category_id,
          daily_rate: model.base_daily_rate || 2500,
          base_daily_rate: model.base_daily_rate || 2500,
          security_deposit_amount: model.security_deposit_amount !== undefined ? model.security_deposit_amount : 5000,
          transmission: model.transmission_type || 'automatic',
          transmission_type: model.transmission_type || 'automatic',
          fuel_type: model.fuel_type || 'diesel',
          drivetrain: model.drivetrain || '4WD / 4x4',
          seating_capacity: model.seating_capacity || 5,
          daily_km_limit: model.daily_km_limit !== undefined ? model.daily_km_limit : 300,
          excess_km_charge: model.excess_km_charge !== undefined ? model.excess_km_charge : 12,
          late_return_fee_hourly: model.late_return_fee_hourly !== undefined ? model.late_return_fee_hourly : 250,
          fuel_policy: model.fuel_policy || 'same_to_same',
          speed_governor_limit_kmh: model.speed_governor_limit_kmh !== undefined ? model.speed_governor_limit_kmh : 80,
          image_url: model.thumbnail_url || model.hero_image_url || photoUrls[0] || '/images/fortuner_suv_india.jpg',
          images: photoUrls
        } : {
          brand: 'DriveMate',
          brand_name: 'DriveMate',
          model_name: 'Fleet Vehicle',
          model_year: 2025,
          daily_rate: 2500,
          base_daily_rate: 2500,
          security_deposit_amount: 5000,
          transmission: 'automatic',
          transmission_type: 'automatic',
          fuel_type: 'diesel',
          drivetrain: '4WD / 4x4',
          seating_capacity: 5,
          image_url: photoUrls[0] || '/images/fortuner_suv_india.jpg',
          images: photoUrls
        },
        category: category ? {
          id: category.id,
          name: category.name,
          slug: category.slug
        } : (model?.category_id ? { id: model.category_id, name: 'Fleet Category' } : { id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders' }),
        branch: branch || { id: v.branch_id, branch_name: 'Main Hub', city: 'India' }
      };
    });

    return res.status(200).json({ success: true, count: enrichedFleet.length, fleet: enrichedFleet });
  } catch (error) {
    console.error('[OwnerController] getFleet error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve fleet list.' });
  }
};

// 2a. GET /api/owner/fleet/:id - Single Vehicle Comprehensive Detail
exports.getVehicleById = async (req, res) => {
  try {
    const { id } = req.params;
    const vehicle = await Vehicle.findOne({ id }).lean() || await Vehicle.findById(id).lean().catch(() => null);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    const [model, branch, modelImages, recentBookings] = await Promise.all([
      VehicleModel.findOne({ id: vehicle.model_id }).lean(),
      Branch.findOne({ id: vehicle.branch_id }).lean(),
      VehicleImage.find({ vehicle_model_id: vehicle.model_id }).sort({ display_order: 1 }).lean(),
      PackageBooking.find({ assigned_vehicle_id: vehicle.id }).sort({ created_at: -1 }).limit(10).lean()
    ]);

    const category = model ? await VehicleCategory.findOne({ id: model.category_id }).lean() : null;
    const photoUrls = modelImages.map(img => img.image_url);
    if (model?.thumbnail_url && !photoUrls.includes(model.thumbnail_url)) {
      photoUrls.unshift(model.thumbnail_url);
    }

    const userIds = recentBookings.map(b => b.user_id).filter(Boolean);
    const users = await User.find({ id: { $in: userIds } }).select('id first_name last_name email phone_number').lean();
    const enrichedBookings = recentBookings.map(b => ({
      ...b,
      user: users.find(u => u.id === b.user_id) || null
    }));

    const enriched = {
      ...vehicle,
      images: photoUrls,
      model_images: modelImages,
      registration_number: vehicle.license_plate_number || 'MH-REG-PENDING',
      vin: vehicle.vin_number || 'N/A',
      current_status: vehicle.operational_status || 'available',
      current_odometer_km: vehicle.current_odometer_reading || 0,
      model: model ? {
        ...model,
        brand_name: model.brand || 'DriveMate',
        daily_rate: model.base_daily_rate || 2500,
        image_url: model.thumbnail_url || model.hero_image_url || photoUrls[0] || '/images/fortuner_suv_india.jpg'
      } : null,
      category: category || { id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders' },
      branch: branch || { id: vehicle.branch_id, branch_name: 'Main Hub', city: 'India' },
      recent_bookings: enrichedBookings
    };

    return res.status(200).json({ success: true, vehicle: enriched });
  } catch (error) {
    console.error('[OwnerController] getVehicleById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve vehicle details.' });
  }
};

const DEFAULT_CATEGORIES = [
  { id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders', slug: 'suv-4x4' },
  { id: 'cat-adv-bikes', name: 'Adventure & Touring Bikes', slug: 'adventure-bikes' },
  { id: 'cat-mpv', name: 'Family Cruisers & 7-Seaters', slug: 'family-mpv' },
  { id: 'cat-sedans', name: 'Premium Highway Sedans', slug: 'premium-sedans' }
];

const DEFAULT_MODELS = [
  { id: 'model-thar-4x4', brand: 'Mahindra', model_name: 'Thar 4x4 Hard-Top', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 4, base_daily_rate: 3800, security_deposit_amount: 5000, hero_image_url: '/images/thar_4x4_india.jpg' },
  { id: 'model-fortuner-4x4', brand: 'Toyota', model_name: 'Fortuner 4x4 AT', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 7, base_daily_rate: 6500, security_deposit_amount: 10000, hero_image_url: '/images/fortuner_suv_india.jpg' },
  { id: 'model-himalayan-450', brand: 'Royal Enfield', model_name: 'Himalayan 450 Expedition', model_year: 2024, category_id: 'cat-adv-bikes', transmission_type: 'manual', fuel_type: 'petrol', seating_capacity: 2, base_daily_rate: 2200, security_deposit_amount: 3000, hero_image_url: '/images/himalayan_bike_india.jpg' },
  { id: 'model-scorpio-n', brand: 'Mahindra', model_name: 'Scorpio-N 4x4 Z8L', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 7, base_daily_rate: 4500, security_deposit_amount: 7000, hero_image_url: '/images/fleet_suv_overland.jpg' }
];

const DEFAULT_BRANCHES = [
  { id: 'hub-pune-baner', branch_name: 'Pune - Baner Main Yard', city: 'Pune', state: 'Maharashtra', address: 'Baner Highstreet, Pune 411045' },
  { id: 'hub-mumbai-t2', branch_name: 'Mumbai - Airport Terminal 2 Hub', city: 'Mumbai', state: 'Maharashtra', address: 'CSMIA Terminal 2 Parking, Mumbai 400099' },
  { id: 'hub-delhi-aero', branch_name: 'Delhi NCR - Aerocity Transit Hub', city: 'New Delhi', state: 'Delhi', address: 'Asset 8, Aerocity, New Delhi 110037' },
  { id: 'hub-goa-panjim', branch_name: 'Goa - Panjim Waterfront Hub', city: 'Panjim', state: 'Goa', address: 'DB Marg, Panjim, Goa 403001' },
  { id: 'hub-blr-indira', branch_name: 'Bengaluru - 100ft Road Hub', city: 'Bengaluru', state: 'Karnataka', address: 'Indiranagar 100ft Rd, Bengaluru 560038' },
  { id: 'hub-manali-base', branch_name: 'Manali - Expedition Base Yard', city: 'Manali', state: 'Himachal Pradesh', address: 'Mall Road, Manali, HP 175131' }
];

// 2a. GET /api/owner/fleet/meta - Metadata for creating/editing vehicles (models, branches, categories)
exports.getFleetMeta = async (req, res) => {
  try {
    let [models, branches, categories] = await Promise.all([
      VehicleModel.find().sort({ brand: 1, model_name: 1 }).lean(),
      Branch.find().sort({ city: 1, branch_name: 1 }).lean(),
      VehicleCategory.find().sort({ name: 1 }).lean()
    ]);

    // Auto-seed if database doesn't have default models or branches yet
    if (!categories.length) {
      await VehicleCategory.insertMany(DEFAULT_CATEGORIES).catch(() => {});
      categories = await VehicleCategory.find().sort({ name: 1 }).lean();
      if (!categories.length) categories = DEFAULT_CATEGORIES;
    }

    if (!models.length) {
      await VehicleModel.insertMany(DEFAULT_MODELS).catch(() => {});
      models = await VehicleModel.find().sort({ brand: 1, model_name: 1 }).lean();
      if (!models.length) models = DEFAULT_MODELS;
    }

    if (!branches.length) {
      await Branch.insertMany(DEFAULT_BRANCHES).catch(() => {});
      branches = await Branch.find().sort({ city: 1, branch_name: 1 }).lean();
      if (!branches.length) branches = DEFAULT_BRANCHES;
    }

    return res.status(200).json({
      success: true,
      models: models.map(m => ({
        id: m.id,
        brand: m.brand,
        model_name: m.model_name,
        name: `${m.brand} ${m.model_name}`,
        category_id: m.category_id,
        model_year: m.model_year,
        transmission_type: m.transmission_type,
        fuel_type: m.fuel_type,
        seating_capacity: m.seating_capacity,
        base_daily_rate: m.base_daily_rate,
        security_deposit_amount: m.security_deposit_amount,
        image_url: m.hero_image_url || m.image_url || '/images/fortuner_suv_india.jpg'
      })),
      branches: branches.map(b => ({
        id: b.id,
        branch_name: b.branch_name,
        city: b.city,
        state: b.state,
        address: b.address
      })),
      categories: categories.map(c => ({
        id: c.id,
        name: c.name,
        slug: c.slug
      }))
    });
  } catch (error) {
    console.error('[OwnerController] getFleetMeta error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve fleet metadata.' });
  }
};

// 2b. POST /api/owner/fleet - Create New Physical Vehicle in Fleet (Supports custom brand/model creation)
exports.createVehicle = async (req, res) => {
  try {
    let {
      model_id,
      brand,
      model_name,
      model_year,
      category_id,
      transmission_type,
      fuel_type,
      drivetrain,
      seating_capacity,
      base_daily_rate,
      security_deposit_amount,
      image_url,
      thumbnail_url,
      images,
      branch_id,
      license_plate_number,
      vin_number,
      color,
      current_odometer_reading,
      current_odometer_km,
      fuel_level_percentage,
      operational_status,
      current_status,
      current_yard_location,
      // 1. Regulatory & Compliance
      insurance_policy_number,
      insurance_expiry_date,
      insurance_doc_url,
      permit_type,
      permit_number,
      permit_expiry_date,
      permit_doc_url,
      fitness_cert_expiry_date,
      fitness_doc_url,
      pollution_cert_expiry_date,
      puc_doc_url,
      rc_doc_url,
      // 2. Telematics & Hardware
      gps_device_imei,
      gps_vendor,
      fastag_tag_id,
      fastag_bank,
      speed_governor_limit_kmh,
      // 3. Rental Pricing & Usage Constraints
      daily_km_limit,
      excess_km_charge,
      late_return_fee_hourly,
      fuel_policy,
      // 4. Maintenance & Condition Logs
      next_service_odometer_km,
      next_service_due_date,
      existing_damage_log
    } = req.body;

    const photoList = Array.isArray(images) && images.length > 0 ? images.filter(Boolean) : (image_url ? [image_url] : []);
    const mainImageUrl = photoList[0] || image_url || thumbnail_url || '/images/fortuner_suv_india.jpg';

    if (!license_plate_number) {
      return res.status(400).json({ success: false, message: 'Registration license plate number is required.' });
    }
    if (!vin_number) {
      return res.status(400).json({ success: false, message: 'VIN / Chassis number is required.' });
    }

    const cleanPlate = license_plate_number.replace(/[\s-]/g, '').toUpperCase();
    const cleanVin = vin_number.trim().toUpperCase();

    // Check duplicate plate or VIN
    const existingVehicle = await Vehicle.findOne({
      $or: [
        { license_plate_number: cleanPlate },
        { vin_number: cleanVin }
      ]
    });

    if (existingVehicle) {
      const isPlate = existingVehicle.license_plate_number === cleanPlate;
      return res.status(409).json({
        success: false,
        message: isPlate
          ? `A vehicle with registration plate ${cleanPlate} already exists in the fleet.`
          : `A vehicle with VIN ${cleanVin} already exists in the fleet.`
      });
    }

    // If owner entered a brand & model_name directly (new vehicle model)
    if ((!model_id || model_id === 'new') && brand && model_name) {
      let catId = category_id;
      if (!catId) {
        let defaultCat = await VehicleCategory.findOne({ slug: 'suv-4x4' }) || await VehicleCategory.findOne();
        if (!defaultCat) {
          defaultCat = await VehicleCategory.create({
            id: 'cat-suv-4x4',
            name: '4x4 SUVs & Off-Roaders',
            slug: 'suv-4x4'
          });
        }
        catId = defaultCat.id;
      }

      let existingModel = await VehicleModel.findOne({
        brand: { $regex: new RegExp(`^${brand.trim()}$`, 'i') },
        model_name: { $regex: new RegExp(`^${model_name.trim()}$`, 'i') }
      });

      if (!existingModel) {
        const newModelId = crypto.randomUUID();
        existingModel = await VehicleModel.create({
          id: newModelId,
          brand: brand.trim(),
          model_name: model_name.trim(),
          model_year: Number(model_year) || 2025,
          category_id: catId,
          transmission_type: transmission_type || 'automatic',
          fuel_type: fuel_type || 'diesel',
          drivetrain: drivetrain || '4WD',
          seating_capacity: Number(seating_capacity) || 5,
          base_daily_rate: Number(base_daily_rate) || 3500,
          security_deposit_amount: Number(security_deposit_amount) || 5000,
          daily_km_limit: daily_km_limit !== undefined ? Number(daily_km_limit) : 300,
          excess_km_charge: excess_km_charge !== undefined ? Number(excess_km_charge) : 12,
          late_return_fee_hourly: late_return_fee_hourly !== undefined ? Number(late_return_fee_hourly) : 250,
          fuel_policy: fuel_policy || 'same_to_same',
          speed_governor_limit_kmh: speed_governor_limit_kmh !== undefined ? Number(speed_governor_limit_kmh) : 80,
          thumbnail_url: mainImageUrl
        });

        // Insert all photos into VehicleImage collection
        if (photoList.length > 0) {
          for (let idx = 0; idx < photoList.length; idx++) {
            await VehicleImage.create({
              id: crypto.randomUUID(),
              vehicle_model_id: newModelId,
              image_url: photoList[idx],
              is_primary: idx === 0,
              display_order: idx + 1
            }).catch(() => {});
          }
        }
      }

      model_id = existingModel.id;
    }

    if (!model_id) {
      return res.status(400).json({
        success: false,
        message: 'Please provide either an existing vehicle model or enter the Vehicle Brand and Model Name.'
      });
    }

    const odo = current_odometer_reading !== undefined ? current_odometer_reading : (current_odometer_km || 0);
    const opStatus = operational_status || current_status || 'available';

    // If branch_id is empty, fallback to first active branch
    let finalBranchId = branch_id;
    if (!finalBranchId) {
      const firstBranch = await Branch.findOne();
      if (firstBranch) finalBranchId = firstBranch.id;
    }

    const vehicleId = crypto.randomUUID();
    const newVehicle = await Vehicle.create({
      id: vehicleId,
      model_id,
      branch_id: finalBranchId || null,
      license_plate_number: cleanPlate,
      vin_number: cleanVin,
      color: color || 'Rocky Black',
      current_odometer_reading: Number(odo) || 0,
      fuel_level_percentage: fuel_level_percentage !== undefined ? Number(fuel_level_percentage) : 100,
      operational_status: opStatus,
      current_yard_location: current_yard_location || 'Main Hub',
      // 1. Regulatory & Compliance
      insurance_policy_number: insurance_policy_number || '',
      insurance_expiry_date: insurance_expiry_date ? new Date(insurance_expiry_date) : null,
      insurance_doc_url: insurance_doc_url || '',
      permit_type: permit_type || 'AITP (All-India Tourist Permit)',
      permit_number: permit_number || '',
      permit_expiry_date: permit_expiry_date ? new Date(permit_expiry_date) : null,
      permit_doc_url: permit_doc_url || '',
      fitness_cert_expiry_date: fitness_cert_expiry_date ? new Date(fitness_cert_expiry_date) : null,
      fitness_doc_url: fitness_doc_url || '',
      pollution_cert_expiry_date: pollution_cert_expiry_date ? new Date(pollution_cert_expiry_date) : null,
      puc_doc_url: puc_doc_url || '',
      rc_doc_url: rc_doc_url || '',
      // 2. Telematics & Hardware
      gps_device_imei: gps_device_imei || '',
      gps_vendor: gps_vendor || 'Airtel IoT',
      fastag_tag_id: fastag_tag_id || '',
      fastag_bank: fastag_bank || 'ICICI Bank FASTag',
      speed_governor_limit_kmh: speed_governor_limit_kmh !== undefined ? Number(speed_governor_limit_kmh) : 80,
      // 3. Rental Pricing & Usage Constraints
      daily_km_limit: daily_km_limit !== undefined ? Number(daily_km_limit) : 300,
      excess_km_charge: excess_km_charge !== undefined ? Number(excess_km_charge) : 12,
      late_return_fee_hourly: late_return_fee_hourly !== undefined ? Number(late_return_fee_hourly) : 250,
      fuel_policy: fuel_policy || 'same_to_same',
      // 4. Maintenance & Condition Logs
      next_service_odometer_km: next_service_odometer_km ? Number(next_service_odometer_km) : null,
      next_service_due_date: next_service_due_date ? new Date(next_service_due_date) : null,
      existing_damage_log: existing_damage_log || ''
    });

    // Enrich response
    const [model, branch] = await Promise.all([
      VehicleModel.findOne({ id: model_id }).lean(),
      finalBranchId ? Branch.findOne({ id: finalBranchId }).lean() : null
    ]);
    const category = model ? await VehicleCategory.findOne({ id: model.category_id }).lean() : null;

    const enrichedVehicle = {
      ...newVehicle.toObject(),
      images: photoList,
      registration_number: newVehicle.license_plate_number,
      vin: newVehicle.vin_number,
      current_status: newVehicle.operational_status,
      current_odometer_km: newVehicle.current_odometer_reading,
      model: {
        id: model?.id,
        brand_name: model?.brand || 'DriveMate',
        model_name: model?.model_name || 'Fleet Vehicle',
        daily_rate: model?.base_daily_rate || 2500,
        transmission: model?.transmission_type || 'manual',
        fuel_type: model?.fuel_type || 'petrol',
        image_url: model?.thumbnail_url || model?.hero_image_url || mainImageUrl,
        images: photoList
      },
      category: category || { name: 'Self-Drive Fleet' },
      branch: branch || { branch_name: 'Main Hub', city: 'India' }
    };

    return res.status(201).json({
      success: true,
      message: `Vehicle ${model?.brand || ''} ${model?.model_name || ''} (${cleanPlate}) registered and added to fleet!`,
      vehicle: enrichedVehicle
    });
  } catch (error) {
    console.error('[OwnerController] createVehicle error:', error);
    return res.status(500).json({ success: false, message: 'Server error creating vehicle in fleet.' });
  }
};

// 2c. PUT /api/owner/fleet/:id - Full Vehicle Update
exports.updateVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      model_id,
      brand,
      model_name,
      model_year,
      category_id,
      base_daily_rate,
      security_deposit_amount,
      transmission_type,
      fuel_type,
      drivetrain,
      seating_capacity,
      image_url,
      images,
      branch_id,
      license_plate_number,
      vin_number,
      color,
      current_odometer_reading,
      current_odometer_km,
      fuel_level_percentage,
      operational_status,
      current_status,
      current_yard_location,
      // 1. Regulatory & Compliance
      insurance_policy_number,
      insurance_expiry_date,
      insurance_doc_url,
      permit_type,
      permit_number,
      permit_expiry_date,
      permit_doc_url,
      fitness_cert_expiry_date,
      fitness_doc_url,
      pollution_cert_expiry_date,
      puc_doc_url,
      rc_doc_url,
      // 2. Telematics & Hardware
      gps_device_imei,
      gps_vendor,
      fastag_tag_id,
      fastag_bank,
      speed_governor_limit_kmh,
      // 3. Rental Pricing & Usage Constraints
      daily_km_limit,
      excess_km_charge,
      late_return_fee_hourly,
      fuel_policy,
      // 4. Maintenance & Condition Logs
      next_service_odometer_km,
      next_service_due_date,
      existing_damage_log
    } = req.body;

    const updateObj = {};
    if (model_id) updateObj.model_id = model_id;
    if (branch_id !== undefined) updateObj.branch_id = branch_id;
    if (license_plate_number) {
      updateObj.license_plate_number = license_plate_number.replace(/[\s-]/g, '').toUpperCase();
    }
    if (vin_number) updateObj.vin_number = vin_number.trim().toUpperCase();
    if (color) updateObj.color = color;

    const odo = current_odometer_reading !== undefined ? current_odometer_reading : current_odometer_km;
    if (odo !== undefined) updateObj.current_odometer_reading = Number(odo);

    if (fuel_level_percentage !== undefined) updateObj.fuel_level_percentage = Number(fuel_level_percentage);

    const status = operational_status || current_status;
    if (status) updateObj.operational_status = status;

    if (current_yard_location) updateObj.current_yard_location = current_yard_location;

    // 1. Regulatory & Compliance
    if (insurance_policy_number !== undefined) updateObj.insurance_policy_number = insurance_policy_number;
    if (insurance_expiry_date !== undefined) updateObj.insurance_expiry_date = insurance_expiry_date ? new Date(insurance_expiry_date) : null;
    if (insurance_doc_url !== undefined) updateObj.insurance_doc_url = insurance_doc_url;
    if (permit_type !== undefined) updateObj.permit_type = permit_type;
    const permitNum = permit_number !== undefined ? permit_number : (req.body.permit_no || req.body.permitNumber);
    if (permitNum !== undefined) updateObj.permit_number = permitNum;
    if (permit_expiry_date !== undefined) updateObj.permit_expiry_date = permit_expiry_date ? new Date(permit_expiry_date) : null;
    if (permit_doc_url !== undefined) updateObj.permit_doc_url = permit_doc_url;
    if (fitness_cert_expiry_date !== undefined) updateObj.fitness_cert_expiry_date = fitness_cert_expiry_date ? new Date(fitness_cert_expiry_date) : null;
    if (fitness_doc_url !== undefined) updateObj.fitness_doc_url = fitness_doc_url;
    if (pollution_cert_expiry_date !== undefined) updateObj.pollution_cert_expiry_date = pollution_cert_expiry_date ? new Date(pollution_cert_expiry_date) : null;
    if (puc_doc_url !== undefined) updateObj.puc_doc_url = puc_doc_url;
    if (rc_doc_url !== undefined) updateObj.rc_doc_url = rc_doc_url;

    // 2. Telematics & Hardware
    if (gps_device_imei !== undefined) updateObj.gps_device_imei = gps_device_imei;
    if (gps_vendor !== undefined) updateObj.gps_vendor = gps_vendor;
    if (fastag_tag_id !== undefined) updateObj.fastag_tag_id = fastag_tag_id;
    if (fastag_bank !== undefined) updateObj.fastag_bank = fastag_bank;
    if (speed_governor_limit_kmh !== undefined) updateObj.speed_governor_limit_kmh = Number(speed_governor_limit_kmh);

    // 3. Rental Pricing & Usage Constraints
    if (daily_km_limit !== undefined) updateObj.daily_km_limit = Number(daily_km_limit);
    if (excess_km_charge !== undefined) updateObj.excess_km_charge = Number(excess_km_charge);
    if (late_return_fee_hourly !== undefined) updateObj.late_return_fee_hourly = Number(late_return_fee_hourly);
    if (fuel_policy !== undefined) updateObj.fuel_policy = fuel_policy;

    // 4. Maintenance & Condition Logs
    if (next_service_odometer_km !== undefined) updateObj.next_service_odometer_km = next_service_odometer_km ? Number(next_service_odometer_km) : null;
    if (next_service_due_date !== undefined) updateObj.next_service_due_date = next_service_due_date ? new Date(next_service_due_date) : null;
    const dmgLog = existing_damage_log !== undefined ? existing_damage_log : (req.body.damage_log !== undefined ? req.body.damage_log : (req.body.remarks !== undefined ? req.body.remarks : req.body.inspection_remarks));
    if (dmgLog !== undefined) updateObj.existing_damage_log = dmgLog;

    const vehicle = await Vehicle.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found in fleet.' });
    }

    const photoList = Array.isArray(images) && images.length > 0 ? images.filter(Boolean) : (image_url ? [image_url] : []);
    const mainImageUrl = photoList[0] || image_url;

    // If model properties were updated, update VehicleModel
    if (brand || model_name || category_id || model_year || drivetrain || seating_capacity || base_daily_rate || security_deposit_amount || transmission_type || fuel_type || mainImageUrl || daily_km_limit || excess_km_charge || late_return_fee_hourly || fuel_policy || speed_governor_limit_kmh) {
      const modelUpdate = {};
      if (brand) modelUpdate.brand = brand.trim();
      if (model_name) modelUpdate.model_name = model_name.trim();
      if (category_id) modelUpdate.category_id = category_id;
      if (model_year) modelUpdate.model_year = Number(model_year);
      if (drivetrain) modelUpdate.drivetrain = drivetrain;
      if (seating_capacity) modelUpdate.seating_capacity = Number(seating_capacity);
      if (base_daily_rate) modelUpdate.base_daily_rate = Number(base_daily_rate);
      if (security_deposit_amount !== undefined) modelUpdate.security_deposit_amount = Number(security_deposit_amount);
      if (transmission_type) modelUpdate.transmission_type = transmission_type;
      if (fuel_type) modelUpdate.fuel_type = fuel_type;
      if (daily_km_limit !== undefined) modelUpdate.daily_km_limit = Number(daily_km_limit);
      if (excess_km_charge !== undefined) modelUpdate.excess_km_charge = Number(excess_km_charge);
      if (late_return_fee_hourly !== undefined) modelUpdate.late_return_fee_hourly = Number(late_return_fee_hourly);
      if (fuel_policy) modelUpdate.fuel_policy = fuel_policy;
      if (speed_governor_limit_kmh !== undefined) modelUpdate.speed_governor_limit_kmh = Number(speed_governor_limit_kmh);
      await VehicleModel.findOneAndUpdate({ id: vehicle.model_id }, { $set: modelUpdate });

      if (photoList.length > 0) {
        await VehicleImage.deleteMany({ vehicle_model_id: vehicle.model_id }).catch(() => {});
        for (let idx = 0; idx < photoList.length; idx++) {
          await VehicleImage.create({
            id: crypto.randomUUID(),
            vehicle_model_id: vehicle.model_id,
            image_url: photoList[idx],
            is_primary: idx === 0,
            display_order: idx + 1
          }).catch(() => {});
        }
      }
    }

    const [model, branch] = await Promise.all([
      VehicleModel.findOne({ id: vehicle.model_id }).lean(),
      vehicle.branch_id ? Branch.findOne({ id: vehicle.branch_id }).lean() : null
    ]);
    const category = model ? await VehicleCategory.findOne({ id: model.category_id }).lean() : null;

    const enrichedVehicle = {
      ...vehicle.toObject(),
      registration_number: vehicle.license_plate_number,
      vin: vehicle.vin_number,
      current_status: vehicle.operational_status,
      current_odometer_km: vehicle.current_odometer_reading,
      model: {
        id: model?.id,
        brand_name: model?.brand || 'DriveMate',
        model_name: model?.model_name || 'Fleet Vehicle',
        daily_rate: model?.base_daily_rate || 2500,
        transmission: model?.transmission_type || 'manual',
        fuel_type: model?.fuel_type || 'petrol',
        image_url: model?.thumbnail_url || model?.hero_image_url || '/images/fortuner_suv_india.jpg'
      },
      category: category || { name: 'Self-Drive Fleet' },
      branch: branch || { branch_name: 'Main Hub', city: 'India' }
    };

    return res.status(200).json({
      success: true,
      message: `Vehicle ${vehicle.license_plate_number} updated successfully.`,
      vehicle: enrichedVehicle
    });
  } catch (error) {
    console.error('[OwnerController] updateVehicle error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update vehicle.' });
  }
};

// 2d. DELETE /api/owner/fleet/:id - Delete / Retire Vehicle
exports.deleteVehicle = async (req, res) => {
  try {
    const { id } = req.params;

    const vehicle = await Vehicle.findOne({ id });
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    // Collision Guard 1: Cannot delete if currently rented
    if (vehicle.operational_status === 'rented') {
      return res.status(400).json({
        success: false,
        message: `Safety Protection Guard: Cannot delete vehicle ${vehicle.license_plate_number} while currently rented on an active trip.`
      });
    }

    // Collision Guard 2: Cannot delete if assigned to active or upcoming confirmed reservations
    const activeBooking = await PackageBooking.findOne({
      assigned_vehicle_id: id,
      booking_status: { $in: ['confirmed', 'in_progress'] }
    });
    if (activeBooking) {
      return res.status(400).json({
        success: false,
        message: `Safety Protection Guard: Cannot delete vehicle ${vehicle.license_plate_number} while assigned to active or upcoming reservation (${activeBooking.booking_reference_code || 'confirmed trip'}). Please reassign the booking before retiring this vehicle.`
      });
    }

    await Vehicle.deleteOne({ id });

    return res.status(200).json({
      success: true,
      message: `Vehicle ${vehicle.license_plate_number} retired and removed from active fleet.`
    });
  } catch (error) {
    console.error('[OwnerController] deleteVehicle error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete vehicle from fleet.' });
  }
};

// 3. PUT /api/owner/fleet/:id/status - Quick Update Vehicle Status
exports.updateVehicleStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { current_status, current_odometer_km } = req.body;

    const updateObj = {};
    if (current_status) {
      updateObj.operational_status = current_status;
      updateObj.current_status = current_status;
    }
    if (current_odometer_km !== undefined) {
      updateObj.current_odometer_reading = current_odometer_km;
      updateObj.current_odometer_km = current_odometer_km;
    }

    const vehicle = await Vehicle.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Vehicle status updated successfully.',
      vehicle: {
        ...vehicle.toObject(),
        registration_number: vehicle.license_plate_number,
        current_status: vehicle.operational_status,
        current_odometer_km: vehicle.current_odometer_reading
      }
    });
  } catch (error) {
    console.error('[OwnerController] updateVehicleStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update vehicle status.' });
  }
};

// 4. GET /api/owner/bookings - All Trip Reservations with KYC, Vehicle & Add-on Enrichment
exports.getBookings = async (req, res) => {
  try {
    let bookings = await PackageBooking.find().sort({ created_at: -1 }).lean();

    const userIds = bookings.map(b => b.user_id).filter(Boolean);
    const pkgIds = bookings.map(b => b.package_id).filter(Boolean);
    const slotIds = bookings.map(b => b.slot_id).filter(Boolean);
    const branchIds = bookings.map(b => b.origin_branch_id).filter(Boolean);
    const assignedVehicleIds = bookings.map(b => b.assigned_vehicle_id).filter(Boolean);
    const bookingIds = bookings.map(b => b.id).filter(Boolean);

    const [
      users,
      packages,
      slots,
      branches,
      assignedVehicles,
      licenses,
      documents,
      bookingAddOns,
      allVehicles,
      allModels,
      allGear
    ] = await Promise.all([
      User.find({ id: { $in: userIds } }).lean(),
      Package.find({ id: { $in: pkgIds } }).lean(),
      PackageDepartureSlot.find({ id: { $in: slotIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      Vehicle.find({ id: { $in: assignedVehicleIds } }).lean(),
      DrivingLicense.find({ user_id: { $in: userIds } }).lean(),
      UserDocument.find({ user_id: { $in: userIds } }).lean(),
      PackageBookingAddOn.find({ package_booking_id: { $in: bookingIds } }).lean(),
      Vehicle.find().lean(),
      VehicleModel.find().lean(),
      PackageGearAddOn.find().lean()
    ]);

    const enriched = bookings.map(b => {
      const u = users.find(user => user.id === b.user_id) || {
        first_name: 'Driver',
        last_name: 'Explorer',
        email: 'customer@drivemate.in',
        phone_number: '+91 98765 43210',
        kyc_status: 'verified'
      };
      const dl = licenses.find(l => l.user_id === b.user_id) || null;
      const docs = documents.filter(d => d.user_id === b.user_id) || [];
      let pkg = packages.find(p => p.id === b.package_id);
      if (!pkg) {
        const vm = allModels.find(m => m.id === b.package_id);
        if (vm) {
          pkg = { id: vm.id, title: `${vm.brand} ${vm.model_name}`, destination_region: 'Self-Drive Fleet', duration_days: 3 };
        } else {
          pkg = { title: 'Self-Drive Fleet Unit' };
        }
      }
      const slot = slots.find(s => s.id === b.slot_id) || null;
      const originBranch = branches.find(br => br.id === b.origin_branch_id) || null;

      // Assigned vehicle details
      let assignedVehicle = null;
      if (b.assigned_vehicle_id) {
        const v = assignedVehicles.find(veh => veh.id === b.assigned_vehicle_id) || allVehicles.find(veh => veh.id === b.assigned_vehicle_id);
        if (v) {
          const m = allModels.find(mod => mod.id === v.model_id) || {};
          assignedVehicle = {
            ...v,
            model: m,
            brand_name: m.brand || 'DriveMate',
            model_name: m.model_name || 'Fleet Vehicle',
            registration_plate: v.license_plate_number,
            daily_km_limit: v.daily_km_limit !== undefined ? v.daily_km_limit : (m.daily_km_limit !== undefined ? m.daily_km_limit : 300),
            excess_km_charge: v.excess_km_charge !== undefined ? v.excess_km_charge : (m.excess_km_charge !== undefined ? m.excess_km_charge : 12),
            late_return_fee_hourly: v.late_return_fee_hourly !== undefined ? v.late_return_fee_hourly : (m.late_return_fee_hourly !== undefined ? m.late_return_fee_hourly : 250),
            fuel_policy: v.fuel_policy || m.fuel_policy || 'same_to_same',
            speed_governor_limit_kmh: v.speed_governor_limit_kmh || m.speed_governor_limit_kmh || 80,
            gps_device_imei: v.gps_device_imei || '',
            fastag_tag_id: v.fastag_tag_id || '',
            image_url: m.thumbnail_url || m.hero_image_url || '/images/fortuner_suv_india.jpg'
          };
        }
      }

      // Add-ons for this booking
      const addOns = bookingAddOns
        .filter(addon => addon.package_booking_id === b.id)
        .map(addon => {
          const gear = allGear.find(g => g.id === addon.add_on_id) || {};
          return {
            ...addon,
            gear_name: gear.name || 'Expedition Gear',
            description: gear.description || '',
            category: gear.category || 'Camping',
            icon: gear.icon || '🎒'
          };
        });

      // Available vehicles at this branch for easy assignment
      const availableBranchVehicles = allVehicles
        .filter(v => (!b.origin_branch_id || v.branch_id === b.origin_branch_id) && (v.operational_status === 'available' || v.id === b.assigned_vehicle_id))
        .map(v => {
          const m = allModels.find(mod => mod.id === v.model_id) || {};
          return {
            id: v.id,
            registration_plate: v.license_plate_number,
            brand: m.brand || 'DriveMate',
            model_name: m.model_name || 'Vehicle',
            color: v.color || 'Black',
            current_odometer: v.current_odometer_reading || 0,
            fuel_level: v.fuel_level_percentage || 100,
            status: v.operational_status,
            image_url: m.thumbnail_url || '/images/fortuner_suv_india.jpg'
          };
        });

      return {
        ...b,
        user: u,
        driving_license: dl,
        documents: docs,
        package: pkg,
        slot,
        origin_branch: originBranch,
        assigned_vehicle: assignedVehicle,
        add_ons: addOns,
        available_branch_vehicles: availableBranchVehicles
      };
    });

    return res.status(200).json({ success: true, count: enriched.length, bookings: enriched });
  } catch (error) {
    console.error('[OwnerController] getBookings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve bookings.' });
  }
};

// 4.1 GET /api/owner/bookings/:id - Comprehensive Booking Dossier
exports.getBookingById = async (req, res) => {
  try {
    const { id } = req.params;
    const booking = await PackageBooking.findOne({ id }).lean() || await PackageBooking.findById(id).lean().catch(() => null);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Trip reservation not found.' });
    }

    const [
      user,
      pkg,
      slot,
      branch,
      assignedVehicle,
      license,
      documents,
      bookingAddOns,
      allGear,
      allModels,
      allBranches
    ] = await Promise.all([
      User.findOne({ id: booking.user_id }).lean(),
      Package.findOne({ id: booking.package_id }).lean(),
      PackageDepartureSlot.findOne({ id: booking.slot_id }).lean(),
      Branch.findOne({ id: booking.origin_branch_id }).lean(),
      booking.assigned_vehicle_id ? Vehicle.findOne({ id: booking.assigned_vehicle_id }).lean() : null,
      DrivingLicense.findOne({ user_id: booking.user_id }).lean(),
      UserDocument.find({ user_id: booking.user_id }).lean(),
      PackageBookingAddOn.find({ package_booking_id: booking.id }).lean(),
      PackageGearAddOn.find().lean(),
      VehicleModel.find().lean(),
      Branch.find().lean()
    ]);

    let assignedVehicleDetails = null;
    if (assignedVehicle) {
      const m = allModels.find(mod => mod.id === assignedVehicle.model_id) || {};
      assignedVehicleDetails = {
        ...assignedVehicle,
        model: m,
        brand_name: m.brand || 'DriveMate',
        model_name: m.model_name || 'Fleet Vehicle',
        registration_plate: assignedVehicle.license_plate_number,
        image_url: m.thumbnail_url || m.hero_image_url || '/images/fortuner_suv_india.jpg'
      };
    }

    const addOns = bookingAddOns.map(addon => {
      const gear = allGear.find(g => g.id === addon.add_on_id) || {};
      return {
        ...addon,
        gear_name: gear.name || 'Expedition Gear',
        description: gear.description || '',
        category: gear.category || 'Camping',
        icon: gear.icon || '🎒'
      };
    });

    // Also get all available vehicles at this origin branch for vehicle reallocation
    let availableBranchVehicles = [];
    if (booking.origin_branch_id) {
      const branchVehs = await Vehicle.find({
        branch_id: booking.origin_branch_id,
        operational_status: 'available'
      }).lean();
      availableBranchVehicles = branchVehs.map(v => {
        const m = allModels.find(mod => mod.id === v.model_id) || {};
        return {
          id: v.id,
          registration_plate: v.license_plate_number,
          brand: m.brand || 'DriveMate',
          model_name: m.model_name || 'Vehicle',
          color: v.color || 'Black',
          current_odometer: v.current_odometer_reading || 0,
          fuel_level: v.fuel_level_percentage || 100,
          status: v.operational_status,
          image_url: m.thumbnail_url || '/images/fortuner_suv_india.jpg'
        };
      });
    }

    return res.status(200).json({
      success: true,
      booking: {
        ...booking,
        user: user || { first_name: 'Driver', last_name: 'Explorer', email: 'customer@drivemate.in' },
        driving_license: license,
        documents: documents || [],
        package: pkg || { title: 'Curated Road Trip Expedition' },
        slot: slot,
        departure_slot: slot,
        origin_branch: branch,
        assigned_vehicle: assignedVehicleDetails,
        add_ons: addOns,
        available_branch_vehicles: availableBranchVehicles
      }
    });
  } catch (error) {
    console.error('[OwnerController] getBookingById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve booking details.' });
  }
};

// 4a. PUT /api/owner/bookings/:id/assign-vehicle - Assign / Reallocate Physical Fleet Unit
exports.assignVehicleToBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { vehicle_id } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    const previousVehicleId = booking.assigned_vehicle_id;

    if (vehicle_id) {
      const newVehicle = await Vehicle.findOne({ id: vehicle_id });
      if (!newVehicle) {
        return res.status(404).json({ success: false, message: 'Selected vehicle not found in fleet.' });
      }

      // Check date-range overlap if this booking has an active slot
      const currentSlot = await PackageDepartureSlot.findOne({ id: booking.slot_id }).lean();
      if (currentSlot && currentSlot.start_date && currentSlot.end_date) {
        const reqStart = new Date(currentSlot.start_date);
        const reqEnd = new Date(currentSlot.end_date);

        const otherBookings = await PackageBooking.find({
          id: { $ne: booking.id },
          assigned_vehicle_id: vehicle_id,
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        }).select('id slot_id booking_reference_code').lean();

        if (otherBookings.length > 0) {
          const otherSlotIds = otherBookings.map(ob => ob.slot_id).filter(Boolean);
          const otherSlots = await PackageDepartureSlot.find({ id: { $in: otherSlotIds } }).lean();

          for (const ob of otherBookings) {
            const os = otherSlots.find(s => s.id === ob.slot_id);
            if (os && os.start_date && os.end_date) {
              const osStart = new Date(os.start_date);
              const osEnd = new Date(os.end_date);
              if (osStart < reqEnd && osEnd > reqStart) {
                return res.status(409).json({
                  success: false,
                  message: `Vehicle ${newVehicle.license_plate_number} has an overlapping booking (${ob.booking_reference_code}) during this schedule.`
                });
              }
            }
          }
        }
      }

      booking.assigned_vehicle_id = vehicle_id;
      // If booking is already in progress, mark vehicle rented; otherwise reserved
      if (booking.booking_status === 'in_progress') {
        newVehicle.operational_status = 'rented';
      } else {
        newVehicle.operational_status = 'reserved';
      }
      await newVehicle.save();

      // Free previous vehicle if different
      if (previousVehicleId && previousVehicleId !== vehicle_id) {
        await Vehicle.findOneAndUpdate(
          { id: previousVehicleId },
          { $set: { operational_status: 'available' } }
        );
      }
    } else {
      // Unassigning
      if (previousVehicleId) {
        await Vehicle.findOneAndUpdate(
          { id: previousVehicleId },
          { $set: { operational_status: 'available' } }
        );
      }
      booking.assigned_vehicle_id = null;
    }

    await booking.save();

    return res.status(200).json({
      success: true,
      message: vehicle_id ? 'Physical vehicle assigned successfully to reservation.' : 'Vehicle unassigned from reservation.',
      booking
    });
  } catch (error) {
    console.error('[OwnerController] assignVehicleToBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to assign vehicle.' });
  }
};

// 4b. PUT /api/owner/bookings/:id/dispatch - Pre-Trip Dispatch Clearance
exports.dispatchBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      dispatch_odometer,
      dispatch_fuel_percentage,
      dispatch_remarks,
      dispatch_at,
      operator_notes
    } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    booking.booking_status = 'in_progress';
    booking.dispatch_at = dispatch_at ? new Date(dispatch_at) : new Date();
    if (dispatch_odometer !== undefined) booking.dispatch_odometer = Number(dispatch_odometer);
    if (dispatch_fuel_percentage !== undefined) booking.dispatch_fuel_percentage = Number(dispatch_fuel_percentage);
    if (dispatch_remarks) booking.dispatch_remarks = dispatch_remarks;
    if (operator_notes) booking.operator_notes = operator_notes;

    // Update physical vehicle status
    if (booking.assigned_vehicle_id) {
      const vUpdate = { operational_status: 'rented' };
      if (dispatch_odometer !== undefined) vUpdate.current_odometer_reading = Number(dispatch_odometer);
      if (dispatch_fuel_percentage !== undefined) vUpdate.fuel_level_percentage = Number(dispatch_fuel_percentage);

      await Vehicle.findOneAndUpdate({ id: booking.assigned_vehicle_id }, { $set: vUpdate });
    }

    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Expedition ${booking.booking_reference_code} dispatched! Vehicle is now active on journey.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] dispatchBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to dispatch booking.' });
  }
};

// 4c. PUT /api/owner/bookings/:id/return - Post-Trip Return Check-In & Inspection
exports.checkInBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      return_odometer,
      return_fuel_percentage,
      return_remarks,
      returned_at,
      excess_km_travelled,
      excess_km_charge_amount,
      late_return_hours,
      late_return_fee_amount,
      damage_deduction_amount,
      damage_deduction_notes,
      vehicle_operational_status,
      operator_notes
    } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    booking.booking_status = 'completed';
    booking.returned_at = returned_at ? new Date(returned_at) : new Date();
    if (return_odometer !== undefined) booking.return_odometer = Number(return_odometer);
    if (return_fuel_percentage !== undefined) booking.return_fuel_percentage = Number(return_fuel_percentage);
    if (return_remarks) booking.return_remarks = return_remarks;
    if (excess_km_travelled !== undefined) booking.excess_km_travelled = Number(excess_km_travelled);
    if (excess_km_charge_amount !== undefined) booking.excess_km_charge_amount = Number(excess_km_charge_amount);
    if (late_return_hours !== undefined) booking.late_return_hours = Number(late_return_hours);
    if (late_return_fee_amount !== undefined) booking.late_return_fee_amount = Number(late_return_fee_amount);
    if (damage_deduction_amount !== undefined) booking.damage_deduction_amount = Number(damage_deduction_amount);
    if (damage_deduction_notes) booking.damage_deduction_notes = damage_deduction_notes;
    if (operator_notes) booking.operator_notes = operator_notes;

    // Release / update physical vehicle
    if (booking.assigned_vehicle_id) {
      const targetStatus = vehicle_operational_status || 'available';
      const vUpdate = { operational_status: targetStatus };
      if (return_odometer !== undefined) vUpdate.current_odometer_reading = Number(return_odometer);
      if (return_fuel_percentage !== undefined) vUpdate.fuel_level_percentage = Number(return_fuel_percentage);

      await Vehicle.findOneAndUpdate({ id: booking.assigned_vehicle_id }, { $set: vUpdate });
    }

    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Return check-in completed for ${booking.booking_reference_code}. Trip marked as Completed.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] checkInBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete return check-in.' });
  }
};

// 4d. POST /api/owner/bookings/:id/refund - Process Security Deposit Settlement & Refund
exports.processBookingRefund = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      refund_amount,
      refund_notes,
      deposit_settlement_status,
      payment_status,
      operator_notes
    } = req.body;

    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const refAmt = Number(refund_amount || 0);
    booking.refund_amount = refAmt;
    booking.refund_status = 'processed';
    booking.refund_notes = refund_notes || `Security deposit settled. Refund amount: ₹${refAmt}`;
    booking.refund_processed_at = new Date();

    if (deposit_settlement_status) {
      booking.deposit_settlement_status = deposit_settlement_status;
    } else {
      if (refAmt >= (booking.security_deposit_amount || 0)) {
        booking.deposit_settlement_status = 'refunded_full';
      } else if (refAmt > 0) {
        booking.deposit_settlement_status = 'partially_refunded';
      } else {
        booking.deposit_settlement_status = 'forfeited';
      }
    }

    if (payment_status) {
      booking.payment_status = payment_status;
    } else if (refAmt > 0 && booking.payment_status === 'paid') {
      booking.payment_status = refAmt >= booking.total_package_amount ? 'refunded' : 'partially_refunded';
    }

    if (operator_notes) booking.operator_notes = operator_notes;

    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Refund of ₹${refAmt.toLocaleString('en-IN')} processed successfully for ${booking.booking_reference_code}.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] processBookingRefund error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process refund.' });
  }
};

// 5. PUT /api/owner/bookings/:id/status - Update Booking Status & Operator Notes
exports.updateBookingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { booking_status, payment_status, operator_notes } = req.body;

    const updateObj = {};
    if (booking_status) updateObj.booking_status = booking_status;
    if (payment_status) updateObj.payment_status = payment_status;
    if (operator_notes !== undefined) updateObj.operator_notes = operator_notes;

    const booking = await PackageBooking.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    // If booking was cancelled, release assigned vehicle back to available
    if (booking_status === 'cancelled' && booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id, operational_status: { $in: ['reserved', 'rented'] } },
        { $set: { operational_status: 'available' } }
      );
    }

    return res.status(200).json({ success: true, message: `Booking status updated to ${booking_status || payment_status}.`, booking });
  } catch (error) {
    console.error('[OwnerController] updateBookingStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update booking status.' });
  }
};

// 5.1 PUT /api/owner/bookings/:id/reconcile - Financial Reconciliation of Gateway Discrepancy
exports.reconcileBookingPayment = async (req, res) => {
  try {
    const { id } = req.params;
    const { reconciled_total_amount, gateway_payment_id, audit_reason } = req.body;

    if (!reconciled_total_amount || Number(reconciled_total_amount) <= 0) {
      return res.status(400).json({ success: false, message: 'Valid reconciled total amount is required.' });
    }

    const booking = await PackageBooking.findOne({
      $or: [{ id }, { booking_reference_code: id }]
    });

    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }

    const previousAmount = booking.total_package_amount;
    const userEmail = req.user ? req.user.email : 'system-admin';
    const auditStamp = `[Audit Reconciliation ${new Date().toISOString()} by ${userEmail}]: Reconciled total from ₹${previousAmount} to ₹${reconciled_total_amount}. Reason: ${audit_reason || 'Gateway settlement reconciliation'}. Payment Ref: ${gateway_payment_id || booking.payment_id || 'N/A'}`;

    booking.total_package_amount = Number(reconciled_total_amount);
    if (gateway_payment_id) {
      booking.payment_id = gateway_payment_id;
    }
    booking.operator_notes = [booking.operator_notes, auditStamp].filter(Boolean).join(' | ');
    await booking.save();

    return res.status(200).json({
      success: true,
      message: `Booking ${booking.booking_reference_code} reconciled successfully. Amount updated to ₹${booking.total_package_amount}.`,
      booking
    });
  } catch (error) {
    console.error('[OwnerController] reconcileBookingPayment error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reconcile booking payment.' });
  }
};


// 6. GET /api/owner/customers - Driver Accounts & Submitted Documents
exports.getCustomers = async (req, res) => {
  try {
    const customers = await User.find().sort({ created_at: -1 }).lean();
    const userIds = customers.map(c => c.id).filter(Boolean);

    const [licenses, documents] = await Promise.all([
      DrivingLicense.find({ user_id: { $in: userIds } }).lean(),
      UserDocument.find({ user_id: { $in: userIds } }).lean()
    ]);

    const enrichedCustomers = customers.map(c => ({
      ...c,
      driving_license: licenses.find(l => l.user_id === c.id) || null,
      documents: documents.filter(d => d.user_id === c.id) || []
    }));

    return res.status(200).json({ success: true, count: enrichedCustomers.length, customers: enrichedCustomers });
  } catch (error) {
    console.error('[OwnerController] getCustomers error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve customers.' });
  }
};

// 6.1 GET /api/owner/users/:id - Comprehensive User Profile & Verification Dossier
exports.getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findOne({ id }).select('-password_hash -salt').lean() || await User.findById(id).select('-password_hash -salt').lean().catch(() => null);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [license, documents, emergencyContact, bookings] = await Promise.all([
      DrivingLicense.findOne({ user_id: user.id }).lean(),
      UserDocument.find({ user_id: user.id }).lean(),
      UserEmergencyContact.findOne({ user_id: user.id }).lean(),
      PackageBooking.find({ user_id: user.id }).sort({ created_at: -1 }).lean()
    ]);

    const pkgIds = bookings.map(b => b.package_id).filter(Boolean);
    const packages = await Package.find({ id: { $in: pkgIds } }).select('id title destination_region').lean();
    const enrichedBookings = bookings.map(b => ({
      ...b,
      package: packages.find(p => p.id === b.package_id) || null
    }));

    let assignedBranch = null;
    if (user.assigned_branch_id) {
      assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
    }

    return res.status(200).json({
      success: true,
      user: {
        ...user,
        assigned_branch: assignedBranch,
        driving_license: license,
        documents: documents || [],
        emergency_contact: emergencyContact,
        bookings: enrichedBookings,
        total_bookings: bookings.length,
        active_bookings: bookings.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'in_progress').length
      }
    });
  } catch (error) {
    console.error('[OwnerController] getUserById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve user profile.' });
  }
};

// 7. PUT /api/owner/customers/:id/kyc - Approve/Reject KYC
exports.updateCustomerKyc = async (req, res) => {
  try {
    const { id } = req.params;
    const { kyc_status, account_status, role, rejection_reason } = req.body;

    const updateObj = {};
    if (kyc_status) {
      updateObj.kyc_status = kyc_status;
      if (kyc_status === 'rejected') {
        updateObj.kyc_rejection_reason = rejection_reason || 'Submitted documents did not meet regulatory standards.';
      } else if (kyc_status === 'verified') {
        updateObj.kyc_rejection_reason = null;
      }
    }
    if (account_status) updateObj.account_status = account_status;
    if (role) updateObj.role = role;

    const user = await User.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Cascade approval/rejection to user's DL and KYC documents
    if (kyc_status) {
      const docUpdate = { verification_status: kyc_status };
      if (kyc_status === 'rejected') {
        docUpdate.rejection_reason = rejection_reason || 'Document verification failed.';
      } else if (kyc_status === 'verified') {
        docUpdate.rejection_reason = null;
      }
      await Promise.all([
        DrivingLicense.updateMany({ user_id: id }, { $set: docUpdate }),
        UserDocument.updateMany({ user_id: id }, { $set: docUpdate })
      ]);
    }

    return res.status(200).json({
      success: true,
      message: `Customer KYC successfully updated to ${kyc_status.toUpperCase()}.`,
      user
    });
  } catch (error) {
    console.error('[OwnerController] updateCustomerKyc error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update customer status.' });
  }
};

// 7.1 POST /api/owner/users - Create new User account (Staff, Admin, Customer, Owner)
exports.createUser = async (req, res) => {
  try {
    const {
      first_name,
      last_name,
      email,
      phone_number,
      password,
      role = 'customer',
      account_status = 'active',
      kyc_status = 'pending',
      assigned_branch_id
    } = req.body;

    if (!first_name || !last_name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'First name, last name, email, and password are required.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const userId = crypto.randomUUID();

    let finalAssignedBranchId = null;
    if (assigned_branch_id && typeof assigned_branch_id === 'string' && assigned_branch_id.trim() !== '') {
      const branchExists = await Branch.findOne({ id: assigned_branch_id.trim(), is_active: true });
      if (!branchExists) {
        return res.status(400).json({
          success: false,
          message: 'Selected transit hub is invalid or inactive.'
        });
      }
      finalAssignedBranchId = branchExists.id;
    }

    const newUser = await User.create({
      id: userId,
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      email: normalizedEmail,
      phone_number: phone_number ? phone_number.trim() : null,
      password_hash,
      role,
      account_status,
      kyc_status,
      assigned_branch_id: finalAssignedBranchId,
      is_email_verified: true,
      country: 'India'
    });

    const sanitized = newUser.toObject();
    delete sanitized.password_hash;
    delete sanitized._id;
    delete sanitized.__v;

    return res.status(201).json({
      success: true,
      message: `User account created successfully with role [${role.toUpperCase()}].`,
      user: sanitized
    });
  } catch (error) {
    console.error('[OwnerController] createUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create user account.' });
  }
};

// 7.2 PUT /api/owner/users/:id - Update User Details
exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      first_name,
      last_name,
      email,
      phone_number,
      role,
      account_status,
      kyc_status,
      assigned_branch_id
    } = req.body;

    const user = await User.findOne({ id });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Safety guard: cannot demote current owner from owner role if it is themselves
    if (req.user.id === id && role && role !== 'owner') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot remove your own Owner role.'
      });
    }

    const updateObj = {};
    if (first_name) updateObj.first_name = first_name.trim();
    if (last_name) updateObj.last_name = last_name.trim();
    if (phone_number !== undefined) updateObj.phone_number = phone_number ? phone_number.trim() : null;
    if (role) updateObj.role = role;
    if (account_status) updateObj.account_status = account_status;
    if (kyc_status) updateObj.kyc_status = kyc_status;

    if (assigned_branch_id !== undefined) {
      if (assigned_branch_id) {
        const branchExists = await Branch.findOne({ id: assigned_branch_id, is_active: true });
        if (!branchExists) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive transit branch selected.'
          });
        }
        updateObj.assigned_branch_id = assigned_branch_id;
      } else {
        updateObj.assigned_branch_id = null;
      }
    }

    if (email) {
      const normalizedEmail = email.toLowerCase().trim();
      if (normalizedEmail !== user.email) {
        const emailExists = await User.findOne({ email: normalizedEmail, id: { $ne: id } });
        if (emailExists) {
          return res.status(409).json({ success: false, message: 'Email address already in use by another user.' });
        }
        updateObj.email = normalizedEmail;
      }
    }

    const updatedUser = await User.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });

    if (kyc_status) {
      await Promise.all([
        DrivingLicense.updateMany({ user_id: id }, { $set: { verification_status: kyc_status } }),
        UserDocument.updateMany({ user_id: id }, { $set: { verification_status: kyc_status } })
      ]);
    }

    const sanitized = updatedUser.toObject();
    delete sanitized.password_hash;
    delete sanitized._id;
    delete sanitized.__v;

    return res.status(200).json({
      success: true,
      message: 'User profile updated successfully.',
      user: sanitized
    });
  } catch (error) {
    console.error('[OwnerController] updateUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update user profile.' });
  }
};

// 7.3 PUT /api/owner/users/:id/status - Update Account Status (active, suspended, blocked)
exports.updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { account_status } = req.body;

    if (!['active', 'suspended', 'blocked', 'deleted'].includes(account_status)) {
      return res.status(400).json({ success: false, message: 'Invalid account status.' });
    }

    if (req.user.id === id && account_status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot suspend or block your own Owner account.'
      });
    }

    const user = await User.findOneAndUpdate(
      { id },
      { $set: { account_status } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `Account status updated to ${account_status.toUpperCase()}.`,
      user
    });
  } catch (error) {
    console.error('[OwnerController] updateUserStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update account status.' });
  }
};

// 7.4 PUT /api/owner/users/:id/role - Update User Role
exports.updateUserRole = async (req, res) => {
  try {
    if (req.user?.role !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Executive Security Protection: Only an Owner can change account roles.'
      });
    }

    const { id } = req.params;
    const { role } = req.body;

    if (!['customer', 'staff', 'admin', 'owner'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid account role.' });
    }

    if (req.user.id === id && role !== 'owner') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot demote yourself from the Owner role.'
      });
    }

    const user = await User.findOneAndUpdate(
      { id },
      { $set: { role } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `User role updated to ${role.toUpperCase()}.`,
      user
    });
  } catch (error) {
    console.error('[OwnerController] updateUserRole error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update user role.' });
  }
};

// 7.5 POST /api/owner/users/:id/reset-password - Reset User Password
exports.resetUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { new_password } = req.body;

    const generatedPassword = new_password && new_password.trim().length >= 6
      ? new_password.trim()
      : 'DM#' + crypto.randomBytes(3).toString('hex').toUpperCase() + '!';

    const password_hash = await bcrypt.hash(generatedPassword, 10);

    const user = await User.findOneAndUpdate(
      { id },
      { $set: { password_hash } },
      { new: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Invalidate existing sessions for this user so they must log in with new password
    await UserSession.deleteMany({ user_id: id });

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully.',
      temporary_password: generatedPassword,
      user_email: user.email
    });
  } catch (error) {
    console.error('[OwnerController] resetUserPassword error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
};

// 7.6 DELETE /api/owner/users/:id - Delete User Account
exports.deleteUser = async (req, res) => {
  try {
    if (req.user?.role !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Executive Security Protection: Only an Owner can delete user accounts.'
      });
    }

    const { id } = req.params;

    if (req.user.id === id) {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot delete your own logged-in Owner account.'
      });
    }

    const user = await User.findOne({ id });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Check if user has active/ongoing bookings
    const activeBooking = await PackageBooking.findOne({
      user_id: id,
      booking_status: { $in: ['confirmed', 'in_progress'] }
    });

    if (activeBooking) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete user: Active ongoing bookings exist under this account. Cancel or complete the bookings first.'
      });
    }

    // Cascade delete associated records
    await Promise.all([
      DrivingLicense.deleteMany({ user_id: id }),
      UserDocument.deleteMany({ user_id: id }),
      UserEmergencyContact.deleteMany({ user_id: id }),
      UserSession.deleteMany({ user_id: id }),
      UserVerificationToken.deleteMany({ user_id: id }),
      User.deleteOne({ id })
    ]);

    return res.status(200).json({
      success: true,
      message: `User account [${user.email}] and associated verification data deleted successfully.`
    });
  } catch (error) {
    console.error('[OwnerController] deleteUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete user account.' });
  }
};

// 8. GET /api/owner/dispatches - Highway SOS Dispatches
exports.getDispatches = async (req, res) => {
  try {
    const dispatches = await RoadsideEmergencyDispatch.find().sort({ created_at: -1 }).lean();
    const userIds = dispatches.map(d => d.user_id || d.reported_by_user_id).filter(Boolean);
    const vehicleIds = dispatches.map(d => d.vehicle_id).filter(Boolean);
    const branchIds = dispatches.map(d => d.assigned_branch_id).filter(Boolean);

    const [users, vehicles, branches, models] = await Promise.all([
      User.find({ id: { $in: userIds } }).select('id first_name last_name email phone_number').lean(),
      Vehicle.find({ id: { $in: vehicleIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      VehicleModel.find().lean()
    ]);

    const enrichedDispatches = dispatches.map(d => {
      const u = users.find(user => user.id === (d.user_id || d.reported_by_user_id));
      const v = vehicles.find(veh => veh.id === d.vehicle_id);
      const m = v ? models.find(mod => mod.id === v.model_id) : null;
      const b = branches.find(br => br.id === d.assigned_branch_id);

      return {
        ...d,
        status: d.case_status || d.dispatch_status || 'reported',
        customer_name: u ? `${u.first_name} ${u.last_name}`.trim() : 'Explorer',
        customer_phone: u ? u.phone_number : '',
        vehicle_plate: v ? v.license_plate_number : 'MH 14 DX 0000',
        vehicle_model: m ? `${m.brand} ${m.model_name}` : 'Rental SUV',
        seating_capacity: m ? m.seating_capacity : 5,
        branch_name: b ? b.branch_name : 'Nearest Transit Hub',
        coverage_zone: d.coverage_zone || 'standard',
        distance_km: d.distance_km || 0
      };
    });

    return res.status(200).json({ success: true, count: enrichedDispatches.length, dispatches: enrichedDispatches });
  } catch (error) {
    console.error('[OwnerController] getDispatches error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve roadside dispatches.' });
  }
};

// 8.1 GET /api/owner/dispatches/:id - SOS Incident & Patrol Dossier
exports.getDispatchById = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne({
      $or: [{ id }, { ticket_number: id }]
    }).lean() || await RoadsideEmergencyDispatch.findById(id).lean().catch(() => null);

    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Roadside dispatch record not found.' });
    }

    let user = null;
    let vehicle = null;
    let replacementVehicle = null;
    let branch = null;
    let booking = null;

    const targetUserId = dispatch.user_id || dispatch.reported_by_user_id;
    if (targetUserId) {
      user = await User.findOne({ id: targetUserId }).select('id first_name last_name email phone_number').lean();
    }
    if (dispatch.vehicle_id) {
      vehicle = await Vehicle.findOne({ id: dispatch.vehicle_id }).lean();
      if (vehicle && vehicle.model_id) {
        const m = await VehicleModel.findOne({ id: vehicle.model_id }).lean();
        vehicle.model_name = m ? `${m.brand} ${m.model_name}` : 'Fleet Unit';
        vehicle.seating_capacity = m ? m.seating_capacity : 5;
      }
    }
    if (dispatch.replacement_details?.assigned_replacement_vehicle_id) {
      replacementVehicle = await Vehicle.findOne({ id: dispatch.replacement_details.assigned_replacement_vehicle_id }).lean();
      if (replacementVehicle && replacementVehicle.model_id) {
        const rm = await VehicleModel.findOne({ id: replacementVehicle.model_id }).lean();
        replacementVehicle.model_name = rm ? `${rm.brand} ${rm.model_name}` : 'Standby Unit';
        replacementVehicle.seating_capacity = rm ? rm.seating_capacity : 5;
      }
    }
    if (dispatch.assigned_branch_id) {
      branch = await Branch.findOne({ id: dispatch.assigned_branch_id }).lean();
    }
    if (dispatch.booking_id) {
      booking = await PackageBooking.findOne({ id: dispatch.booking_id }).lean();
    }

    return res.status(200).json({
      success: true,
      dispatch: {
        ...dispatch,
        status: dispatch.case_status || dispatch.dispatch_status || 'reported',
        user,
        vehicle,
        replacement_vehicle: replacementVehicle,
        branch,
        booking
      }
    });
  } catch (error) {
    console.error('[OwnerController] getDispatchById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve dispatch record.' });
  }
};

// 9. PUT /api/owner/dispatches/:id/status - Update Dispatch Status
exports.updateDispatchStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, mechanic_name, mechanic_phone } = req.body;

    const updateObj = {};
    if (status) {
      updateObj.dispatch_status = status;
      updateObj.status = status;
    }
    if (mechanic_name) updateObj.mechanic_name = mechanic_name;
    if (mechanic_phone) updateObj.mechanic_phone = mechanic_phone;

    const dispatch = await RoadsideEmergencyDispatch.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Dispatch record not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Dispatch status updated successfully.',
      dispatch: {
        ...dispatch.toObject(),
        status: dispatch.dispatch_status
      }
    });
  } catch (error) {
    console.error('[OwnerController] updateDispatchStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update dispatch status.' });
  }
};

// 10. GET /api/owner/branches - All Indian Transit Hubs with Vehicle Count
exports.getBranches = async (req, res) => {
  try {
    let branches = await Branch.find().sort({ city: 1, branch_name: 1 }).lean();

    if (!branches.length) {
      await Branch.insertMany(DEFAULT_BRANCHES).catch(() => {});
      branches = await Branch.find().sort({ city: 1, branch_name: 1 }).lean();
      if (!branches.length) branches = DEFAULT_BRANCHES;
    }

    const branchIds = branches.map(b => b.id);
    const vehicles = await Vehicle.find({ branch_id: { $in: branchIds } }).select('branch_id operational_status').lean();

    const enriched = branches.map(b => {
      const bVehicles = vehicles.filter(v => v.branch_id === b.id);
      return {
        ...b,
        vehicle_count: bVehicles.length,
        available_vehicles: bVehicles.filter(v => v.operational_status === 'available').length,
        is_active: b.is_active !== undefined ? b.is_active : true
      };
    });

    return res.status(200).json({ success: true, count: enriched.length, branches: enriched });
  } catch (error) {
    console.error('[OwnerController] getBranches error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve branches.' });
  }
};

// 10.1 GET /api/owner/branches/:id - Detailed Hub Profile with Stationed Fleet
exports.getBranchById = async (req, res) => {
  try {
    const { id } = req.params;
    const branch = await Branch.findOne({ id }).lean() || await Branch.findById(id).lean().catch(() => null);
    if (!branch) {
      return res.status(404).json({ success: false, message: 'Transit hub not found.' });
    }

    const vehicles = await Vehicle.find({ branch_id: branch.id }).sort({ license_plate_number: 1 }).lean();
    const modelIds = vehicles.map(v => v.model_id).filter(Boolean);
    const [models, categories, recentDepartures] = await Promise.all([
      VehicleModel.find({ id: { $in: modelIds } }).lean(),
      VehicleCategory.find().lean(),
      PackageDepartureSlot.find({ origin_branch_id: branch.id }).sort({ start_date: -1 }).limit(10).lean()
    ]);

    const enrichedVehicles = vehicles.map(v => {
      const m = models.find(mod => mod.id === v.model_id);
      const cat = m ? categories.find(c => c.id === m.category_id) : null;
      return {
        ...v,
        model_name: m ? `${m.brand} ${m.model_name}` : 'Fleet Unit',
        category_name: cat ? cat.name : '4x4 SUV',
        daily_rate: m ? m.base_daily_rate : 3500,
        registration_number: v.license_plate_number,
        current_status: v.operational_status || 'available',
        current_odometer_km: v.current_odometer_reading || 0,
        fuel_level_percentage: v.fuel_level_percentage || 100
      };
    });

    const enriched = {
      ...branch,
      vehicle_count: vehicles.length,
      available_vehicles: vehicles.filter(v => v.operational_status === 'available').length,
      rented_vehicles: vehicles.filter(v => v.operational_status === 'rented').length,
      maintenance_vehicles: vehicles.filter(v => v.operational_status === 'maintenance').length,
      stationed_vehicles: enrichedVehicles,
      recent_departures: recentDepartures
    };

    return res.status(200).json({ success: true, branch: enriched });
  } catch (error) {
    console.error('[OwnerController] getBranchById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve branch hub details.' });
  }
};

// 11. POST /api/owner/branches - Create New Indian Transit Hub
exports.createBranch = async (req, res) => {
  try {
    const {
      branch_name,
      branch_code,
      city,
      state,
      country,
      street_address,
      postal_code,
      contact_phone,
      contact_email,
      latitude,
      longitude,
      is_active
    } = req.body;

    if (!branch_name || !city || !state || !street_address) {
      return res.status(400).json({
        success: false,
        message: 'Branch name, city, state, and street address are required.'
      });
    }

    let code = branch_code ? branch_code.trim().toUpperCase() : '';
    if (!code) {
      const cityPrefix = city.slice(0, 3).toUpperCase();
      const randomNum = Math.floor(100 + Math.random() * 900);
      code = `${cityPrefix}-${randomNum}`;
    }

    const existingCode = await Branch.findOne({ branch_code: code });
    if (existingCode) {
      return res.status(409).json({
        success: false,
        message: `Branch code '${code}' is already assigned to another hub.`
      });
    }

    const branchId = crypto.randomUUID();
    const newBranch = await Branch.create({
      id: branchId,
      branch_name: branch_name.trim(),
      branch_code: code,
      city: city.trim(),
      state: state.trim(),
      country: country || 'India',
      street_address: street_address.trim(),
      postal_code: postal_code ? postal_code.trim() : '',
      contact_phone: contact_phone ? contact_phone.trim() : '+91 7984622267',
      contact_email: contact_email ? contact_email.trim().toLowerCase() : `hub.${city.toLowerCase()}@drivemate.in`,
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      is_active: is_active !== undefined ? is_active : true
    });

    return res.status(201).json({
      success: true,
      message: `Hub '${newBranch.branch_name}' (${code}) registered successfully!`,
      branch: {
        ...newBranch.toObject(),
        vehicle_count: 0,
        available_vehicles: 0
      }
    });
  } catch (error) {
    console.error('[OwnerController] createBranch error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create branch hub.' });
  }
};

// 12. PUT /api/owner/branches/:id - Update Indian Transit Hub
exports.updateBranch = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      branch_name,
      branch_code,
      city,
      state,
      country,
      street_address,
      postal_code,
      contact_phone,
      contact_email,
      latitude,
      longitude,
      is_active
    } = req.body;

    const updateObj = {};
    if (branch_name) updateObj.branch_name = branch_name.trim();
    if (branch_code) updateObj.branch_code = branch_code.trim().toUpperCase();
    if (city) updateObj.city = city.trim();
    if (state) updateObj.state = state.trim();
    if (country) updateObj.country = country;
    if (street_address) updateObj.street_address = street_address.trim();
    if (postal_code !== undefined) updateObj.postal_code = postal_code.trim();
    if (contact_phone !== undefined) updateObj.contact_phone = contact_phone.trim();
    if (contact_email !== undefined) updateObj.contact_email = contact_email.trim().toLowerCase();
    if (latitude !== undefined) updateObj.latitude = latitude ? Number(latitude) : null;
    if (longitude !== undefined) updateObj.longitude = longitude ? Number(longitude) : null;
    if (is_active !== undefined) updateObj.is_active = is_active;

    const branch = await Branch.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    if (!branch) {
      return res.status(404).json({ success: false, message: 'Branch not found.' });
    }

    const vehicleCount = await Vehicle.countDocuments({ branch_id: id });
    const availableCount = await Vehicle.countDocuments({ branch_id: id, operational_status: 'available' });

    return res.status(200).json({
      success: true,
      message: `Hub '${branch.branch_name}' updated successfully.`,
      branch: {
        ...branch.toObject(),
        vehicle_count: vehicleCount,
        available_vehicles: availableCount
      }
    });
  } catch (error) {
    console.error('[OwnerController] updateBranch error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update branch hub.' });
  }
};

// 13. DELETE /api/owner/branches/:id - Delete Indian Transit Hub
exports.deleteBranch = async (req, res) => {
  try {
    const { id } = req.params;

    const branch = await Branch.findOne({ id });
    if (!branch) {
      return res.status(404).json({ success: false, message: 'Branch not found.' });
    }

    const vehicleCount = await Vehicle.countDocuments({ branch_id: id });
    if (vehicleCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete '${branch.branch_name}' while ${vehicleCount} vehicle(s) are currently stationed at it. Please reassign them first.`
      });
    }

    await Branch.deleteOne({ id });

    return res.status(200).json({
      success: true,
      message: `Hub '${branch.branch_name}' successfully removed.`
    });
  } catch (error) {
    console.error('[OwnerController] deleteBranch error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete branch.' });
  }
};

// =========================================================================
// 14. TRIPS & EXPEDITIONS PRODUCT CATALOG MANAGEMENT (FULL CRUD)
// =========================================================================

// 14.1 GET /api/owner/packages - List all expeditions with enriched statistics
exports.getOwnerPackages = async (req, res) => {
  try {
    const packages = await Package.find().sort({ created_at: -1 }).lean();
    const pkgIds = packages.map(p => p.id);

    const [
      mediaList,
      itineraries,
      slots,
      eligibleVehicles,
      vehicleModels,
      originBranches,
      allBranches,
      bookings
    ] = await Promise.all([
      PackageMedia.find({ package_id: { $in: pkgIds } }).lean(),
      PackageItinerary.find({ package_id: { $in: pkgIds } }).sort({ day_number: 1 }).lean(),
      PackageDepartureSlot.find({ package_id: { $in: pkgIds } }).sort({ start_date: 1 }).lean(),
      PackageEligibleVehicle.find({ package_id: { $in: pkgIds } }).lean(),
      VehicleModel.find().lean(),
      PackageOriginBranch.find({ package_id: { $in: pkgIds } }).lean(),
      Branch.find().lean(),
      PackageBooking.find({ package_id: { $in: pkgIds } }).lean()
    ]);

    const enriched = packages.map(pkg => {
      const pkgMedia = mediaList.filter(m => m.package_id === pkg.id);
      const cover = pkgMedia.find(m => m.is_cover_image) || pkgMedia[0];
      const pkgItineraries = itineraries.filter(it => it.package_id === pkg.id);
      const pkgSlots = slots.filter(s => s.package_id === pkg.id);
      const pkgBookings = bookings.filter(b => b.package_id === pkg.id);

      const activeBookings = pkgBookings.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'in_progress');
      const totalTravelers = activeBookings.reduce((sum, b) => sum + (b.number_of_travelers || 1), 0);

      const pkgEligible = eligibleVehicles
        .filter(ev => ev.package_id === pkg.id)
        .map(ev => {
          const model = vehicleModels.find(vm => vm.id === ev.vehicle_model_id);
          return {
            vehicle_model_id: ev.vehicle_model_id,
            model_name: model ? `${model.brand_name} ${model.model_name}` : 'Unknown Model',
            is_recommended: ev.is_recommended
          };
        });

      const pkgOrigins = originBranches
        .filter(ob => ob.package_id === pkg.id)
        .map(ob => {
          const br = allBranches.find(b => b.id === ob.branch_id);
          return {
            branch_id: ob.branch_id,
            branch_name: br ? br.branch_name : 'Unknown Hub',
            city: br ? br.city : '',
            custom_base_price: ob.custom_base_price,
            estimated_distance_km: ob.estimated_distance_km
          };
        });

      return {
        ...pkg,
        cover_image_url: cover ? cover.media_url : '',
        itinerary_days_count: pkgItineraries.length,
        itineraries: pkgItineraries,
        departure_slots_count: pkgSlots.length,
        departure_slots: pkgSlots,
        eligible_vehicles: pkgEligible,
        origin_branches: pkgOrigins,
        total_bookings: pkgBookings.length,
        active_bookings_count: activeBookings.length,
        total_travelers_booked: totalTravelers
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      packages: enriched
    });
  } catch (error) {
    console.error('[OwnerController] getOwnerPackages error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve expeditions catalog.' });
  }
};

// 14.2 GET /api/owner/packages/:id - Get single expedition with full nested details
exports.getOwnerPackageById = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await Package.findOne({ id }).lean();
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

    const [
      itineraries,
      slots,
      eligibleVehicles,
      vehicleModels,
      originBranches,
      allBranches,
      media,
      bookings
    ] = await Promise.all([
      PackageItinerary.find({ package_id: id }).sort({ day_number: 1 }).lean(),
      PackageDepartureSlot.find({ package_id: id }).sort({ start_date: 1 }).lean(),
      PackageEligibleVehicle.find({ package_id: id }).lean(),
      VehicleModel.find().lean(),
      PackageOriginBranch.find({ package_id: id }).lean(),
      Branch.find().lean(),
      PackageMedia.find({ package_id: id }).sort({ display_order: 1 }).lean(),
      PackageBooking.find({ package_id: id }).lean()
    ]);

    const cover = media.find(m => m.is_cover_image) || media[0];
    const activeBookings = bookings.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'in_progress');

    const enrichedSlots = slots.map(s => {
      const br = allBranches.find(b => b.id === s.origin_branch_id);
      return {
        ...s,
        origin_branch_name: br ? br.branch_name : 'Unknown Hub',
        origin_city: br ? br.city : ''
      };
    });

    const enrichedVehicles = eligibleVehicles.map(ev => {
      const model = vehicleModels.find(vm => vm.id === ev.vehicle_model_id);
      return {
        ...ev,
        model
      };
    });

    const enrichedOrigins = originBranches.map(ob => {
      const br = allBranches.find(b => b.id === ob.branch_id);
      return {
        ...ob,
        branch: br || null
      };
    });

    return res.status(200).json({
      success: true,
      package: {
        ...pkg,
        cover_image_url: cover ? cover.media_url : '',
        itineraries,
        departure_slots: enrichedSlots,
        eligible_vehicles: enrichedVehicles,
        origin_branches: enrichedOrigins,
        media,
        total_bookings: bookings.length,
        active_bookings: activeBookings.length
      }
    });
  } catch (error) {
    console.error('[OwnerController] getOwnerPackageById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve expedition details.' });
  }
};

// 14.3 POST /api/owner/packages - Create new Trip / Expedition with Itinerary & Slots
exports.createPackage = async (req, res) => {
  try {
    const {
      title,
      slug: customSlug,
      destination_region,
      duration_days,
      duration_nights,
      difficulty_level = 'moderate',
      overview = '',
      inclusions = [],
      exclusions = [],
      base_price_per_person,
      min_travelers = 1,
      max_travelers = 10,
      is_featured = false,
      is_active = true,
      cover_image_url = '',
      itineraries = [],
      departure_slots = [],
      eligible_vehicle_model_ids = [],
      origin_branch_ids = []
    } = req.body;

    if (!title || !destination_region || !duration_days || base_price_per_person === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Title, destination region, duration days, and base price per person are required.'
      });
    }

    // Auto-generate unique slug if not provided or format custom slug
    let slug = customSlug
      ? customSlug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
      : title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const slugExists = await Package.findOne({ slug });
    if (slugExists) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const pkgId = crypto.randomUUID();
    const days = parseInt(duration_days, 10) || 1;
    const nights = duration_nights !== undefined ? parseInt(duration_nights, 10) : Math.max(0, days - 1);

    const newPackage = await Package.create({
      id: pkgId,
      title: title.trim(),
      slug,
      destination_region: destination_region.trim(),
      duration_days: days,
      duration_nights: nights,
      difficulty_level,
      overview: overview ? overview.trim() : '',
      inclusions: Array.isArray(inclusions) ? inclusions.filter(Boolean) : (typeof inclusions === 'string' ? inclusions.split('\n').map(s => s.trim()).filter(Boolean) : []),
      exclusions: Array.isArray(exclusions) ? exclusions.filter(Boolean) : (typeof exclusions === 'string' ? exclusions.split('\n').map(s => s.trim()).filter(Boolean) : []),
      base_price_per_person: Number(base_price_per_person) || 0,
      min_travelers: parseInt(min_travelers, 10) || 1,
      max_travelers: parseInt(max_travelers, 10) || 10,
      is_featured: Boolean(is_featured),
      is_active: Boolean(is_active)
    });

    // 1. Insert Itinerary Days
    if (Array.isArray(itineraries) && itineraries.length > 0) {
      const itDocs = itineraries.map((it, idx) => ({
        id: crypto.randomUUID(),
        package_id: pkgId,
        day_number: parseInt(it.day_number, 10) || idx + 1,
        day_title: it.day_title ? it.day_title.trim() : `Day ${idx + 1}`,
        day_description: it.day_description ? it.day_description.trim() : '',
        start_point: it.start_point ? it.start_point.trim() : '',
        end_point: it.end_point ? it.end_point.trim() : '',
        driving_distance_km: Number(it.driving_distance_km) || 0,
        stay_type: it.stay_type || 'hotel',
        meals_included: Array.isArray(it.meals_included) ? it.meals_included : (typeof it.meals_included === 'string' ? it.meals_included.split(',').map(m => m.trim()).filter(Boolean) : [])
      }));
      await PackageItinerary.insertMany(itDocs);
    }

    // 2. Insert Departure Slots
    if (Array.isArray(departure_slots) && departure_slots.length > 0) {
      const slotDocs = departure_slots
        .filter(s => s.origin_branch_id && s.start_date && s.end_date)
        .map(s => ({
          id: crypto.randomUUID(),
          package_id: pkgId,
          origin_branch_id: s.origin_branch_id,
          start_date: new Date(s.start_date),
          end_date: new Date(s.end_date),
          max_capacity: parseInt(s.max_capacity, 10) || 10,
          booked_count: 0,
          status: s.status || 'available'
        }));
      if (slotDocs.length > 0) {
        await PackageDepartureSlot.insertMany(slotDocs);
      }
    }

    // 3. Insert Eligible Vehicle Models
    if (Array.isArray(eligible_vehicle_model_ids) && eligible_vehicle_model_ids.length > 0) {
      const evDocs = eligible_vehicle_model_ids.map(item => {
        const modelId = typeof item === 'string' ? item : item.vehicle_model_id;
        const isRec = typeof item === 'object' ? Boolean(item.is_recommended) : false;
        return {
          id: crypto.randomUUID(),
          package_id: pkgId,
          vehicle_model_id: modelId,
          is_recommended: isRec
        };
      }).filter(ev => ev.vehicle_model_id);

      if (evDocs.length > 0) {
        await PackageEligibleVehicle.insertMany(evDocs);
      }
    }

    // 4. Insert Origin Branches
    if (Array.isArray(origin_branch_ids) && origin_branch_ids.length > 0) {
      const obDocs = origin_branch_ids.map(item => {
        const branchId = typeof item === 'string' ? item : item.branch_id;
        const customPrice = typeof item === 'object' && item.custom_base_price ? Number(item.custom_base_price) : Number(base_price_per_person) || 0;
        const distance = typeof item === 'object' && item.estimated_distance_km ? Number(item.estimated_distance_km) : 0;
        return {
          id: crypto.randomUUID(),
          package_id: pkgId,
          branch_id: branchId,
          custom_base_price: customPrice,
          estimated_distance_km: distance,
          is_available: true
        };
      }).filter(ob => ob.branch_id);

      if (obDocs.length > 0) {
        await PackageOriginBranch.insertMany(obDocs);
      }
    }

    // 5. Insert Cover Media
    if (cover_image_url && cover_image_url.trim()) {
      await PackageMedia.create({
        id: crypto.randomUUID(),
        package_id: pkgId,
        media_url: cover_image_url.trim(),
        media_type: 'image',
        is_cover_image: true,
        display_order: 1
      });
    }

    return res.status(201).json({
      success: true,
      message: `Expedition package '${newPackage.title}' created successfully!`,
      package: newPackage
    });
  } catch (error) {
    console.error('[OwnerController] createPackage error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to create expedition package.' });
  }
};

// 14.4 PUT /api/owner/packages/:id - Update Expedition Product & Child Relations
exports.updatePackage = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      slug,
      destination_region,
      duration_days,
      duration_nights,
      difficulty_level,
      overview,
      inclusions,
      exclusions,
      base_price_per_person,
      min_travelers,
      max_travelers,
      is_featured,
      is_active,
      cover_image_url,
      itineraries,
      departure_slots,
      eligible_vehicle_model_ids,
      origin_branch_ids
    } = req.body;

    const pkg = await Package.findOne({ id });
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

    const updateObj = {};
    if (title) updateObj.title = title.trim();
    if (slug) {
      const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const existingSlug = await Package.findOne({ slug: cleanSlug, id: { $ne: id } });
      if (existingSlug) {
        return res.status(409).json({ success: false, message: 'Expedition slug is already in use.' });
      }
      updateObj.slug = cleanSlug;
    }
    if (destination_region) updateObj.destination_region = destination_region.trim();
    if (duration_days !== undefined) updateObj.duration_days = parseInt(duration_days, 10);
    if (duration_nights !== undefined) updateObj.duration_nights = parseInt(duration_nights, 10);
    if (difficulty_level) updateObj.difficulty_level = difficulty_level;
    if (overview !== undefined) updateObj.overview = overview ? overview.trim() : '';
    if (inclusions !== undefined) {
      updateObj.inclusions = Array.isArray(inclusions) ? inclusions.filter(Boolean) : (typeof inclusions === 'string' ? inclusions.split('\n').map(s => s.trim()).filter(Boolean) : []);
    }
    if (exclusions !== undefined) {
      updateObj.exclusions = Array.isArray(exclusions) ? exclusions.filter(Boolean) : (typeof exclusions === 'string' ? exclusions.split('\n').map(s => s.trim()).filter(Boolean) : []);
    }
    if (base_price_per_person !== undefined) updateObj.base_price_per_person = Number(base_price_per_person);
    if (min_travelers !== undefined) updateObj.min_travelers = parseInt(min_travelers, 10);
    if (max_travelers !== undefined) updateObj.max_travelers = parseInt(max_travelers, 10);
    if (is_featured !== undefined) updateObj.is_featured = Boolean(is_featured);
    if (is_active !== undefined) updateObj.is_active = Boolean(is_active);

    const updatedPackage = await Package.findOneAndUpdate(
      { id },
      { $set: updateObj },
      { new: true }
    );

    // Sync Itineraries if provided
    if (Array.isArray(itineraries)) {
      await PackageItinerary.deleteMany({ package_id: id });
      if (itineraries.length > 0) {
        const itDocs = itineraries.map((it, idx) => ({
          id: it.id || crypto.randomUUID(),
          package_id: id,
          day_number: parseInt(it.day_number, 10) || idx + 1,
          day_title: it.day_title ? it.day_title.trim() : `Day ${idx + 1}`,
          day_description: it.day_description ? it.day_description.trim() : '',
          start_point: it.start_point ? it.start_point.trim() : '',
          end_point: it.end_point ? it.end_point.trim() : '',
          driving_distance_km: Number(it.driving_distance_km) || 0,
          stay_type: it.stay_type || 'hotel',
          meals_included: Array.isArray(it.meals_included) ? it.meals_included : (typeof it.meals_included === 'string' ? it.meals_included.split(',').map(m => m.trim()).filter(Boolean) : [])
        }));
        await PackageItinerary.insertMany(itDocs);
      }
    }

    // Sync Departure Slots if provided with Strict Booking & Count Preservation
    if (Array.isArray(departure_slots)) {
      const existingSlots = await PackageDepartureSlot.find({ package_id: id }).lean();
      const submittedSlotIds = departure_slots.map(s => s.id).filter(Boolean);

      // 1. Remove obsolete slots ONLY if they have zero bookings
      for (const es of existingSlots) {
        if (!submittedSlotIds.includes(es.id)) {
          const slotBookingCount = await PackageBooking.countDocuments({ slot_id: es.id });
          if (slotBookingCount === 0) {
            await PackageDepartureSlot.deleteOne({ id: es.id });
          } else {
            console.log(`[OwnerController] Preserving slot ${es.id} because it has ${slotBookingCount} associated booking(s).`);
          }
        }
      }

      // 2. Update existing slots in-place or insert new slots
      for (const s of departure_slots) {
        if (!s.origin_branch_id || !s.start_date || !s.end_date) continue;

        if (s.id) {
          const prev = existingSlots.find(es => es.id === s.id);
          // Recalculate or preserve booked count from existing customer reservations
          const activeBooked = await PackageBooking.countDocuments({
            slot_id: s.id,
            booking_status: { $nin: ['cancelled', 'no_show'] }
          });
          const bookedCount = Math.max(activeBooked, prev ? prev.booked_count : 0, parseInt(s.booked_count, 10) || 0);

          await PackageDepartureSlot.findOneAndUpdate(
            { id: s.id, package_id: id },
            {
              $set: {
                origin_branch_id: s.origin_branch_id,
                start_date: new Date(s.start_date),
                end_date: new Date(s.end_date),
                max_capacity: parseInt(s.max_capacity, 10) || 10,
                booked_count: bookedCount,
                status: s.status || (bookedCount >= (parseInt(s.max_capacity, 10) || 10) ? 'full' : 'available')
              }
            },
            { upsert: true }
          );
        } else {
          await PackageDepartureSlot.create({
            id: crypto.randomUUID(),
            package_id: id,
            origin_branch_id: s.origin_branch_id,
            start_date: new Date(s.start_date),
            end_date: new Date(s.end_date),
            max_capacity: parseInt(s.max_capacity, 10) || 10,
            booked_count: 0,
            status: s.status || 'available'
          });
        }
      }
    }

    // Sync Eligible Vehicles if provided
    if (Array.isArray(eligible_vehicle_model_ids)) {
      await PackageEligibleVehicle.deleteMany({ package_id: id });
      if (eligible_vehicle_model_ids.length > 0) {
        const evDocs = eligible_vehicle_model_ids.map(item => {
          const modelId = typeof item === 'string' ? item : item.vehicle_model_id;
          const isRec = typeof item === 'object' ? Boolean(item.is_recommended) : false;
          return {
            id: crypto.randomUUID(),
            package_id: id,
            vehicle_model_id: modelId,
            is_recommended: isRec
          };
        }).filter(ev => ev.vehicle_model_id);

        if (evDocs.length > 0) {
          await PackageEligibleVehicle.insertMany(evDocs);
        }
      }
    }

    // Sync Origin Branches if provided
    if (Array.isArray(origin_branch_ids)) {
      await PackageOriginBranch.deleteMany({ package_id: id });
      if (origin_branch_ids.length > 0) {
        const obDocs = origin_branch_ids.map(item => {
          const branchId = typeof item === 'string' ? item : item.branch_id;
          const customPrice = typeof item === 'object' && item.custom_base_price ? Number(item.custom_base_price) : Number(updatedPackage.base_price_per_person) || 0;
          const distance = typeof item === 'object' && item.estimated_distance_km ? Number(item.estimated_distance_km) : 0;
          return {
            id: crypto.randomUUID(),
            package_id: id,
            branch_id: branchId,
            custom_base_price: customPrice,
            estimated_distance_km: distance,
            is_available: true
          };
        }).filter(ob => ob.branch_id);

        if (obDocs.length > 0) {
          await PackageOriginBranch.insertMany(obDocs);
        }
      }
    }

    // Sync Cover Media if provided, or remove if cleared
    if (cover_image_url !== undefined) {
      if (cover_image_url && cover_image_url.trim()) {
        await PackageMedia.findOneAndUpdate(
          { package_id: id, is_cover_image: true },
          {
            $set: {
              media_url: cover_image_url.trim(),
              media_type: 'image',
              display_order: 1
            },
            $setOnInsert: { id: crypto.randomUUID() }
          },
          { upsert: true, new: true }
        );
      } else {
        await PackageMedia.deleteMany({ package_id: id, is_cover_image: true });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Expedition '${updatedPackage.title}' updated successfully.`,
      package: updatedPackage
    });
  } catch (error) {
    console.error('[OwnerController] updatePackage error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to update expedition.' });
  }
};

// 14.5 PUT /api/owner/packages/:id/status - Quick Toggle Active/Draft Status
exports.updatePackageStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (is_active === undefined) {
      return res.status(400).json({ success: false, message: 'Status field (is_active: boolean) is required.' });
    }

    const pkg = await Package.findOneAndUpdate(
      { id },
      { $set: { is_active: Boolean(is_active) } },
      { new: true }
    );

    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `Expedition '${pkg.title}' is now ${pkg.is_active ? 'ACTIVE & PUBLISHED' : 'DRAFT / INACTIVE'}.`,
      package: pkg
    });
  } catch (error) {
    console.error('[OwnerController] updatePackageStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update expedition status.' });
  }
};

// 14.6 DELETE /api/owner/packages/:id - Delete with Active Booking Collision Guard
exports.deletePackage = async (req, res) => {
  try {
    const { id } = req.params;

    const pkg = await Package.findOne({ id });
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

    // Active Booking Collision Guard: Block deletion if confirmed or in-progress bookings exist
    const activeBookings = await PackageBooking.find({
      package_id: id,
      booking_status: { $in: ['confirmed', 'in_progress'] }
    }).lean();

    if (activeBookings && activeBookings.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Safety Protection Guard: Cannot delete '${pkg.title}' because there are ${activeBookings.length} active reservation(s) confirmed or in-progress. Please cancel or complete all active reservations before deleting this expedition.`
      });
    }

    // Cascade delete all associated children
    await Promise.all([
      PackageItinerary.deleteMany({ package_id: id }),
      PackageDepartureSlot.deleteMany({ package_id: id }),
      PackageEligibleVehicle.deleteMany({ package_id: id }),
      PackageOriginBranch.deleteMany({ package_id: id }),
      PackageMedia.deleteMany({ package_id: id }),
      Package.deleteOne({ id })
    ]);

    return res.status(200).json({
      success: true,
      message: `Expedition package '${pkg.title}' and all associated itineraries, slots, and mappings deleted successfully.`
    });
  } catch (error) {
    console.error('[OwnerController] deletePackage error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete expedition package.' });
  }
};

// =========================================================================
// 15. CURATED BOOKING & EXPEDITION ADD-ONS MANAGEMENT (FULL CRUD)
// =========================================================================

// 15.1 GET /api/owner/addons - List all add-ons with usage metrics
exports.getAddOns = async (req, res) => {
  try {
    const addons = await PackageGearAddOn.find().sort({ created_at: -1 }).lean();

    // Calculate usage statistics for each add-on
    const bookingAddOns = await PackageBookingAddOn.find().lean();

    const enriched = addons.map(addon => {
      const uses = bookingAddOns.filter(b => b.add_on_id === addon.id);
      const timesBooked = uses.length;
      const totalUnitsRented = uses.reduce((acc, u) => acc + (u.quantity || 1), 0);
      const totalRevenue = uses.reduce((acc, u) => acc + ((u.unit_price || addon.daily_rental_rate) * (u.quantity || 1)), 0);

      return {
        ...addon,
        times_booked: timesBooked,
        total_units_rented: totalUnitsRented,
        total_revenue_generated: totalRevenue
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      addons: enriched
    });
  } catch (error) {
    console.error('[OwnerController] getAddOns error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch add-ons.' });
  }
};

// 15.2 POST /api/owner/addons - Create new Add-on
exports.createAddOn = async (req, res) => {
  try {
    const {
      item_name,
      category,
      daily_rental_rate,
      description,
      icon_name,
      is_available
    } = req.body;

    if (!item_name || !item_name.trim()) {
      return res.status(400).json({ success: false, message: 'Add-on item name is required.' });
    }

    if (daily_rental_rate === undefined || daily_rental_rate < 0) {
      return res.status(400).json({ success: false, message: 'Valid daily rental rate (>= 0) is required.' });
    }

    // Check duplicate
    const existing = await PackageGearAddOn.findOne({ item_name: item_name.trim() });
    if (existing) {
      return res.status(409).json({ success: false, message: `An add-on named '${item_name.trim()}' already exists.` });
    }

    const newAddon = await PackageGearAddOn.create({
      id: crypto.randomUUID(),
      item_name: item_name.trim(),
      category: category || 'outdoor',
      daily_rental_rate: Number(daily_rental_rate),
      description: description ? description.trim() : '',
      icon_name: icon_name ? icon_name.trim() : '⛺',
      is_available: is_available !== undefined ? Boolean(is_available) : true
    });

    return res.status(201).json({
      success: true,
      message: `Add-on '${newAddon.item_name}' created successfully.`,
      addon: newAddon
    });
  } catch (error) {
    console.error('[OwnerController] createAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create add-on.' });
  }
};

// 15.3 PUT /api/owner/addons/:id - Update Add-on
exports.updateAddOn = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      item_name,
      category,
      daily_rental_rate,
      description,
      icon_name,
      is_available
    } = req.body;

    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    if (item_name && item_name.trim() !== addon.item_name) {
      const duplicate = await PackageGearAddOn.findOne({ item_name: item_name.trim(), id: { $ne: id } });
      if (duplicate) {
        return res.status(409).json({ success: false, message: `An add-on named '${item_name.trim()}' already exists.` });
      }
      addon.item_name = item_name.trim();
    }

    if (category) addon.category = category;
    if (daily_rental_rate !== undefined) addon.daily_rental_rate = Number(daily_rental_rate);
    if (description !== undefined) addon.description = description ? description.trim() : '';
    if (icon_name !== undefined) addon.icon_name = icon_name ? icon_name.trim() : '⛺';
    if (is_available !== undefined) addon.is_available = Boolean(is_available);

    await addon.save();

    return res.status(200).json({
      success: true,
      message: `Add-on '${addon.item_name}' updated successfully.`,
      addon
    });
  } catch (error) {
    console.error('[OwnerController] updateAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update add-on.' });
  }
};

// 15.4 PUT /api/owner/addons/:id/status - Quick Toggle Availability Status
exports.toggleAddOnStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_available } = req.body;

    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    addon.is_available = is_available !== undefined ? Boolean(is_available) : !addon.is_available;
    await addon.save();

    return res.status(200).json({
      success: true,
      message: `Add-on '${addon.item_name}' is now ${addon.is_available ? 'Available' : 'Unavailable'}.`,
      addon
    });
  } catch (error) {
    console.error('[OwnerController] toggleAddOnStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update add-on status.' });
  }
};

// 15.5 DELETE /api/owner/addons/:id - Delete Add-on with safety guard
exports.deleteAddOn = async (req, res) => {
  try {
    const { id } = req.params;

    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    // Safety guard: check if used in active bookings
    const activeUsage = await PackageBookingAddOn.findOne({ add_on_id: id });
    if (activeUsage) {
      return res.status(400).json({
        success: false,
        message: `Safety Guard: Add-on '${addon.item_name}' cannot be permanently deleted because it has historical booking records. You can toggle its status to 'Unavailable' instead.`
      });
    }

    await PackageGearAddOn.deleteOne({ id });

    return res.status(200).json({
      success: true,
      message: `Add-on '${addon.item_name}' deleted successfully.`
    });
  } catch (error) {
    console.error('[OwnerController] deleteAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete add-on.' });
  }
};
