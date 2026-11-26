import { DomainError } from '../domain/errors.js';
import { searchEvents } from '../domain/eventSearch.js';

export function createEventService(repository) {
  async function requireOrganizer(id, userId) {
    const event = await repository.getEvent(id);
    if (event.organizerId !== userId) {
      throw new DomainError('FORBIDDEN', 'Only the event organizer can modify this event');
    }
  }

  return {
    create(userId, { title, city, venue, startsAt }) {
      if (venue !== undefined && typeof venue !== 'string') {
        throw new DomainError('VALIDATION', 'venue must be text');
      }
      return repository.createEvent({ title, city, venue, startsAt, organizerId: userId });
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
