const crypto = require('crypto');
const mongoose = require('mongoose');
const {
  RoadsideEmergencyDispatch,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketMessage,
  PackageBooking,
  Vehicle,
  VehicleModel,
  Branch,
  User
} = require('../models');

// --- Helper: Build robust query matching id (UUID), ticket_number, or _id ---
function buildDispatchQuery(identifier) {
  if (!identifier) return { id: null };
  const conditions = [{ id: identifier }, { ticket_number: identifier }];
  if (mongoose.isValidObjectId(identifier)) {
    conditions.push({ _id: identifier });
  }
  return { $or: conditions };
}

// --- Helper: Haversine Distance in Kilometers ---
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

// 1. GET /api/sos/active-rental - Retrieve currently active rental for logged-in user
exports.getActiveRental = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    // Find confirmed or in-progress booking
    const activeBooking = await PackageBooking.findOne({
      user_id: userId,
      booking_status: { $in: ['confirmed', 'in_progress'] }
    }).sort({ created_at: -1 }).lean();

    if (!activeBooking) {
      return res.status(200).json({
        success: true,
        has_active_rental: false,
        booking: null,
        vehicle: null
      });
    }

    let vehicle = null;
    let model = null;
    if (activeBooking.assigned_vehicle_id) {
      vehicle = await Vehicle.findOne({ id: activeBooking.assigned_vehicle_id }).lean();
      if (vehicle && vehicle.model_id) {
        model = await VehicleModel.findOne({ id: vehicle.model_id }).lean();
      }
    }

    let branch = null;
    if (activeBooking.origin_branch_id) {
      branch = await Branch.findOne({ id: activeBooking.origin_branch_id }).lean();
    }

    return res.status(200).json({
      success: true,
      has_active_rental: true,
      booking: {
        id: activeBooking.id,
        booking_reference_code: activeBooking.booking_reference_code,
        booking_status: activeBooking.booking_status,
        origin_branch_id: activeBooking.origin_branch_id,
        branch_name: branch ? branch.branch_name : 'Primary Transit Hub'
      },
      vehicle: vehicle ? {
        id: vehicle.id,
        license_plate_number: vehicle.license_plate_number,
        color: vehicle.color,
        model_name: model ? `${model.brand} ${model.model_name}` : 'Rental SUV',
        seating_capacity: model ? model.seating_capacity : 5,
        category_id: model ? model.category_id : null,
        fuel_level: vehicle.fuel_level_percentage,
        odometer: vehicle.current_odometer_reading
      } : null
    });
  } catch (error) {
    console.error('[SosController] getActiveRental error:', error);
    return res.status(500).json({ success: false, message: 'Failed to inspect active rental.' });
  }
};

