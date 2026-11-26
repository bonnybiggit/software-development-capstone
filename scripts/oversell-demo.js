import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openDatabase } from '../src/db/connection.js';
import { createApp } from '../src/http/app.js';
import { createTokenCodec } from '../src/lib/token.js';
import { createAuthRepository } from '../src/repositories/auth.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createAuthService } from '../src/services/authService.js';

const BUYERS = 50;

async function fixture(db) {
  const repository = createSqliteRepository(db);
  const event = await repository.createEvent({
    title: 'Last seat demo', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z', organizerId: 'organizer',
  });
  const tier = await repository.addTier(event.id, { name: 'General', priceCents: 500, capacity: 1 });
  await repository.publishEvent(event.id);
  return { repository, tier };
}

function inventoryTotals(db, tierId) {
  return {
    ...db.prepare('SELECT sold, capacity - sold AS remaining FROM ticket_tiers WHERE id = ?').get(tierId),
    bookings: db.prepare('SELECT count(*) AS count FROM bookings WHERE tier_id = ?').get(tierId).count,
    attendees: db.prepare('SELECT count(DISTINCT user_id) AS count FROM bookings WHERE tier_id = ?').get(tierId).count,
  };
}

// Reproduce the lost update in a disposable database: every buyer reads before any write.
async function runBeforeFix(db) {
  const { tier } = await fixture(db);
  const read = db.prepare('SELECT sold, capacity FROM ticket_tiers WHERE id = ?');
  const write = db.prepare('UPDATE ticket_tiers SET sold = ? WHERE id = ?');
  const addUser = db.prepare('INSERT INTO users (id) VALUES (?)');
  const insert = db.prepare(`
    INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const outcomes = await Promise.all(Array.from({ length: BUYERS }, async (_, index) => {
    const snapshot = read.get(tier.id);
    if (snapshot.sold === snapshot.capacity) return false;
    await Promise.resolve();
    const buyer = `buyer-${index}`;
    write.run(snapshot.sold + 1, tier.id);
    addUser.run(buyer);
    insert.run(buyer, buyer, buyer, tier.id, 1, tier.priceCents, 'pending', new Date().toISOString());
    return true;
  }));
  return { successes: outcomes.filter(Boolean).length, soldOut: outcomes.filter((ok) => !ok).length,
    ...inventoryTotals(db, tier.id) };
}

export async function raceForLastSeat(db, secondDb = db) {
  const { repository, tier } = await fixture(db);
  const secret = randomBytes(32).toString('hex');
  const accounts = createAuthRepository(db);
  const auth = createAuthService(accounts, { secret });
  const { sign } = createTokenCodec(secret);
  const now = Math.floor(Date.now() / 1000);
  const tokens = Array.from({ length: BUYERS }, (_, index) => {
    const sub = `buyer-${index}`;
    const jti = randomUUID();
    const exp = now + 3600;
    accounts.createAccount({ id: sub, email: `${sub}@race.example`, role: 'attendee', passwordHash: null });
    accounts.createSession(jti, sub, exp, now);
    return sign({ sub, jti, exp });
  });
  const servers = [createApp({ repository, auth })];
  if (secondDb !== db) servers.push(createApp({ repository: createSqliteRepository(secondDb), auth }));
  try {
    await Promise.all(servers.map(async (server) => {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
    }));
    const outcomes = await Promise.all(Array.from({ length: BUYERS }, async (_, index) => {
      const server = servers[index % servers.length];
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[index]}` },
        body: JSON.stringify({ tierId: tier.id, quantity: 1 }),
      });
      return { status: response.status, body: await response.json() };
    }));
    return {
      successes: outcomes.filter(({ status, body }) => status === 201 && body.status === 'pending').length,
      soldOut: outcomes.filter(({ status, body }) => status === 409 && body.error?.code === 'SOLD_OUT').length,
      ...inventoryTotals(db, tier.id),
    };
  } finally {
    await Promise.all(servers.filter((server) => server.listening).map((server) =>
      new Promise((resolve) => server.close(resolve))));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const beforeDb = openDatabase(':memory:');
  const afterDb = openDatabase(':memory:');
  try {
    const before = await runBeforeFix(beforeDb);
    const after = await raceForLastSeat(afterDb);
    for (const [label, result] of [['Before', before], ['After', after]]) {
      console.log(`${label}: ${result.successes} succeeded, ${result.soldOut} SOLD_OUT, ${result.sold} seat sold, ${result.bookings} booking rows.`);
    }
    if (before.successes !== BUYERS || before.bookings !== BUYERS || after.successes !== 1
        || after.soldOut !== BUYERS - 1 || after.bookings !== 1 || after.remaining !== 0) {
      throw new Error('Unexpected last-seat demo results');
    }
  } finally {
    beforeDb.close();
    afterDb.close();
  }
}
