import { DomainError } from './errors.js';

const day = 24 * 60 * 60_000;

export function calculateRefund({ amountCents, startsAt, now }) {
  const remaining = new Date(startsAt).getTime() - new Date(now).getTime();
  if (remaining <= 0) throw new DomainError('EVENT_STARTED', 'This event has already started');
  if (remaining >= 7 * day) return amountCents;
  if (remaining >= 2 * day) return Math.floor(amountCents / 2);
  return 0;
}