// 2. POST /api/sos/raise - Customer raises an SOS breakdown request
exports.raiseSos = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const {
      booking_id,
      vehicle_id,
      incident_type,
      incident_description,
      gps_latitude,
      gps_longitude,
      location_address
    } = req.body;

    if (!location_address && gps_latitude == null) {
      return res.status(400).json({
        success: false,
        message: 'Please provide either GPS coordinates or a highway location address.'
      });
    }

    // 1. Resolve Booking and Vehicle
    let targetBooking = null;
    let targetVehicle = null;
    let targetModel = null;

    if (booking_id) {
      targetBooking = await PackageBooking.findOne({ id: booking_id }).lean();
    } else {
      targetBooking = await PackageBooking.findOne({
        user_id: userId,
        booking_status: { $in: ['confirmed', 'in_progress'] }
      }).sort({ created_at: -1 }).lean();
    }

    const finalVehicleId = vehicle_id || (targetBooking ? targetBooking.assigned_vehicle_id : null);
    if (finalVehicleId) {
      targetVehicle = await Vehicle.findOne({ id: finalVehicleId }).lean();
      if (targetVehicle && targetVehicle.model_id) {
        targetModel = await VehicleModel.findOne({ id: targetVehicle.model_id }).lean();
      }
    }

    // 2. Resolve Assistance Hub & Calculate Distance
    const branches = await Branch.find({ is_active: true }).lean();
    let designatedBranch = null;
    let minDistance = null;

    const lat = Number(gps_latitude);
    const lng = Number(gps_longitude);
    const hasValidGps = !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

    if (hasValidGps && branches.length > 0) {
      for (const b of branches) {
        if (b.latitude != null && b.longitude != null) {
          const dist = calculateDistanceKm(lat, lng, b.latitude, b.longitude);
          if (dist != null && (minDistance == null || dist < minDistance)) {
            minDistance = dist;
            designatedBranch = b;
          }
        }
      }
    }

    // Fallback branch if GPS is unavailable or no coordinates matched
    if (!designatedBranch) {
      if (targetBooking && targetBooking.origin_branch_id) {
        designatedBranch = await Branch.findOne({ id: targetBooking.origin_branch_id }).lean();
      }
      if (!designatedBranch) {
        designatedBranch = branches[0] || await Branch.findOne();
      }
    }

    // 3. Zone Classification Logic
    // Rule:
    // - 0 to 50 km: Standard coverage -> proceed with standard replacement
    // - >50 to 60 km: Buffer zone -> send for availability check & operational review
    // - >60 km: Outside coverage -> apply out-of-range refund and compensation policy
    // - GPS error / unavailable: Manual verification (never auto-reject!)
    let coverageZone = 'standard';
    let initialCaseStatus = 'location_verified';
    let zoneMessage = '';

    if (!hasValidGps) {
      coverageZone = 'manual_verification';
      initialCaseStatus = 'review_pending';
      minDistance = 0;
      zoneMessage = 'GPS coordinates unavailable. Request routed for immediate manual location verification by operations.';
    } else if (minDistance <= 50) {
      coverageZone = 'standard';
      initialCaseStatus = 'location_verified';
      zoneMessage = `Within Standard Assistance Coverage (${minDistance} km from ${designatedBranch.branch_name}). Replacement dispatch initiated.`;
    } else if (minDistance > 50 && minDistance <= 60) {
      coverageZone = 'buffer';
      initialCaseStatus = 'review_pending';
      zoneMessage = `Buffer Zone (${minDistance} km from ${designatedBranch.branch_name}). Case submitted for operational feasibility & staff review.`;
    } else {
      coverageZone = 'out_of_range';
      initialCaseStatus = 'refund_pending';
      zoneMessage = `Outside Standard Assistance Coverage (${minDistance} km from ${designatedBranch.branch_name}). Out-of-range resolution & refund policy applies.`;
    }

    // 4. Generate Unique SOS Ticket Number
    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const ticketNumber = `SOS-2026-${randomHex}`;

    // 5. Create Support Ticket (Urgent Priority)
    const roadsideCategory = await SupportTicketCategory.findOne({ slug: 'roadside-assistance' })
      || await SupportTicketCategory.findOne();

    const supportTicket = await SupportTicket.create({
      ticket_number: ticketNumber,
      user_id: userId,
      category_id: roadsideCategory ? roadsideCategory.id : 'roadside-cat',
      booking_id: targetBooking ? targetBooking.id : null,
      vehicle_id: finalVehicleId || null,
      subject: `🚨 HIGHWAY SOS: ${(incident_type || 'BREAKDOWN').toUpperCase()}`,
      description: `Breakdown reported at ${location_address || 'Highway GPS Location'}. Distance from ${designatedBranch ? designatedBranch.branch_name : 'Hub'}: ${minDistance} km [${coverageZone.toUpperCase()}]. Notes: ${incident_description || 'None'}`,
      channel: 'web',
      priority: 'urgent',
      status: 'in_progress'
    });

    // 6. Build Initial Timeline
    const timeline = [
      {
        event: 'SOS_RAISED',
        title: 'Emergency SOS Raised by Driver',
        description: `Customer reported ${incident_type || 'breakdown'} at ${location_address || 'GPS Coordinates'}.`,
        performed_by: req.user?.first_name ? `${req.user.first_name} (Driver)` : 'Customer',
        timestamp: new Date()
      },
      {
        event: 'DISTANCE_CALCULATED',
        title: `Location Verified: ${coverageZone.toUpperCase().replace('_', ' ')} ZONE`,
        description: zoneMessage,
        performed_by: 'System Telemetry Radar',
        timestamp: new Date()
      }
    ];

    if (coverageZone === 'out_of_range') {
      timeline.push({
        event: 'OUT_OF_RANGE_FLAGGED',
        title: 'Outside Standard Coverage Policy Triggered',
        description: 'Customer is beyond 60 km. Operations team notified to process rental refund and approved inconvenience compensation.',
        performed_by: 'Policy Engine',
        timestamp: new Date()
      });
    }

    // 7. Create RoadsideEmergencyDispatch Document
    const dispatch = await RoadsideEmergencyDispatch.create({
      ticket_id: supportTicket.id,
      ticket_number: ticketNumber,
      user_id: userId,
      reported_by_user_id: userId,
      booking_id: targetBooking ? targetBooking.id : null,
      vehicle_id: finalVehicleId || null,
      assigned_branch_id: designatedBranch ? designatedBranch.id : null,
      incident_type: incident_type || 'engine_failure',
      incident_description: incident_description || '',
      location_description: location_address || (hasValidGps ? `GPS: ${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E` : 'Highway Landmark'),
      location_address: location_address || (hasValidGps ? `GPS Coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})` : 'Highway Landmark'),
      gps_latitude: hasValidGps ? lat : null,
      gps_longitude: hasValidGps ? lng : null,
      is_gps_unavailable: !hasValidGps,
      distance_km: minDistance || 0,
      coverage_zone: coverageZone,
      operational_review: {
        status: (coverageZone === 'buffer' || coverageZone === 'manual_verification') ? 'pending' : 'none',
        reviewed_by: null,
        reviewed_at: null,
        review_notes: '',
        alternative_policy: ''
      },
      replacement_details: {
        target_category_id: targetModel ? targetModel.category_id : null,
        target_seating_capacity: targetModel ? targetModel.seating_capacity : 5,
        assigned_replacement_vehicle_id: null,
        assigned_employee_id: null,
        assigned_employee_name: '',
        assigned_employee_phone: '',
        estimated_arrival_minutes: 45,
        estimated_arrival_time: new Date(Date.now() + 45 * 60000)
      },
      refund_details: {
        is_refund_required: coverageZone === 'out_of_range',
        status: coverageZone === 'out_of_range' ? 'pending' : 'none',
        rental_refund_amount: 0,
        compensation_amount: 0,
        total_refund_amount: 0,
        refund_reason: coverageZone === 'out_of_range' ? 'Outside 60km standard roadside coverage area' : '',
        transaction_reference: '',
        processed_by: null,
        processed_at: null,
        communication_notes: ''
      },
      dispatch_status: initialCaseStatus,
      case_status: initialCaseStatus,
      timeline
    });

    // 8. Add initial system message to ticket
    await SupportTicketMessage.create({
      ticket_id: supportTicket.id,
      sender_user_id: userId,
      sender_type: 'system',
      message_body: `🚨 24/7 SOS Raised. Ticket: ${ticketNumber}. Zone: ${coverageZone.toUpperCase()} (${minDistance} km from ${designatedBranch ? designatedBranch.branch_name : 'Assistance Hub'}). Turn on hazard lights and remain in a safe location behind the barrier.`,
      is_internal_note: false
    });

    return res.status(201).json({
      success: true,
      message: 'Highway Emergency SOS successfully raised.',
      dispatch_id: dispatch.id,
      ticket_number: ticketNumber,
      coverage_zone: coverageZone,
      distance_km: minDistance,
      case_status: initialCaseStatus,
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] raiseSos error:', error);
    return res.status(500).json({ success: false, message: 'Failed to raise Highway SOS.' });
  }
};

