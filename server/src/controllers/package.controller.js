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

    // Allocate physical vehicle if available
    let allocatedVehicleId = assigned_vehicle_id || null;
    if (!allocatedVehicleId) {
      const availVeh = await Vehicle.findOne({
        branch_id: resolvedBranchId,
        operational_status: 'available'
      }) || await Vehicle.findOne({ operational_status: 'available' });

      if (availVeh) {
        allocatedVehicleId = availVeh.id;
        availVeh.operational_status = 'reserved';
        await availVeh.save();
      }
    } else {
      await Vehicle.findOneAndUpdate(
        { id: allocatedVehicleId },
        { $set: { operational_status: 'reserved' } }
      );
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
