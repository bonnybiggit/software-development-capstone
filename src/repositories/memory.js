import { DomainError } from '../domain/errors.js';
import * as inventory from '../domain/inventory.js';

export function createMemoryRepository() {
  const store = inventory.createStore();

  function getBooking(reference) {
    const booking = inventory.findBookingByReference(store, reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    return booking;
  }

  function getEvent(id) {
    const event = store.events.get(id);
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
    return event;
  }

  function details(event) {
    return {
      ...event,
      tiers: event.tierIds.map((id) => {
        const tier = store.tiers.get(id);
        return { ...tier, seatsLeft: inventory.seatsLeft(tier) };
      }),
    };
  }

  return {
    async createEvent(input) {
      return inventory.createEvent(store, input);
    },
    async getEvent(id) {
      return getEvent(id);
    },
    async getEventDetails(id) {
      return details(getEvent(id));
    },
    async listOwnedEvents(userId) {
      return [...store.events.values()].filter(({ organizerId }) => organizerId === userId).map(details);
    },
    async updateEvent(id, { title, city, venue, startsAt }) {
      return Object.assign(getEvent(id), { title, city, venue, startsAt });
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
    async listBookings(userId) {
      return [...store.bookings.values()].filter((booking) => booking.userId === userId).reverse().map((booking) => {
        const tier = store.tiers.get(booking.tierId);
        const event = getEvent(tier.eventId);
        return { ...booking, eventId: event.id, eventTitle: event.title, tierName: tier.name };
      });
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
