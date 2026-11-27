import { mockEvents } from '../../public/js/mockData.js';
import { makeBooking, makeEvent, makeTier } from '../domain/inventory.js';
import { hashPassword, verifyPassword } from '../lib/password.js';

const organizerId = 'seed-organizer';
const fixtureBuyer = 'seed-sold-out-fixture';
const oldPassword = 'Group38-Demo-2026!';
const day = 86_400_000;

export async function seedDemoData(db, { env = process.env, now = Date.now() } = {}) {
  const byId = db.prepare('SELECT id, email, role, password_hash AS hash FROM users WHERE id = ?');
  const byEmail = db.prepare('SELECT id FROM users WHERE email = ?');
  const updates = [];
  for (const role of ['organizer', 'staff']) {
    const id = `seed-${role}`;
    const email = `${role}@group38.example`;
    const password = env[`DEMO_${role.toUpperCase()}_PASSWORD`];
    const existing = byId.get(id);
    if (password !== undefined && (password.length < 16 || password.length > 128 || password === oldPassword)) {
      throw new Error(`Set a private 16–128 character demo password for ${role}`);
    }
    if (password && env.DEMO_ORGANIZER_PASSWORD === env.DEMO_STAFF_PASSWORD) {
      throw new Error('Use different private passwords for the demo roles');
    }
    if (existing?.email != null && (existing.email !== email || existing.role !== role)) {
      if (password) throw new Error(`The reserved demo ${role} ID is already in use`);
      continue;
    }
    if (password && existing?.hash && await verifyPassword(password, existing.hash)) continue;
    if (password) {
      updates.push({ id, email, role, existing, hash: await hashPassword(password) });
    } else if (existing?.hash && await verifyPassword(oldPassword, existing.hash)) {
      updates.push({ id, email, role, existing, hash: null });
    }
  }

  const placeholder = db.prepare('INSERT INTO users (id) VALUES (?) ON CONFLICT (id) DO NOTHING');
  const changeAccount = db.prepare('UPDATE users SET email = ?, role = ?, password_hash = ? WHERE id = ?');
  const revoke = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  const findEvent = db.prepare('SELECT id, starts_at AS startsAt FROM events WHERE organizer_id = ? AND title = ? ORDER BY rowid LIMIT 1');
  const addEvent = db.prepare(`
    INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status) VALUES (?, ?, ?, ?, ?, ?, 'published')
  `);
  const reschedule = db.prepare(`
    UPDATE events SET starts_at = ? WHERE id = ?
      AND NOT EXISTS (SELECT 1 FROM ticket_tiers t JOIN bookings b ON b.tier_id = t.id
                      WHERE t.event_id = events.id AND b.user_id <> ?)
      AND NOT EXISTS (SELECT 1 FROM ticket_tiers t JOIN waitlist w ON w.tier_id = t.id WHERE t.event_id = events.id)
  `);
  const findTier = db.prepare('SELECT id FROM ticket_tiers WHERE event_id = ? AND name = ?');
  const addTier = db.prepare('INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold) VALUES (?, ?, ?, ?, ?, ?)');
  const findBooking = db.prepare('SELECT 1 FROM bookings WHERE reference = ?');
  const addBooking = db.prepare(`
    INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)
  `);
  const firstDate = Date.parse(mockEvents[0].startsAt);
  const anchor = (Math.floor(now / day) + 14) * day + firstDate % day;
  let created = 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS demo_event_keys (
        fixture_id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL UNIQUE REFERENCES events(id)
      ) STRICT
    `);
    const mappedEvent = db.prepare(`
      SELECT e.id, e.starts_at AS startsAt FROM demo_event_keys d JOIN events e ON e.id = d.event_id
      WHERE d.fixture_id = ?
    `);
    const mapEvent = db.prepare('INSERT INTO demo_event_keys (fixture_id, event_id) VALUES (?, ?)');
    placeholder.run(organizerId);
    for (const { id, email, role, existing, hash } of updates) {
      const current = byId.get(id);
      const owner = byEmail.get(email);
      if ((owner && owner.id !== id) || (current?.hash ?? null) !== (existing?.hash ?? null)
          || (current?.email != null && (current.email !== email || current.role !== role))) {
        throw new Error(`The reserved demo ${role} account changed or its email is already in use`);
      }
      placeholder.run(id);
      changeAccount.run(email, role, hash, id);
      revoke.run(id);
    }
    for (const sample of mockEvents) {
      const mapped = mappedEvent.get(sample.id);
      const existing = mapped ?? findEvent.get(organizerId, sample.title);
      const original = Date.parse(sample.startsAt);
      const startsAt = original > now ? sample.startsAt : new Date(anchor + original - firstDate).toISOString();
      const event = existing ?? makeEvent({ ...sample, startsAt, organizerId });
      if (!existing) {
        addEvent.run(event.id, organizerId, event.title, event.city, event.venue, event.startsAt);
        created += 1;
      } else if (Date.parse(existing.startsAt) <= now) {
        reschedule.run(startsAt, event.id, fixtureBuyer);
      }
      if (!mapped) mapEvent.run(sample.id, event.id);
      for (const input of sample.tiers) {
        if (findTier.get(event.id, input.name)) continue;
        const tier = makeTier(event.id, { ...input, capacity: input.seatsLeft || 2 });
        const sold = input.seatsLeft === 0 ? tier.capacity : 0;
        addTier.run(tier.id, event.id, tier.name, tier.priceCents, tier.capacity, sold);
        if (sold) {
          placeholder.run(fixtureBuyer);
          const booking = makeBooking(tier, fixtureBuyer, sold, (code) => Boolean(findBooking.get(code)), now);
          addBooking.run(booking.id, booking.reference, fixtureBuyer, tier.id, sold, booking.amountCents, booking.createdAt);
        }
      }
    }
    db.exec('COMMIT');
    return created;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