// 3. GET /api/sos/track/:id - Live tracking dossier for Customer & Operations
exports.getSosTrack = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id)).lean();

    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Emergency SOS case not found.' });
    }

    // Populate user, vehicle, broken model, replacement vehicle, branch
    let user = null;
    let brokenVehicle = null;
    let brokenModel = null;
    let replacementVehicle = null;
    let replacementModel = null;
    let branch = null;
    let booking = null;

    if (dispatch.user_id) {
      user = await User.findOne({ id: dispatch.user_id }).select('id first_name last_name email phone_number').lean();
    }
    if (dispatch.vehicle_id) {
      brokenVehicle = await Vehicle.findOne({ id: dispatch.vehicle_id }).lean();
      if (brokenVehicle && brokenVehicle.model_id) {
        brokenModel = await VehicleModel.findOne({ id: brokenVehicle.model_id }).lean();
      }
    }
    if (dispatch.replacement_details?.assigned_replacement_vehicle_id) {
      replacementVehicle = await Vehicle.findOne({ id: dispatch.replacement_details.assigned_replacement_vehicle_id }).lean();
      if (replacementVehicle && replacementVehicle.model_id) {
        replacementModel = await VehicleModel.findOne({ id: replacementModel?.id || replacementVehicle.model_id }).lean();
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
      data: {
        ...dispatch,
        user,
        broken_vehicle: brokenVehicle ? {
          ...brokenVehicle,
          model_name: brokenModel ? `${brokenModel.brand} ${brokenModel.model_name}` : 'Rental SUV',
          seating_capacity: brokenModel ? brokenModel.seating_capacity : 5,
          thumbnail_url: brokenModel ? brokenModel.thumbnail_url : ''
        } : null,
        replacement_vehicle: replacementVehicle ? {
          ...replacementVehicle,
          model_name: replacementModel ? `${replacementModel.brand} ${replacementModel.model_name}` : 'Standby Replacement Unit',
          seating_capacity: replacementModel ? replacementModel.seating_capacity : 5,
          thumbnail_url: replacementModel ? replacementModel.thumbnail_url : ''
        } : null,
        branch,
        booking: booking ? {
          id: booking.id,
          booking_reference_code: booking.booking_reference_code,
          booking_status: booking.booking_status
        } : null
      }
    });
  } catch (error) {
    console.error('[SosController] getSosTrack error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve SOS tracking details.' });
  }
};

