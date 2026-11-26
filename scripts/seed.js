import { mockEvents } from '../public/js/mockData.js';
import { openDatabase } from '../src/db/connection.js';
import { hashPassword } from '../src/lib/password.js';
import { createAuthRepository } from '../src/repositories/auth.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';

const db = openDatabase();
try {
  const repository = createSqliteRepository(db);
  const accounts = createAuthRepository(db);
  const password = 'Group38-Demo-2026!';
  const ids = { organizer: 'seed-organizer', attendee: 'seed-attendee', staff: 'seed-staff' };
  for (const [role, id] of Object.entries(ids)) {
    const email = `${role}@group38.example`;
    const existing = accounts.findAccount(email);
    if (existing && existing.id !== id) throw new Error(`The demo address ${email} already belongs to another account`);
    if (!existing && !accounts.createAccount({ id, email, role, passwordHash: await hashPassword(password) })) {
      throw new Error(`The demo account ID ${id} is already in use`);
    }
  }

  const findEvent = db.prepare('SELECT id FROM events WHERE organizer_id = ? AND title = ?');
  for (const { title, city, venue, startsAt, tiers } of mockEvents) {
    const existing = findEvent.get(ids.organizer, title);
    const event = existing ? await repository.getEventDetails(existing.id) : await repository.createEvent({
      organizerId: ids.organizer, title, city, venue, startsAt,
    });
    for (const tier of tiers) {
      if (event.tiers?.some(({ name }) => name === tier.name)) continue;
      const created = await repository.addTier(event.id, {
        name: tier.name, priceCents: tier.priceCents, capacity: tier.seatsLeft || 2,
      });
      if (!tier.seatsLeft) {
        // Book these seats with a fixture account after the event becomes bookable.
        if ((await repository.getEvent(event.id)).status === 'draft') await repository.publishEvent(event.id);
        const booking = await repository.book(created.id, 'seed-sold-out-fixture', 2, () => {});
        await repository.markPaid(booking.reference, () => {});
      }
    }
    if (!existing && (await repository.getEvent(event.id)).status === 'draft') await repository.publishEvent(event.id);
  }
  console.log('Demo seed ready: six Nigerian event fixtures and three demo sign-ins.');
} finally {
  db.close();
}
