import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DomainError } from '../src/domain/errors.js';
import { filterEvents, searchEvents, sortEvents } from '../src/domain/eventSearch.js';

function event(id, fields = {}) {
  return {
    id,
    title: 'Lagos Tech Meetup',
    venue: 'Yaba Hub',
    city: 'Lagos',
    startsAt: '2026-12-05T17:00:00.000Z',
    minPriceCents: 500_000,
    seatsLeft: 3,
    ...fields,
  };
}

const lagos = event('lagos');
const abuja = event('abuja', {
  title: 'Abuja Jazz Night', venue: 'Rhythm Hall', city: 'Abuja',
  minPriceCents: 800_000, seatsLeft: 7,
});

test('searches case-insensitively in titles or venues', () => {
  assert.deepEqual(filterEvents([lagos, abuja], { q: ' JAZZ ' }), [abuja]);
  assert.deepEqual(filterEvents([lagos, abuja], { q: 'yABA' }), [lagos]);
  assert.deepEqual(filterEvents([lagos], { q: 'Meetup Yaba' }), []);
});

test('matches city exactly while ignoring case', () => {
  const outsideCity = event('outside', { city: 'Lagos Mainland' });
  assert.deepEqual(filterEvents([lagos, abuja, outsideCity], { city: 'lAGOS' }), [lagos]);
});

test('includes both timestamp bounds and the entire date-only upper day', () => {
  const before = event('before', { startsAt: '2026-12-04T23:59:59.999Z' });
  const opening = event('opening', { startsAt: '2026-12-05T00:00:00.000Z' });
  const closing = event('closing', { startsAt: '2026-12-05T23:59:59.999Z' });
  const after = event('after', { startsAt: '2026-12-06T00:00:00.000Z' });
  const events = [before, opening, lagos, closing, after];
  assert.deepEqual(filterEvents(events, { from: '2026-12-05', to: '2026-12-05' }),
    [opening, lagos, closing]);
  assert.deepEqual(filterEvents(events, {
    from: '2026-12-05T01:00:00+01:00',
    to: '2026-12-05T17:00:00Z',
  }), [opening, lagos]);
});

test('combines text, city, dates, price and availability before sorting', () => {
  const cheaper = event('cheaper', { minPriceCents: 100_000 });
  const events = [
    lagos,
    cheaper,
    event('wrong-text', { title: 'Design Conference' }),
    event('wrong-city', { city: 'Abuja' }),
    event('wrong-date', { startsAt: '2026-12-06T00:00:00Z' }),
    event('too-expensive', { minPriceCents: 500_001 }),
    event('sold-out', { seatsLeft: 0 }),
  ];
  assert.deepEqual(searchEvents(events, {
    q: 'tech', city: 'lagos', from: '2026-12-05', to: '2026-12-05',
    maxPriceCents: 500_000, onlyAvailable: true,
  }, 'price'), [cheaper, lagos]);
});

test('includes free events under a zero price cap and sorts unpriced events last', () => {
  const free = event('free', { minPriceCents: 0 });
  const unpriced = event('unpriced', { minPriceCents: null, seatsLeft: 0 });
  const anotherUnpriced = event('another', { minPriceCents: null, seatsLeft: 0 });
  const events = [unpriced, lagos, anotherUnpriced, free];
  assert.deepEqual(filterEvents(events, { maxPriceCents: 0 }), [free]);
  assert.deepEqual(sortEvents(events, 'price'), [free, lagos, anotherUnpriced, unpriced]);
});

test('sorts by full start time, then title and ID for equal instants', () => {
  const later = event('later', { title: 'Alpha', startsAt: '2026-12-05T17:00:00Z' });
  const first = event('a', { title: 'Alpha', startsAt: '2026-12-05T09:00:00Z' });
  const second = event('b', { title: 'alpha', startsAt: '2026-12-05T10:00:00+01:00' });
  const third = event('c', { title: 'Zeta', startsAt: '2026-12-05T09:00:00Z' });
  assert.deepEqual(sortEvents([later, third, second, first]), [first, second, third, later]);
});

test('sorts by most available seats and breaks both availability and price ties', () => {
  const first = event('a', { title: 'Alpha' });
  const second = event('b', { title: 'alpha' });
  const third = event('c', { title: 'Zeta' });
  const events = [third, abuja, second, first];
  assert.deepEqual(sortEvents(events, 'availability'), [abuja, first, second, third]);
  assert.deepEqual(sortEvents(events, 'price'), [first, second, third, abuja]);
});

test('returns a new empty array for empty input or no matches', () => {
  const empty = [];
  const result = searchEvents(empty);
  assert.deepEqual(result, []);
  assert.notStrictEqual(result, empty);
  assert.deepEqual(searchEvents([lagos], { q: 'no match' }), []);
});

test('filtering, sorting, and searching leave the source array and events unchanged', () => {
  const events = Object.freeze([Object.freeze(abuja), Object.freeze(lagos)]);
  for (const result of [filterEvents(events), sortEvents(events, 'price'), searchEvents(events)]) {
    assert.notStrictEqual(result, events);
  }
  assert.deepEqual(events, [abuja, lagos]);
});

test('rejects invalid dates and prices even on an empty list', () => {
  for (const criteria of [
    { from: 'bad date' },
    { to: '2026-02-30' },
    { from: '2026-02-29T09:00:00Z' },
    { to: '2026-12-05T25:00:00Z' },
    { to: null },
    { maxPriceCents: 100.5 },
    { maxPriceCents: -1 },
    { maxPriceCents: '500000' },
  ]) {
    assert.throws(() => filterEvents([], criteria), { name: DomainError.name, code: 'VALIDATION' });
  }
});

test('rejects unsupported sorting options', () => {
  for (const option of ['title', 'toString', null]) {
    assert.throws(() => searchEvents([], {}, option), { name: DomainError.name, code: 'VALIDATION' });
  }
});