// 4. GET /api/sos/my-requests - Customer's historical & active SOS requests
exports.getMyRequests = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const dispatches = await RoadsideEmergencyDispatch.find({ user_id: userId })
      .sort({ created_at: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: dispatches.length,
      data: dispatches
    });
  } catch (error) {
    console.error('[SosController] getMyRequests error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve SOS requests.' });
  }
};

// 5. GET /api/sos/admin/all - Operations & Admin list of all dispatches (scoped for field staff)
exports.getAdminDispatches = async (req, res) => {
  try {
    let query = {};
    // Restrict visibility: If user has role 'staff', strictly return dispatches assigned to their verified employee ID.
    // Admin and Owner see all dispatches.
    if (req.user?.role === 'staff') {
      const staffIdStr = req.user.id ? String(req.user.id) : null;
      const staffObjIdStr = req.user._id ? String(req.user._id) : null;
      const verifiedStaffIds = [staffIdStr, staffObjIdStr].filter(Boolean);

      if (verifiedStaffIds.length === 0) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Unable to verify staff identity.'
        });
      }

      query = {
        'replacement_details.assigned_employee_id': { $in: verifiedStaffIds }
      };
    }

    const dispatches = await RoadsideEmergencyDispatch.find(query).sort({ created_at: -1 }).lean();

    // Enrich items
    const userIds = dispatches.map(d => d.user_id).filter(Boolean);
    const vehicleIds = dispatches.map(d => d.vehicle_id).filter(Boolean);
    const branchIds = dispatches.map(d => d.assigned_branch_id).filter(Boolean);

    const [users, vehicles, branches, models] = await Promise.all([
      User.find({ id: { $in: userIds } }).select('id first_name last_name email phone_number').lean(),
      Vehicle.find({ id: { $in: vehicleIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      VehicleModel.find().lean()
    ]);

    const enriched = dispatches.map(d => {
      const u = users.find(user => user.id === d.user_id);
      const v = vehicles.find(veh => veh.id === d.vehicle_id);
      const m = v ? models.find(mod => mod.id === v.model_id) : null;
      const b = branches.find(br => br.id === d.assigned_branch_id);

      return {
        ...d,
        status: d.case_status || d.dispatch_status || 'reported',
        customer_name: u ? `${u.first_name} ${u.last_name}`.trim() : 'Explorer',
        customer_phone: u ? u.phone_number : '',
        customer_email: u ? u.email : '',
        vehicle_plate: v ? v.license_plate_number : 'MH 14 DX 0000',
        vehicle_model: m ? `${m.brand} ${m.model_name}` : 'Rental SUV',
        seating_capacity: m ? m.seating_capacity : 5,
        branch_name: b ? b.branch_name : 'Nearest Transit Hub'
      };
    });

    // KPI Metrics calculation
    const total = enriched.length;
    const active = enriched.filter(d => !['closed', 'cancelled', 'resolved'].includes(d.case_status)).length;
    const standardZone = enriched.filter(d => d.coverage_zone === 'standard' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const bufferZone = enriched.filter(d => d.coverage_zone === 'buffer' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const outOfRange = enriched.filter(d => d.coverage_zone === 'out_of_range' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const resolved = enriched.filter(d => ['closed', 'handover_completed', 'refund_processed', 'resolved'].includes(d.case_status)).length;

    return res.status(200).json({
      success: true,
      count: total,
      stats: {
        total,
        active,
        standardZone,
        bufferZone,
        outOfRange,
        resolved
      },
      data: enriched
    });
  } catch (error) {
    console.error('[SosController] getAdminDispatches error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve SOS dispatches.' });
  }
};

// 6. GET /api/sos/admin/available-replacements/:id - Check replacement fleet availability
exports.getAvailableReplacements = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id)).lean();
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    // Determine broken vehicle seating capacity / category
    let targetSeats = dispatch.replacement_details?.target_seating_capacity || 5;
    let targetCat = dispatch.replacement_details?.target_category_id || null;

    if (dispatch.vehicle_id) {
      const v = await Vehicle.findOne({ id: dispatch.vehicle_id }).lean();
      if (v && v.model_id) {
        const m = await VehicleModel.findOne({ id: v.model_id }).lean();
        if (m) {
          targetSeats = m.seating_capacity;
          targetCat = m.category_id;
        }
      }
    }

    // Find available models that have matching or >= seating capacity
    const allModels = await VehicleModel.find().lean();
    const matchingModelIds = allModels
      .filter(m => m.seating_capacity >= targetSeats)
      .map(m => m.id);

    // Find vehicles with operational_status = 'available'
    const query = {
      operational_status: 'available',
      ...(matchingModelIds.length > 0 ? { model_id: { $in: matchingModelIds } } : {})
    };

    const availableVehicles = await Vehicle.find(query).lean();
    const formatted = availableVehicles.map(veh => {
      const m = allModels.find(mod => mod.id === veh.model_id);
      return {
        id: veh.id,
        license_plate_number: veh.license_plate_number,
        color: veh.color,
        current_odometer_reading: veh.current_odometer_reading,
        fuel_level_percentage: veh.fuel_level_percentage,
        current_yard_location: veh.current_yard_location,
        model_name: m ? `${m.brand} ${m.model_name}` : 'SUV',
        seating_capacity: m ? m.seating_capacity : 5,
        transmission_type: m ? m.transmission_type : 'Automatic',
        thumbnail_url: m ? m.thumbnail_url : ''
      };
    });

    return res.status(200).json({
      success: true,
      target_seating_capacity: targetSeats,
      total_available: formatted.length,
      data: formatted
    });
  } catch (error) {
    console.error('[SosController] getAvailableReplacements error:', error);
    return res.status(500).json({ success: false, message: 'Failed to inspect replacement fleet availability.' });
  }
};

