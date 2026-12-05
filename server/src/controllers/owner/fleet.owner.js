const crypto = require('crypto');
const {
  User,
  Vehicle,
  VehicleModel,
  VehicleCategory,
  VehicleImage,
  Branch,
  PackageBooking
} = require('../../models');
const { DEFAULT_CATEGORIES, DEFAULT_MODELS, DEFAULT_BRANCHES } = require('./defaults.owner');
const { stripImageKitSignature, signVehicleComplianceDocs } = require('../../config/imagekit');
const { vehicleHasActiveOrUpcomingBookings } = require('../../services/booking.service');
const { recordPricingAudit } = require('../../services/addon-inventory.service');

function buildVehicleFields(body, { isCreate = false } = {}) {
  const fields = {};
  if (body.model_id) fields.model_id = body.model_id;
  const resolvedBranchInput = body.branch_id !== undefined
    ? body.branch_id
    : (body.base_hub !== undefined ? body.base_hub : body.baseHub);
  if (resolvedBranchInput !== undefined) fields.branch_id = resolvedBranchInput;
  if (body.license_plate_number) {
    fields.license_plate_number = body.license_plate_number.replace(/[\s-]/g, '').toUpperCase();
  }
  if (body.vin_number) fields.vin_number = body.vin_number.trim().toUpperCase();
  if (body.color || isCreate) fields.color = body.color || 'Rocky Black';

  const odo = body.current_odometer_reading !== undefined ? body.current_odometer_reading : body.current_odometer_km;
  if (odo !== undefined) fields.current_odometer_reading = Number(odo) || 0;
  else if (isCreate) fields.current_odometer_reading = 0;

  if (body.fuel_level_percentage !== undefined) fields.fuel_level_percentage = Number(body.fuel_level_percentage);
  else if (isCreate) fields.fuel_level_percentage = 100;

  const status = body.operational_status || body.current_status;
  if (status) fields.operational_status = status;
  else if (isCreate) fields.operational_status = 'available';

  if (body.current_yard_location) fields.current_yard_location = body.current_yard_location;
  else if (isCreate) fields.current_yard_location = 'Main Hub';

  // 1. Regulatory & Compliance
  if (body.insurance_policy_number !== undefined) fields.insurance_policy_number = body.insurance_policy_number || '';
  if (body.insurance_expiry_date !== undefined) fields.insurance_expiry_date = body.insurance_expiry_date ? new Date(body.insurance_expiry_date) : null;
  if (body.insurance_doc_url !== undefined) fields.insurance_doc_url = stripImageKitSignature(body.insurance_doc_url || '');
  if (body.permit_type !== undefined) fields.permit_type = body.permit_type;
  else if (isCreate) fields.permit_type = 'AITP (All-India Tourist Permit)';

  const permitNum = body.permit_number !== undefined ? body.permit_number : (body.permit_no ?? body.permitNumber);
  if (permitNum !== undefined) fields.permit_number = permitNum || '';
  if (body.permit_expiry_date !== undefined) fields.permit_expiry_date = body.permit_expiry_date ? new Date(body.permit_expiry_date) : null;
  if (body.permit_doc_url !== undefined) fields.permit_doc_url = stripImageKitSignature(body.permit_doc_url || '');
  if (body.fitness_cert_expiry_date !== undefined) fields.fitness_cert_expiry_date = body.fitness_cert_expiry_date ? new Date(body.fitness_cert_expiry_date) : null;
  if (body.fitness_doc_url !== undefined) fields.fitness_doc_url = stripImageKitSignature(body.fitness_doc_url || '');
  if (body.pollution_cert_expiry_date !== undefined) fields.pollution_cert_expiry_date = body.pollution_cert_expiry_date ? new Date(body.pollution_cert_expiry_date) : null;
  if (body.puc_doc_url !== undefined) fields.puc_doc_url = stripImageKitSignature(body.puc_doc_url || '');
  if (body.rc_doc_url !== undefined) fields.rc_doc_url = stripImageKitSignature(body.rc_doc_url || '');

  // 2. Telematics & Hardware
  if (body.gps_device_imei !== undefined) fields.gps_device_imei = body.gps_device_imei || '';
  if (body.gps_vendor !== undefined) fields.gps_vendor = body.gps_vendor;
  else if (isCreate) fields.gps_vendor = 'Airtel IoT';
  if (body.fastag_tag_id !== undefined) fields.fastag_tag_id = body.fastag_tag_id || '';
  if (body.fastag_bank !== undefined) fields.fastag_bank = body.fastag_bank;
  else if (isCreate) fields.fastag_bank = 'ICICI Bank FASTag';
  if (body.speed_governor_limit_kmh !== undefined) fields.speed_governor_limit_kmh = Number(body.speed_governor_limit_kmh);
  else if (isCreate) fields.speed_governor_limit_kmh = 80;

  // 3. Rental Pricing & Usage Constraints
  if (body.daily_km_limit !== undefined) fields.daily_km_limit = Number(body.daily_km_limit);
  else if (isCreate) fields.daily_km_limit = 300;
  if (body.excess_km_charge !== undefined) fields.excess_km_charge = Number(body.excess_km_charge);
  else if (isCreate) fields.excess_km_charge = 12;
  if (body.late_return_fee_hourly !== undefined) fields.late_return_fee_hourly = Number(body.late_return_fee_hourly);
  else if (isCreate) fields.late_return_fee_hourly = 250;
  if (body.fuel_policy !== undefined) fields.fuel_policy = body.fuel_policy;
  else if (isCreate) fields.fuel_policy = 'same_to_same';

  // 4. Maintenance & Condition Logs
  if (body.next_service_odometer_km !== undefined) fields.next_service_odometer_km = body.next_service_odometer_km ? Number(body.next_service_odometer_km) : null;
  if (body.next_service_due_date !== undefined) fields.next_service_due_date = body.next_service_due_date ? new Date(body.next_service_due_date) : null;

  const dmgLog = body.existing_damage_log !== undefined
    ? body.existing_damage_log
    : (body.damage_log !== undefined ? body.damage_log : (body.remarks !== undefined ? body.remarks : body.inspection_remarks));
  if (dmgLog !== undefined) fields.existing_damage_log = dmgLog;
  else if (isCreate) fields.existing_damage_log = '';

  return fields;
}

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

      const signedVehicle = signVehicleComplianceDocs(v);

      return {
        ...signedVehicle,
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
        category: category ? { id: category.id, name: category.name, slug: category.slug }
          : (model?.category_id ? { id: model.category_id, name: 'Fleet Category' } : { id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders' }),
        branch: branch || { id: v.branch_id, branch_name: 'Main Hub', city: 'India' }
      };
    });

    return res.status(200).json({ success: true, count: enrichedFleet.length, fleet: enrichedFleet });
  } catch (error) {
    console.error('[OwnerController] getFleet error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve fleet list.' });
  }
};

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

    const signedVehicle = signVehicleComplianceDocs(vehicle);

    return res.status(200).json({
      success: true,
      vehicle: {
        ...signedVehicle,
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
        recent_bookings: recentBookings.map(b => ({ ...b, user: users.find(u => u.id === b.user_id) || null }))
      }
    });
  } catch (error) {
    console.error('[OwnerController] getVehicleById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve vehicle details.' });
  }
};

