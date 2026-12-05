const crypto = require('crypto');

/**
 * Creational Pattern: Factory Method Pattern
 *
 * Encapsulates polymorphic validation, telemetry field preparation, and inspection
 * record construction for pre-rental (handover) and post-rental (return) audits.
 * Controllers depend only on VehicleInspectionFactory and BaseVehicleInspection
 * so new inspection workflows can be added without modifying controller code (OCP).
 */

function makeValidationError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

class BaseVehicleInspection {
  constructor(type) {
    this.inspectionType = type;
  }

  /**
   * Validates incoming inspection payload against booking/vehicle baseline metrics.
   * Subclasses override to enforce stage-specific business rules.
   */
  validate(_payload, _context = {}) {
    throw new Error('validate() must be implemented by concrete VehicleInspection subclasses.');
  }

  /**
   * Returns sanitized booking update fields for this inspection stage.
   */
  buildBookingFields(_payload) {
    return {};
  }

  /**
   * Returns sanitized physical vehicle update fields for this inspection stage.
   */
  buildVehicleFields(_payload) {
    return {};
  }

  /**
   * Builds a persistence-ready VehicleInspection record document.
   */
  buildInspectionRecord({ booking, payload = {}, staffUserId = null }) {
    return {
      id: crypto.randomUUID(),
      vehicle_id: booking.assigned_vehicle_id,
      booking_id: booking.id,
      staff_user_id: staffUserId || null,
      inspection_type: this.inspectionType,
      odometer_reading: 0,
      fuel_level_percentage: 100,
      exterior_cleanliness_rating: Number(payload.exterior_cleanliness_rating) || 5,
      interior_cleanliness_rating: Number(payload.interior_cleanliness_rating) || 5,
      has_scratches_or_damage: Boolean(payload.has_scratches_or_damage),
      notes: ''
    };
  }

  /**
   * Template execution helper coordinating validation and structured output.
   */
  executeAudit(payload = {}, context = {}) {
    this.validate(payload, context);
    return {
      inspectionType: this.inspectionType,
      bookingFields: this.buildBookingFields(payload),
      vehicleFields: this.buildVehicleFields(payload),
      inspectionRecord: context.booking && context.booking.assigned_vehicle_id
        ? this.buildInspectionRecord({
            booking: context.booking,
            payload,
            staffUserId: context.staffUserId
          })
        : null
    };
  }
}

class PreRentalInspection extends BaseVehicleInspection {
  constructor() {
    super('pre_rental');
  }

  validate(payload = {}, context = {}) {
    const { dispatch_odometer, dispatch_fuel_percentage } = payload;
    const { vehicle } = context;

    if (
      dispatch_odometer === undefined ||
      dispatch_odometer === null ||
      dispatch_odometer === '' ||
      Number.isNaN(Number(dispatch_odometer)) ||
      Number(dispatch_odometer) < 0
    ) {
      throw makeValidationError('Valid non-negative dispatch odometer reading is required.');
    }

    if (
      dispatch_fuel_percentage === undefined ||
      dispatch_fuel_percentage === null ||
      dispatch_fuel_percentage === '' ||
      Number.isNaN(Number(dispatch_fuel_percentage)) ||
      Number(dispatch_fuel_percentage) < 0 ||
      Number(dispatch_fuel_percentage) > 100
    ) {
      throw makeValidationError('Valid dispatch fuel percentage between 0 and 100 is required.');
    }

    if (vehicle && Number(vehicle.current_odometer_reading) > Number(dispatch_odometer)) {
      throw makeValidationError(
        `Dispatch odometer (${dispatch_odometer} km) cannot be less than vehicle's current odometer (${vehicle.current_odometer_reading} km).`
      );
    }
  }

  buildBookingFields(payload = {}) {
    const fields = {
      dispatch_at: payload.dispatch_at ? new Date(payload.dispatch_at) : new Date(),
      dispatch_odometer: Number(payload.dispatch_odometer),
      dispatch_fuel_percentage: Number(payload.dispatch_fuel_percentage)
    };
    if (typeof payload.dispatch_remarks === 'string' && payload.dispatch_remarks.trim()) {
      fields.dispatch_remarks = payload.dispatch_remarks.trim();
    }
    if (typeof payload.operator_notes === 'string' && payload.operator_notes.trim()) {
      fields.operator_notes = payload.operator_notes.trim();
    }
    return fields;
  }

  buildVehicleFields(payload = {}) {
    return {
      operational_status: 'rented',
      current_odometer_reading: Number(payload.dispatch_odometer),
      fuel_level_percentage: Number(payload.dispatch_fuel_percentage)
    };
  }