// 7. POST /api/sos/admin/review-buffer/:id - Operations reviews buffer zone (50-60 km) or manual verification
exports.reviewBufferZone = async (req, res) => {
  try {
    const { id } = req.params;
    const { decision, review_notes, alternative_policy } = req.body;
    // decision: 'approved' | 'rejected_alternative'

    if (!['approved', 'rejected_alternative'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'Decision must be approved or rejected_alternative.' });
    }

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    const reviewerName = req.user?.first_name ? `${req.user.first_name} (Ops)` : 'Operations Manager';
    const isApproved = decision === 'approved';

    dispatch.operational_review = {
      status: decision,
      reviewed_by: req.user?.id || 'admin',
      reviewed_at: new Date(),
      review_notes: review_notes || '',
      alternative_policy: isApproved ? '' : (alternative_policy || 'out_of_range_refund')
    };

    if (isApproved) {
      dispatch.case_status = 'location_verified';
      dispatch.dispatch_status = 'location_verified';
      dispatch.timeline.push({
        event: 'BUFFER_ZONE_APPROVED',
        title: 'Buffer Zone Assistance Approved',
        description: `Operations approved replacement assistance at ${dispatch.distance_km} km. ${review_notes || 'Proceeding with vehicle and staff dispatch.'}`,
        performed_by: reviewerName,
        timestamp: new Date()
      });
    } else {
      dispatch.case_status = 'refund_pending';
      dispatch.dispatch_status = 'refund_pending';
      dispatch.refund_details.is_refund_required = true;
      dispatch.refund_details.status = 'pending';
      dispatch.refund_details.refund_reason = `Buffer zone assistance not feasible: ${review_notes || alternative_policy || 'Alternative resolution applied'}`;
      dispatch.timeline.push({
        event: 'BUFFER_ZONE_REJECTED',
        title: 'Assistance Review: Alternative Resolution Applied',
        description: `Operations evaluated buffer zone and applied alternative resolution policy: ${alternative_policy || 'Out-of-range refund policy'}. Notes: ${review_notes || 'None'}`,
        performed_by: reviewerName,
        timestamp: new Date()
      });
    }

    await dispatch.save();

    return res.status(200).json({
      success: true,
      message: isApproved ? 'Buffer zone request approved for replacement.' : 'Buffer zone case transitioned to alternative resolution.',
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] reviewBufferZone error:', error);
    return res.status(500).json({ success: false, message: 'Failed to submit buffer zone review.' });
  }
};

