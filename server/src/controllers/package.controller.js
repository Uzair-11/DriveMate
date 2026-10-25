const mongoose = require('mongoose');
const crypto = require('crypto');
const {
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  Branch,
  VehicleModel,
  Vehicle,
  DrivingLicense,
  User
} = require('../models');

// 1. GET /api/packages - List all active curated road-trip packages
exports.getAllPackages = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const packages = await Package.find({ is_active: true }).lean();
      const mediaList = await PackageMedia.find().sort({ display_order: 1 }).lean();
      const originBranches = await PackageOriginBranch.find({ is_available: true }).lean();
      const allBranches = await Branch.find().lean();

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

// 3. GET /api/packages/:id - Get single package details (Itineraries, Vehicles, Slots, Origins)
exports.getPackageById = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState === 1) {
      const pkg = await Package.findOne({ $or: [{ id }, { slug: id }] }).lean();
      if (!pkg) {
        return res.status(404).json({ success: false, message: 'Road-trip package not found.' });
      }

      // 1. Day-by-Day Itineraries
      const itineraries = await PackageItinerary.find({ package_id: pkg.id }).sort({ day_number: 1 }).lean();

      // 2. Eligible Vehicle Models
      const eligibleMap = await PackageEligibleVehicle.find({ package_id: pkg.id }).lean();
      const vModelIds = eligibleMap.map(em => em.vehicle_model_id);
      const vehicleModels = await VehicleModel.find({ id: { $in: vModelIds } }).lean();

      const eligibleVehicles = vehicleModels.map(vm => {
        const mapping = eligibleMap.find(em => em.vehicle_model_id === vm.id);
        return {
          ...vm,
          is_recommended: mapping ? mapping.is_recommended : false
        };
      });

      // 3. Media Gallery
      const media = await PackageMedia.find({ package_id: pkg.id }).sort({ display_order: 1 }).lean();

      // 4. Origin Branches with specific pricing
      const originMappings = await PackageOriginBranch.find({ package_id: pkg.id, is_available: true }).lean();
      const branchIds = originMappings.map(om => om.branch_id);
      const branches = await Branch.find({ id: { $in: branchIds } }).lean();

      const originBranches = originMappings.map(om => {
        const branchInfo = branches.find(b => b.id === om.branch_id);
        return {
          ...om,
          branch: branchInfo
        };
      });

      // 5. Upcoming Departure Slots
      const departureSlots = await PackageDepartureSlot.find({ package_id: pkg.id, status: { $in: ['available', 'limited'] } })
        .sort({ start_date: 1 })
        .lean();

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
    }
    return res.status(404).json({ success: false, message: 'Package not found.' });
  } catch (error) {
    console.error('[PackageController] getPackageById error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving package details.' });
  }
};

