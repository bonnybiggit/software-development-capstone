import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchEvents } from '../src/domain/eventSearch.js';
import {
  addTier, bookTickets, cancelBooking, createEvent, createStore,
  listEventSummaries, publishEvent, seatsLeft, unpublishEvent,
} from '../src/domain/inventory.js';

const eventDetails = {
  title: 'Lagos Tech Meetup',
  city: 'Lagos',
  venue: 'Yaba Hub',
  startsAt: '2026-12-05T17:00:00Z',
  organizerId: 'organizer-1',
};

function setupEvent() {
  const store = createStore();
  const event = createEvent(store, eventDetails);
  return { store, event };
}

test('new events are drafts and are visible only when drafts are requested', () => {
  const { store, event } = setupEvent();
  assert.equal(event.status, 'draft');
  assert.ok(event.id);
  assert.equal(store.events.get(event.id), event);
  assert.deepEqual(listEventSummaries(store), []);
  assert.deepEqual(listEventSummaries(store, { publishedOnly: false }), [{
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    status: 'draft',
    tierCount: 0,
    minPriceCents: null,
    seatsLeft: 0,
  }]);
});

test('rejects missing title or city and invalid dates without saving an event', () => {
  const store = createStore();
  for (const changes of [
    { title: undefined }, { city: undefined }, { startsAt: 'not a date' },
    { startsAt: '2026-02-30T09:00:00Z' },
  ]) {
    assert.throws(() => createEvent(store, { ...eventDetails, ...changes }), { code: 'VALIDATION' });
    assert.equal(store.events.size, 0);
  }
});

test('saves a new tier with no tickets sold and its full capacity available', () => {
  const { store, event } = setupEvent();
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 100 });
  assert.equal(store.tiers.get(tier.id), tier);
  assert.equal(tier.priceCents, 500_000);
  assert.equal(tier.sold, 0);
  assert.equal(seatsLeft(tier), 100);
});

test('rejects invalid tier price or capacity and an unknown event ID', () => {
  const { store, event } = setupEvent();
  const tier = { name: 'General', priceCents: 500_000, capacity: 100 };
  assert.throws(() => addTier(store, event.id, { ...tier, priceCents: 1.5 }), { code: 'VALIDATION' });
  assert.throws(() => addTier(store, event.id, { ...tier, capacity: 0 }), { code: 'VALIDATION' });
  assert.throws(() => addTier(store, 'missing', tier), { code: 'NOT_FOUND' });
  assert.equal(store.tiers.size, 0);
});

test('publishing without tiers fails and leaves the event in draft', () => {
  const { store, event } = setupEvent();
  assert.throws(() => publishEvent(store, event.id), { code: 'INVALID_STATE' });
  assert.equal(event.status, 'draft');
  assert.deepEqual(listEventSummaries(store), []);
});

test('publishing with a tier makes the event public and unpublishing hides it', () => {
  const { store, event } = setupEvent();
  addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
  assert.equal(publishEvent(store, event.id).status, 'published');
  assert.deepEqual(listEventSummaries(store).map(({ id }) => id), [event.id]);
  assert.equal(searchEvents(listEventSummaries(store), { q: 'tech' }).length, 1);

  assert.equal(unpublishEvent(store, event.id).status, 'draft');
  assert.deepEqual(listEventSummaries(store), []);
  assert.deepEqual(searchEvents(listEventSummaries(store), { q: 'tech' }), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].tierCount, 1);
});

test('publishing or unpublishing an unknown event returns NOT_FOUND', () => {
  const store = createStore();
  assert.throws(() => publishEvent(store, 'missing'), { code: 'NOT_FOUND' });
  assert.throws(() => unpublishEvent(store, 'missing'), { code: 'NOT_FOUND' });
});

test('summaries show the cheapest tier and track remaining seats across tiers', () => {
  const { store, event } = setupEvent();
  const vip = addTier(store, event.id, { name: 'VIP', priceCents: 900_000, capacity: 2 });
  const general = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
  publishEvent(store, event.id);

  const [initial] = listEventSummaries(store);
  assert.equal(initial.tierCount, 2);
  assert.equal(initial.minPriceCents, 500_000);
  assert.equal(initial.seatsLeft, 5);

  const booking = bookTickets(store, general.id, 'ada', 3);
  bookTickets(store, vip.id, 'bayo', 1);
  const [afterBooking] = listEventSummaries(store);
  assert.equal(afterBooking.minPriceCents, 500_000);
  assert.equal(afterBooking.seatsLeft, 1);
  assert.equal(initial.seatsLeft, 5);

  cancelBooking(store, booking.reference);
  assert.equal(listEventSummaries(store)[0].seatsLeft, 4);
});

test('books two of three seats at a whole-unit price and rejects an over-capacity request', () => {
  const { store, event } = setupEvent();
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
  publishEvent(store, event.id);

  const booking = bookTickets(store, tier.id, 'ada', 2);
  assert.equal(booking.status, 'pending');
  assert.equal(booking.quantity, 2);
  assert.equal(booking.amountCents, 1_000_000);
  assert.equal(seatsLeft(tier), 1);

  assert.throws(() => bookTickets(store, tier.id, 'bayo', 2), { code: 'SOLD_OUT' });
  assert.equal(seatsLeft(tier), 1);
  assert.deepEqual([...store.bookings.values()], [booking]);
  assert.equal(store.bookingsByReference.size, 1);
});

test('rejects zero, negative, fractional and above-limit booking quantities', () => {
  const { store, event } = setupEvent();
  const tier = addTier(store, event.id, { name: 'General', priceCents: 500_000, capacity: 20 });
  for (const quantity of [0, -1, 1.5, 11]) {
    assert.throws(() => bookTickets(store, tier.id, 'ada', quantity), { code: 'VALIDATION' });
  }
  assert.equal(seatsLeft(tier), 20);
  assert.equal(store.bookings.size, 0);
});
