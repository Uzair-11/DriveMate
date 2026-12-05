const crypto = require('crypto');
const {
  Vehicle,
  VehicleModel,
  VehicleCategory,
  Branch,
  PackageDepartureSlot
} = require('../../models');
const { DEFAULT_BRANCHES } = require('./defaults.owner');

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

    return res.status(200).json({
      success: true,
      branch: {
        ...branch,
        vehicle_count: vehicles.length,
        available_vehicles: vehicles.filter(v => v.operational_status === 'available').length,
        rented_vehicles: vehicles.filter(v => v.operational_status === 'rented').length,
        maintenance_vehicles: vehicles.filter(v => v.operational_status === 'maintenance').length,
        stationed_vehicles: enrichedVehicles,
        recent_departures: recentDepartures
      }
    });
  } catch (error) {
    console.error('[OwnerController] getBranchById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve branch hub details.' });
  }
};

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
      maps_url,
      open_time,
      close_time,
      delivery_fee,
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
      code = `${cityPrefix}-${crypto.randomInt(100, 1000)}`;
    }

    const existingCode = await Branch.findOne({ branch_code: code });
    if (existingCode) {
      return res.status(409).json({
        success: false,
        message: `Branch code '${code}' is already assigned to another hub.`
      });
    }

    const newBranch = await Branch.create({
      id: crypto.randomUUID(),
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
      maps_url: maps_url ? String(maps_url).trim() : null,
      open_time: open_time ? String(open_time).trim() : '08:00',
      close_time: close_time ? String(close_time).trim() : '23:00',
      delivery_fee: delivery_fee !== undefined && delivery_fee !== null ? Math.max(0, Number(delivery_fee) || 0) : 0,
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
      maps_url,
      open_time,
      close_time,
      delivery_fee,
      is_active
    } = req.body;

    const existingBranch = await Branch.findOne({ id });
    if (!existingBranch) {
      return res.status(404).json({ success: false, message: 'Branch not found.' });
    }

    const wantsDeactivate = is_active === false || is_active === 'false';
    if (wantsDeactivate) {
      const assignedCount = await Vehicle.countDocuments({ branch_id: id });
      if (assignedCount > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot deactivate '${existingBranch.branch_name}' while ${assignedCount} vehicle(s) are still stationed at this hub. Reassign vehicles first.`
        });
      }
    }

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
    if (maps_url !== undefined) updateObj.maps_url = maps_url ? String(maps_url).trim() : null;
    if (open_time !== undefined) updateObj.open_time = String(open_time || '08:00').trim();
    if (close_time !== undefined) updateObj.close_time = String(close_time || '23:00').trim();
    if (delivery_fee !== undefined) updateObj.delivery_fee = Math.max(0, Number(delivery_fee) || 0);
    if (is_active !== undefined) updateObj.is_active = Boolean(is_active && is_active !== 'false');

    const branch = await Branch.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });
    if (!branch) {
      return res.status(404).json({ success: false, message: 'Branch not found.' });
    }

    const [vehicleCount, availableCount] = await Promise.all([
      Vehicle.countDocuments({ branch_id: id }),
      Vehicle.countDocuments({ branch_id: id, operational_status: 'available' })
    ]);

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
    return res.status(200).json({ success: true, message: `Hub '${branch.branch_name}' successfully removed.` });
  } catch (error) {
    console.error('[OwnerController] deleteBranch error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete branch.' });
  }
};
