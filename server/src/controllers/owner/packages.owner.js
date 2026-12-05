const crypto = require('crypto');
const {
  VehicleModel,
  Branch,
  Package,
  PackageItinerary,
  PackageDepartureSlot,
  PackageEligibleVehicle,
  PackageMedia,
  PackageOriginBranch,
  PackageBooking
} = require('../../models');

function parseListField(value, delimiter = '\n') {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string') return value.split(delimiter).map(s => s.trim()).filter(Boolean);
  return [];
}

function buildItineraryDocs(packageId, itineraries) {
  return itineraries.map((it, idx) => ({
    id: it.id || crypto.randomUUID(),
    package_id: packageId,
    day_number: parseInt(it.day_number, 10) || idx + 1,
    day_title: it.day_title ? it.day_title.trim() : `Day ${idx + 1}`,
    day_description: it.day_description ? it.day_description.trim() : '',
    start_point: it.start_point ? it.start_point.trim() : '',
    end_point: it.end_point ? it.end_point.trim() : '',
    driving_distance_km: Number(it.driving_distance_km) || 0,
    stay_type: it.stay_type || 'hotel',
    meals_included: parseListField(it.meals_included, ',')
  }));
}

function buildEligibleVehicleDocs(packageId, items) {
  return items.map(item => ({
    id: crypto.randomUUID(),
    package_id: packageId,
    vehicle_model_id: typeof item === 'string' ? item : item.vehicle_model_id,
    is_recommended: typeof item === 'object' ? Boolean(item.is_recommended) : false
  })).filter(ev => ev.vehicle_model_id);
}

function buildOriginBranchDocs(packageId, items, defaultPrice) {
  return items.map(item => ({
    id: crypto.randomUUID(),
    package_id: packageId,
    branch_id: typeof item === 'string' ? item : item.branch_id,
    custom_base_price: typeof item === 'object' && item.custom_base_price ? Number(item.custom_base_price) : (Number(defaultPrice) || 0),
    estimated_distance_km: typeof item === 'object' && item.estimated_distance_km ? Number(item.estimated_distance_km) : 0,
    is_available: true
  })).filter(ob => ob.branch_id);
}

exports.getOwnerPackages = async (req, res) => {
  try {
    const packages = await Package.find().sort({ created_at: -1 }).lean();
    const pkgIds = packages.map(p => p.id);

    const [
      mediaList, itineraries, slots, eligibleVehicles,
      vehicleModels, originBranches, allBranches, bookings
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
            model_name: model ? `${model.brand || model.brand_name || ''} ${model.model_name}`.trim() : 'Unknown Model',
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

    return res.status(200).json({ success: true, count: enriched.length, packages: enriched });
  } catch (error) {
    console.error('[OwnerController] getOwnerPackages error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve expeditions catalog.' });
  }
};

