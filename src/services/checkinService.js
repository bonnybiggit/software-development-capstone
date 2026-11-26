import { DomainError } from '../domain/errors.js';
import { requireBookingOwner } from './seatService.js';

export function createCheckinService(repository, codec, clock) {
  return {
    async ticket(userId, reference) {
      const booking = await repository.getBooking(reference);
      requireBookingOwner(booking, userId);
      if (booking.status !== 'paid') throw new DomainError('INVALID_STATE', 'Only paid bookings have an active ticket code');
      return { token: codec.sign(reference, Math.floor(clock.now() / 1000)) };
    },
    async assign(organizerId, eventId, { email }) {
      if (typeof email !== 'string' || !email.trim() || email.length > 254) {
        throw new DomainError('VALIDATION', 'Enter the staff account email');
      }
      const event = await repository.getEvent(eventId);
      if (event.organizerId !== organizerId) throw new DomainError('FORBIDDEN', 'Only the event organizer can assign staff');
      return repository.assignStaff(eventId, email.trim().toLowerCase());
    },
    events(userId) {
      return repository.listStaffEvents(userId);
    },
    async scan(userId, { eventId, token }) {
      if (typeof eventId !== 'string' || !eventId.trim() || eventId.length > 128) {
        throw new DomainError('VALIDATION', 'Choose an assigned event');
      }
      if (!await repository.isStaffAssigned(userId, eventId)) {
        throw new DomainError('FORBIDDEN', 'You are not assigned to this event');
      }
      const { reference } = codec.verify(token);
      const checkedInAt = new Date(clock.now()).toISOString();
      const result = await repository.checkIn(reference, eventId, userId, checkedInAt);
      if (result) return result;

      const prior = await repository.getEventScan(reference, eventId, userId);
      if (prior?.status === 'checked_in') {
        throw new DomainError('ALREADY_CHECKED_IN', 'This ticket was already used', { checkedInAt: prior.checkedInAt });
      }
      throw new DomainError('INVALID', 'This ticket is invalid for this event or booking status');
    },
  };
}
