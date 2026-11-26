import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockApi, HOLD_MS } from '../public/js/api.js';
import { formatCountdown, formatMoney } from '../public/js/ui.js';

test('mock listings filter by text, city, maximum price, date and availability', async () => {
  const api = createMockApi();
  assert.deepEqual((await api.listEvents({ q: 'CIVIC', city: 'lagos', maxPriceCents: 500_000,
    from: '2026-12-13', to: '2026-12-13', onlyAvailable: true })).map(({ id }) => id), ['lagos-tech']);
  assert.deepEqual(await api.listEvents({ q: 'jazz', onlyAvailable: true }), []);
  assert.deepEqual((await api.listEvents({ maxPriceCents: 0 })).map(({ id }) => id), ['ibadan-market']);
  await assert.rejects(api.listEvents({ maxPriceCents: 1.5 }), { code: 'VALIDATION' });
  await assert.rejects(api.listEvents({ to: '2026-02-30' }), { code: 'VALIDATION' });
  await assert.rejects(api.listEvents({}, 'unsupported'), { code: 'VALIDATION' });
});

test('mock listings sort by time, price or availability and event details identify sold-out tiers', async () => {
  const api = createMockApi();
  assert.equal((await api.listEvents())[0].id, 'lagos-rooftop');
  assert.equal((await api.listEvents({}, 'price'))[0].id, 'ibadan-market');
  assert.deepEqual((await api.listEvents({}, 'availability')).slice(0, 2).map(({ id }) => id),
    ['ibadan-market', 'lagos-street-food']);
  const event = await api.getEvent('lagos-rooftop');
  assert.equal(event.tiers.find(({ id }) => id === 'rooftop-vip').seatsLeft, 0);
  await assert.rejects(api.getEvent('missing'), { code: 'NOT_FOUND' });
});

test('mock checkout enforces quantities and tier capacity and calculates totals in kobo', async () => {
  const api = createMockApi();
  for (const quantity of [0, -1, 1.5, 11]) {
    await assert.rejects(api.createBooking({ tierId: 'tech-workshop', quantity }), { code: 'VALIDATION' });
  }
  await assert.rejects(api.createBooking({ tierId: 'rooftop-vip', quantity: 1 }), { code: 'SOLD_OUT' });
  await assert.rejects(api.createBooking({ tierId: 'tech-general', quantity: 4 }), { code: 'SOLD_OUT' });
  const booking = await api.createBooking({ tierId: 'tech-general', quantity: 2 });
  assert.equal(booking.amountCents, 1_000_000);
  assert.equal(booking.status, 'pending');
  assert.equal((await api.getEvent('lagos-tech')).tiers[0].seatsLeft, 1);
});

test('a declined demo card allows retry and paid bookings survive mock adapter reload', async () => {
  let stored;
  const api = createMockApi({ now: () => 1000, save: (bookings) => { stored = bookings; } });
  const booking = await api.createBooking({ tierId: 'tech-general', quantity: 2 });
  await assert.rejects(api.pay(booking.reference, { decline: true }), { code: 'PAYMENT_DECLINED' });
  assert.equal(stored[0].status, 'pending');
  const paid = await api.pay(booking.reference);
  assert.equal(paid.reference, booking.reference);
  assert.equal(paid.status, 'paid');
  await assert.rejects(api.pay(booking.reference), { code: 'INVALID_TRANSITION' });
  const reopened = createMockApi({ now: () => 1000 + HOLD_MS, bookings: stored });
  assert.equal((await reopened.getEvent('lagos-tech')).tiers[0].seatsLeft, 1);
});

test('expired checkout releases mock seats and rejects payment at the deadline', async () => {
  let now = 1000;
  const api = createMockApi({ now: () => now });
  const booking = await api.createBooking({ tierId: 'tech-general', quantity: 3 });
  assert.equal(booking.expiresAt, now + HOLD_MS);
  assert.equal(formatCountdown(booking.expiresAt, now), '5:00');
  now = booking.expiresAt;
  assert.equal(formatCountdown(booking.expiresAt, now), '0:00');
  await assert.rejects(api.pay(booking.reference), { code: 'EXPIRED' });
  assert.equal((await api.getEvent('lagos-tech')).tiers[0].seatsLeft, 3);
});

test('formats naira and elapsed countdowns consistently', () => {
  assert.equal(formatMoney(250_000), '₦2,500');
  assert.equal(formatMoney(125), '₦1.25');
  assert.equal(formatCountdown(6000, 5030), '0:01');
  assert.equal(formatCountdown(0, 1000), '0:00');
});
