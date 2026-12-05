const crypto = require('crypto');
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
} = require('../../models');
const {
  buildDispatchQuery,
  classifyCoverageZone
} = require('../../services/sos.service');
const { redactVehicleComplianceDocs } = require('../../config/imagekit');

exports.getActiveRental = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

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

    const [vehicle, branch] = await Promise.all([
      activeBooking.assigned_vehicle_id ? Vehicle.findOne({ id: activeBooking.assigned_vehicle_id }).lean() : null,
      activeBooking.origin_branch_id ? Branch.findOne({ id: activeBooking.origin_branch_id }).lean() : null
    ]);
    const model = vehicle && vehicle.model_id
      ? await VehicleModel.findOne({ id: vehicle.model_id }).lean()
      : null;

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

    const targetBooking = booking_id
      ? await PackageBooking.findOne({ id: booking_id }).lean()
      : await PackageBooking.findOne({
          user_id: userId,
          booking_status: { $in: ['confirmed', 'in_progress'] }
        }).sort({ created_at: -1 }).lean();

    const finalVehicleId = vehicle_id || (targetBooking ? targetBooking.assigned_vehicle_id : null);
    const targetVehicle = finalVehicleId ? await Vehicle.findOne({ id: finalVehicleId }).lean() : null;
    const targetModel = targetVehicle && targetVehicle.model_id
      ? await VehicleModel.findOne({ id: targetVehicle.model_id }).lean()
      : null;

    const branches = await Branch.find({ is_active: true }).lean();
    const zoneResult = classifyCoverageZone({ gpsLatitude: gps_latitude, gpsLongitude: gps_longitude, branches });

    let designatedBranch = zoneResult.designatedBranch;
    if (!designatedBranch) {
      if (targetBooking && targetBooking.origin_branch_id) {
        designatedBranch = await Branch.findOne({ id: targetBooking.origin_branch_id }).lean();
      }
      if (!designatedBranch) {
        designatedBranch = branches[0] || await Branch.findOne();
      }
    }

    const { hasValidGps, lat, lng, minDistance, coverageZone, initialCaseStatus, zoneMessage } = zoneResult;
    const ticketNumber = `SOS-2026-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const roadsideCategory = await SupportTicketCategory.findOne({ slug: 'roadside-assistance' }) ||
      await SupportTicketCategory.findOne();

    const supportTicket = await SupportTicket.create({
      ticket_number: ticketNumber,
      user_id: userId,
      category_id: roadsideCategory ? roadsideCategory.id : 'roadside-cat',
      booking_id: targetBooking ? targetBooking.id : null,
      vehicle_id: finalVehicleId || null,
      subject: `HIGHWAY SOS: ${(incident_type || 'BREAKDOWN').toUpperCase()}`,
      description: `Breakdown reported at ${location_address || 'Highway GPS Location'}. Distance from ${designatedBranch ? designatedBranch.branch_name : 'Hub'}: ${minDistance} km [${coverageZone.toUpperCase()}]. Notes: ${incident_description || 'None'}`,
      channel: 'web',
      priority: 'urgent',
      status: 'in_progress'
    });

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

    await SupportTicketMessage.create({
      ticket_id: supportTicket.id,
      sender_user_id: userId,
      sender_type: 'system',
      message_body: `24/7 SOS Raised. Ticket: ${ticketNumber}. Zone: ${coverageZone.toUpperCase()} (${minDistance} km from ${designatedBranch ? designatedBranch.branch_name : 'Assistance Hub'}). Turn on hazard lights and remain in a safe location behind the barrier.`,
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

exports.getSosTrack = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id)).lean();
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Emergency SOS case not found.' });
    }

    const [user, brokenVehicle, replacementVehicle, branch, booking] = await Promise.all([
      dispatch.user_id ? User.findOne({ id: dispatch.user_id }).select('id first_name last_name email phone_number').lean() : null,
      dispatch.vehicle_id ? Vehicle.findOne({ id: dispatch.vehicle_id }).lean() : null,
      dispatch.replacement_details?.assigned_replacement_vehicle_id
        ? Vehicle.findOne({ id: dispatch.replacement_details.assigned_replacement_vehicle_id }).lean()
        : null,
      dispatch.assigned_branch_id ? Branch.findOne({ id: dispatch.assigned_branch_id }).lean() : null,
      dispatch.booking_id ? PackageBooking.findOne({ id: dispatch.booking_id }).lean() : null
    ]);

    const [brokenModel, replacementModel] = await Promise.all([
      brokenVehicle?.model_id ? VehicleModel.findOne({ id: brokenVehicle.model_id }).lean() : null,
      replacementVehicle?.model_id ? VehicleModel.findOne({ id: replacementVehicle.model_id }).lean() : null
    ]);

    return res.status(200).json({
      success: true,
      data: {
        ...dispatch,
        user,
        broken_vehicle: brokenVehicle ? {
          ...redactVehicleComplianceDocs(brokenVehicle),
          model_name: brokenModel ? `${brokenModel.brand} ${brokenModel.model_name}` : 'Rental SUV',
          seating_capacity: brokenModel ? brokenModel.seating_capacity : 5,
          thumbnail_url: brokenModel ? brokenModel.thumbnail_url : ''
        } : null,
        replacement_vehicle: replacementVehicle ? {
          ...redactVehicleComplianceDocs(replacementVehicle),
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

exports.getMyRequests = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const dispatches = await RoadsideEmergencyDispatch.find({ user_id: userId }).sort({ created_at: -1 }).lean();
    return res.status(200).json({ success: true, count: dispatches.length, data: dispatches });
  } catch (error) {
    console.error('[SosController] getMyRequests error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve SOS requests.' });
  }
};