// 8. POST /api/sos/admin/assign-replacement/:id - Assign replacement vehicle and employee
exports.assignReplacement = async (req, res) => {
  try {
    const { id } = req.params;
    const { replacement_vehicle_id, employee_name, employee_phone, eta_minutes } = req.body;

    if (!replacement_vehicle_id) {
      return res.status(400).json({ success: false, message: 'Replacement vehicle must be selected.' });
    }
    if (!employee_name || !employee_name.trim()) {
      return res.status(400).json({ success: false, message: 'Employee/patrol name is required.' });
    }

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    // Verify replacement vehicle exists and is available
    const replVehicle = await Vehicle.findOne({ id: replacement_vehicle_id });
    if (!replVehicle) {
      return res.status(404).json({ success: false, message: 'Replacement vehicle not found.' });
    }
    if (replVehicle.operational_status !== 'available') {
      return res.status(400).json({
        success: false,
        message: `Vehicle ${replVehicle.license_plate_number} is currently ${replVehicle.operational_status} and cannot be assigned.`
      });
    }

    // Mark replacement vehicle as reserved for this SOS dispatch
    replVehicle.operational_status = 'reserved';
    await replVehicle.save();

    const eta = Number(eta_minutes) || 45;
    const arrivalTime = new Date(Date.now() + eta * 60000);

    const empId = req.body.assigned_employee_id || req.body.employee_id || null;
    let finalEmployeeId = null;

    if (empId) {
      const staffUser = await User.findOne({
        id: String(empId),
        role: 'staff',
        account_status: 'active'
      }).lean();
      if (staffUser) {
        finalEmployeeId = staffUser.id;
      }
    } else if (employee_phone && employee_phone.trim()) {
      const matchingStaff = await User.find({
        role: 'staff',
        phone_number: employee_phone.trim(),
        account_status: 'active'
      }).lean();

      // Only assign if strictly unambiguous (exactly one active staff member)
      if (matchingStaff.length === 1) {
        finalEmployeeId = matchingStaff[0].id;
      }
    }

    dispatch.replacement_details.assigned_replacement_vehicle_id = replVehicle.id;
    dispatch.replacement_details.assigned_employee_id = finalEmployeeId;
    dispatch.replacement_details.assigned_employee_name = employee_name.trim();
    dispatch.replacement_details.assigned_employee_phone = employee_phone ? employee_phone.trim() : '+91 9820011001';
    dispatch.replacement_details.estimated_arrival_minutes = eta;
    dispatch.replacement_details.estimated_arrival_time = arrivalTime;

    dispatch.case_status = 'employee_en_route';
    dispatch.dispatch_status = 'mechanic_en_route';

    const opsUser = req.user?.first_name ? `${req.user.first_name} (Ops)` : 'Operations Dispatcher';

    dispatch.timeline.push({
      event: 'REPLACEMENT_ASSIGNED',
      title: 'Replacement Vehicle & Patrol Assigned',
      description: `Replacement unit (${replVehicle.license_plate_number}) assigned to employee ${employee_name.trim()}. ETA: ~${eta} mins.`,
      performed_by: opsUser,
      timestamp: new Date()
    });
    dispatch.timeline.push({
      event: 'EMPLOYEE_EN_ROUTE',
      title: 'Employee Traveling to Customer Breakdown Location',
      description: `Staff member ${employee_name.trim()} (${employee_phone || '+91 9820011001'}) has departed with replacement vehicle.`,
      performed_by: opsUser,
      timestamp: new Date()
    });

    await dispatch.save();

    return res.status(200).json({
      success: true,
      message: 'Replacement vehicle and employee successfully dispatched.',
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] assignReplacement error:', error);
    return res.status(500).json({ success: false, message: 'Failed to assign replacement vehicle.' });
  }
};

// 9. POST /api/sos/admin/update-progress/:id - Mark employee arrived on scene
exports.updateProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { stage } = req.body; // 'arrived'

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    // Role check: If staff, strictly ensure dispatch is assigned to this staff member's verified employee ID
    if (req.user?.role === 'staff') {
      const assignedId = dispatch.replacement_details?.assigned_employee_id
        ? String(dispatch.replacement_details.assigned_employee_id)
        : null;
      const staffIdStr = req.user.id ? String(req.user.id) : null;
      const staffObjIdStr = req.user._id ? String(req.user._id) : null;
      const verifiedStaffIds = [staffIdStr, staffObjIdStr].filter(Boolean);

      const isAssigned = assignedId && verifiedStaffIds.includes(assignedId);

      if (!isAssigned) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You are not the assigned field employee for this emergency dispatch.'
        });
      }
    }

    const opsUser = req.user?.first_name ? `${req.user.first_name} (Patrol)` : 'Highway Patrol Staff';

    if (stage === 'arrived') {
      dispatch.case_status = 'employee_arrived';
      dispatch.dispatch_status = 'arrived';
      dispatch.timeline.push({
        event: 'EMPLOYEE_ARRIVED',
        title: 'Patrol Arrived On Scene',
        description: `Employee ${dispatch.replacement_details.assigned_employee_name || 'Staff'} has arrived at the customer breakdown location with replacement vehicle. Preparing for vehicle exchange.`,
        performed_by: opsUser,
        timestamp: new Date()
      });
      await dispatch.save();
    }

    return res.status(200).json({
      success: true,
      message: 'Dispatch progress updated.',
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] updateProgress error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update dispatch progress.' });
  }
};