exports.getFleetMeta = async (req, res) => {
  try {
    let [models, branches, categories] = await Promise.all([
      VehicleModel.find().sort({ brand: 1, model_name: 1 }).lean(),
      Branch.find({ is_active: true }).sort({ city: 1, branch_name: 1 }).lean(),
      VehicleCategory.find().sort({ name: 1 }).lean()
    ]);

    if (!categories.length) {
      await VehicleCategory.insertMany(DEFAULT_CATEGORIES).catch(() => {});
      categories = (await VehicleCategory.find().sort({ name: 1 }).lean()) || DEFAULT_CATEGORIES;
      if (!categories.length) categories = DEFAULT_CATEGORIES;
    }
    if (!models.length) {
      await VehicleModel.insertMany(DEFAULT_MODELS).catch(() => {});
      models = (await VehicleModel.find().sort({ brand: 1, model_name: 1 }).lean()) || DEFAULT_MODELS;
      if (!models.length) models = DEFAULT_MODELS;
    }
    if (!branches.length) {
      const anyBranches = await Branch.find().sort({ city: 1, branch_name: 1 }).lean();
      if (!anyBranches.length) {
        await Branch.insertMany(DEFAULT_BRANCHES).catch(() => {});
        branches = (await Branch.find({ is_active: true }).sort({ city: 1, branch_name: 1 }).lean()) || DEFAULT_BRANCHES;
      }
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
        branch_code: b.branch_code,
        city: b.city,
        state: b.state,
        address: b.street_address || b.address,
        is_active: b.is_active !== false
      })),
      categories: categories.map(c => ({ id: c.id, name: c.name, slug: c.slug }))
    });
  } catch (error) {
    console.error('[OwnerController] getFleetMeta error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve fleet metadata.' });
  }
};

