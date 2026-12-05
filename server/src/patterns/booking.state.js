/**
 * Behavioral Pattern: State Pattern
 *
 * Governs DriveMate booking lifecycle transitions across MongoDB PackageBooking states:
 *   pending -> confirmed -> in_progress -> completed
 *        \-> cancelled  (or pending_reconciliation on late colliding payment)
 *
 * Encapsulates legal transition rules inside concrete State classes rather than
 * scattering raw string conditionals across controllers and services.
 */

class IllegalBookingStateTransitionError extends Error {
  constructor(fromState, action, customMessage = null, statusCode = 400) {
    super(
      customMessage ||
        `Illegal booking state transition: cannot perform "${action}" while booking is "${fromState}".`
    );
    this.name = 'IllegalBookingStateTransitionError';
    this.fromState = fromState;
    this.action = action;
    this.statusCode = statusCode;
  }
}

class BaseBookingState {
  constructor(name) {
    this.name = name;
  }

  getStateName() {
    return this.name;
  }

  confirmPayment(context, _options = {}) {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'confirmPayment',
      `Bookings with status "${this.name}" cannot be confirmed.`
    );
  }

  expireHold(context, _note = '') {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'expireHold',
      `Only pending holds can expire (current status: "${this.name}").`
    );
  }

  cancel(context, _options = {}) {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'cancel',
      `Bookings with status "${this.name}" are not eligible for cancellation.`
    );
  }

  dispatch(context, _options = {}) {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'dispatch',
      `Cannot dispatch booking with status "${this.name}". Only confirmed bookings can be dispatched.`
    );
  }

  completeReturn(context, _options = {}) {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'completeReturn',
      `Cannot check in booking with status "${this.name}". Only in-progress bookings can be returned.`
    );
  }

  markPendingReconciliation(context, _options = {}) {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'markPendingReconciliation',
      `Cannot move booking from "${this.name}" to pending_reconciliation.`
    );
  }
}

class PendingBookingState extends BaseBookingState {
  constructor() {
    super('pending');
  }

  confirmPayment(context) {
    context.booking.booking_status = 'confirmed';
    context.booking.payment_status = 'paid';
    context.booking.hold_expires_at = null;
    context.setState(createBookingState('confirmed'));
    return 'confirmed';
  }

  expireHold(context, note = '') {
    context.booking.booking_status = 'cancelled';
    context.booking.hold_expires_at = null;
    if (note) {
      context.appendOperatorNote(note);
    }
    context.setState(createBookingState('cancelled'));
    return 'cancelled';
  }

  cancel(context, { note = '' } = {}) {
    context.booking.booking_status = 'cancelled';
    context.booking.hold_expires_at = null;
    if (note) {
      context.appendOperatorNote(note);
    }
    context.setState(createBookingState('cancelled'));
    return 'cancelled';
  }

  markPendingReconciliation(context, { note = '' } = {}) {
    context.booking.booking_status = 'pending_reconciliation';
    if (note) {
      context.appendOperatorNote(note);
    }
    context.setState(createBookingState('pending_reconciliation'));
    return 'pending_reconciliation';
  }
}

class ConfirmedBookingState extends BaseBookingState {
  constructor() {
    super('confirmed');
  }

  expireHold() {
    // Confirmed bookings ignore background hold expiry sweeps
    return 'confirmed';
  }

  cancel(context, { note = '' } = {}) {
    context.booking.booking_status = 'cancelled';
    if (note) {
      context.appendOperatorNote(note);
    }
    context.setState(createBookingState('cancelled'));
    return 'cancelled';
  }

  dispatch(context) {
    context.booking.booking_status = 'in_progress';
    context.setState(createBookingState('in_progress'));
    return 'in_progress';
  }
}

class InProgressBookingState extends BaseBookingState {
  constructor() {
    super('in_progress');
  }

  cancel() {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'cancel',
      'Trips currently in progress cannot be cancelled online. Please contact concierge or road assistance support.'
    );
  }

  completeReturn(context) {
    context.booking.booking_status = 'completed';
    context.setState(createBookingState('completed'));
    return 'completed';
  }
}

