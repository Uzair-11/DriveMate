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
  PackageGearAddOn,
  ProtectionPlan
} = require('../models');
const { redactVehicleComplianceDocs } = require('../config/imagekit');
const { getOverlappingVehicleIds, findMatchingBranch, resolveVehicleModel } = require('../services/booking.service');
const { calculateRentalDurationDays, getIstNowParts, normalizeIstDateString } = require('../services/pricing.service');
const { DEFAULT_FALLBACK_PLANS, listCustomerAddOnsWithAvailability } = require('../services/addon-inventory.service');

function dedupeSortedImages(rawImages = [], model = {}) {
  const sorted = [...(rawImages || [])].sort((a, b) => {
    const pa = a?.is_primary ? 0 : 1;
    const pb = b?.is_primary ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (Number(a?.display_order) || 999) - (Number(b?.display_order) || 999);
  });
  const seen = new Set();
  const deduped = [];
  for (const img of sorted) {
    const url = String(img?.image_url || '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    deduped.push({
      ...img,
      image_url: url,
      alt_text: img.alt_text || `${model.brand || ''} ${model.model_name || 'Vehicle'} - View ${deduped.length + 1}`.trim()
    });
  }
  if (deduped.length === 0 && model?.thumbnail_url) {
    deduped.push({
      id: `thumb-${model.id || 'model'}`,
      vehicle_model_id: model.id,
      image_url: model.thumbnail_url,
      is_primary: true,
      display_order: 1,
      alt_text: `${model.brand || ''} ${model.model_name || 'Vehicle'} - Primary view`.trim()
    });
  }
  return deduped;
}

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

const hubsData = [
  {
    id: 'a2166e77-40cd-4759-84ab-d3db769136ea',
    name: 'Ahmedabad - Billionaire Street',
    address: 'Billionaire Street, SG Highway, Bodakdev, Ahmedabad 380054',
    city: 'Ahmedabad',
    state: 'Gujarat'
  }
];

