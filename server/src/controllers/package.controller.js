const mongoose = require('mongoose');
const {
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageGearAddOn,
  Branch,
  VehicleModel
} = require('../models');
const packageBookingsController = require('./package.bookings.controller');

// 1. GET /api/packages - List all active curated road-trip packages
exports.getAllPackages = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const [packages, mediaList, originBranches, allBranches] = await Promise.all([
        Package.find({ is_active: true }).lean(),
        PackageMedia.find().sort({ display_order: 1 }).lean(),
        PackageOriginBranch.find({ is_available: true }).lean(),
        Branch.find().lean()
      ]);

      const enriched = packages.map(pkg => {
        const coverMedia = mediaList.find(m => m.package_id === pkg.id && m.is_cover_image) || mediaList.find(m => m.package_id === pkg.id);
        const pkgOrigins = originBranches.filter(ob => ob.package_id === pkg.id);
        const originBranchNames = pkgOrigins.map(ob => {
          const b = allBranches.find(br => br.id === ob.branch_id);
          return b ? b.city : 'All Hubs';
        });

        return {
          ...pkg,
          cover_image_url: coverMedia ? coverMedia.media_url : '',
          available_origins: originBranchNames
        };
      });

      return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[PackageController] getAllPackages error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving packages.' });
  }
};

// 2. GET /api/packages/gear-addons - List available expedition gear add-ons
exports.getGearAddOns = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const gear = await PackageGearAddOn.find({ is_available: true }).lean();
      return res.status(200).json({ success: true, count: gear.length, data: gear });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving gear add-ons.' });
  }
};

// 3. GET /api/packages/:id - Get single package details
exports.getPackageById = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState !== 1) {
      return res.status(404).json({ success: false, message: 'Road-trip package not found.' });
    }

    const pkg = await Package.findOne({ $or: [{ id }, { slug: id }] }).lean();
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Road-trip package not found.' });
    }

    const [itineraries, eligibleMap, media, originMappings, departureSlots] = await Promise.all([
      PackageItinerary.find({ package_id: pkg.id }).sort({ day_number: 1 }).lean(),
      PackageEligibleVehicle.find({ package_id: pkg.id }).lean(),
      PackageMedia.find({ package_id: pkg.id }).sort({ display_order: 1 }).lean(),
      PackageOriginBranch.find({ package_id: pkg.id, is_available: true }).lean(),
      PackageDepartureSlot.find({ package_id: pkg.id, status: { $in: ['available', 'limited'] } })
        .sort({ start_date: 1 })
        .lean()
    ]);

    const vModelIds = eligibleMap.map(em => em.vehicle_model_id);
    const branchIds = originMappings.map(om => om.branch_id);
    const [vehicleModels, branches] = await Promise.all([
      VehicleModel.find({ id: { $in: vModelIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean()
    ]);

    const eligibleVehicles = vehicleModels.map(vm => {
      const mapping = eligibleMap.find(em => em.vehicle_model_id === vm.id);
      return { ...vm, is_recommended: mapping ? mapping.is_recommended : false };
    });

    const originBranches = originMappings.map(om => ({
      ...om,
      branch: branches.find(b => b.id === om.branch_id)
    }));

    const enrichedSlots = departureSlots.map(slot => {
      const b = branches.find(br => br.id === slot.origin_branch_id);
      return {
        ...slot,
        origin_branch_name: b ? b.branch_name : 'Main Hub',
        origin_city: b ? b.city : 'India'
      };
    });

    return res.status(200).json({
      success: true,
      data: {
        ...pkg,
        itineraries,
        eligible_vehicles: eligibleVehicles,
        media,
        origin_branches: originBranches,
        departure_slots: enrichedSlots
      }
    });
  } catch (error) {
    console.error('[PackageController] getPackageById error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving package details.' });
  }
};

Object.assign(exports, packageBookingsController);
