import { DomainError } from '../domain/errors.js';
import { searchEvents } from '../domain/eventSearch.js';
import { makeEvent } from '../domain/inventory.js';

function checkVenue(venue) {
  if (venue !== undefined && typeof venue !== 'string') {
    throw new DomainError('VALIDATION', 'venue must be text');
  }
}

export function createEventService(repository) {
  async function requireOrganizer(id, userId) {
    const event = await repository.getEvent(id);
    if (event.organizerId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the event organizer can modify this event');
    }
    return event;
  }

  return {
    create(userId, { title, city, venue, startsAt }) {
      checkVenue(venue);
      return repository.createEvent({ title, city, venue, startsAt, organizerId: userId });
    },
    owned(userId) {
      return repository.listOwnedEvents(userId);
    },
    async details(id) {
      const event = await repository.getEventDetails(id);
      if (event.status !== 'published') throw new DomainError('NOT_FOUND', 'Event not found');
      return event;
    },
    async edit(userId, id, input) {
      const event = await requireOrganizer(id, userId);
      const { title = event.title, city = event.city, venue = event.venue, startsAt = event.startsAt } = input;
      checkVenue(venue);
      const details = makeEvent({ title, city, venue, startsAt, organizerId: userId });
      return repository.updateEvent(id, details);
    },
    async addTier(userId, id, input) {
      await requireOrganizer(id, userId);
      return repository.addTier(id, input);
    },
    async publish(userId, id) {
      await requireOrganizer(id, userId);
      return repository.publishEvent(id);
    },
    async unpublish(userId, id) {
      await requireOrganizer(id, userId);
      return repository.unpublishEvent(id);
    },
    async search(criteria, sortBy) {
      return searchEvents(await repository.listEvents(), criteria, sortBy);
    },
  };
}