exports.getFleet = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }

    const [models, categories, features, modelFeatures, images, physicalVehicles, branches] = await Promise.all([
      VehicleModel.find().lean(),
      VehicleCategory.find().lean(),
      VehicleFeature.find().lean(),
      VehicleModelFeature.find().lean(),
      VehicleImage.find().sort({ display_order: 1 }).lean(),
      Vehicle.find().lean(),
      Branch.find({ is_active: true }).lean()
    ]);

    const {
      hubId,
      hub,
      branch_id,
      pickupDate,
      dropoffDate,
      pickupTime,
      dropoffTime,
      status
    } = req.query;

    const requestedHubRaw = hubId || hub || branch_id || '';
    let matchedHub = null;
    if (requestedHubRaw && String(requestedHubRaw).toLowerCase() !== 'all') {
      matchedHub = await findMatchingBranch(String(requestedHubRaw), { activeOnly: true });
    }

    let overlappingIds = new Set();
    if (pickupDate && dropoffDate && pickupDate < dropoffDate) {
      const { requestedStart, requestedEnd } = calculateRentalDurationDays(
        pickupDate,
        dropoffDate,
        pickupTime || '10:00',
        dropoffTime || '18:00'
      );
      const allVehIds = physicalVehicles.map(v => v.id).filter(Boolean);
      overlappingIds = await getOverlappingVehicleIds({
        candidateVehicleIds: allVehIds,
        requestedStart,
        requestedEnd
      });
    }

    const activeBranchMap = new Map(branches.map(b => [b.id, b]));

    let enrichedFleet = models.map(m => {
      const cat = categories.find(c => c.id === m.category_id);
      const featIds = modelFeatures.filter(mf => mf.vehicle_model_id === m.id).map(mf => mf.feature_id);
      const mFeatures = features.filter(f => featIds.includes(f.id)).map(f => f.feature_name);
      const mImages = dedupeSortedImages(images.filter(img => img.vehicle_model_id === m.id), m);
      const modelVehicles = physicalVehicles.filter(v =>
        v.model_id === m.id &&
        v.branch_id &&
        activeBranchMap.has(v.branch_id) &&
        !['retired', 'inactive'].includes(v.operational_status)
      );
      const availableVehicles = modelVehicles.filter(v =>
        !['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(v.operational_status) &&
        !overlappingIds.has(v.id)
      );

      const stationedBranches = branches
        .map(b => {
          const atBranch = modelVehicles.filter(v => v.branch_id === b.id);
          if (atBranch.length === 0) return null;
          const freeAtBranch = atBranch.filter(v =>
            !['maintenance', 'inspection', 'retired', 'inactive', 'rented'].includes(v.operational_status) &&
            !overlappingIds.has(v.id)
          );
          return {
            id: b.id,
            name: b.branch_name,
            branch_code: b.branch_code,
            city: b.city,
            state: b.state,
            address: b.street_address || `${b.city}, ${b.state}`,
            contact_phone: b.contact_phone || '+91 7984622267',
            maps_url: b.maps_url || null,
            latitude: b.latitude ?? null,
            longitude: b.longitude ?? null,
            open_time: b.open_time || '08:00',
            close_time: b.close_time || '23:00',
            delivery_fee: Number(b.delivery_fee || 0),
            totalCount: atBranch.length,
            availableCount: freeAtBranch.length
          };
        })
        .filter(Boolean);

      const assignedBranchIds = stationedBranches.map(b => b.id);
      const targetHubStats = matchedHub
        ? stationedBranches.find(b => b.id === matchedHub.id) || null
        : null;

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
        rating: null,
        reviewCount: 0,
        specs: {
          seats: m.seating_capacity,
          drivetrain: m.drivetrain,
          transmission: m.transmission_type.toUpperCase(),
          fuelType: m.fuel_type.toUpperCase(),
          storage: m.luggage_capacity,
          engineCapacityCc: m.engine_capacity_cc
        },
        features: mFeatures,
        availableFleetCount: targetHubStats ? targetHubStats.availableCount : availableVehicles.length,
        totalFleetCount: targetHubStats ? targetHubStats.totalCount : modelVehicles.length,
        availableBranches: assignedBranchIds,
        branchIds: assignedBranchIds,
        stationedBranches,
        badge: m.base_daily_rate > 3500 ? 'Executive Premium' : (m.drivetrain === '4WD' ? 'Trending 4x4' : 'Explorer Choice')
      };
    });

    if (String(req.query.includeEmpty || '').toLowerCase() !== 'true') {
      enrichedFleet = enrichedFleet.filter(m => m.totalFleetCount > 0);
    }

    if (requestedHubRaw && String(requestedHubRaw).toLowerCase() !== 'all') {
      if (!matchedHub) {
        enrichedFleet = [];
      } else {
        enrichedFleet = enrichedFleet.filter(m => m.branchIds.includes(matchedHub.id));
      }
    }

    if (String(status || '').toLowerCase() === 'available') {
      enrichedFleet = enrichedFleet.filter(m => m.availableFleetCount > 0);
    }

    return res.status(200).json({ success: true, count: enrichedFleet.length, data: enrichedFleet });
  } catch (error) {
    console.error('[FleetController] getFleet error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving fleet.' });
  }
};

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

// GET /api/fleet/protection-plans
exports.getProtectionPlans = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1 || Boolean(ProtectionPlan?.find?._isMockFunction)) {
      const plans = await ProtectionPlan.find({ is_active: true })
        .sort({ is_default: -1, sort_order: 1, created_at: 1 })
        .lean();
      if (Array.isArray(plans) && plans.length > 0) {
        return res.status(200).json({ success: true, count: plans.length, data: plans });
      }
    }
    return res.status(200).json({
      success: true,
      count: DEFAULT_FALLBACK_PLANS.length,
      data: DEFAULT_FALLBACK_PLANS
    });
  } catch (error) {
    console.error('[FleetCatalogController] getProtectionPlans error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch protection plans.' });
  }
};

