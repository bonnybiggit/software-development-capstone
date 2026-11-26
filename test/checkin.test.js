import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { encodeQr, readTicketImage } from '../public/js/qr.js';
import { createApp } from '../src/http/app.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { createTicketCodec } from '../src/lib/ticketToken.js';

const codec = createTicketCodec('check-in-tests-use-an-isolated-key');
const server = createApp({ ticketCodec: codec });
const tokens = {};
let url;

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}`;
  const roles = { organizer: 'organizer', outsider: 'organizer', attendee: 'attendee',
    otherAttendee: 'attendee', staff: 'staff', otherStaff: 'staff' };
  await Promise.all(Object.entries(roles).map(async ([name, role]) => {
    const { status, data } = await request('/api/auth/signup', undefined,
      { email: `${name}@tests.example`, password: 'Checkin-Fixture-38!', role });
    assert.equal(status, 201);
    tokens[name] = data.token;
  }));
});
after(() => new Promise((resolve) => server.close(resolve)));

async function request(path, user, body) {
  const headers = user ? { Authorization: `Bearer ${tokens[user]}` } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url + path, {
    method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, data: await response.json() };
}

async function setup(days = 10) {
  const event = (await request('/api/events', 'organizer', {
    title: 'Check-in test', city: 'Lagos', startsAt: new Date(Date.now() + days * 86400000).toISOString(),
  })).data;
  const tier = (await request(`/api/events/${event.id}/tiers`, 'organizer', {
    name: 'General', capacity: 8, priceCents: 500_000,
  })).data;
  await request(`/api/events/${event.id}/publish`, 'organizer', {});
  return { event, tier };
}

async function book(tier, pay = true) {
  const booking = (await request('/api/bookings', 'attendee', { tierId: tier.id, quantity: 1 })).data;
  if (pay) assert.equal((await request(`/api/bookings/${booking.reference}/pay`, 'attendee', {})).status, 200);
  return booking;
}

function assign(event, user = 'organizer', email = 'staff@tests.example') {
  return request(`/api/events/${event.id}/staff`, user, { email });
}

function scan(event, token, user = 'staff') {
  return request('/api/checkin', user, { eventId: event.id, token });
}

test('signed token has only a reference and issue time and encodes as a complete QR matrix', () => {
  const claims = { reference: 'ABCD1234', issuedAt: 1234567890 };
  const token = codec.sign(claims.reference, claims.issuedAt);
  assert.deepEqual(JSON.parse(Buffer.from(token.split('.')[0], 'base64url')), claims);
  assert.deepEqual(codec.verify(token), claims);
  const qr = encodeQr(token);
  assert.equal(qr.length, 41);
  assert.ok(qr.every((row) => row.length === 41 && row.every((value) => typeof value === 'boolean')));
  assert.notDeepEqual(qr, encodeQr(codec.sign('ABCD1235', claims.issuedAt)));
  const pixels = Uint8ClampedArray.from(qr.flat().flatMap((dark) => {
    const tone = dark ? 0 : 255;
    return [tone, tone, tone, 255];
  }));
  assert.equal(readTicketImage({ data: pixels, width: 41, height: 41 }), token);
  assert.equal(readTicketImage({ data: pixels.fill(255), width: 41, height: 41 }), null);
  assert.throws(() => codec.verify('not-a-ticket'), { code: 'INVALID' });
  assert.throws(() => createTicketCodec(undefined), /TICKET_SECRET/);
});

test('organizer assigns only their own events, and ticket read and scan are role and owner scoped', async () => {
  const { event, tier } = await setup();
  const booking = await book(tier);
  const path = `/api/bookings/${booking.reference}/ticket`;
  assert.equal((await request(path, 'otherAttendee')).status, 404);
  assert.equal((await request(path, 'staff')).status, 403);
  const token = (await request(path, 'attendee')).data.token;
  assert.equal((await assign(event, 'outsider')).status, 403);
  assert.equal((await assign(event, 'organizer', 'attendee@tests.example')).status, 404);
  assert.equal((await scan(event, token)).status, 403);
  assert.equal((await assign(event)).status, 200);
  assert.ok((await request('/api/staff/events', 'staff')).data.some(({ id }) => id === event.id));
  assert.equal((await scan(event, token, 'attendee')).status, 403);
  assert.equal((await scan(event, token, 'otherStaff')).status, 403);
  const { event: another } = await setup();
  await assign(another);
  assert.equal((await scan(another, token)).data.error.code, 'INVALID');
});

test('simultaneous valid scans admit once and the duplicate reports the first scan time', async () => {
  const { event, tier } = await setup();
  await assign(event);
  await assign(event, 'organizer', 'otherstaff@tests.example');
  const booking = await book(tier);
  const { token } = (await request(`/api/bookings/${booking.reference}/ticket`, 'attendee')).data;
  const [first, second] = await Promise.all([scan(event, token), scan(event, token, 'otherStaff')]);
  const admitted = [first, second].find(({ status }) => status === 200);
  const duplicate = [first, second].find(({ status }) => status === 409);
  assert.equal(admitted.data.status, 'checked_in');
  assert.equal(duplicate.data.error.code, 'ALREADY_CHECKED_IN');
  assert.equal(duplicate.data.error.checkedInAt, admitted.data.checkedInAt);
  assert.equal((await request(`/api/bookings/${booking.reference}/ticket`, 'attendee')).status, 409);
});

test('rejects edited, unpaid, cancelled and refunded tickets', async () => {
  const { event, tier } = await setup();
  await assign(event);
  const pending = await book(tier, false);
  const token = codec.sign(pending.reference, 1);
  assert.equal((await request(`/api/bookings/${pending.reference}/ticket`, 'attendee')).status, 409);
  assert.equal((await scan(event, token)).data.error.code, 'INVALID');
  await request(`/api/bookings/${pending.reference}/cancel`, 'attendee', {});
  assert.equal((await scan(event, token)).data.error.code, 'INVALID');
  const paid = await book(tier);
  const signed = (await request(`/api/bookings/${paid.reference}/ticket`, 'attendee')).data.token;
  const [payload, signature] = signed.split('.');
  const edited = `${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  assert.equal((await scan(event, edited)).data.error.code, 'INVALID');
  assert.equal((await request(`/api/bookings/${paid.reference}/cancel`, 'attendee', {})).data.status, 'refunded');
  assert.equal((await scan(event, signed)).data.error.code, 'INVALID');
});