exports.createVehicle = async (req, res) => {
  try {
    let { model_id, brand, model_name, category_id, image_url, thumbnail_url, images, branch_id, base_hub, baseHub, license_plate_number, vin_number } = req.body;
    const requestedBranchId = typeof (branch_id ?? base_hub ?? baseHub) === 'string'
      ? String(branch_id ?? base_hub ?? baseHub).trim()
      : '';
    const photoList = Array.isArray(images) && images.length > 0 ? images.filter(Boolean) : (image_url ? [image_url] : []);
    const mainImageUrl = photoList[0] || image_url || thumbnail_url || '/images/fortuner_suv_india.jpg';

    if (!requestedBranchId) {
      return res.status(400).json({ success: false, message: 'Assigned Indian Hub / Base Yard (branch_id) is required.' });
    }
    const targetBranch = await Branch.findOne({ id: requestedBranchId, is_active: true });
    if (!targetBranch) {
      return res.status(400).json({ success: false, message: 'Selected Assigned Hub does not exist or is currently inactive.' });
    }
    if (req.user?.role === 'staff' && req.user?.assigned_branch_id && req.user.assigned_branch_id !== targetBranch.id) {
      return res.status(403).json({ success: false, message: 'Access denied: Operators can only add vehicles to their authorized hub.' });
    }
    if (!license_plate_number) {
      return res.status(400).json({ success: false, message: 'Registration license plate number is required.' });
    }
    if (!vin_number) {
      return res.status(400).json({ success: false, message: 'VIN / Chassis number is required.' });
    }

    const cleanPlate = license_plate_number.replace(/[\s-]/g, '').toUpperCase();
    const cleanVin = vin_number.trim().toUpperCase();

    const existingVehicle = await Vehicle.findOne({ $or: [{ license_plate_number: cleanPlate }, { vin_number: cleanVin }] });
    if (existingVehicle) {
      const isPlate = existingVehicle.license_plate_number === cleanPlate;
      return res.status(409).json({
        success: false,
        message: isPlate
          ? `A vehicle with registration plate ${cleanPlate} already exists in the fleet.`
          : `A vehicle with VIN ${cleanVin} already exists in the fleet.`
      });
    }

    if ((!model_id || model_id === 'new') && brand && model_name) {
      let catId = category_id;
      if (!catId) {
        let defaultCat = await VehicleCategory.findOne({ slug: 'suv-4x4' }) || await VehicleCategory.findOne();
        if (!defaultCat) {
          defaultCat = await VehicleCategory.create({ id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders', slug: 'suv-4x4' });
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
          model_year: Number(req.body.model_year) || 2025,
          category_id: catId,
          transmission_type: req.body.transmission_type || 'automatic',
          fuel_type: req.body.fuel_type || 'diesel',
          drivetrain: req.body.drivetrain || '4WD',
          seating_capacity: Number(req.body.seating_capacity) || 5,
          base_daily_rate: Number(req.body.base_daily_rate) || 3500,
          security_deposit_amount: Number(req.body.security_deposit_amount) || 5000,
          daily_km_limit: req.body.daily_km_limit !== undefined ? Number(req.body.daily_km_limit) : 300,
          excess_km_charge: req.body.excess_km_charge !== undefined ? Number(req.body.excess_km_charge) : 12,
          late_return_fee_hourly: req.body.late_return_fee_hourly !== undefined ? Number(req.body.late_return_fee_hourly) : 250,
          fuel_policy: req.body.fuel_policy || 'same_to_same',
          speed_governor_limit_kmh: req.body.speed_governor_limit_kmh !== undefined ? Number(req.body.speed_governor_limit_kmh) : 80,
          thumbnail_url: mainImageUrl
        });

        for (let idx = 0; idx < photoList.length; idx++) {
          await VehicleImage.create({
            id: crypto.randomUUID(),
            vehicle_model_id: newModelId,
            image_url: photoList[idx],
            is_primary: idx === 0,
            display_order: idx + 1,
            alt_text: Array.isArray(req.body.image_alt_texts) && req.body.image_alt_texts[idx]
              ? String(req.body.image_alt_texts[idx]).trim()
              : `${newModel.brand || ''} ${newModel.model_name || 'Vehicle'} - View ${idx + 1}`.trim()
          }).catch(() => {});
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

    const vehicleFields = buildVehicleFields(req.body, { isCreate: true });
    const newVehicle = await Vehicle.create({
      ...vehicleFields,
      id: crypto.randomUUID(),
      model_id,
      branch_id: targetBranch.id,
      license_plate_number: cleanPlate,
      vin_number: cleanVin
    });

    const model = await VehicleModel.findOne({ id: model_id }).lean();
    const branch = typeof targetBranch.toObject === 'function' ? targetBranch.toObject() : targetBranch;
    const category = model ? await VehicleCategory.findOne({ id: model.category_id }).lean() : null;

    return res.status(201).json({
      success: true,
      message: `Vehicle ${model?.brand || ''} ${model?.model_name || ''} (${cleanPlate}) registered and added to fleet!`,
      vehicle: {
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
      }
    });
  } catch (error) {
    console.error('[OwnerController] createVehicle error:', error);
    return res.status(500).json({ success: false, message: 'Server error creating vehicle in fleet.' });
  }
};

exports.updateVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const existingVehicle = await Vehicle.findOne({ id });
    if (!existingVehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found in fleet.' });
    }

    const updateObj = buildVehicleFields(req.body, { isCreate: false });
    if (updateObj.branch_id !== undefined) {
      const requestedBranchId = typeof updateObj.branch_id === 'string' ? updateObj.branch_id.trim() : '';
      if (!requestedBranchId) {
        return res.status(400).json({
          success: false,
          message: 'Assigned Indian Hub / Base Yard (branch_id) is required and cannot be cleared.'
        });
      }
      const nextBranch = await Branch.findOne({ id: requestedBranchId, is_active: true });
      if (!nextBranch) {
        return res.status(400).json({
          success: false,
          message: 'Selected Assigned Hub does not exist or is currently inactive.'
        });
      }

      if (requestedBranchId !== existingVehicle.branch_id) {
        if (req.user && req.user.role && !['owner', 'admin'].includes(req.user.role)) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: Only Operations Admin or Executive Owner can change a vehicle Base Hub.'
          });
        }
        if (['rented', 'reserved'].includes(existingVehicle.operational_status)) {
          return res.status(409).json({
            success: false,
            message: `Cannot change Base Hub for ${existingVehicle.license_plate_number} while vehicle status is ${existingVehicle.operational_status.toUpperCase()}.`
          });
        }
        const bookingGuard = await vehicleHasActiveOrUpcomingBookings(existingVehicle.id);
        if (bookingGuard.blocked) {
          const ref = bookingGuard.blockingBooking?.booking_reference_code || 'active booking';
          return res.status(409).json({
            success: false,
            message: `Cannot change Base Hub for ${existingVehicle.license_plate_number} while it has active or upcoming booking (${ref}).`
          });
        }
        const transferReason = typeof (req.body.transfer_reason ?? req.body.hub_change_reason ?? req.body.reason) === 'string'
          ? String(req.body.transfer_reason ?? req.body.hub_change_reason ?? req.body.reason).trim()
          : '';
        if (!transferReason) {
          return res.status(400).json({
            success: false,
            message: `A transfer reason (transfer_reason) is required when changing Base Hub for ${existingVehicle.license_plate_number}.`
          });
        }
        req._pendingHubTransferAudit = {
          oldBranchId: existingVehicle.branch_id,
          newBranchId: nextBranch.id,
          reason: transferReason
        };
      }
      updateObj.branch_id = nextBranch.id;
    }

    const vehicle = await Vehicle.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found in fleet.' });
    }

    if (req._pendingHubTransferAudit) {
      await recordPricingAudit({
        entityType: 'vehicle_hub',
        entityId: vehicle.id,
        branchId: req._pendingHubTransferAudit.newBranchId,
        action: 'vehicle_base_hub_transferred',
        user: req.user,
        fieldChanged: 'branch_id',
        oldValue: req._pendingHubTransferAudit.oldBranchId,
        newValue: req._pendingHubTransferAudit.newBranchId,
        reason: req._pendingHubTransferAudit.reason
      });
    }

    const {
      brand, model_name, category_id, model_year, drivetrain, seating_capacity,
      base_daily_rate, security_deposit_amount, transmission_type, fuel_type,
      image_url, images, daily_km_limit, excess_km_charge, late_return_fee_hourly,
      fuel_policy, speed_governor_limit_kmh
    } = req.body;

    const photoList = Array.isArray(images) && images.length > 0 ? images.filter(Boolean) : (image_url ? [image_url] : []);
    const mainImageUrl = photoList[0] || image_url;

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
            display_order: idx + 1,
            alt_text: Array.isArray(req.body.image_alt_texts) && req.body.image_alt_texts[idx]
              ? String(req.body.image_alt_texts[idx]).trim()
              : `Vehicle Gallery - View ${idx + 1}`
          }).catch(() => {});
        }
      }
    }

    const [model, branch] = await Promise.all([
      VehicleModel.findOne({ id: vehicle.model_id }).lean(),
      vehicle.branch_id ? Branch.findOne({ id: vehicle.branch_id }).lean() : null
    ]);
    const category = model ? await VehicleCategory.findOne({ id: model.category_id }).lean() : null;

    return res.status(200).json({
      success: true,
      message: `Vehicle ${vehicle.license_plate_number} updated successfully.`,
      vehicle: {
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
      }
    });
  } catch (error) {
    console.error('[OwnerController] updateVehicle error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update vehicle.' });
  }
};

exports.deleteVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const vehicle = await Vehicle.findOne({ id });
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }
    if (vehicle.operational_status === 'rented') {
      return res.status(400).json({
        success: false,
        message: `Safety Protection Guard: Cannot delete vehicle ${vehicle.license_plate_number} while currently rented on an active trip.`
      });
    }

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

    const vehicle = await Vehicle.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });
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
