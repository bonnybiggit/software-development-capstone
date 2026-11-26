import { DomainError } from '../domain/errors.js';
import { seatsLeft } from '../domain/inventory.js';

export function createWaitlistService(repository) {
  return {
    join(userId, { tierId }) {
      if (typeof tierId !== 'string' || !tierId.trim()) {
        throw new DomainError('VALIDATION', 'tierId is required');
      }
      return repository.joinWaitlist(userId, tierId, (tier, event, duplicate) => {
        if (event.status !== 'published') throw new DomainError('NOT_FOUND', 'Event not found');
        if (duplicate) throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
        if (seatsLeft(tier) > 0) throw new DomainError('NOT_SOLD_OUT', 'Tickets are still available');
      });
    },
    list(userId) {
      return repository.listWaitlist(userId);
    },
    accept(userId, id) {
      const offerId = Number(id);
      if (!/^\d+$/.test(id) || !Number.isSafeInteger(offerId) || offerId < 1) {
        throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      }
      return repository.acceptWaitlist(userId, offerId, (entry, userId, now, event) => {
        if (entry?.userId !== userId) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
        if (entry.status === 'expired' || (entry.status === 'offered' && entry.offerExpiresAt <= now)) {
          throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
        }
        if (entry.status !== 'offered' || event.status !== 'published') {
          throw new DomainError('INVALID_STATE', 'This waitlist offer cannot be accepted');
        }
      });
    },
  };
}