test('security headers apply to both success and error responses, and login limits return 429', async () => {
  for (const path of ['/', '/api/unknown']) {
    const response = await fetch(url + path);
    assert.match(response.headers.get('content-security-policy'), /script-src 'self';/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
  let last;
  for (let i = 0; i <= 20; i += 1) {
    last = await fetch(url + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
    });
    await last.text();
    if (last.status === 429) break;
  }
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get('retry-after')) >= 1);
});

test('rate limit buckets are independent and reset at the deadline', () => {
  let now = 200;
  const limit = createRateLimiter({ limit: 1, windowMs: 1000, now: () => now });
  assert.equal(limit('first'), 0);
  assert.equal(limit('first'), 1);
  assert.equal(limit('second'), 0);
  now += 1000;
  assert.equal(limit('first'), 0);
});

test('check-in attempts eventually return 429 without blocking public event browsing', async () => {
  let result;
  for (let i = 0; i <= 120; i += 1) {
    result = await request('/api/checkin', 'staff', {});
    if (result.status === 429) break;
  }
  assert.equal(result.status, 429);
  assert.equal(result.data.error.code, 'RATE_LIMITED');
  assert.ok(Number(result.headers.get('retry-after')) >= 1);
  assert.equal((await request('/api/events')).status, 200);
});
