import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';

function requireAttendee(booking, userId) {
  if (booking.userId !== userId) {
    throw new DomainError('FORBIDDEN', 'Only the attendee who booked can change this booking');
  }
}

export function createBookingService(repository, gateway) {
  return {
    list(userId) {
      return repository.listBookings(userId);
    },
    async read(userId, reference) {
      const booking = await repository.getBooking(reference);
      if (booking.userId !== userId) throw new DomainError('NOT_FOUND', 'Booking not found');
      return booking;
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
    cancel(userId, reference) {
      return repository.cancel(reference, (booking) => {
        if (booking.userId !== userId) throw new DomainError('NOT_FOUND', 'Booking not found');
        if (booking.status === 'paid') {
          throw new DomainError('INVALID_TRANSITION', 'Only pending bookings can be cancelled through this API');
        }
        assertTransition(booking.status, 'cancelled');
      });
    },
  };
}
