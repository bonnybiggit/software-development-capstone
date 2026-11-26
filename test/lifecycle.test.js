import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDatabase } from '../src/db/connection.js';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { runMaintenance } from '../src/jobs/maintenance.js';
import * as gateway from '../src/lib/mockPaymentGateway.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';

const hour = 60 * 60_000;
const day = 24 * hour;
const initialTime = Date.parse('2026-12-01T12:00:00Z');
const bookingHoldMs = 1000;
const offerHoldMs = 2000;

async function fixture(db, { eventOffset = 7 * day, capacity = 1, refunds = [] } = {}) {
  let now = initialTime;
  const clock = { now: () => now };
  const advance = (ms) => { now += ms; };
  const options = { clock, bookingHoldMs, offerHoldMs };
  const repository = createSqliteRepository(db, options);
  const mockGateway = { ...gateway, refund: (refund) => refunds.push(refund) };
  const bookings = createBookingService(repository, mockGateway, clock);
  const waitlist = createWaitlistService(repository);
  const event = await repository.createEvent({
    title: 'Lifecycle test', city: 'Lagos', organizerId: 'organizer', startsAt: new Date(now + eventOffset).toISOString(),
  });
  const tier = await repository.addTier(event.id, { name: 'General', priceCents: 501, capacity });
  await repository.publishEvent(event.id);
  const addUser = db.prepare('INSERT INTO users (id) VALUES (?)');
  for (const id of ['a', 'b', 'c']) addUser.run(id);
  return {
    advance, options, repository, mockGateway, bookings, waitlist, tier, refunds,
    tick: () => runMaintenance(createSeatService(repository)),
    remaining: async () => (await repository.listEvents())[0].seatsLeft,
    book: (user, quantity = 1) => bookings.book(user, { tierId: tier.id, quantity }),
    join: (user) => waitlist.join(user, { tierId: tier.id }),
  };
}

function memory(context) {
  const db = openDatabase(':memory:');
  context.after(() => db.close());
  return db;
}

test('refund policy includes each higher boundary and rounds odd half-refunds down', () => {
  for (const [offset, expected] of [[10 * day, 501], [7 * day, 501], [7 * day - hour, 250],
    [3 * day, 250], [2 * day, 250], [2 * day - hour, 0], [1, 0]]) {
    assert.equal(calculateRefund({ amountCents: 501, startsAt: initialTime + offset, now: initialTime }), expected);
  }
  for (const offset of [0, -1]) {
    assert.throws(() => calculateRefund({ amountCents: 501, startsAt: initialTime + offset, now: initialTime }),
      { code: 'EVENT_STARTED' });
  }
});

test('concurrent paid cancellation records one mock refund and releases the seat once across connections', async (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'group38-refund-'));
  const filename = join(folder, 'lifecycle.db');
  const db = openDatabase(filename);
  const second = openDatabase(filename);
  context.after(() => {
    second.close();
    db.close();
    rmSync(folder, { recursive: true });
  });
  const f = await fixture(db);
  const booking = await f.book('a');
  await f.bookings.pay('a', booking.reference, {});
  const other = createBookingService(createSqliteRepository(second, f.options), f.mockGateway, f.options.clock);
  const quote = await f.bookings.quoteCancellation('a', booking.reference);
  assert.equal(quote.refundCents, 501);
  await assert.rejects(f.bookings.quoteCancellation('b', booking.reference), { code: 'NOT_FOUND' });
  const outcomes = await Promise.allSettled([
    f.bookings.cancel('a', booking.reference, { expectedRefundCents: 501 }),
    other.cancel('a', booking.reference, { expectedRefundCents: 501 }),
  ]);
  assert.equal(outcomes.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(outcomes.find(({ status }) => status === 'rejected').reason.code, 'INVALID_TRANSITION');
  assert.deepEqual(f.refunds, [{ reference: booking.reference, amountCents: 501 }]);
  assert.equal((await f.repository.getBooking(booking.reference)).status, 'refunded');
  assert.equal(await f.remaining(), 1);
});

test('cancellation rechecks the quoted amount at the deadline, and started events reject refunds', async (context) => {
  const f = await fixture(memory(context), { eventOffset: 2 * day });
  const booking = await f.book('a');
  await f.bookings.pay('a', booking.reference, {});
  assert.equal((await f.bookings.quoteCancellation('a', booking.reference)).refundCents, 250);
  f.advance(1);
  await assert.rejects(f.bookings.cancel('a', booking.reference, { expectedRefundCents: 250 }), { code: 'REFUND_CHANGED' });
  assert.equal(await f.remaining(), 0);
  const cancelled = await f.bookings.cancel('a', booking.reference, { expectedRefundCents: 0 });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.refundCents, 0);
  assert.deepEqual(f.refunds, []);
  const another = await f.book('a');
  await f.bookings.pay('a', another.reference, {});
  f.advance(2 * day - 1);
  await assert.rejects(f.bookings.cancel('a', another.reference), { code: 'EVENT_STARTED' });
  assert.equal((await f.repository.getBooking(another.reference)).status, 'paid');
});

