import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDatabase } from '../src/db/connection.js';
import * as gateway from '../src/lib/mockPaymentGateway.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';

async function setup(db) {
  const repository = createSqliteRepository(db);
  const event = await repository.createEvent({
    title: 'SQLite Meetup', city: 'Lagos', venue: 'Yaba Hub', organizerId: 'organizer',
    startsAt: '2026-12-05T17:00:00Z',
  });
  const tier = await repository.addTier(event.id, { name: 'General', priceCents: 500, capacity: 3 });
  await repository.publishEvent(event.id);
  return { repository, event, tier, bookings: createBookingService(repository, gateway) };
}

test('SQLite enforces foreign keys, booking references and seat capacity constraints', async (context) => {
  const db = openDatabase(':memory:');
  context.after(() => db.close());
  const { tier, bookings } = await setup(db);
  const booking = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
  assert.throws(() => db.prepare('UPDATE ticket_tiers SET event_id = ? WHERE id = ?').run('missing', tier.id),
    /FOREIGN KEY/);
  const setSold = db.prepare('UPDATE ticket_tiers SET sold = ? WHERE id = ?');
  assert.throws(() => setSold.run(4, tier.id), /CHECK/);
  assert.throws(() => setSold.run(-1, tier.id), /CHECK/);
  assert.throws(() => db.prepare(`
    INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at)
    SELECT ?, reference, user_id, tier_id, quantity, amount_cents, status, created_at
    FROM bookings WHERE reference = ?
  `).run('another-id', booking.reference), /UNIQUE/);
});

test('a failed booking insert rolls back both reserved seats and the new attendee', async (context) => {
  const db = openDatabase(':memory:');
  context.after(() => db.close());
  const { repository, tier, bookings } = await setup(db);
  db.exec(`
    CREATE TRIGGER reject_booking BEFORE INSERT ON bookings
    BEGIN SELECT RAISE(ABORT, 'test booking failure'); END;
  `);
  await assert.rejects(bookings.book('new-attendee', { tierId: tier.id, quantity: 2 }), /test booking failure/);
  assert.equal((await repository.listEvents())[0].seatsLeft, 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count, 0);
  assert.equal(db.prepare('SELECT id FROM users WHERE id = ?').get('new-attendee'), undefined);
});

test('a failed cancellation rolls back the seat release and allows a single successful retry', async (context) => {
  const db = openDatabase(':memory:');
  context.after(() => db.close());
  const { repository, tier, bookings } = await setup(db);
  const booking = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
  db.exec(`
    CREATE TRIGGER reject_cancellation BEFORE UPDATE ON bookings
    WHEN NEW.status = 'cancelled'
    BEGIN SELECT RAISE(ABORT, 'test cancellation failure'); END;
  `);
  await assert.rejects(bookings.cancel('ada', booking.reference), /test cancellation failure/);
  assert.equal((await repository.getBooking(booking.reference)).status, 'pending');
  assert.equal((await repository.listEvents())[0].seatsLeft, 1);

  db.exec('DROP TRIGGER reject_cancellation');
  assert.equal((await bookings.cancel('ada', booking.reference)).status, 'cancelled');
  await assert.rejects(bookings.cancel('ada', booking.reference), { code: 'INVALID_TRANSITION' });
  assert.equal((await repository.listEvents())[0].seatsLeft, 3);
});

test('events, tiers, callers and paid bookings survive closing and reopening the file', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'group38-persistence-'));
  const filename = join(folder, 'ticketing.db');
  let db = openDatabase(filename);
  try {
    const { event, tier, bookings } = await setup(db);
    const booking = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
    assert.equal(booking.amountCents, 1000);
    await assert.rejects(bookings.pay('ada', booking.reference, { decline: true }), { code: 'PAYMENT_DECLINED' });
    const results = await Promise.allSettled([
      bookings.pay('ada', booking.reference, {}), bookings.pay('ada', booking.reference, {}),
    ]);
    assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
    assert.equal(results.find(({ status }) => status === 'rejected').reason.code, 'INVALID_TRANSITION');

    db.close();
    db = openDatabase(filename);
    const repository = createSqliteRepository(db);
    assert.deepEqual(await repository.getEvent(event.id), {
      ...event, status: 'published', tierIds: [tier.id],
    });
    assert.deepEqual(await repository.getBooking(booking.reference), { ...booking, status: 'paid' });
    const [summary] = await repository.listEvents();
    assert.equal(summary.minPriceCents, tier.priceCents);
    assert.equal(summary.seatsLeft, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get().count, 2);
  } finally {
    db.close();
    rmSync(folder, { recursive: true });
  }
});
