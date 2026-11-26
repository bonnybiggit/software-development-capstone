import { DomainError } from '../domain/errors.js';
import * as inventory from '../domain/inventory.js';

export function createMemoryRepository() {
  const store = inventory.createStore();

  function getBooking(reference) {
    const booking = inventory.findBookingByReference(store, reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    return booking;
  }

  return {
    async createEvent(input) {
      return inventory.createEvent(store, input);
    },
    async getEvent(id) {
      const event = store.events.get(id);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      return event;
    },
    async addTier(eventId, input) {
      return inventory.addTier(store, eventId, input);
    },
    async publishEvent(id) {
      return inventory.publishEvent(store, id);
    },
    async unpublishEvent(id) {
      return inventory.unpublishEvent(store, id);
    },
    async listEvents() {
      return inventory.listEventSummaries(store);
    },
    async book(tierId, userId, quantity, validateEvent) {
      const tier = store.tiers.get(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      validateEvent(store.events.get(tier.eventId));
      return inventory.bookTickets(store, tierId, userId, quantity);
    },
    async getBooking(reference) {
      return { ...getBooking(reference) };
    },
    async markPaid(reference, validate) {
      const booking = getBooking(reference);
      validate(booking);
      booking.status = 'paid';
      return { ...booking };
    },
    async cancel(reference, validate) {
      validate(getBooking(reference));
      return { ...inventory.cancelBooking(store, reference) };
    },
  };
}
