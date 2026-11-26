import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { calculateRefund } from '../domain/refundPolicy.js';

export function requireBookingOwner(booking, userId) {
  if (booking.userId !== userId) throw new DomainError('NOT_FOUND', 'Booking not found');
}

export function cancellationTerms(booking, event, now) {
  const refundCents = booking.status === 'paid' ? calculateRefund({
    amountCents: booking.amountCents, startsAt: event.startsAt, now,
  }) : 0;
  const status = refundCents > 0 ? 'refunded' : 'cancelled';
  assertTransition(booking.status, status);
  return { status, refundCents };
}

export function createSeatService(repository) {
  return {
    async expireReservations() {
      return repository.runMaintenance((booking) => assertTransition(booking.status, 'cancelled'));
    },
  };
}
