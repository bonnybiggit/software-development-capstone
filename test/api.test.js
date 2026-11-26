import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { createApp } from '../src/http/app.js';
import * as mockGateway from '../src/lib/mockPaymentGateway.js';

let approvedCharges = 0;
const server = createApp({
  clock: { now: () => Date.parse('2026-11-26T12:00:00Z') },
  gateway: {
    refund: mockGateway.refund,
    async charge(input) {
      const result = await mockGateway.charge(input);
      if (result.approved) approvedCharges += 1;
      return result;
    },
  },
});
let base;
const tokens = new Map();

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
  await Promise.all(Object.entries({
    organizer: 'organizer', 'other-organizer': 'organizer', ada: 'attendee', bayo: 'attendee', stranger: 'attendee',
  }).map(async ([name, role]) => {
    const { status, data } = await post('/auth/signup', undefined, {
      email: `${name}@tests.example`, password: 'Fixture-password-38', role,
    });
    assert.equal(status, 201);
    tokens.set(name, data.token);
  }));
});

after(() => new Promise((resolve, reject) => {
  server.close((error) => error ? reject(error) : resolve());
}));

async function request(path, { method = 'GET', userId, body } = {}) {
  const headers = {};
  if (userId) headers.authorization = `Bearer ${tokens.get(userId)}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
  assert.match(response.headers.get('content-type'), /^application\/json/);
  return { status: response.status, data: await response.json() };
}

function post(path, userId, body) {
  return request(path, { method: 'POST', userId, body });
}

function expectError(result, status, code) {
  assert.equal(result.status, status);
  assert.deepEqual(Object.keys(result.data), ['error']);
  assert.deepEqual(Object.keys(result.data.error), ['code', 'message']);
  assert.equal(result.data.error.code, code);
  assert.ok(result.data.error.message);
}

async function createEvent(title, options = {}) {
  const { status, data } = await post('/events', 'organizer', {
    title, city: 'Lagos', venue: 'Yaba Hub', startsAt: '2026-12-05T17:00:00Z', ...options,
  });
  assert.equal(status, 201);
  return data;
}

async function addTier(eventId, priceCents = 500_000, capacity = 3) {
  const { status, data } = await post(`/events/${eventId}/tiers`, 'organizer', {
    name: 'General', priceCents, capacity,
  });
  assert.equal(status, 201);
  return data;
}

async function publishedEvent(title, { price, capacity, ...details } = {}) {
  const event = await createEvent(title, details);
  const tier = await addTier(event.id, price, capacity);
  assert.equal((await post(`/events/${event.id}/publish`, 'organizer')).status, 200);
  return { event, tier };
}

test('creates drafts, validates creation and tiers, and publishes or unpublishes as owner', async () => {
  expectError(await post('/events', undefined, {}), 401, 'UNAUTHENTICATED');
  expectError(await post('/events', 'organizer', []), 400, 'VALIDATION');
  for (const input of [
    { city: 'Lagos', startsAt: '2026-12-05' },
    { title: 'API Lifecycle', startsAt: '2026-12-05' },
    { title: 'API Lifecycle', city: 'Lagos', startsAt: '2026-02-30' },
  ]) {
    expectError(await post('/events', 'organizer', input), 400, 'VALIDATION');
  }
  const event = await createEvent('API Lifecycle');
  assert.ok(event.id);
  assert.equal(event.status, 'draft');
  assert.deepEqual((await request('/events?q=API%20Lifecycle')).data, []);
  const path = `/events/${event.id}`;
  expectError(await post(path + '/publish', 'organizer'), 409, 'INVALID_STATE');
  expectError(await post('/events/missing/tiers', 'organizer', {}), 404, 'NOT_FOUND');
  expectError(await post(path + '/tiers', 'organizer', { name: 'General', priceCents: 1.5, capacity: 3 }),
    400, 'VALIDATION');
  expectError(await post(path + '/tiers', 'organizer', { name: 'General', priceCents: 500, capacity: 0 }),
    400, 'VALIDATION');
  expectError(await post(path + '/tiers', 'other-organizer', {}), 403, 'FORBIDDEN');
  const tier = await addTier(event.id);
  assert.equal(tier.sold, 0);
  assert.equal(tier.capacity, 3);
  expectError(await post('/bookings', 'ada', { tierId: tier.id, quantity: 1 }), 409, 'INVALID_STATE');
  expectError(await post(path + '/publish', 'other-organizer'), 403, 'FORBIDDEN');
  assert.equal((await post(path + '/publish', 'organizer')).data.status, 'published');
  const [summary] = (await request('/events?q=API%20Lifecycle')).data;
  assert.equal(summary.id, event.id);
  assert.equal(summary.tierCount, 1);
  assert.equal(summary.seatsLeft, 3);
  assert.equal(summary.minPriceCents, 500_000);
  assert.equal((await post(path + '/unpublish', 'organizer')).data.status, 'draft');
  assert.deepEqual((await request('/events?q=API%20Lifecycle')).data, []);
});

test('filters and sorts published events through query parameters', async () => {
  const late = await publishedEvent('Alpha API Search', { price: 100, capacity: 3, venue: 'Rhythm Hall' });
  const early = await publishedEvent('Zeta API Search', {
    price: 200, capacity: 1, venue: 'Rhythm Hall', startsAt: '2026-12-05T08:00:00Z',
  });
  const twin = await publishedEvent('Beta API Search', {
    price: 200, capacity: 2, venue: 'Rhythm Hall', startsAt: '2026-12-05T08:00:00Z',
  });
  await publishedEvent('Abuja API Search', { city: 'Abuja', venue: 'Rhythm Hall' });
  await publishedEvent('Other day API Search', { startsAt: '2026-12-06T00:00:00Z', venue: 'Rhythm Hall' });
  const filters = '/events?q=RHYTHM&city=lagos&from=2026-12-05&to=2026-12-05&maxPriceCents=200&onlyAvailable=true';
  for (const [sort, expected] of [
    ['date', [twin.event.id, early.event.id, late.event.id]],
    ['price', [late.event.id, twin.event.id, early.event.id]],
    ['availability', [late.event.id, twin.event.id, early.event.id]],
  ]) {
    const result = await request(`${filters}&sort=${sort}`);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.map(({ id }) => id), expected);
  }
  await post('/bookings', 'ada', { tierId: early.tier.id, quantity: 1 });
  assert.deepEqual((await request(filters)).data.map(({ id }) => id), [twin.event.id, late.event.id]);
  for (const query of ['from=2026-02-30', 'maxPriceCents=1.5', 'sort=title', 'onlyAvailable=yes']) {
    expectError(await request(`/events?${query}`), 400, 'VALIDATION');
  }
});

test('enforces booking limits, whole money units and remaining capacity', async () => {
  const { tier } = await publishedEvent('API Capacity', { capacity: 3 });
  expectError(await post('/bookings', 'ada', { tierId: 'missing', quantity: 1 }), 404, 'NOT_FOUND');
  for (const quantity of [0, -1, 1.5, 11]) {
    expectError(await post('/bookings', 'ada', { tierId: tier.id, quantity }), 400, 'VALIDATION');
  }
  const booking = await post('/bookings', 'ada', { tierId: tier.id, quantity: 2 });
  assert.equal(booking.status, 201);
  assert.equal(booking.data.status, 'pending');
  assert.equal(booking.data.quantity, 2);
  assert.equal(booking.data.amountCents, 1_000_000);
  assert.ok(booking.data.reference);
  expectError(await post('/bookings', 'bayo', { tierId: tier.id, quantity: 2 }), 409, 'SOLD_OUT');
  assert.equal((await request('/events?q=API%20Capacity')).data[0].seatsLeft, 1);
});

test('handles declines and prevents non-owner, duplicate and concurrent charges', async () => {
  const { tier } = await publishedEvent('API Payment');
  const { data: booking } = await post('/bookings', 'ada', { tierId: tier.id, quantity: 1 });
  const path = `/bookings/${booking.reference}`;
  const initialCharges = approvedCharges;
  expectError(await post(path + '/pay', 'stranger'), 403, 'FORBIDDEN');
  expectError(await post(path + '/pay', 'ada', { decline: 'true' }), 400, 'VALIDATION');
  expectError(await post(path + '/pay', 'ada', { decline: true }), 402, 'PAYMENT_DECLINED');
  assert.equal(approvedCharges, initialCharges);
  const results = await Promise.all([post(path + '/pay', 'ada'), post(path + '/pay', 'ada')]);
  const success = results.find(({ status }) => status === 200);
  assert.equal(success?.data.status, 'paid');
  assert.equal(success.data.reference, booking.reference);
  expectError(results.find(({ status }) => status !== 200), 409, 'INVALID_TRANSITION');
  expectError(await post(path + '/pay', 'ada'), 409, 'INVALID_TRANSITION');
  const refunded = await post(path + '/cancel', 'ada');
  assert.equal(refunded.status, 200);
  assert.equal(refunded.data.status, 'refunded');
  assert.equal(refunded.data.refundCents, booking.amountCents);
  assert.equal(approvedCharges, initialCharges + 1);
});

test('cancels a pending booking once and rejects payment after cancellation', async () => {
  const { tier } = await publishedEvent('API Cancellation');
  const { data: booking } = await post('/bookings', 'ada', { tierId: tier.id, quantity: 2 });
  const path = `/bookings/${booking.reference}`;
  expectError(await post(path + '/cancel', 'stranger'), 404, 'NOT_FOUND');
  const results = await Promise.all([post(path + '/cancel', 'ada'), post(path + '/cancel', 'ada')]);
  assert.equal(results.find(({ status }) => status === 200)?.data.status, 'cancelled');
  expectError(results.find(({ status }) => status !== 200), 409, 'INVALID_TRANSITION');
  expectError(await post(path + '/pay', 'ada'), 409, 'INVALID_TRANSITION');
  expectError(await post('/bookings/missing/pay', 'ada'), 404, 'NOT_FOUND');
  assert.equal((await request('/events?q=API%20Cancellation')).data[0].seatsLeft, 3);
});

test('returns consistent JSON for malformed bodies and unsupported content types', async () => {
  for (const [contentType, body, status, code] of [
    ['application/json', '{', 400, 'BAD_JSON'],
    ['application/json', 'null', 400, 'VALIDATION'],
    ['text/plain', '{}', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  ]) {
    const response = await fetch(base + '/events', {
      method: 'POST', headers: { 'content-type': contentType, authorization: `Bearer ${tokens.get('organizer')}` }, body,
    });
    expectError({ status: response.status, data: await response.json() }, status, code);
  }
});