// GET /api/fleet/addons?branch_id=&from=&to=&vehicle_type=
exports.getAddOns = async (req, res) => {
  try {
    const branchId = req.query.branch_id || req.query.hub_id || null;
    const fromDate = req.query.from || req.query.from_date || req.query.pickup_date || null;
    const toDate = req.query.to || req.query.to_date || req.query.dropoff_date || null;
    const vehicleType = req.query.vehicle_type || req.query.category || null;

    if (mongoose.connection.readyState === 1 || Boolean(PackageGearAddOn?.find?._isMockFunction)) {
      const addons = await listCustomerAddOnsWithAvailability({
        branchId,
        fromDate,
        toDate,
        vehicleType
      });
      return res.status(200).json({ success: true, count: addons.length, data: addons });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[FleetCatalogController] getAddOns error:', error);
    return res.status(500).json({ success: false, message: 'Could not fetch add-ons.' });
  }
};

exports.getVehicleById = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState !== 1) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
    }

    const model = await VehicleModel.findOne({ id }).lean();
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
    }

    const [category, modelFeatures, images, physicalVehicles, activeBranches] = await Promise.all([
      VehicleCategory.findOne({ id: model.category_id }).lean(),
      VehicleModelFeature.find({ vehicle_model_id: model.id }).lean(),
      VehicleImage.find({ vehicle_model_id: model.id }).sort({ is_primary: -1, display_order: 1 }).lean(),
      Vehicle.find({ model_id: model.id, operational_status: { $nin: ['retired', 'inactive'] } }).lean(),
      Branch.find({ is_active: true }).lean()
    ]);

    const branchMap = new Map(activeBranches.map(b => [b.id, b]));
    const featureIds = modelFeatures.map(mf => mf.feature_id);
    const features = await VehicleFeature.find({ id: { $in: featureIds } }).lean();

    const enrichedPhysicalVehicles = physicalVehicles
      .filter(v => v.branch_id && branchMap.has(v.branch_id))
      .map(v => {
        const b = branchMap.get(v.branch_id);
        return {
          ...redactVehicleComplianceDocs(v),
          branch_id: v.branch_id,
          baseHub: v.branch_id,
          branch: {
            id: b.id,
            name: b.branch_name,
            branch_code: b.branch_code,
            city: b.city,
            state: b.state,
            address: b.street_address,
            contact_phone: b.contact_phone || '+91 7984622267',
            maps_url: b.maps_url || null,
            latitude: b.latitude ?? null,
            longitude: b.longitude ?? null,
            open_time: b.open_time || '08:00',
            close_time: b.close_time || '23:00',
            delivery_fee: Number(b.delivery_fee || 0)
          }
        };
      });

    const orderedGallery = dedupeSortedImages(images, model);

    return res.status(200).json({
      success: true,
      data: {
        ...model,
        category,
        rating: null,
        reviewCount: 0,
        features: features.map(f => f.feature_name),
        images: orderedGallery,
        physical_vehicles: enrichedPhysicalVehicles
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving vehicle.' });
  }
};

exports.getPhysicalVehicles = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: true, count: 0, data: [] });
    }

    const { hubId, hub, branch_id, modelId, model_id, status, pickupDate, dropoffDate, pickupTime, dropoffTime } = req.query;
    const requestedHub = hubId || hub || branch_id || '';
    const requestedModel = modelId || model_id || '';

    const filter = {};
    if (requestedHub) {
      const matchedBranch = await findMatchingBranch(String(requestedHub), { activeOnly: true });
      if (!matchedBranch) {
        return res.status(200).json({ success: true, count: 0, data: [] });
      }
      filter.branch_id = matchedBranch.id;
    }
    if (requestedModel) {
      filter.model_id = String(requestedModel).trim();
    }
    if (status) {
      if (String(status).trim() === 'available' && pickupDate && dropoffDate && pickupDate < dropoffDate) {
        filter.operational_status = { $in: ['available', 'reserved'] };
      } else {
        filter.operational_status = String(status).trim();
      }
    } else {
      filter.operational_status = { $nin: ['retired', 'inactive'] };
    }

    const [vehicles, branches, models] = await Promise.all([
      Vehicle.find(filter).lean(),
      Branch.find({ is_active: true }).lean(),
      VehicleModel.find().lean()
    ]);

    const activeBranchMap = new Map(branches.map(b => [b.id, b]));
    const modelMap = new Map(models.map(m => [m.id, m]));

    let overlappingIds = new Set();
    if (pickupDate && dropoffDate && pickupDate < dropoffDate) {
      const { requestedStart, requestedEnd } = calculateRentalDurationDays(
        pickupDate,
        dropoffDate,
        pickupTime || '10:00',
        dropoffTime || '18:00'
      );
      overlappingIds = await getOverlappingVehicleIds({
        candidateVehicleIds: vehicles.map(v => v.id),
        requestedStart,
        requestedEnd
      });
    }

    const filtered = vehicles
      .filter(v => v.branch_id && activeBranchMap.has(v.branch_id))
      .filter(v => !overlappingIds.has(v.id))
      .map(v => {
        const b = activeBranchMap.get(v.branch_id);
        const m = modelMap.get(v.model_id) || null;
        return {
          ...redactVehicleComplianceDocs(v),
          baseHub: v.branch_id,
          branch: {
            id: b.id,
            name: b.branch_name,
            branch_code: b.branch_code,
            city: b.city,
            state: b.state,
            address: b.street_address
          },
          model: m
        };
      });

    return res.status(200).json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not fetch physical fleet.' });
  }
};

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

exports.getRoutes = (req, res) => {
  return res.status(200).json({ success: true, count: scenicRoutesData.length, data: scenicRoutesData });
};

