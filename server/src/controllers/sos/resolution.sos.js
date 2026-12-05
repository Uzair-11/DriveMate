const {
  RoadsideEmergencyDispatch,
  PackageBooking,
  Vehicle
} = require('../../models');
const {
  buildDispatchQuery,
  isStaffAssignedToDispatch
} = require('../../services/sos.service');

exports.updateProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { stage } = req.body;

    const dispatch = await RoadsideEmergencyDispatch.findOne(buildDispatchQuery(id));
    if (!dispatch) {
      return res.status(404).json({ success: false, message: 'SOS case not found.' });
    }

    if (!isStaffAssignedToDispatch(req.user, dispatch)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not the assigned field employee for this emergency dispatch.'
      });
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

    return res.status(200).json({ success: true, message: 'Dispatch progress updated.', data: dispatch });
  } catch (error) {
    console.error('[SosController] updateProgress error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update dispatch progress.' });
  }
};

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

    if (!isStaffAssignedToDispatch(req.user, dispatch)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not the assigned field employee for this emergency dispatch.'
      });
    }

    const opsUser = req.user?.first_name ? `${req.user.first_name} (Field)` : 'Field Operations Staff';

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

    if (dispatch.booking_id && replId) {
      const currentBooking = await PackageBooking.findOne({ id: dispatch.booking_id });
      if (currentBooking) {
        currentBooking.assigned_vehicle_id = replId;
        currentBooking.special_requests = (currentBooking.special_requests || '') + ` [SOS Replacement: ${replId} via case ${dispatch.ticket_number}]`;
        await currentBooking.save();
      }
    }

    dispatch.timeline.push(
      {
        event: 'VEHICLE_HANDOVER_COMPLETED',
        title: 'Vehicle Handover Confirmed',
        description: `Replacement vehicle handed over to customer. Broken vehicle received and transported to ${broken_vehicle_destination || 'garage'}. Replacement Odo: ${replacement_odometer || 'N/A'}, Broken Vehicle Odo: ${broken_odometer || 'N/A'}.`,
        performed_by: opsUser,
        timestamp: new Date()
      },
      {
        event: 'CASE_CLOSED',
        title: 'SOS Incident Resolved & Closed',
        description: 'Customer journey resumed safely. Active booking updated with replacement vehicle. Case completed.',
        performed_by: 'Operations System',
        timestamp: new Date()
      }
    );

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
    dispatch.timeline.push(
      {
        event: 'REFUND_PROCESSED',
        title: `Refund & Compensation Credited (₹${totalRefund.toLocaleString('en-IN')})`,
        description: `Processed rental refund of ₹${rentRefund.toLocaleString('en-IN')} + inconvenience compensation of ₹${compAmount.toLocaleString('en-IN')} (Total: ₹${totalRefund.toLocaleString('en-IN')}). Reference: ${transaction_reference || 'Bank UTR Generated'}.`,
        performed_by: opsUser,
        timestamp: new Date()
      },
      {
        event: 'CASE_CLOSED',
        title: 'SOS Incident Closed After Refund Resolution',
        description: `Customer informed of refund resolution. Notes: ${communication_notes || 'Case closed successfully.'}`,
        performed_by: opsUser,
        timestamp: new Date()
      }
    );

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
