import { DomainError } from '../domain/errors.js';
import {
  assertPublishable, makeBooking, makeEvent, makeTier, seatsLeft, soldOutError, validateBookingInput,
} from '../domain/inventory.js';

export function createSqliteRepository(db) {
  const insertUser = db.prepare('INSERT INTO users (id) VALUES (?) ON CONFLICT (id) DO NOTHING');
  const selectEvent = db.prepare(`
    SELECT id, organizer_id AS organizerId, title, city, venue, starts_at AS startsAt, status
    FROM events WHERE id = ?
  `);
  const selectTiers = db.prepare(`
    SELECT id, event_id AS eventId, name, price_cents AS priceCents, capacity, sold
    FROM ticket_tiers WHERE event_id = ? ORDER BY rowid
  `);
  const selectOwned = db.prepare('SELECT id FROM events WHERE organizer_id = ? ORDER BY starts_at, id');
  const selectTier = db.prepare(`
    SELECT id, event_id AS eventId, name, price_cents AS priceCents, capacity, sold
    FROM ticket_tiers WHERE id = ?
  `);
  const selectBooking = db.prepare(`
    SELECT id, reference, user_id AS userId, tier_id AS tierId, quantity,
           amount_cents AS amountCents, status, created_at AS createdAt
    FROM bookings WHERE reference = ?
  `);
  const insertEvent = db.prepare(`
    INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTier = db.prepare(`
    INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertBooking = db.prepare(`
    INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateEventStatus = db.prepare('UPDATE events SET status = ? WHERE id = ?');
  const updateEvent = db.prepare('UPDATE events SET title = ?, city = ?, venue = ?, starts_at = ? WHERE id = ?');
  const selectOwnedBookings = db.prepare(`
    SELECT b.id, b.reference, b.user_id AS userId, b.tier_id AS tierId, b.quantity,
           b.amount_cents AS amountCents, b.status, b.created_at AS createdAt,
           e.id AS eventId, e.title AS eventTitle, t.name AS tierName
    FROM bookings b JOIN ticket_tiers t ON t.id = b.tier_id JOIN events e ON e.id = t.event_id
    WHERE b.user_id = ? ORDER BY b.created_at DESC, b.id
  `);
  const updateBookingStatus = db.prepare('UPDATE bookings SET status = ? WHERE reference = ?');
  const reserve = db.prepare(`
    UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity
  `);
  const release = db.prepare(`
    UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?
  `);
  const publicEvents = db.prepare(`
    SELECT e.id, e.title, e.city, e.venue, e.starts_at AS startsAt, e.status,
           COUNT(t.id) AS tierCount, MIN(t.price_cents) AS minPriceCents,
           COALESCE(SUM(t.capacity - t.sold), 0) AS seatsLeft
    FROM events e LEFT JOIN ticket_tiers t ON t.event_id = e.id
    WHERE e.status = ? GROUP BY e.id ORDER BY e.rowid
  `);

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function getEvent(id) {
    const event = selectEvent.get(id);
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
    return { ...event, tierIds: selectTiers.all(id).map(({ id: tierId }) => tierId) };
  }

  function getBooking(reference) {
    const booking = selectBooking.get(reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    return { ...booking };
  }

  return {
    async createEvent(input) {
      const event = makeEvent(input);
      return transaction(() => {
        insertUser.run(event.organizerId);
        insertEvent.run(event.id, event.organizerId, event.title, event.city, event.venue, event.startsAt, event.status);
        return event;
      });
    },
    async getEvent(id) {
      return getEvent(id);
    },
    async getEventDetails(id) {
      const event = getEvent(id);
      return { ...event, tiers: selectTiers.all(id).map((tier) => ({ ...tier, seatsLeft: seatsLeft(tier) })) };
    },
    async listOwnedEvents(userId) {
      return selectOwned.all(userId).map(({ id }) => ({
        ...getEvent(id),
        tiers: selectTiers.all(id).map((tier) => ({ ...tier, seatsLeft: seatsLeft(tier) })),
      }));
    },
    async updateEvent(id, { title, city, venue, startsAt }) {
      updateEvent.run(title, city, venue, startsAt, id);
      return getEvent(id);
    },
    async addTier(eventId, input) {
      getEvent(eventId);
      const tier = makeTier(eventId, input);
      insertTier.run(tier.id, tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold);
      return tier;
    },
    async publishEvent(id) {
      return transaction(() => {
        const event = getEvent(id);
        assertPublishable(event);
        updateEventStatus.run('published', id);
        return { ...event, status: 'published' };
      });
    },
    async unpublishEvent(id) {
      const event = getEvent(id);
      updateEventStatus.run('draft', id);
      return { ...event, status: 'draft' };
    },
    async listEvents() {
      return publicEvents.all('published').map((event) => ({ ...event }));
    },
    async book(tierId, userId, quantity, validateEvent) {
      return transaction(() => {
        const tier = selectTier.get(tierId);
        if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
        validateEvent(getEvent(tier.eventId));
        const attendeeId = validateBookingInput(userId, quantity);
        if (reserve.run(quantity, tierId, quantity).changes === 0) throw soldOutError(tier);

        const booking = makeBooking(tier, attendeeId, quantity, (reference) => Boolean(selectBooking.get(reference)));
        insertUser.run(attendeeId);
        insertBooking.run(booking.id, booking.reference, booking.userId, booking.tierId, booking.quantity,
          booking.amountCents, booking.status, booking.createdAt);
        return booking;
      });
    },
    async getBooking(reference) {
      return getBooking(reference);
    },
    async listBookings(userId) {
      return selectOwnedBookings.all(userId).map((booking) => ({ ...booking }));
    },
    async markPaid(reference, validate) {
      return transaction(() => {
        const booking = getBooking(reference);
        validate(booking);
        updateBookingStatus.run('paid', reference);
        return { ...booking, status: 'paid' };
      });
    },
    async cancel(reference, validate) {
      return transaction(() => {
        const booking = getBooking(reference);
        validate(booking);
        if (release.run(booking.quantity, booking.tierId, booking.quantity).changes === 0) {
          throw new DomainError('INVALID_STATE', 'Booking seats cannot be released');
        }
        updateBookingStatus.run('cancelled', reference);
        return { ...booking, status: 'cancelled' };
      });
    },
  };
}
