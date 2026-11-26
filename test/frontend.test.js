import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { createApi } from '../public/js/api.js';
import { formatEventDate, formatMoney } from '../public/js/ui.js';
import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/http/app.js';
import { createAuthRepository } from '../src/repositories/auth.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createAuthService } from '../src/services/authService.js';

const db = openDatabase(':memory:');
const repository = createSqliteRepository(db);
const auth = createAuthService(createAuthRepository(db), { secret: 'frontend-test-only-secret-for-group38' });
const server = createApp({ repository, auth });
const password = 'Only-for-tests-38';
let base;
let organizer;
let attendee;
let event;
let tier;

const client = (token, onExpired) => createApi({
  fetcher: (path, options) => fetch(base + path, options), token: () => token, onExpired,
});

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
  const publicApi = client();
  const [organizerSession, attendeeSession] = await Promise.all([
    publicApi.signup({ email: 'organizer@frontend.example', password, role: 'organizer' }),
    publicApi.signup({ email: 'attendee@frontend.example', password }),
  ]);
  organizer = client(organizerSession.token);
  attendee = client(attendeeSession.token);
  event = await organizer.createEvent({
    title: 'Live API Meetup', city: 'Lagos', venue: 'Civic Centre', startsAt: '2026-12-13T17:00:00Z',
  });
  tier = await organizer.addTier(event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
  await organizer.publish(event.id, true);
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

test('browser adapter sends combined filters and fetches published events over HTTP', async () => {
  const api = client();
  const listings = await api.listEvents({
    q: 'CIVIC', city: 'lagos', maxPriceCents: 500_000, from: '2026-12-13', to: '2026-12-13',
    onlyAvailable: true,
  }, 'price');
  assert.deepEqual(listings.map(({ id }) => id), [event.id]);
  assert.deepEqual(await api.listEvents({ maxPriceCents: 0 }), []);
  await assert.rejects(api.listEvents({ to: '2026-02-30' }), { code: 'VALIDATION' });
  await assert.rejects(api.listEvents({}, 'unsupported'), { code: 'VALIDATION' });
  assert.equal((await api.getEvent(event.id)).tiers[0].seatsLeft, 3);
});

test('browser adapter creates and edits an owned draft without showing it in public results', async () => {
  const draft = await organizer.createEvent({
    title: 'New draft', city: 'Lagos', venue: 'Yaba Hub', startsAt: '2026-12-20',
  });
  await organizer.editEvent(draft.id, { title: 'Edited draft' });
  const owned = await organizer.ownedEvents();
  assert.equal(owned.find(({ id }) => id === draft.id).title, 'Edited draft');
  await assert.rejects(client().getEvent(draft.id), { code: 'NOT_FOUND' });
});

test('browser adapter handles quantity, live totals, decline, payment and sold-out responses', async () => {
  await assert.rejects(attendee.createBooking({ tierId: tier.id, quantity: 11 }), { code: 'VALIDATION' });
  const booking = await attendee.createBooking({ tierId: tier.id, quantity: 2 });
  assert.equal(booking.amountCents, 1_000_000);
  assert.equal(booking.status, 'pending');
  assert.equal((await client().getEvent(event.id)).tiers[0].seatsLeft, 1);
  await assert.rejects(attendee.createBooking({ tierId: tier.id, quantity: 2 }), { code: 'SOLD_OUT' });
  await assert.rejects(attendee.pay(booking.reference, { decline: true }), { code: 'PAYMENT_DECLINED' });
  assert.equal((await attendee.listBookings())[0].status, 'pending');
  assert.equal((await attendee.pay(booking.reference)).reference, booking.reference);
  assert.equal((await attendee.listBookings())[0].status, 'paid');
});

test('browser adapter cancels a pending booking and shows seats released', async () => {
  const booking = await attendee.createBooking({ tierId: tier.id, quantity: 1 });
  assert.equal((await client().getEvent(event.id)).tiers[0].seatsLeft, 0);
  assert.equal((await attendee.cancelBooking(booking.reference)).status, 'cancelled');
  assert.equal((await client().getEvent(event.id)).tiers[0].seatsLeft, 1);
});

test('browser adapter clears a rejected session upon the next protected request', async () => {
  const { token } = await client().login({ email: 'attendee@frontend.example', password });
  let cleared = false;
  const session = client(token, () => { cleared = true; });
  assert.equal((await session.me()).role, 'attendee');
  assert.equal((await session.logout()).status, 'signed_out');
  await assert.rejects(session.listBookings(), { code: 'UNAUTHENTICATED' });
  assert.equal(cleared, true);
});

test('formats live amounts as naira and event dates in West Africa Time', () => {
  assert.equal(formatMoney(250_000), '₦2,500');
  assert.equal(formatMoney(125), '₦1.25');
  assert.match(formatEventDate('2026-12-13T17:00:00Z'), /6:00 pm WAT$/);
});