// 4. POST /api/packages/bookings - Book a road-trip package
exports.createPackageBooking = async (req, res) => {
  try {
    const {
      package_id,
      slot_id,
      origin_branch_id,
      assigned_vehicle_id,
      number_of_travelers,
      gear_add_ons, // array of { add_on_id, quantity }
      security_deposit_amount,
      driving_license,
      co_driver_name,
      co_driver_phone,
      special_requests,
      payment_id,
      razorpay_order_id,
      razorpay_signature
    } = req.body;

    const userId = req.user?.id || req.body.user_id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User authentication required.' });
    }

    if (!package_id || !slot_id) {
      return res.status(400).json({ success: false, message: 'Package ID and Departure Slot are required.' });
    }

    const pkg = await Package.findOne({ id: package_id });
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Package not found.' });
    }

    const slot = await PackageDepartureSlot.findOne({ id: slot_id });
    if (!slot) {
      return res.status(404).json({ success: false, message: 'Departure slot not found.' });
    }

    let resolvedBranchId = origin_branch_id || slot.origin_branch_id;
    if (!resolvedBranchId) {
      const orig = await PackageOriginBranch.findOne({ package_id: pkg.id });
      resolvedBranchId = orig ? orig.branch_id : 'hub-baner-main';
    }

    const numTravelers = parseInt(number_of_travelers, 10) || 1;
    if (slot.booked_count + numTravelers > slot.max_capacity) {
      return res.status(400).json({ success: false, message: 'Selected departure slot does not have sufficient capacity.' });
    }

    // Determine Base Price from origin branch or package default
    const originBranch = await PackageOriginBranch.findOne({ package_id, branch_id: resolvedBranchId });
    const basePrice = originBranch ? originBranch.custom_base_price : pkg.base_price_per_person;
    const packageTotal = basePrice * numTravelers;

    // Calculate Gear Add-ons
    let gearTotal = 0;
    const resolvedAddOns = [];
    if (Array.isArray(gear_add_ons) && gear_add_ons.length > 0) {
      for (const item of gear_add_ons) {
        const gearDoc = await PackageGearAddOn.findOne({ id: item.add_on_id });
        if (gearDoc) {
          const qty = parseInt(item.quantity, 10) || 1;
          const cost = gearDoc.daily_rental_rate * pkg.duration_days * qty;
          gearTotal += cost;
          resolvedAddOns.push({
            add_on_id: gearDoc.id,
            quantity: qty,
            unit_price: gearDoc.daily_rental_rate
          });
        }
      }
    }

    // Security deposit (default 5000 for expeditions)
    const depositAmount = security_deposit_amount !== undefined ? Number(security_deposit_amount) : 5000;

    // Statutory 18% GST on travel package
    const taxableAmount = packageTotal + gearTotal;
    const gstAmount = Math.round(taxableAmount * 0.18);
    const finalTotal = taxableAmount + gstAmount + depositAmount;

    // Upsert Driver License Record if submitted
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

    // Allocate physical vehicle if available, ensuring no date-range booking overlap
    const requestedSlotStart = slot.start_date ? new Date(slot.start_date) : null;
    const requestedSlotEnd = slot.end_date ? new Date(slot.end_date) : null;

    let allocatedVehicleId = assigned_vehicle_id || null;

    if (allocatedVehicleId) {
      // If a specific vehicle was explicitly requested, verify existence and check for conflicting active bookings
      const targetVeh = await Vehicle.findOne({ id: allocatedVehicleId });
      if (!targetVeh) {
        return res.status(404).json({ success: false, message: 'Requested vehicle not found in fleet.' });
      }

      if (['maintenance', 'inspection', 'retired', 'inactive'].includes(targetVeh.operational_status)) {
        return res.status(409).json({
          success: false,
          message: `Requested vehicle (${targetVeh.license_plate_number}) is currently in ${targetVeh.operational_status} and cannot be assigned.`
        });
      }

      if (requestedSlotStart && requestedSlotEnd) {
        const conflictingBookings = await PackageBooking.find({
          assigned_vehicle_id: allocatedVehicleId,
          booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
        }).select('id slot_id booking_reference_code').lean();

        if (conflictingBookings.length > 0) {
          const conflictingSlotIds = conflictingBookings.map(b => b.slot_id).filter(Boolean);
          const activeSlots = await PackageDepartureSlot.find({ id: { $in: conflictingSlotIds } }).select('id start_date end_date').lean();

          for (const cb of conflictingBookings) {
            const cs = activeSlots.find(s => s.id === cb.slot_id);
            if (cs && cs.start_date && cs.end_date) {
              const csStart = new Date(cs.start_date);
              const csEnd = new Date(cs.end_date);
              if (csStart < requestedSlotEnd && csEnd > requestedSlotStart) {
                return res.status(409).json({
                  success: false,
                  message: `Requested vehicle (${targetVeh.license_plate_number}) is already committed to an overlapping booking (${cb.booking_reference_code}) during this expedition.`
                });
              }
            }
          }
        }
      }

      await Vehicle.findOneAndUpdate(
        { id: allocatedVehicleId },
        { $set: { operational_status: 'reserved' } }
      );
    } else {
      // Find candidate vehicles that can be assigned to this expedition
      // 1. Check eligible vehicle models for this package
      const eligibleModels = await PackageEligibleVehicle.find({ package_id: pkg.id }).lean();
      const eligibleModelIds = eligibleModels.map(em => em.vehicle_model_id);

      const candidateQuery = {
        operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
      };
      if (eligibleModelIds.length > 0) {
        candidateQuery.model_id = { $in: eligibleModelIds };
      }

      let candidateVehicles = await Vehicle.find(candidateQuery).lean();

      // If no eligible model vehicles found, fall back to any operational fleet vehicle
      if (candidateVehicles.length === 0) {
        candidateVehicles = await Vehicle.find({
          operational_status: { $nin: ['maintenance', 'inspection', 'retired', 'inactive'] }
        }).lean();
      }

      // Prioritize vehicles at the origin hub/branch
      candidateVehicles.sort((a, b) => {
        const aHubMatch = a.branch_id === resolvedBranchId ? 0 : 1;
        const bHubMatch = b.branch_id === resolvedBranchId ? 0 : 1;
        return aHubMatch - bHubMatch;
      });

      // Find overlapping vehicle IDs
      const candidateVehicleIds = candidateVehicles.map(v => v.id);
      const activeOccupyingBookings = await PackageBooking.find({
        assigned_vehicle_id: { $in: candidateVehicleIds },
        booking_status: { $in: ['confirmed', 'in_progress', 'pending'] }
      }).select('id assigned_vehicle_id slot_id booking_reference_code').lean();

      const activeSlotIds = activeOccupyingBookings.map(b => b.slot_id).filter(Boolean);
      const activeSlots = await PackageDepartureSlot.find({
        id: { $in: activeSlotIds }
      }).select('id start_date end_date').lean();

      const overlappingVehicleIds = new Set();
      if (requestedSlotStart && requestedSlotEnd) {
        for (const b of activeOccupyingBookings) {
          const s = activeSlots.find(slotItem => slotItem.id === b.slot_id);
          if (s && s.start_date && s.end_date) {
            const slotStart = new Date(s.start_date);
            const slotEnd = new Date(s.end_date);
            if (slotStart < requestedSlotEnd && slotEnd > requestedSlotStart) {
              overlappingVehicleIds.add(b.assigned_vehicle_id);
            }
          }
        }
      }

      // Select first vehicle free of overlaps
      const chosenVehicle = candidateVehicles.find(v => !overlappingVehicleIds.has(v.id));

      if (chosenVehicle) {
        allocatedVehicleId = chosenVehicle.id;
        await Vehicle.findOneAndUpdate(
          { id: chosenVehicle.id },
          { $set: { operational_status: 'reserved' } }
        );
      }
      // If no fleet vehicle is free of overlaps right now, allocatedVehicleId remains null.
      // The expedition booking is preserved and operations can allocate/reassign via Command Center.
    }

    // Generate unique reference code: DM-EXP-XXXX
    const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
    const bookingRef = `DM-EXP-${randomHex}`;

    // Create Package Booking Record
    const booking = await PackageBooking.create({
      booking_reference_code: bookingRef,
      package_id: pkg.id,
      slot_id: slot.id,
      user_id: userId,
      origin_branch_id: resolvedBranchId,
      assigned_vehicle_id: allocatedVehicleId,
      number_of_travelers: numTravelers,
      total_package_amount: finalTotal,
      security_deposit_amount: depositAmount,
      payment_status: 'paid',
      payment_id: payment_id || null,
      razorpay_order_id: razorpay_order_id || null,
      razorpay_signature: razorpay_signature || null,
      booking_status: 'confirmed',
      special_requests: [
        special_requests,
        co_driver_name ? `Co-Driver: ${co_driver_name} (${co_driver_phone || 'N/A'})` : '',
        payment_id ? `Razorpay TXN: ${payment_id}` : ''
      ].filter(Boolean).join(' | ')
    });

    // Create Booking Add-on records
    if (resolvedAddOns.length > 0) {
      const addOnRecords = resolvedAddOns.map(ao => ({
        package_booking_id: booking.id,
        add_on_id: ao.add_on_id,
        quantity: ao.quantity,
        unit_price: ao.unit_price
      }));
      await PackageBookingAddOn.create(addOnRecords);
    }

    // Update Departure Slot Booked Count & Status
    slot.booked_count += numTravelers;
    if (slot.booked_count >= slot.max_capacity) {
      slot.status = 'full';
    } else if (slot.booked_count >= slot.max_capacity - 2) {
      slot.status = 'limited';
    }
    await slot.save();

    return res.status(201).json({
      success: true,
      message: `Road-trip expedition booked! Reference: ${bookingRef}`,
      booking_reference_code: bookingRef,
      data: booking
    });
  } catch (error) {
    console.error('[PackageController] createPackageBooking error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create package booking.' });
  }
};

