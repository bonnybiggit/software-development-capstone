import { openDatabase } from '../src/db/connection.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';

const db = openDatabase();
try {
  const repository = createSqliteRepository(db);
  const organizerId = 'seed-organizer';
  const title = 'Lagos Tech Meetup';
  const existing = db.prepare('SELECT id FROM events WHERE organizer_id = ? AND title = ?').get(organizerId, title);
  const event = existing ? await repository.getEvent(existing.id) : await repository.createEvent({
    organizerId, title, city: 'Lagos', venue: 'Yaba Hub', startsAt: '2026-12-05T17:00:00Z',
  });

  if (event.tierIds.length === 0) {
    await repository.addTier(event.id, { name: 'General', priceCents: 500_000, capacity: 3 });
  }
  if (event.status === 'draft') await repository.publishEvent(event.id);
  console.log(`Seed ready: ${event.title} (${event.id})`);
} finally {
  db.close();
}
