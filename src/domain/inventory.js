// Build 1: the domain core, running entirely in memory.
// No server, no database. Just objects, Maps and rules.
// Build 4 replaces this file with services + repositories.

import { newId, referenceCode } from './ids.js';
import { Queue } from './waitlistQueue.js';
import { DomainError } from './errors.js';

export const MAX_TICKETS_PER_BOOKING = 10;

// Bookings in these states are holding seats. A cancelled one is not.
const HOLDS_SEATS = new Set(['pending', 'paid']);

export function createStore() {
  return {
    events: new Map(), // eventId -> event
    tiers: new Map(), // tierId -> tier
    bookings: new Map(), // bookingId -> booking
    bookingsByReference: new Map(), // reference -> booking  (hash map = O(1) lookup)
    waitlists: new Map(), // tierId -> Queue
  };
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${field} is required`);
  }
  return value.trim();
}

function requireWholeNumber(value, field, min) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new DomainError('VALIDATION', `${field} must be a safe whole number of at least ${min}`);
  }
  return value;
}

function getTier(store, tierId) {
  const tier = store.tiers.get(tierId);
  if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
  return tier;
}

function getEvent(store, eventId) {
  const event = store.events.get(eventId);
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
  return event;
}

export function makeEvent({ title, city, venue = '', startsAt, organizerId }) {
  const input = requireText(startsAt, 'startsAt');
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError('VALIDATION', 'startsAt must be a valid date');
  }
  // JavaScript can silently roll an impossible ISO date into the next month.
  const isoDay = input.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
  if (isoDay && new Date(isoDay).toISOString().slice(0, 10) !== isoDay) {
    throw new DomainError('VALIDATION', 'startsAt must be a valid date');
  }
  return {
    id: newId(),
    organizerId: requireText(organizerId, 'Organizer ID'),
    title: requireText(title, 'Title'),
    city: requireText(city, 'City'),
    venue: String(venue).trim(),
    startsAt: date.toISOString(),
    status: 'draft',
    tierIds: [],
  };
}

export function createEvent(store, input) {
  const event = makeEvent(input);
  store.events.set(event.id, event);
  return event;
}

export function makeTier(eventId, { name, priceCents, capacity }) {
  return {
    id: newId(),
    eventId,
    name: requireText(name, 'Tier name'),
    // Money is ALWAYS whole cents. 0.1 + 0.2 !== 0.3 in floating point.
    priceCents: requireWholeNumber(priceCents, 'priceCents', 0),
    capacity: requireWholeNumber(capacity, 'capacity', 1),
    sold: 0,
  };
}

export function addTier(store, eventId, input) {
  const event = getEvent(store, eventId);
  const tier = makeTier(eventId, input);
  store.tiers.set(tier.id, tier);
  store.waitlists.set(tier.id, new Queue());
  event.tierIds.push(tier.id);
  return tier;
}

export function assertPublishable(event) {
  if (event.tierIds.length === 0) {
    throw new DomainError('INVALID_STATE', 'Add at least one ticket tier before publishing');
  }
}

export function publishEvent(store, eventId) {
  const event = getEvent(store, eventId);
  assertPublishable(event);
  event.status = 'published';
  return event;
}

export function unpublishEvent(store, eventId) {
  const event = getEvent(store, eventId);
  event.status = 'draft';
  return event;
}

export function listEventSummaries(store, { publishedOnly = true } = {}) {
  return [...store.events.values()]
    .filter((event) => !publishedOnly || event.status === 'published')
    .map((event) => {
      const tiers = event.tierIds.map((tierId) => getTier(store, tierId));
      return {
        id: event.id,
        title: event.title,
        city: event.city,
        venue: event.venue,
        startsAt: event.startsAt,
        status: event.status,
        tierCount: tiers.length,
        minPriceCents: tiers.length === 0 ? null : Math.min(...tiers.map((tier) => tier.priceCents)),
        seatsLeft: tiers.reduce((total, tier) => total + seatsLeft(tier), 0),
      };
    });
}

export function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

export function validateBookingInput(userId, quantity) {
  const attendeeId = requireText(userId, 'Attendee ID');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    throw new DomainError('VALIDATION', `quantity must be between 1 and ${MAX_TICKETS_PER_BOOKING}`);
  }
  return attendeeId;
}

export function makeBooking(tier, attendeeId, quantity, referenceExists, now = Date.now()) {
  const amountCents = requireWholeNumber(tier.priceCents * quantity, 'amountCents', 0);

  let reference;
  do {
    reference = referenceCode();
  } while (referenceExists(reference));

  return {
    id: newId(),
    reference,
    userId: attendeeId,
    tierId: tier.id,
    quantity,
    amountCents,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
  };
}

export function soldOutError(tier) {
  const left = seatsLeft(tier);
  const message = left === 0 ? `${tier.name} is sold out` : `Only ${left} ticket(s) left in ${tier.name}`;
  return new DomainError('SOLD_OUT', message, { seatsLeft: left });
}

export function bookTickets(store, tierId, userId, quantity) {
  const tier = getTier(store, tierId);
  const attendeeId = validateBookingInput(userId, quantity);
  if (seatsLeft(tier) < quantity) throw soldOutError(tier);

  const booking = makeBooking(tier, attendeeId, quantity, (reference) => store.bookingsByReference.has(reference));
  tier.sold += quantity;
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

export function findBookingByReference(store, reference) {
  return store.bookingsByReference.get(reference);
}

export function cancelBooking(store, reference) {
  const booking = findBookingByReference(store, reference);
  if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
  if (!HOLDS_SEATS.has(booking.status)) {
    throw new DomainError('INVALID_STATE', `A ${booking.status} booking cannot be cancelled`);
  }
  getTier(store, booking.tierId).sold -= booking.quantity;
  booking.status = 'cancelled';
  return booking;
}

export function joinWaitlist(store, tierId, userId, quantity) {
  const tier = getTier(store, tierId);
  const attendeeId = requireText(userId, 'Attendee ID');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    throw new DomainError('VALIDATION', `quantity must be between 1 and ${MAX_TICKETS_PER_BOOKING}`);
  }
  if (seatsLeft(tier) >= quantity) {
    throw new DomainError('NOT_SOLD_OUT', 'Seats are available, so book them instead');
  }
  const queue = store.waitlists.get(tierId);
  queue.enqueue({ userId: attendeeId, quantity });
  return { position: queue.size };
}

// Strict first-in-first-out: only the person at the head of the line is considered.
// Discussion question for class: what happens if the head wants 4 seats and only 1 is free?
export function offerNextOnWaitlist(store, tierId) {
  const tier = getTier(store, tierId);
  const queue = store.waitlists.get(tierId);
  const head = queue.peek();
  if (!head || seatsLeft(tier) < head.quantity) return undefined;
  return queue.dequeue();
}