exports.getHubs = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const [branches, vehicles] = await Promise.all([
        Branch.find({ is_active: true }).sort({ city: 1, branch_name: 1 }).lean(),
        Vehicle.find({ operational_status: { $nin: ['retired', 'inactive'] } }).select('branch_id operational_status').lean()
      ]);
      const formatted = branches.map(b => {
        const atBranch = vehicles.filter(v => v.branch_id === b.id);
        return {
          id: b.id,
          name: b.branch_name,
          branch_code: b.branch_code,
          address: b.street_address || `${b.city}, ${b.state}`,
          city: b.city,
          state: b.state,
          contact_phone: b.contact_phone || '+91 7984622267',
          maps_url: b.maps_url || null,
          latitude: b.latitude ?? null,
          longitude: b.longitude ?? null,
          open_time: b.open_time || '08:00',
          close_time: b.close_time || '23:00',
          delivery_fee: Number(b.delivery_fee || 0),
          vehicleCount: atBranch.length,
          availableVehicleCount: atBranch.filter(v => v.operational_status === 'available').length
        };
      });
      return res.status(200).json({ success: true, count: formatted.length, data: formatted });
    }
    return res.status(200).json({ success: true, count: hubsData.length, data: hubsData });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve transit hubs.' });
  }
};

// GET /api/fleet/:modelId/availability-calendar?hub_id=&from=&to=
exports.getModelAvailabilityCalendar = async (req, res) => {
  try {
    const modelId = req.params.modelId || req.params.id;
    const requestedHub = req.query.hub_id || req.query.hub || req.query.branch_id || null;
    const todayIso = getIstNowParts().date;
    const fromIso = normalizeIstDateString(req.query.from) || todayIso;

    const addDays = (isoStr, n) => {
      const base = new Date(`${isoStr}T00:00:00+05:30`);
      return normalizeIstDateString(new Date(base.getTime() + n * 24 * 60 * 60 * 1000));
    };

    const defaultToIso = addDays(fromIso, 90);
    const toIso = normalizeIstDateString(req.query.to) || defaultToIso;

    if (
      mongoose.connection.readyState !== 1 &&
      !VehicleModel?.findOne?._isMockFunction
    ) {
      return res.status(200).json({
        success: true,
        model_id: modelId,
        branch_id: requestedHub || null,
        from: fromIso,
        to: toIso,
        total_units: 0,
        unavailable_dates: [],
        date_availability: {}
      });
    }

    const model = await resolveVehicleModel(modelId);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
    }

    let matchedBranch = null;
    if (requestedHub) {
      matchedBranch = await findMatchingBranch(String(requestedHub), { activeOnly: true });
    }

    const vehicleQuery = {
      model_id: model.id,
      operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
    };
    if (matchedBranch) {
      vehicleQuery.branch_id = matchedBranch.id;
    }

    const units = await Vehicle.find(vehicleQuery).select('id branch_id operational_status').lean();
    const unitIds = (units || []).map(u => u.id);
    if (unitIds.length === 0) {
      return res.status(200).json({
        success: true,
        model_id: model.id,
        branch_id: matchedBranch ? matchedBranch.id : null,
        from: fromIso,
        to: toIso,
        total_units: 0,
        unavailable_dates: [],
        date_availability: {}
      });
    }

    const windowStart = new Date(`${fromIso}T00:00:00+05:30`);
    const windowEnd = new Date(`${toIso}T23:59:59+05:30`);
    const now = new Date();

    const bookings = await PackageBooking.find({
      assigned_vehicle_id: { $in: unitIds },
      booking_status: { $in: ['confirmed', 'in_progress', 'pending'] },
      trip_start_date: { $lte: windowEnd },
      trip_end_date: { $gte: windowStart }
    }).select('assigned_vehicle_id booking_status hold_expires_at trip_start_date trip_end_date').lean();

    const activeBookings = (bookings || []).filter(b =>
      b.booking_status !== 'pending' || (b.hold_expires_at && new Date(b.hold_expires_at) > now)
    );

    const unavailableDates = [];
    const dateAvailability = {};
    const maxSpanDays = 100;
    let cursorIso = fromIso;
    let guard = 0;

    while (cursorIso && cursorIso <= toIso && guard < maxSpanDays) {
      guard += 1;
      const dayStart = new Date(`${cursorIso}T08:00:00+05:30`);
      const dayEnd = new Date(`${cursorIso}T23:00:00+05:30`);
      const busyIds = new Set();
      for (const b of activeBookings) {
        const bStart = new Date(b.trip_start_date);
        const bEnd = new Date(b.trip_end_date);
        if (bStart <= dayEnd && bEnd >= dayStart) {
          busyIds.add(b.assigned_vehicle_id);
        }
      }
      const freeCount = Math.max(0, unitIds.length - busyIds.size);
      dateAvailability[cursorIso] = freeCount;
      if (freeCount === 0) {
        unavailableDates.push(cursorIso);
      }
      cursorIso = addDays(cursorIso, 1);
    }

    return res.status(200).json({
      success: true,
      model_id: model.id,
      branch_id: matchedBranch ? matchedBranch.id : null,
      from: fromIso,
      to: toIso,
      total_units: unitIds.length,
      unavailable_dates: unavailableDates,
      date_availability: dateAvailability
    });
  } catch (error) {
    console.error('[FleetCatalogController] getModelAvailabilityCalendar error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve model availability calendar.' });
  }
};