// 5. GET /api/packages/bookings/my-bookings - Authenticated user's package bookings
exports.getMyPackageBookings = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    if (mongoose.connection.readyState === 1) {
      const bookings = await PackageBooking.find({ user_id: userId })
        .sort({ created_at: -1 })
        .lean();

      const bookingIds = bookings.map(b => b.id);
      const pkgIds = bookings.map(b => b.package_id);
      const slotIds = bookings.map(b => b.slot_id);
      const branchIds = bookings.map(b => b.origin_branch_id);
      const vehicleIds = bookings.map(b => b.assigned_vehicle_id).filter(Boolean);

      const packages = await Package.find({ id: { $in: pkgIds } }).lean();
      const vehicleModels = await VehicleModel.find({ id: { $in: pkgIds } }).lean();
      const slots = await PackageDepartureSlot.find({ id: { $in: slotIds } }).lean();
      const branches = await Branch.find({ id: { $in: branchIds } }).lean();
      const vehicles = await Vehicle.find({ id: { $in: vehicleIds } }).lean();
      const bookingAddOns = await PackageBookingAddOn.find({ package_booking_id: { $in: bookingIds } }).lean();
      const addOnIds = bookingAddOns.map(ao => ao.add_on_id);
      const gearItems = await PackageGearAddOn.find({ id: { $in: addOnIds } }).lean();

      const standardGearMap = {
        'addon-roof-tent': { name: 'Roof-Top Expedition Tent (2-Person)', description: 'Weatherproof hardshell mounting', rate: 700 },
        'addon-action-cam': { name: 'GoPro 4K Action Camera Kit', description: 'Dashboard mount + 128GB SD Card', rate: 450 },
        'addon-child-seat': { name: 'Child Safety Booster Seat', description: 'ISOFIX crash-tested safety', rate: 300 },
        'addon-helmet': { name: 'Full-Face Adventure Helmets (Pair)', description: 'DOT-certified dual visor', rate: 200 },
        'addon-zero-dep': { name: 'Zero-Depreciation Adventure Protection', description: '100% Comprehensive bumper-to-bumper damage waiver', rate: 499 }
      };

      const enriched = bookings.map(b => {
        let pkg = packages.find(p => p.id === b.package_id);
        const vModel = vehicleModels.find(vm => vm.id === b.package_id);
        const isVehicleRental = (b.booking_reference_code && b.booking_reference_code.startsWith('DM-RENT')) || !!vModel || (!pkg && !packages.some(p => p.id === b.package_id));

        if (!pkg && vModel) {
          pkg = {
            id: vModel.id,
            title: vModel.name || `${vModel.brand} ${vModel.model_name}`,
            destination_region: 'Self-Drive Fleet',
            duration_days: 1,
            duration_nights: 0,
            difficulty_level: 'easy'
          };
        }
        const slot = slots.find(s => s.id === b.slot_id);
        const branch = branches.find(br => br.id === b.origin_branch_id);
        const vehicle = vehicles.find(v => v.id === b.assigned_vehicle_id);

        let rentalDays = 1;
        if (slot && slot.start_date && slot.end_date) {
          const s = new Date(slot.start_date).getTime();
          const e = new Date(slot.end_date).getTime();
          rentalDays = Math.max(1, Math.ceil((e - s) / (1000 * 60 * 60 * 24)));
        }

        let myAddOns = bookingAddOns
          .filter(ao => ao.package_booking_id === b.id)
          .map(ao => {
            const gear = gearItems.find(g => g.id === ao.add_on_id);
            const stdGear = standardGearMap[ao.add_on_id];
            return {
              ...ao,
              gear_name: gear ? gear.name : (stdGear ? stdGear.name : (ao.add_on_id.replace('addon-', '').replace('-', ' ').toUpperCase())),
              gear_description: gear ? gear.description : (stdGear ? stdGear.description : 'Expedition add-on'),
              category: gear ? gear.category : 'Fleet Add-on'
            };
          });

        // Fallback for pre-existing vehicle rental bookings without explicit addon records
        if (myAddOns.length === 0 && isVehicleRental) {
          const taxable = Math.round((b.total_package_amount - (b.security_deposit_amount || 0)) / 1.18);
          const baseRate = vModel ? (vModel.base_daily_rate || 12725) : 12725;
          const baseTotal = baseRate * rentalDays;
          const diff = taxable - baseTotal;

          if (diff === 1450 * rentalDays) {
            myAddOns = [
              { id: `synth-1-${b.id}`, add_on_id: 'addon-roof-tent', gear_name: 'Roof-Top Expedition Tent (2-Person)', gear_description: 'Weatherproof hardshell mounting', quantity: 1, unit_price: 700 },
              { id: `synth-2-${b.id}`, add_on_id: 'addon-action-cam', gear_name: 'GoPro 4K Action Camera Kit', gear_description: 'Dashboard mount + 128GB SD Card', quantity: 1, unit_price: 450 },
              { id: `synth-3-${b.id}`, add_on_id: 'addon-child-seat', gear_name: 'Child Safety Booster Seat', gear_description: 'ISOFIX crash-tested safety', quantity: 1, unit_price: 300 }
            ];
          } else if (diff === 750 * rentalDays) {
            myAddOns = [
              { id: `synth-2-${b.id}`, add_on_id: 'addon-action-cam', gear_name: 'GoPro 4K Action Camera Kit', gear_description: 'Dashboard mount + 128GB SD Card', quantity: 1, unit_price: 450 },
              { id: `synth-3-${b.id}`, add_on_id: 'addon-child-seat', gear_name: 'Child Safety Booster Seat', gear_description: 'ISOFIX crash-tested safety', quantity: 1, unit_price: 300 }
            ];
          } else if (diff === 700 * rentalDays) {
            myAddOns = [
              { id: `synth-1-${b.id}`, add_on_id: 'addon-roof-tent', gear_name: 'Roof-Top Expedition Tent (2-Person)', gear_description: 'Weatherproof hardshell mounting', quantity: 1, unit_price: 700 }
            ];
          }
        }

        const baseDailyRate = vModel ? (vModel.base_daily_rate || 2899) : 2899;
        const baseRentalAmount = baseDailyRate * rentalDays;

        return {
          ...b,
          is_vehicle_rental: isVehicleRental,
          booking_type: isVehicleRental ? 'vehicle_rental' : 'package_tour',
          vehicle_name: vModel ? (vModel.name || `${vModel.brand} ${vModel.model_name}`) : (pkg ? pkg.title : 'Mahindra Thar Earth Edition AX (O) Hard Top'),
          rental_days: rentalDays,
          base_daily_rate: baseDailyRate,
          base_rental_amount: baseRentalAmount,
          package_id: pkg || { title: isVehicleRental ? (vModel?.name || 'Self-Drive Vehicle') : 'Self-Drive Expedition', destination_region: 'India' },
          package: pkg || null,
          slot_id: slot || null,
          slot: slot || null,
          origin_branch_id: branch || null,
          origin_branch: branch || null,
          assigned_vehicle: vehicle || null,
          add_ons: myAddOns
        };
      });

      return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[PackageController] getMyPackageBookings error:', error);
    return res.status(500).json({ success: false, message: 'Error retrieving your package bookings.' });
  }
};