  buildInspectionRecord({ booking, payload = {}, staffUserId = null }) {
    const base = super.buildInspectionRecord({ booking, payload, staffUserId });
    return {
      ...base,
      odometer_reading: Number(payload.dispatch_odometer),
      fuel_level_percentage: Number(payload.dispatch_fuel_percentage),
      notes: typeof payload.dispatch_remarks === 'string' ? payload.dispatch_remarks.trim() : ''
    };
  }
}

class PostRentalInspection extends BaseVehicleInspection {
  constructor() {
    super('post_rental');
  }

  resolveTargetVehicleStatus(requestedStatus) {
    const allowed = ['available', 'inspection', 'maintenance'];
    return allowed.includes(requestedStatus) ? requestedStatus : 'available';
  }

  validate(payload = {}, context = {}) {
    const { return_odometer, return_fuel_percentage } = payload;
    const { booking } = context;

    if (
      return_odometer === undefined ||
      return_odometer === null ||
      return_odometer === '' ||
      Number.isNaN(Number(return_odometer)) ||
      Number(return_odometer) < 0
    ) {
      throw makeValidationError('Valid non-negative return odometer reading is required.');
    }

    if (booking && booking.dispatch_odometer != null && Number(return_odometer) < Number(booking.dispatch_odometer)) {
      throw makeValidationError(
        `Return odometer (${return_odometer} km) cannot be less than dispatch odometer (${booking.dispatch_odometer} km).`
      );
    }

    if (
      return_fuel_percentage === undefined ||
      return_fuel_percentage === null ||
      return_fuel_percentage === '' ||
      Number.isNaN(Number(return_fuel_percentage)) ||
      Number(return_fuel_percentage) < 0 ||
      Number(return_fuel_percentage) > 100
    ) {
      throw makeValidationError('Valid return fuel percentage between 0 and 100 is required.');
    }
  }

  buildBookingFields(payload = {}) {
    const fields = {
      returned_at: payload.returned_at ? new Date(payload.returned_at) : new Date(),
      return_odometer: Number(payload.return_odometer),
      return_fuel_percentage: Number(payload.return_fuel_percentage)
    };
    if (typeof payload.return_remarks === 'string' && payload.return_remarks.trim()) {
      fields.return_remarks = payload.return_remarks.trim();
    }
    if (typeof payload.operator_notes === 'string' && payload.operator_notes.trim()) {
      fields.operator_notes = payload.operator_notes.trim();
    }
    return fields;
  }

  buildVehicleFields(payload = {}) {
    return {
      operational_status: this.resolveTargetVehicleStatus(payload.vehicle_operational_status),
      current_odometer_reading: Number(payload.return_odometer),
      fuel_level_percentage: Number(payload.return_fuel_percentage)
    };
  }

  buildInspectionRecord({ booking, payload = {}, staffUserId = null }) {
    const base = super.buildInspectionRecord({ booking, payload, staffUserId });
    return {
      ...base,
      odometer_reading: Number(payload.return_odometer),
      fuel_level_percentage: Number(payload.return_fuel_percentage),
      has_scratches_or_damage:
        Boolean(payload.has_scratches_or_damage) ||
        this.resolveTargetVehicleStatus(payload.vehicle_operational_status) !== 'available',
      notes: typeof payload.return_remarks === 'string' ? payload.return_remarks.trim() : ''
    };
  }
}

class VehicleInspectionFactory {
  createInspection() {
    throw new Error('createInspection() must be overridden by concrete factory subclasses.');
  }

  executeInspectionAudit(payload = {}, context = {}) {
    const inspection = this.createInspection();
    return inspection.executeAudit(payload, context);
  }
}

class PreRentalInspectionFactory extends VehicleInspectionFactory {
  createInspection() {
    return new PreRentalInspection();
  }
}

class PostRentalInspectionFactory extends VehicleInspectionFactory {
  createInspection() {
    return new PostRentalInspection();
  }
}

const INSPECTION_FACTORIES = {
  pre_rental: PreRentalInspectionFactory,
  post_rental: PostRentalInspectionFactory,
  return: PostRentalInspectionFactory
};

function getInspectionFactory(type) {
  const FactoryClass = INSPECTION_FACTORIES[type];
  if (!FactoryClass) {
    throw makeValidationError(`Unsupported vehicle inspection type: "${type}".`);
  }
  return new FactoryClass();
}

module.exports = {
  BaseVehicleInspection,
  PreRentalInspection,
  PostRentalInspection,
  VehicleInspectionFactory,
  PreRentalInspectionFactory,
  PostRentalInspectionFactory,
  getInspectionFactory
};