// GET /api/fleet/:id/availability?hub=&from=&to=
exports.getModelDateAvailability = async (req, res) => {
  try {
    const modelId = req.params.id;
    const requestedHub = req.query.hub || req.query.hub_id || req.query.branch_id || null;
    const fromRaw = req.query.from || req.query.pickup_date || null;
    const toRaw = req.query.to || req.query.dropoff_date || null;
    const pickupTime = req.query.pickup_time || '10:00';
    const dropoffTime = req.query.dropoff_time || '18:00';

    if (
      mongoose.connection.readyState !== 1 &&
      !VehicleModel?.findOne?._isMockFunction
    ) {
      return res.status(200).json({
        success: true,
        model_id: modelId,
        available_units: 0,
        total_units: 0,
        hub_availability: []
      });
    }

    const model = await resolveVehicleModel(modelId);
    if (!model) {
      return res.status(404).json({ success: false, message: 'Vehicle model not found.' });
    }

    const [branches, units] = await Promise.all([
      Branch.find({ is_active: true }).sort({ city: 1, branch_name: 1 }).lean(),
      Vehicle.find({
        model_id: model.id,
        operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
      }).lean()
    ]);

    let overlappingIds = new Set();
    const fromIso = normalizeIstDateString(fromRaw);
    const toIso = normalizeIstDateString(toRaw);
    if (fromIso && toIso && fromIso <= toIso) {
      try {
        const { requestedStart, requestedEnd } = calculateRentalDurationDays(fromIso, toIso, pickupTime, dropoffTime);
        overlappingIds = await getOverlappingVehicleIds({
          candidateVehicleIds: units.map(u => u.id),
          requestedStart,
          requestedEnd
        });
      } catch {
        overlappingIds = new Set();
      }
    }

    const hubAvailability = branches
      .map(b => {
        const branchUnits = units.filter(u => u.branch_id === b.id);
        if (branchUnits.length === 0) return null;
        const availableUnits = branchUnits.filter(u => !overlappingIds.has(u.id));
        return {
          branch_id: b.id,
          name: b.branch_name,
          branch_code: b.branch_code,
          city: b.city,
          state: b.state,
          address: b.street_address || `${b.city}, ${b.state}`,
          contact_phone: b.contact_phone || '+91 7984622267',
          maps_url: b.maps_url || null,
          open_time: b.open_time || '08:00',
          close_time: b.close_time || '23:00',
          delivery_fee: Number(b.delivery_fee || 0),
          total_units: branchUnits.length,
          available_units: availableUnits.length
        };
      })
      .filter(Boolean);

    let matchedHubId = null;
    if (requestedHub) {
      const matched = await findMatchingBranch(String(requestedHub), { activeOnly: true });
      matchedHubId = matched?.id || null;
    }

    const selectedHubEntry = matchedHubId
      ? hubAvailability.find(h => h.branch_id === matchedHubId)
      : (hubAvailability.length === 1 ? hubAvailability[0] : null);

    const availableTotal = selectedHubEntry
      ? selectedHubEntry.available_units
      : hubAvailability.reduce((sum, h) => sum + h.available_units, 0);
    const unitsTotal = selectedHubEntry
      ? selectedHubEntry.total_units
      : hubAvailability.reduce((sum, h) => sum + h.total_units, 0);

    return res.status(200).json({
      success: true,
      model_id: model.id,
      requested_hub_id: matchedHubId,
      from: fromIso,
      to: toIso,
      available_units: availableTotal,
      total_units: unitsTotal,
      hub_availability: hubAvailability
    });
  } catch (error) {
    console.error('[FleetCatalogController] getModelDateAvailability error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve model date availability.' });
  }
};
