import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { systemClock } from '../lib/clock.js';
import { cancellationTerms, requireBookingOwner } from './seatService.js';

function requireAttendee(booking, userId) {
  if (booking.userId !== userId) {
    throw new DomainError('FORBIDDEN', 'Only the attendee who booked can change this booking');
  }
}

export function createBookingService(repository, gateway, clock = systemClock) {
  return {
    list(userId) {
      return repository.listBookings(userId);
    },
    async read(userId, reference) {
      const booking = await repository.getBooking(reference);
      requireBookingOwner(booking, userId);
      return booking;
    },
    async quoteCancellation(userId, reference) {
      const booking = await repository.getBooking(reference);
      requireBookingOwner(booking, userId);
      const event = await repository.getBookingEvent(booking);
      return { reference, ...cancellationTerms(booking, event, clock.now()) };
    },
    book(userId, { tierId, quantity }) {
      if (typeof tierId !== 'string' || !tierId.trim()) {
        throw new DomainError('VALIDATION', 'tierId is required');
      }
      return repository.book(tierId, userId, quantity, (event) => {
        if (event.status !== 'published') {
          throw new DomainError('INVALID_STATE', 'Only published events can be booked');
        }
      });
    },
    async pay(userId, reference, { decline = false }) {
      if (typeof decline !== 'boolean') {
        throw new DomainError('VALIDATION', 'decline must be a boolean');
      }
      function validate(booking) {
        requireAttendee(booking, userId);
        if (booking.cancellationReason === 'expired'
            || (booking.status === 'pending' && booking.expiresAt != null && booking.expiresAt <= clock.now())) {
          throw new DomainError('BOOKING_EXPIRED', 'The unpaid booking has expired');
        }
        assertTransition(booking.status, 'paid');
      }

      validate(await repository.getBooking(reference));
      const result = await gateway.charge({
        decline,
        // Recheck and update together before the mock confirms a successful charge.
        confirm: () => repository.markPaid(reference, validate),
      });
      if (!result.approved) throw new DomainError('PAYMENT_DECLINED', 'Mock payment declined');
      return result.booking;
    },
    cancel(userId, reference, { expectedRefundCents } = {}) {
      if (expectedRefundCents !== undefined && (!Number.isSafeInteger(expectedRefundCents) || expectedRefundCents < 0)) {
        throw new DomainError('VALIDATION', 'expectedRefundCents must be a nonnegative whole number');
      }
      return repository.cancel(reference, (booking, event, now) => {
        requireBookingOwner(booking, userId);
        const terms = cancellationTerms(booking, event, now);
        if (expectedRefundCents !== undefined && terms.refundCents !== expectedRefundCents) {
          throw new DomainError('REFUND_CHANGED', 'The refund amount changed. Review the latest quote before cancelling');
        }
        return terms;
      }, gateway.refund);
    },
  };
}