exports.getOwnerPackageById = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await Package.findOne({ id }).lean();
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

    const [
      itineraries, slots, eligibleVehicles, vehicleModels,
      originBranches, allBranches, media, bookings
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

    return res.status(200).json({
      success: true,
      package: {
        ...pkg,
        cover_image_url: cover ? cover.media_url : '',
        itineraries,
        departure_slots: slots.map(s => {
          const br = allBranches.find(b => b.id === s.origin_branch_id);
          return { ...s, origin_branch_name: br ? br.branch_name : 'Unknown Hub', origin_city: br ? br.city : '' };
        }),
        eligible_vehicles: eligibleVehicles.map(ev => ({ ...ev, model: vehicleModels.find(vm => vm.id === ev.vehicle_model_id) })),
        origin_branches: originBranches.map(ob => ({ ...ob, branch: allBranches.find(b => b.id === ob.branch_id) || null })),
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

exports.createPackage = async (req, res) => {
  try {
    const {
      title, slug: customSlug, destination_region, duration_days, duration_nights,
      difficulty_level = 'moderate', overview = '', inclusions = [], exclusions = [],
      base_price_per_person, min_travelers = 1, max_travelers = 10,
      is_featured = false, is_active = true, cover_image_url = '',
      itineraries = [], departure_slots = [], eligible_vehicle_model_ids = [], origin_branch_ids = []
    } = req.body;

    if (!title || !destination_region || !duration_days || base_price_per_person === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Title, destination region, duration days, and base price per person are required.'
      });
    }

    let slug = (customSlug || title).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    if (await Package.findOne({ slug })) {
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
      inclusions: parseListField(inclusions),
      exclusions: parseListField(exclusions),
      base_price_per_person: Number(base_price_per_person) || 0,
      min_travelers: parseInt(min_travelers, 10) || 1,
      max_travelers: parseInt(max_travelers, 10) || 10,
      is_featured: Boolean(is_featured),
      is_active: Boolean(is_active)
    });

    if (Array.isArray(itineraries) && itineraries.length > 0) {
      await PackageItinerary.insertMany(buildItineraryDocs(pkgId, itineraries));
    }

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
      if (slotDocs.length > 0) await PackageDepartureSlot.insertMany(slotDocs);
    }

    if (Array.isArray(eligible_vehicle_model_ids) && eligible_vehicle_model_ids.length > 0) {
      const evDocs = buildEligibleVehicleDocs(pkgId, eligible_vehicle_model_ids);
      if (evDocs.length > 0) await PackageEligibleVehicle.insertMany(evDocs);
    }

    if (Array.isArray(origin_branch_ids) && origin_branch_ids.length > 0) {
      const obDocs = buildOriginBranchDocs(pkgId, origin_branch_ids, base_price_per_person);
      if (obDocs.length > 0) await PackageOriginBranch.insertMany(obDocs);
    }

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

exports.updatePackage = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title, slug, destination_region, duration_days, duration_nights,
      difficulty_level, overview, inclusions, exclusions,
      base_price_per_person, min_travelers, max_travelers,
      is_featured, is_active, cover_image_url,
      itineraries, departure_slots, eligible_vehicle_model_ids, origin_branch_ids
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
    if (inclusions !== undefined) updateObj.inclusions = parseListField(inclusions);
    if (exclusions !== undefined) updateObj.exclusions = parseListField(exclusions);
    if (base_price_per_person !== undefined) updateObj.base_price_per_person = Number(base_price_per_person);
    if (min_travelers !== undefined) updateObj.min_travelers = parseInt(min_travelers, 10);
    if (max_travelers !== undefined) updateObj.max_travelers = parseInt(max_travelers, 10);
    if (is_featured !== undefined) updateObj.is_featured = Boolean(is_featured);
    if (is_active !== undefined) updateObj.is_active = Boolean(is_active);

    const updatedPackage = await Package.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });

    if (Array.isArray(itineraries)) {
      await PackageItinerary.deleteMany({ package_id: id });
      if (itineraries.length > 0) {
        await PackageItinerary.insertMany(buildItineraryDocs(id, itineraries));
      }
    }

    if (Array.isArray(departure_slots)) {
      const existingSlots = await PackageDepartureSlot.find({ package_id: id }).lean();
      const submittedSlotIds = departure_slots.map(s => s.id).filter(Boolean);

      for (const es of existingSlots) {
        if (!submittedSlotIds.includes(es.id)) {
          const slotBookingCount = await PackageBooking.countDocuments({ slot_id: es.id });
          if (slotBookingCount === 0) {
            await PackageDepartureSlot.deleteOne({ id: es.id });
          }
        }
      }

      for (const s of departure_slots) {
        if (!s.origin_branch_id || !s.start_date || !s.end_date) continue;
        if (s.id) {
          const prev = existingSlots.find(es => es.id === s.id);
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

    if (Array.isArray(eligible_vehicle_model_ids)) {
      await PackageEligibleVehicle.deleteMany({ package_id: id });
      if (eligible_vehicle_model_ids.length > 0) {
        const evDocs = buildEligibleVehicleDocs(id, eligible_vehicle_model_ids);
        if (evDocs.length > 0) await PackageEligibleVehicle.insertMany(evDocs);
      }
    }

    if (Array.isArray(origin_branch_ids)) {
      await PackageOriginBranch.deleteMany({ package_id: id });
      if (origin_branch_ids.length > 0) {
        const obDocs = buildOriginBranchDocs(id, origin_branch_ids, updatedPackage.base_price_per_person);
        if (obDocs.length > 0) await PackageOriginBranch.insertMany(obDocs);
      }
    }

    if (cover_image_url !== undefined) {
      if (cover_image_url && cover_image_url.trim()) {
        await PackageMedia.findOneAndUpdate(
          { package_id: id, is_cover_image: true },
          {
            $set: { media_url: cover_image_url.trim(), media_type: 'image', display_order: 1 },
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

exports.updatePackageStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    if (is_active === undefined) {
      return res.status(400).json({ success: false, message: 'Status field (is_active: boolean) is required.' });
    }

    const pkg = await Package.findOneAndUpdate({ id }, { $set: { is_active: Boolean(is_active) } }, { new: true });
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

exports.deletePackage = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await Package.findOne({ id });
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Expedition package not found.' });
    }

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