// 6. POST /api/packages/bookings/:id/cancel - Customer self-service cancellation with refund calculation
exports.cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { cancellation_reason } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    // 1. Fetch booking and enforce strict customer ownership
    const booking = await PackageBooking.findOne({ id });
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    if (booking.user_id !== userId) {
      return res.status(403).json({ success: false, message: 'Access denied: You do not have permission to cancel this booking.' });
    }

    // 2. Validate current booking status eligibility
    if (booking.booking_status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'This reservation is already cancelled.' });
    }

    if (booking.booking_status === 'completed') {
      return res.status(400).json({ success: false, message: 'Completed trips cannot be cancelled.' });
    }

    if (booking.booking_status === 'in_progress') {
      return res.status(400).json({
        success: false,
        message: 'Trips currently in progress cannot be cancelled online. Please contact concierge or road assistance support.'
      });
    }

    if (!['confirmed', 'pending'].includes(booking.booking_status)) {
      return res.status(400).json({
        success: false,
        message: `Bookings with status "${booking.booking_status}" are not eligible for cancellation.`
      });
    }

    // 3. Check schedule & compute refund policy based on hours prior to pickup/start
    let slot = null;
    let hoursBeforePickup = 999; // default ample notice if slot not specified

    if (booking.slot_id) {
      slot = await PackageDepartureSlot.findOne({ id: booking.slot_id });
      if (slot && slot.start_date) {
        const pickupTime = new Date(slot.start_date).getTime();
        const now = Date.now();
        hoursBeforePickup = (pickupTime - now) / (1000 * 60 * 60);

        if (hoursBeforePickup <= 0) {
          return res.status(400).json({
            success: false,
            message: 'Trip scheduled pick-up time has already passed. Online cancellation is no longer available.'
          });
        }
      }
    }

    // Cancellation & Refund Calculation:
    // - Security deposit is 100% refundable on cancellation
    // - >= 24h prior to start: 100% full refund (Standard DriveMate Policy)
    // - < 24h prior to start: 50% rental refund + 100% deposit refund
    const totalPaid = Number(booking.total_package_amount) || 0;
    const securityDeposit = Number(booking.security_deposit_amount) || 0;
    const rentalPaid = Math.max(0, totalPaid - securityDeposit);

    let refundPercentage = 100;
    let refundAmount = totalPaid;
    let deductionFee = 0;

    if (hoursBeforePickup < 24) {
      refundPercentage = 50;
      deductionFee = Math.round(rentalPaid * 0.50);
      refundAmount = (rentalPaid - deductionFee) + securityDeposit;
    }

    // 4. Update Booking Document
    booking.booking_status = 'cancelled';
    booking.refund_amount = refundAmount;
    // Accurate payment status handling:
    // When money was paid by the customer, cancelling the booking queues an operational refund.
    // We mark refund_status as 'pending' (or 'none' if 0 refund) and deposit settlement as 'held'
    // until operations or banking gateway actually executes and credits the payout.
    // payment_status remains as it was ('paid') because funds have not left DriveMate yet.
    booking.refund_status = refundAmount > 0 ? 'pending' : 'none';
    booking.deposit_settlement_status = 'held';
    booking.refund_processed_at = null;

    const reasonNote = cancellation_reason ? `Reason: ${cancellation_reason}. ` : '';
    const policyNote = hoursBeforePickup >= 24
      ? `Full 100% refund calculated (cancelled >24h before trip). Refund queued for operational disbursement.`
      : `50% late-cancellation fee applied (₹${deductionFee} retained; ₹${refundAmount} refund queued).`;

    booking.refund_notes = `${reasonNote}${policyNote}`;
    booking.operator_notes = [
      booking.operator_notes,
      `Cancelled by customer on ${new Date().toISOString()}. ${reasonNote}${policyNote}`
    ].filter(Boolean).join(' | ');

    await booking.save();

    // 5. Release assigned physical vehicle back to 'available' if held
    if (booking.assigned_vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: booking.assigned_vehicle_id, operational_status: { $in: ['reserved', 'rented'] } },
        { $set: { operational_status: 'available' } }
      );
    }

    // 6. Release slot booked capacity if applicable
    if (slot) {
      const travelersToRelease = Number(booking.number_of_travelers) || 1;
      slot.booked_count = Math.max(0, (slot.booked_count || 0) - travelersToRelease);
      if (slot.status === 'full' && slot.booked_count < slot.max_capacity) {
        slot.status = slot.booked_count >= slot.max_capacity - 2 ? 'limited' : 'available';
      }
      await slot.save();
    }

    return res.status(200).json({
      success: true,
      message: `Reservation ${booking.booking_reference_code} has been successfully cancelled. Your eligible refund of ₹${refundAmount.toLocaleString('en-IN')} is pending manual processing and has not yet been sent.`,
      data: {
        booking_id: booking.id,
        booking_reference_code: booking.booking_reference_code,
        booking_status: booking.booking_status,
        refund_amount: refundAmount,
        refund_percentage: refundPercentage,
        deduction_fee: deductionFee,
        refund_status: booking.refund_status,
        refund_notes: booking.refund_notes
      }
    });
  } catch (error) {
    console.error('[PackageController] cancelBooking error:', error);
    return res.status(500).json({ success: false, message: 'Server error while processing booking cancellation.' });
  }
};