// 10. POST /api/sos/admin/complete-handover/:id - Hand over replacement vehicle and recover broken vehicle
exports.completeHandover = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      replacement_odometer,
      broken_odometer,
      broken_vehicle_destination,
      handover_notes
    } = req.body;

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    // Role check: If staff, strictly ensure dispatch is assigned to this staff member's verified employee ID
    if (req.user?.role === 'staff') {
      const assignedId = dispatch.replacement_details?.assigned_employee_id
        ? String(dispatch.replacement_details.assigned_employee_id)
        : null;
      const staffIdStr = req.user.id ? String(req.user.id) : null;
      const staffObjIdStr = req.user._id ? String(req.user._id) : null;
      const verifiedStaffIds = [staffIdStr, staffObjIdStr].filter(Boolean);

      const isAssigned = assignedId && verifiedStaffIds.includes(assignedId);

      if (!isAssigned) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You are not the assigned field employee for this emergency dispatch.'
        });
      }
    }

    const opsUser = req.user?.first_name ? `${req.user.first_name} (Field)` : 'Field Operations Staff';

    // 1. Update Handover Details in Dispatch Document
    dispatch.handover_details = {
      completed_at: new Date(),
      replacement_odometer: Number(replacement_odometer) || null,
      broken_odometer: Number(broken_odometer) || null,
      broken_vehicle_destination: broken_vehicle_destination || 'Authorized Service Garage',
      handover_notes: handover_notes || 'Handover and key exchange executed on highway shoulder.',
      confirmed_by_customer: true,
      confirmed_by_employee: true
    };
    dispatch.case_status = 'closed';
    dispatch.dispatch_status = 'resolved';
    dispatch.resolved_at = new Date();

    // 2. Mark Broken Vehicle as 'maintenance'
    if (dispatch.vehicle_id) {
      await Vehicle.findOneAndUpdate(
        { id: dispatch.vehicle_id },
        {
          $set: {
            operational_status: 'maintenance',
            current_yard_location: broken_vehicle_destination || 'Repair Garage',
            ...(broken_odometer ? { current_odometer_reading: Number(broken_odometer) } : {})
          }
        }
      );
    }

    // 3. Mark Replacement Vehicle as 'rented'
    const replId = dispatch.replacement_details?.assigned_replacement_vehicle_id;
    if (replId) {
      await Vehicle.findOneAndUpdate(
        { id: replId },
        {
          $set: {
            operational_status: 'rented',
            ...(replacement_odometer ? { current_odometer_reading: Number(replacement_odometer) } : {})
          }
        }
      );
    }

    // 4. Update Customer's Active Booking with the new replacement vehicle!
    if (dispatch.booking_id && replId) {
      const currentBooking = await PackageBooking.findOne({ id: dispatch.booking_id });
      if (currentBooking) {
        currentBooking.assigned_vehicle_id = replId;
        const note = ` [SOS Replacement: ${replId} via case ${dispatch.ticket_number}]`;
        currentBooking.special_requests = (currentBooking.special_requests || '') + note;
        await currentBooking.save();
      }
    }

    // 5. Append Timeline Events
    dispatch.timeline.push({
      event: 'VEHICLE_HANDOVER_COMPLETED',
      title: 'Vehicle Handover Confirmed',
      description: `Replacement vehicle handed over to customer. Broken vehicle received and transported to ${broken_vehicle_destination || 'garage'}. Replacement Odo: ${replacement_odometer || 'N/A'}, Broken Vehicle Odo: ${broken_odometer || 'N/A'}.`,
      performed_by: opsUser,
      timestamp: new Date()
    });
    dispatch.timeline.push({
      event: 'CASE_CLOSED',
      title: 'SOS Incident Resolved & Closed',
      description: 'Customer journey resumed safely. Active booking updated with replacement vehicle. Case completed.',
      performed_by: 'Operations System',
      timestamp: new Date()
    });

    await dispatch.save();

    return res.status(200).json({
      success: true,
      message: 'Vehicle handover confirmed. Case closed and booking updated with replacement vehicle.',
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] completeHandover error:', error);
    return res.status(500).json({ success: false, message: 'Failed to complete vehicle handover.' });
  }
};

