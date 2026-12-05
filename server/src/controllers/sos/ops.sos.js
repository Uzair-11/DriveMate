const {
  RoadsideEmergencyDispatch,
  Vehicle,
  VehicleModel,
  Branch,
  User
} = require('../../models');
const { buildDispatchQuery } = require('../../services/sos.service');

exports.getAdminDispatches = async (req, res) => {
  try {
    let query = {};
    if (req.user?.role === 'staff') {
      const verifiedStaffIds = [
        req.user.id ? String(req.user.id) : null,
        req.user._id ? String(req.user._id) : null
      ].filter(Boolean);

      if (verifiedStaffIds.length === 0) {
        return res.status(403).json({ success: false, message: 'Access denied: Unable to verify staff identity.' });
      }
      query = { 'replacement_details.assigned_employee_id': { $in: verifiedStaffIds } };
    }

    const dispatches = await RoadsideEmergencyDispatch.find(query).sort({ created_at: -1 }).lean();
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

    const total = enriched.length;
    const active = enriched.filter(d => !['closed', 'cancelled', 'resolved'].includes(d.case_status)).length;
    const standardZone = enriched.filter(d => d.coverage_zone === 'standard' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const bufferZone = enriched.filter(d => d.coverage_zone === 'buffer' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const outOfRange = enriched.filter(d => d.coverage_zone === 'out_of_range' && !['closed', 'cancelled'].includes(d.case_status)).length;
    const resolved = enriched.filter(d => ['closed', 'handover_completed', 'refund_processed', 'resolved'].includes(d.case_status)).length;

    return res.status(200).json({
      success: true,
      count: total,
      stats: { total, active, standardZone, bufferZone, outOfRange, resolved },
      data: enriched
    });
  } catch (error) {
    console.error('[SosController] getAdminDispatches error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve SOS dispatches.' });
  }
};

exports.getAvailableReplacements = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id)).lean();
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    let targetSeats = dispatch.replacement_details?.target_seating_capacity || 5;
    if (dispatch.vehicle_id) {
      const v = await Vehicle.findOne({ id: dispatch.vehicle_id }).lean();
      if (v && v.model_id) {
        const m = await VehicleModel.findOne({ id: v.model_id }).lean();
        if (m) targetSeats = m.seating_capacity;
      }
    }

    const allModels = await VehicleModel.find().lean();
    const matchingModelIds = allModels.filter(m => m.seating_capacity >= targetSeats).map(m => m.id);

    const availableVehicles = await Vehicle.find({
      operational_status: 'available',
      ...(matchingModelIds.length > 0 ? { model_id: { $in: matchingModelIds } } : {})
    }).lean();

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

exports.reviewBufferZone = async (req, res) => {
  try {
    const { id } = req.params;
    const { decision, review_notes, alternative_policy } = req.body;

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

    const replVehicle = await Vehicle.findOneAndUpdate(
      { id: replacement_vehicle_id, operational_status: 'available' },
      { $set: { operational_status: 'reserved' }, $inc: { __v: 1 } },
      { new: true }
    );
    if (!replVehicle) {
      const existingVeh = await Vehicle.findOne({ id: replacement_vehicle_id }).lean();
      if (!existingVeh) {
        return res.status(404).json({ success: false, message: 'Replacement vehicle not found.' });
      }
      return res.status(409).json({
        success: false,
        message: `Vehicle ${existingVeh.license_plate_number} is currently ${existingVeh.operational_status} and cannot be assigned.`
      });
    }

    const eta = Number(eta_minutes) || 45;
    const arrivalTime = new Date(Date.now() + eta * 60000);
    const empId = req.body.assigned_employee_id || req.body.employee_id || null;
    let finalEmployeeId = null;

    if (empId) {
      const staffUser = await User.findOne({ id: String(empId), role: 'staff', account_status: 'active' }).lean();
      if (staffUser) finalEmployeeId = staffUser.id;
    } else if (employee_phone && employee_phone.trim()) {
      const matchingStaff = await User.find({
        role: 'staff',
        phone_number: employee_phone.trim(),
        account_status: 'active'
      }).lean();
      if (matchingStaff.length === 1) finalEmployeeId = matchingStaff[0].id;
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
    dispatch.timeline.push(
      {
        event: 'REPLACEMENT_ASSIGNED',
        title: 'Replacement Vehicle & Patrol Assigned',
        description: `Replacement unit (${replVehicle.license_plate_number}) assigned to employee ${employee_name.trim()}. ETA: ~${eta} mins.`,
        performed_by: opsUser,
        timestamp: new Date()
      },
      {
        event: 'EMPLOYEE_EN_ROUTE',
        title: 'Employee Traveling to Customer Breakdown Location',
        description: `Staff member ${employee_name.trim()} (${employee_phone || '+91 9820011001'}) has departed with replacement vehicle.`,
        performed_by: opsUser,
        timestamp: new Date()
      }
    );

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
