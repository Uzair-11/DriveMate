const {
  User,
  Vehicle,
  VehicleModel,
  Branch,
  PackageBooking,
  RoadsideEmergencyDispatch
} = require('../../models');

exports.getDispatches = async (req, res) => {
  try {
    const dispatches = await RoadsideEmergencyDispatch.find().sort({ created_at: -1 }).lean();
    const userIds = dispatches.map(d => d.user_id || d.reported_by_user_id).filter(Boolean);
    const vehicleIds = dispatches.map(d => d.vehicle_id).filter(Boolean);
    const branchIds = dispatches.map(d => d.assigned_branch_id).filter(Boolean);

    const [users, vehicles, branches, models] = await Promise.all([
      User.find({ id: { $in: userIds } }).select('id first_name last_name email phone_number').lean(),
      Vehicle.find({ id: { $in: vehicleIds } }).lean(),
      Branch.find({ id: { $in: branchIds } }).lean(),
      VehicleModel.find().lean()
    ]);

    const enrichedDispatches = dispatches.map(d => {
      const u = users.find(user => user.id === (d.user_id || d.reported_by_user_id));
      const v = vehicles.find(veh => veh.id === d.vehicle_id);
      const m = v ? models.find(mod => mod.id === v.model_id) : null;
      const b = branches.find(br => br.id === d.assigned_branch_id);

      return {
        ...d,
        status: d.case_status || d.dispatch_status || 'reported',
        customer_name: u ? `${u.first_name} ${u.last_name}`.trim() : 'Explorer',
        customer_phone: u ? u.phone_number : '',
        vehicle_plate: v ? v.license_plate_number : 'MH 14 DX 0000',
        vehicle_model: m ? `${m.brand} ${m.model_name}` : 'Rental SUV',
        seating_capacity: m ? m.seating_capacity : 5,
        branch_name: b ? b.branch_name : 'Nearest Transit Hub',
        coverage_zone: d.coverage_zone || 'standard',
        distance_km: d.distance_km || 0
      };
    });

    return res.status(200).json({ success: true, count: enrichedDispatches.length, dispatches: enrichedDispatches });
  } catch (error) {
    console.error('[OwnerController] getDispatches error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve roadside dispatches.' });
  }
};

exports.getDispatchById = async (req, res) => {
  try {
    const { id } = req.params;
    const dispatch = await RoadsideEmergencyDispatch.findOne({ $or: [{ id }, { ticket_number: id }] }).lean() ||
      await RoadsideEmergencyDispatch.findById(id).lean().catch(() => null);

    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Roadside dispatch record not found.' });
    }

    const targetUserId = dispatch.user_id || dispatch.reported_by_user_id;
    const [user, vehicle, replacementVehicle, branch, booking] = await Promise.all([
      targetUserId ? User.findOne({ id: targetUserId }).select('id first_name last_name email phone_number').lean() : null,
      dispatch.vehicle_id ? Vehicle.findOne({ id: dispatch.vehicle_id }).lean() : null,
      dispatch.replacement_details?.assigned_replacement_vehicle_id
        ? Vehicle.findOne({ id: dispatch.replacement_details.assigned_replacement_vehicle_id }).lean()
        : null,
      dispatch.assigned_branch_id ? Branch.findOne({ id: dispatch.assigned_branch_id }).lean() : null,
      dispatch.booking_id ? PackageBooking.findOne({ id: dispatch.booking_id }).lean() : null
    ]);

    if (vehicle && vehicle.model_id) {
      const m = await VehicleModel.findOne({ id: vehicle.model_id }).lean();
      vehicle.model_name = m ? `${m.brand} ${m.model_name}` : 'Fleet Unit';
      vehicle.seating_capacity = m ? m.seating_capacity : 5;
    }
    if (replacementVehicle && replacementVehicle.model_id) {
      const rm = await VehicleModel.findOne({ id: replacementVehicle.model_id }).lean();
      replacementVehicle.model_name = rm ? `${rm.brand} ${rm.model_name}` : 'Standby Unit';
      replacementVehicle.seating_capacity = rm ? rm.seating_capacity : 5;
    }

    return res.status(200).json({
      success: true,
      dispatch: {
        ...dispatch,
        status: dispatch.case_status || dispatch.dispatch_status || 'reported',
        user,
        vehicle,
        replacement_vehicle: replacementVehicle,
        branch,
        booking
      }
    });
  } catch (error) {
    console.error('[OwnerController] getDispatchById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve dispatch record.' });
  }
};

exports.updateDispatchStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, mechanic_name, mechanic_phone } = req.body;

    const updateObj = {};
    if (status) {
      updateObj.dispatch_status = status;
      updateObj.status = status;
    }
    if (mechanic_name) updateObj.mechanic_name = mechanic_name;
    if (mechanic_phone) updateObj.mechanic_phone = mechanic_phone;

    const dispatch = await RoadsideEmergencyDispatch.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'Dispatch record not found.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Dispatch status updated successfully.',
      dispatch: { ...dispatch.toObject(), status: dispatch.dispatch_status }
    });
  } catch (error) {
    console.error('[OwnerController] updateDispatchStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update dispatch status.' });
  }
};