// 11. POST /api/sos/admin/process-refund/:id - Process out-of-range refund and compensation
exports.processRefund = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      rental_refund_amount,
      compensation_amount,
      refund_reason,
      transaction_reference,
      communication_notes
    } = req.body;

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    const rentRefund = Number(rental_refund_amount) || 0;
    const compAmount = Number(compensation_amount) || 0;
    const totalRefund = rentRefund + compAmount;

    dispatch.refund_details = {
      is_refund_required: true,
      status: 'processed',
      rental_refund_amount: rentRefund,
      compensation_amount: compAmount,
      total_refund_amount: totalRefund,
      refund_reason: refund_reason || 'Out-of-range breakdown assistance refund',
      transaction_reference: transaction_reference || `REF-${Date.now()}`,
      processed_by: req.user?.id || 'finance_ops',
      processed_at: new Date(),
      communication_notes: communication_notes || 'Customer contacted and explained resolution.'
    };

    dispatch.case_status = 'closed';
    dispatch.dispatch_status = 'resolved';
    dispatch.resolved_at = new Date();

    const opsUser = req.user?.first_name ? `${req.user.first_name} (Finance/Ops)` : 'Customer Support & Finance';

    dispatch.timeline.push({
      event: 'REFUND_PROCESSED',
      title: `Refund & Compensation Credited (₹${totalRefund.toLocaleString('en-IN')})`,
      description: `Processed rental refund of ₹${rentRefund.toLocaleString('en-IN')} + inconvenience compensation of ₹${compAmount.toLocaleString('en-IN')} (Total: ₹${totalRefund.toLocaleString('en-IN')}). Reference: ${transaction_reference || 'Bank UTR Generated'}.`,
      performed_by: opsUser,
      timestamp: new Date()
    });
    dispatch.timeline.push({
      event: 'CASE_CLOSED',
      title: 'SOS Incident Closed After Refund Resolution',
      description: `Customer informed of refund resolution. Notes: ${communication_notes || 'Case closed successfully.'}`,
      performed_by: opsUser,
      timestamp: new Date()
    });

    await dispatch.save();

    return res.status(200).json({
      success: true,
      message: 'Refund and inconvenience compensation successfully processed. Case closed.',
      data: dispatch
    });
  } catch (error) {
    console.error('[SosController] processRefund error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process refund.' });
  }
};