class CompletedBookingState extends BaseBookingState {
  constructor() {
    super('completed');
  }

  cancel() {
    throw new IllegalBookingStateTransitionError(
      this.name,
      'cancel',
      'Completed trips cannot be cancelled.'
    );
  }
}

class CancelledBookingState extends BaseBookingState {
  constructor() {
    super('cancelled');
  }

  confirmPayment(context, { allowExpiredHoldRecovery = false } = {}) {
    if (!allowExpiredHoldRecovery) {
      throw new IllegalBookingStateTransitionError(
        this.name,
        'confirmPayment',
        'Cancelled booking cannot be confirmed without explicit hold recovery verification.'
      );
    }
    context.booking.booking_status = 'confirmed';
    context.booking.payment_status = 'paid';
    context.booking.hold_expires_at = null;
    context.setState(createBookingState('confirmed'));
    return 'confirmed';
  }

  expireHold() {
    return 'cancelled';
  }

  cancel(context, { allowIdempotent = false, note = '' } = {}) {
    if (allowIdempotent) {
      if (note) context.appendOperatorNote(note);
      return 'cancelled';
    }
    throw new IllegalBookingStateTransitionError(
      this.name,
      'cancel',
      'This reservation is already cancelled.'
    );
  }

  markPendingReconciliation(context, { note = '' } = {}) {
    context.booking.booking_status = 'pending_reconciliation';
    if (note) {
      context.appendOperatorNote(note);
    }
    context.setState(createBookingState('pending_reconciliation'));
    return 'pending_reconciliation';
  }
}

class PendingReconciliationBookingState extends BaseBookingState {
  constructor() {
    super('pending_reconciliation');
  }

  cancel(context, { note = '' } = {}) {
    context.booking.booking_status = 'cancelled';
    if (note) context.appendOperatorNote(note);
    context.setState(createBookingState('cancelled'));
    return 'cancelled';
  }

  confirmPayment(context) {
    context.booking.booking_status = 'confirmed';
    context.booking.payment_status = 'paid';
    context.booking.hold_expires_at = null;
    context.setState(createBookingState('confirmed'));
    return 'confirmed';
  }
}

class NoShowBookingState extends BaseBookingState {
  constructor() {
    super('no_show');
  }
}

const STATE_REGISTRY = {
  pending: PendingBookingState,
  confirmed: ConfirmedBookingState,
  in_progress: InProgressBookingState,
  completed: CompletedBookingState,
  cancelled: CancelledBookingState,
  pending_reconciliation: PendingReconciliationBookingState,
  no_show: NoShowBookingState
};

function createBookingState(status = 'pending') {
  const StateClass = STATE_REGISTRY[status];
  if (!StateClass) {
    throw new IllegalBookingStateTransitionError(
      status,
      'initialize',
      `Unknown booking status "${status}".`
    );
  }
  return new StateClass();
}

class BookingStateContext {
  constructor(booking) {
    if (!booking) {
      throw new Error('BookingStateContext requires a valid booking record.');
    }
    this.booking = booking;
    this.state = createBookingState(booking.booking_status || 'pending');
  }

  setState(state) {
    this.state = state;
  }

  getStateName() {
    return this.state.getStateName();
  }

  appendOperatorNote(note) {
    if (!note) return;
    this.booking.operator_notes = [this.booking.operator_notes, note].filter(Boolean).join(' | ');
  }

  confirmPayment(options) {
    return this.state.confirmPayment(this, options);
  }

  expireHold(note) {
    return this.state.expireHold(this, note);
  }

  cancel(options) {
    return this.state.cancel(this, options);
  }

  dispatch(options) {
    return this.state.dispatch(this, options);
  }

  completeReturn(options) {
    return this.state.completeReturn(this, options);
  }

  markPendingReconciliation(options) {
    return this.state.markPendingReconciliation(this, options);
  }
}

module.exports = {
  IllegalBookingStateTransitionError,
  BaseBookingState,
  PendingBookingState,
  ConfirmedBookingState,
  InProgressBookingState,
  CompletedBookingState,
  CancelledBookingState,
  PendingReconciliationBookingState,
  NoShowBookingState,
  BookingStateContext,
  createBookingState
};