test('unpaid bookings expire at the deadline, cannot be paid and release seats only once', async (context) => {
  const f = await fixture(memory(context), { capacity: 2 });
  const unpaid = await f.book('a');
  const paid = await f.book('b');
  await f.bookings.pay('b', paid.reference, {});
  f.advance(bookingHoldMs - 1);
  assert.equal((await f.tick()).bookingsExpired, 0);
  f.advance(1);
  await assert.rejects(f.bookings.pay('a', unpaid.reference, {}), { code: 'BOOKING_EXPIRED' });
  assert.equal((await f.tick()).bookingsExpired, 1);
  assert.equal((await f.tick()).bookingsExpired, 0);
  await assert.rejects(f.bookings.pay('a', unpaid.reference, {}), { code: 'BOOKING_EXPIRED' });
  assert.equal((await f.repository.getBooking(unpaid.reference)).cancellationReason, 'expired');
  assert.equal((await f.repository.getBooking(paid.reference)).status, 'paid');
  assert.equal(await f.remaining(), 1);
});

test('waitlist holds a seat for the oldest attendee, expires, then passes it FIFO and accepts once', async (context) => {
  const f = await fixture(memory(context));
  await assert.rejects(f.join('a'), { code: 'NOT_SOLD_OUT' });
  const holder = await f.book('holder');
  const a = await f.join('a');
  const b = await f.join('b');
  await f.join('c');
  await assert.rejects(f.join('a'), { code: 'ALREADY_ON_WAITLIST' });
  await f.bookings.cancel('holder', holder.reference);
  assert.equal((await f.waitlist.list('a'))[0].status, 'offered');
  assert.equal((await f.waitlist.list('b'))[0].status, 'waiting');
  await assert.rejects(f.book('outsider'), { code: 'SOLD_OUT' });
  await assert.rejects(f.waitlist.accept('b', String(a.id)), { code: 'NOT_FOUND' });
  f.advance(offerHoldMs);
  assert.deepEqual(await f.waitlist.list('a'), []);
  await assert.rejects(f.waitlist.accept('a', String(a.id)), { code: 'OFFER_EXPIRED' });
  assert.equal((await f.tick()).offersExpired, 1);
  assert.equal((await f.waitlist.list('b'))[0].status, 'offered');
  assert.equal((await f.waitlist.list('c'))[0].status, 'waiting');
  const responses = await Promise.allSettled([
    f.waitlist.accept('b', String(b.id)), f.waitlist.accept('b', String(b.id)), f.book('outsider'),
  ]);
  const accepted = responses[0].value;
  assert.equal(accepted.status, 'pending');
  assert.equal(accepted.quantity, 1);
  assert.equal(responses[1].reason.code, 'INVALID_STATE');
  assert.equal(responses[2].reason.code, 'SOLD_OUT');
  assert.equal(await f.remaining(), 0);
  f.advance(bookingHoldMs);
  assert.equal((await f.tick()).bookingsExpired, 1);
  assert.equal((await f.waitlist.list('c'))[0].status, 'offered');
  assert.equal(await f.remaining(), 0);
});

test('legacy holds gain their original deadline and waiting entries and offers survive reopen', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'group38-waitlist-'));
  const filename = join(folder, 'lifecycle.db');
  let db = openDatabase(filename);
  try {
    const f = await fixture(db);
    const booking = await f.book('holder');
    const a = await f.join('a');
    await f.join('b');
    db.prepare('UPDATE bookings SET expires_at = NULL WHERE reference = ?').run(booking.reference);
    db.close();
    db = undefined;
    db = openDatabase(filename);
    let repository = createSqliteRepository(db, f.options);
    assert.equal((await repository.getBooking(booking.reference)).expiresAt, initialTime + bookingHoldMs);
    f.advance(bookingHoldMs);
    const maintenance = await runMaintenance(createSeatService(repository));
    assert.equal(maintenance.bookingsExpired, 1);
    db.close();
    db = undefined;
    db = openDatabase(filename);
    repository = createSqliteRepository(db, f.options);
    const waitlist = createWaitlistService(repository);
    assert.equal((await waitlist.list('a'))[0].id, a.id);
    assert.equal((await waitlist.list('a'))[0].offerExpiresAt, initialTime + bookingHoldMs + offerHoldMs);
    assert.equal((await waitlist.list('b'))[0].status, 'waiting');
    assert.equal((await repository.listEvents())[0].seatsLeft, 0);
  } finally {
    db?.close();
    rmSync(folder, { recursive: true });
  }
});
