import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/http/app.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { createAuthRepository } from '../src/repositories/auth.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createAuthService } from '../src/services/authService.js';
import { after, before, test } from 'node:test';

const secret = 'test-only-secret-for-group38-authentication';
const password = 'Only-for-tests-38';
const db = openDatabase(':memory:');
const repository = createAuthRepository(db);
let now = 1_800_000_000_000;
const auth = createAuthService(repository, { secret, now: () => now });
const server = createApp({ auth, repository: createSqliteRepository(db) });
let base;

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}

function post(path, body, token) {
  return request(path, { method: 'POST', body, token });
}

function signup(email, role) {
  return post('/auth/signup', { email, password, role });
}

test('signup defaults to attendee, stores a salted hash and rejects duplicate or invalid accounts', async () => {
  const created = await signup('Ada@tests.example');
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.data.user), ['id', 'email', 'role']);
  assert.equal(created.data.user.role, 'attendee');
  assert.equal(created.data.user.email, 'ada@tests.example');
  const stored = repository.findAccount('ada@tests.example').passwordHash;
  assert.match(stored, /^scrypt\$/);
  assert.equal(await verifyPassword(password, stored), true);
  const otherHash = await hashPassword(password);
  assert.notEqual(stored, otherHash);
  assert.equal((await signup('ada@TESTS.example')).data.error.code, 'EMAIL_TAKEN');
  assert.equal((await signup('bad-role@tests.example', 'admin')).data.error.code, 'VALIDATION');
  assert.equal((await post('/auth/signup', { email: 'short@tests.example', password: 'short' })).status, 400);
});

test('login returns a signed session and unknown email and wrong password match', async () => {
  await signup('login@tests.example', 'organizer');
  const login = await post('/auth/login', { email: 'LOGIN@tests.example', password });
  assert.equal(login.status, 200);
  assert.equal(login.data.token.split('.').length, 3);
  assert.deepEqual((await request('/auth/me', { token: login.data.token })).data, login.data.user);
  const wrong = await post('/auth/login', { email: 'login@tests.example', password: 'wrong-password' });
  const unknown = await post('/auth/login', { email: 'unknown@tests.example', password: 'wrong-password' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(unknown, wrong);
  assert.equal(wrong.data.error.code, 'INVALID_CREDENTIALS');
});

test('rejects missing, edited, expired, or wrong-algorithm tokens and obsolete caller headers', async () => {
  const { data: { token } } = await signup('token@tests.example');
  const [header, payload, signature] = token.split('.');
  const wrongHeader = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const wrongAlgorithm = `${wrongHeader}.${payload}.${createHmac('sha256', secret)
    .update(`${wrongHeader}.${payload}`).digest('base64url')}`;
  const edited = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  for (const candidate of [undefined, edited, wrongAlgorithm]) {
    const result = await request('/auth/me', { token: candidate, headers: { 'x-user-id': 'organizer' } });
    assert.equal(result.status, 401);
    assert.equal(result.data.error.code, 'UNAUTHENTICATED');
  }
  now += 3600 * 1000;
  assert.equal((await request('/auth/me', { token })).data.error.code, 'UNAUTHENTICATED');
});

test('logout revokes the supplied session while another login stays active', async () => {
  const { data: first } = await signup('logout@tests.example');
  const { data: second } = await post('/auth/login', { email: 'logout@tests.example', password });
  assert.equal((await post('/auth/logout', undefined, first.token)).status, 200);
  assert.equal((await request('/auth/me', { token: first.token })).status, 401);
  assert.equal((await request('/auth/me', { token: second.token })).status, 200);
});

test('role checks and ownership isolate organizer events and attendee bookings', async () => {
  const accounts = await Promise.all(['organizer', 'organizer', 'attendee', 'attendee', 'staff'].map(
    async (role, index) => (await signup(`roles-${index}@tests.example`, role)).data.token));
  const [organizer, otherOrganizer, attendee, otherAttendee, staff] = accounts;
  const input = { title: 'Role checks', city: 'Lagos', venue: 'Civic Centre', startsAt: '2026-12-20' };
  for (const token of [attendee, staff]) {
    assert.equal((await post('/events', input, token)).data.error.code, 'FORBIDDEN');
  }
  assert.equal((await request('/auth/me', { token: staff })).data.role, 'staff');
  assert.equal((await request('/bookings', { token: staff })).status, 403);
  assert.equal((await request('/waitlist', { token: staff })).status, 403);
  assert.equal((await post('/waitlist', {}, organizer)).status, 403);
  const { data: event } = await post('/events', input, organizer);
  assert.equal((await request(`/events/${event.id}`)).status, 404);
  assert.equal((await request(`/events/${event.id}`, {
    method: 'PATCH', body: { title: 'Other event' }, token: otherOrganizer,
  })).status, 403);
  assert.deepEqual((await request('/organizer/events', { token: otherOrganizer })).data, []);
  const { data: tier } = await post(`/events/${event.id}/tiers`, { name: 'General', priceCents: 500, capacity: 2 }, organizer);
  await post(`/events/${event.id}/publish`, undefined, organizer);
  assert.equal((await request(`/events/${event.id}`)).data.tiers[0].seatsLeft, 2);
  assert.equal((await post('/bookings', { tierId: tier.id, quantity: 1 }, staff)).status, 403);
  const { data: booked } = await post('/bookings', { tierId: tier.id, quantity: 1 }, attendee);
  assert.equal((await request(`/bookings/${booked.reference}`, { token: attendee })).data.reference, booked.reference);
  assert.equal((await request(`/bookings/${booked.reference}`, { token: otherAttendee })).status, 404);
  assert.equal((await request(`/bookings/${booked.reference}/refund-quote`, { token: otherAttendee })).status, 404);
  assert.equal((await post(`/bookings/${booked.reference}/cancel`, undefined, otherAttendee)).status, 404);
  assert.equal((await request('/bookings', { token: attendee })).data[0].reference, booked.reference);
  assert.deepEqual((await request('/bookings', { token: otherAttendee })).data, []);
});

test('legacy caller IDs survive migration and active or revoked sessions survive database restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'group38-auth-migration-'));
  const filename = join(folder, 'legacy.db');
  let connection = new DatabaseSync(filename);
  try {
    connection.exec('CREATE TABLE users (id TEXT PRIMARY KEY) STRICT');
    connection.prepare('INSERT INTO users (id) VALUES (?)').run('legacy-organizer');
    connection.close();
    connection = undefined;
    connection = openDatabase(filename);
    const accounts = createAuthRepository(connection);
    assert.equal(accounts.createAccount({
      id: 'legacy-organizer', role: 'organizer', email: 'legacy@tests.example',
      passwordHash: await hashPassword(password),
    }), true);
    const firstApp = createAuthService(accounts, { secret });
    const active = await firstApp.login({ email: 'legacy@tests.example', password });
    const revoked = await firstApp.login({ email: 'legacy@tests.example', password });
    firstApp.logout(firstApp.authenticate(revoked.token).sessionId);
    connection.close();
    connection = undefined;
    connection = openDatabase(filename);
    const restarted = createAuthService(createAuthRepository(connection), { secret });
    assert.equal(restarted.authenticate(active.token).user.id, 'legacy-organizer');
    assert.throws(() => restarted.authenticate(revoked.token), { code: 'UNAUTHENTICATED' });
  } finally {
    connection?.close();
    rmSync(folder, { recursive: true });
  }
});
