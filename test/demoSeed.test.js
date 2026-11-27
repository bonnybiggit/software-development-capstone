import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../src/db/connection.js';
import { seedDemoData } from '../src/db/demoSeed.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';

test('demo initialization creates six future events once and preserves registered users and booked tiers', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const now = Date.parse('2030-01-01T00:00:00Z');
  db.prepare('INSERT INTO users (id, email, role) VALUES (?, ?, ?)').run('real-user', 'registered@example.test', 'attendee');
  assert.equal(await seedDemoData(db, { env: {}, now }), 6);
  const repository = createSqliteRepository(db, { clock: { now: () => now } });
  const events = await repository.listEvents();
  assert.equal(events.length, 6);
  assert.ok(events.every((event) => Date.parse(event.startsAt) > now && event.tierCount > 0));
  const event = events.find(({ seatsLeft }) => seatsLeft > 0);
  const detail = await repository.getEventDetails(event.id);
  const tier = detail.tiers.find(({ seatsLeft }) => seatsLeft > 0);
  const booking = await repository.book(tier.id, 'real-user', 1, () => {});
  db.prepare('UPDATE events SET title = ? WHERE id = ?').run('Organizer renamed event', event.id);
  assert.equal(await seedDemoData(db, { env: {}, now: now + 90 * 86_400_000 }), 0);
  assert.equal((await repository.getEvent(event.id)).startsAt, event.startsAt);
  assert.equal((await repository.getEvent(event.id)).title, 'Organizer renamed event');
  assert.equal((await repository.getBooking(booking.reference)).userId, 'real-user');
  assert.equal((await repository.listEvents()).length, 6);
  assert.equal(db.prepare('SELECT count(*) AS total FROM users WHERE role IN (?, ?)').get('organizer', 'staff').total, 0);
});

test('private seed passwords rotate a legacy demo login, revoke its sessions and remain idempotent', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const legacyHash = await hashPassword('Group38-Demo-2026!');
  db.prepare('INSERT INTO users (id, email, role, password_hash) VALUES (?, ?, ?, ?)')
    .run('seed-organizer', 'organizer@group38.example', 'organizer', legacyHash);
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run('legacy', 'seed-organizer', 9999999999);
  const env = { DEMO_ORGANIZER_PASSWORD: 'private-test-organizer-only-01', DEMO_STAFF_PASSWORD: 'private-test-staff-only-02' };
  await seedDemoData(db, { env });
  const account = db.prepare('SELECT role, password_hash AS hash FROM users WHERE id = ?');
  const organizer = account.get('seed-organizer');
  assert.equal(await verifyPassword(env.DEMO_ORGANIZER_PASSWORD, organizer.hash), true);
  assert.equal(await verifyPassword(env.DEMO_STAFF_PASSWORD, account.get('seed-staff').hash), true);
  assert.equal(db.prepare('SELECT count(*) AS total FROM sessions').get().total, 0);
  await seedDemoData(db, { env });
  assert.equal(account.get('seed-organizer').hash, organizer.hash);
});
