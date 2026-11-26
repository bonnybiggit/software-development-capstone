import { DomainError } from '../domain/errors.js';
import { defaultTiming, systemClock } from '../lib/clock.js';
import {
  assertPublishable, makeBooking, makeEvent, makeTier, seatsLeft, soldOutError, validateBookingInput,
} from '../domain/inventory.js';

export function createSqliteRepository(db, {
  clock = systemClock, bookingHoldMs = defaultTiming.bookingHoldMs, offerHoldMs = defaultTiming.offerHoldMs,
} = {}) {
  // Existing pending records retain their original creation time when gaining a deadline.
  db.prepare(`
    UPDATE bookings SET expires_at = CAST(strftime('%s', created_at) AS INTEGER) * 1000
      + CAST(substr(strftime('%f', created_at), 4, 3) AS INTEGER) + ?
    WHERE status = 'pending' AND expires_at IS NULL
  `).run(bookingHoldMs);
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
  const lookupStaff = db.prepare("SELECT id FROM users WHERE email = ? AND role = 'staff'");
  const addAssignment = db.prepare('INSERT INTO staff_assignments (event_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING');
  const staffEvents = db.prepare(`
    SELECT e.id, e.title, e.venue FROM staff_assignments s JOIN events e ON e.id = s.event_id
    WHERE s.user_id = ? ORDER BY e.starts_at, e.id
  `);
  const assignment = db.prepare('SELECT 1 FROM staff_assignments WHERE user_id = ? AND event_id = ?');
  const scan = db.prepare(`
    UPDATE bookings SET status = 'checked_in', checked_in_at = ?
    WHERE reference = ? AND status = 'paid'
      AND EXISTS (
        SELECT 1 FROM ticket_tiers t JOIN staff_assignments s ON s.event_id = t.event_id
        WHERE t.id = bookings.tier_id AND t.event_id = ? AND s.user_id = ?
      )
    RETURNING reference, status, checked_in_at AS checkedInAt
  `);
  const priorScan = db.prepare(`
    SELECT b.status, b.checked_in_at AS checkedInAt
    FROM bookings b JOIN ticket_tiers t ON t.id = b.tier_id
    JOIN staff_assignments s ON s.event_id = t.event_id
    WHERE b.reference = ? AND t.event_id = ? AND s.user_id = ?
  `);
  const selectTier = db.prepare(`
    SELECT id, event_id AS eventId, name, price_cents AS priceCents, capacity, sold
    FROM ticket_tiers WHERE id = ?
  `);
  const selectBooking = db.prepare(`
    SELECT id, reference, user_id AS userId, tier_id AS tierId, quantity,
           amount_cents AS amountCents, status, created_at AS createdAt, expires_at AS expiresAt,
           cancellation_reason AS cancellationReason, refund_cents AS refundCents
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
    INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateEventStatus = db.prepare('UPDATE events SET status = ? WHERE id = ?');
  const updateEvent = db.prepare('UPDATE events SET title = ?, city = ?, venue = ?, starts_at = ? WHERE id = ?');
  const selectOwnedBookings = db.prepare(`
    SELECT b.id, b.reference, b.user_id AS userId, b.tier_id AS tierId, b.quantity,
           b.amount_cents AS amountCents, b.status, b.created_at AS createdAt, b.expires_at AS expiresAt,
           b.cancellation_reason AS cancellationReason, b.refund_cents AS refundCents,
           e.id AS eventId, e.title AS eventTitle, t.name AS tierName
    FROM bookings b JOIN ticket_tiers t ON t.id = b.tier_id JOIN events e ON e.id = t.event_id
    WHERE b.user_id = ? ORDER BY b.created_at DESC, b.id
  `);
  const updateBookingStatus = db.prepare(`
    UPDATE bookings SET status = ?, cancellation_reason = ?, refund_cents = ?
    WHERE reference = ? AND status = ?
  `);
  const reserve = db.prepare(`
    UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity
  `);
  const release = db.prepare(`
    UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?
  `);
  const dueBookings = db.prepare("SELECT reference FROM bookings WHERE status = 'pending' AND expires_at <= ?");
  const dueOffers = db.prepare("SELECT id, tier_id AS tierId FROM waitlist WHERE status = 'offered' AND offer_expires_at <= ?");
  const firstWaiting = db.prepare("SELECT id FROM waitlist WHERE tier_id = ? AND status = 'waiting' ORDER BY id LIMIT 1");
  const inQueue = db.prepare("SELECT id FROM waitlist WHERE tier_id = ? AND user_id = ? AND status IN ('waiting', 'offered')");
  const addWait = db.prepare("INSERT INTO waitlist (tier_id, user_id, status) VALUES (?, ?, 'waiting')");
  const offer = db.prepare("UPDATE waitlist SET status = 'offered', offer_expires_at = ? WHERE id = ? AND status = 'waiting'");
  const expireOffer = db.prepare("UPDATE waitlist SET status = 'expired' WHERE id = ? AND status = 'offered'");
  const acceptOffer = db.prepare(`
    UPDATE waitlist SET status = 'accepted', booking_reference = ?
    WHERE id = ? AND status = 'offered' AND offer_expires_at > ?
  `);
  const selectWait = db.prepare(`
    SELECT id, tier_id AS tierId, user_id AS userId, status, offer_expires_at AS offerExpiresAt
    FROM waitlist WHERE id = ?
  `);
  const listWait = db.prepare(`
    SELECT w.id, w.tier_id AS tierId, w.status, w.offer_expires_at AS offerExpiresAt,
           e.id AS eventId, e.title AS eventTitle, t.name AS tierName
    FROM waitlist w JOIN ticket_tiers t ON t.id = w.tier_id JOIN events e ON e.id = t.event_id
    WHERE w.user_id = ?
      AND (w.status = 'waiting' OR (w.status = 'offered' AND w.offer_expires_at > ?))
    ORDER BY w.id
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

  function getTier(id) {
    const tier = selectTier.get(id);
    if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
    return tier;
  }

  function createPending(tier, attendeeId, quantity, now) {
    const booking = makeBooking(tier, attendeeId, quantity, (reference) => Boolean(selectBooking.get(reference)), now);
    const expiresAt = now + bookingHoldMs;
    insertUser.run(attendeeId);
    insertBooking.run(booking.id, booking.reference, booking.userId, booking.tierId, booking.quantity,
      booking.amountCents, booking.status, booking.createdAt, expiresAt);
    return { ...booking, expiresAt, cancellationReason: null, refundCents: null };
  }

  function changeBooking(booking, status, reason = null, refundCents = null) {
    if (updateBookingStatus.run(status, reason, refundCents, booking.reference, booking.status).changes !== 1) {
      throw new DomainError('INVALID_TRANSITION', 'The booking status has changed');
    }
    return { ...booking, status, cancellationReason: reason, refundCents };
  }

  function releaseSeats(tierId, quantity) {
    if (release.run(quantity, tierId, quantity).changes !== 1) {
      throw new DomainError('INVALID_STATE', 'Reserved seats cannot be released');
    }
  }

  function offerAvailable(tierId, now) {
    if (getEvent(getTier(tierId).eventId).status !== 'published') return;
    let next = firstWaiting.get(tierId);
    while (next && reserve.run(1, tierId, 1).changes === 1) {
      offer.run(now + offerHoldMs, next.id);
      next = firstWaiting.get(tierId);
    }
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
    async assignStaff(eventId, email) {
      const staff = lookupStaff.get(email);
      if (!staff) throw new DomainError('NOT_FOUND', 'Staff account not found');
      addAssignment.run(eventId, staff.id);
      return { eventId, staffId: staff.id };
    },
    async listStaffEvents(userId) {
      return staffEvents.all(userId);
    },
    async isStaffAssigned(userId, eventId) {
      return Boolean(assignment.get(userId, eventId));
    },
    async checkIn(reference, eventId, userId, checkedInAt) {
      return scan.get(checkedInAt, reference, eventId, userId);
    },
    async getEventScan(reference, eventId, userId) {
      return priorScan.get(reference, eventId, userId);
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
        const now = clock.now();
        for (const tierId of event.tierIds) offerAvailable(tierId, now);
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
        const tier = getTier(tierId);
        validateEvent(getEvent(tier.eventId));
        const attendeeId = validateBookingInput(userId, quantity);
        if (reserve.run(quantity, tierId, quantity).changes === 0) throw soldOutError(tier);

        return createPending(tier, attendeeId, quantity, clock.now());
      });
    },
    async getBooking(reference) {
      return getBooking(reference);
    },
    async listBookings(userId) {
      return selectOwnedBookings.all(userId).map((booking) => ({ ...booking }));
    },
    async getBookingEvent(booking) {
      return getEvent(getTier(booking.tierId).eventId);
    },
    async markPaid(reference, validate) {
      return transaction(() => {
        const booking = getBooking(reference);
        validate(booking);
        return changeBooking(booking, 'paid');
      });
    },
    async cancel(reference, validate, mockRefund) {
      return transaction(() => {
        const booking = getBooking(reference);
        const tier = getTier(booking.tierId);
        const now = clock.now();
        const { status = 'cancelled', refundCents = null } = validate(booking, getEvent(tier.eventId), now) ?? {};
        const reason = booking.status === 'pending' && booking.expiresAt <= now ? 'expired' : 'attendee';
        const updated = changeBooking(booking, status, reason, refundCents);
        releaseSeats(tier.id, booking.quantity);
        offerAvailable(tier.id, now);
        if (refundCents > 0) mockRefund({ reference, amountCents: refundCents });
        return updated;
      });
    },
    async joinWaitlist(userId, tierId, validate) {
      return transaction(() => {
        const tier = getTier(tierId);
        validate(tier, getEvent(tier.eventId), Boolean(inQueue.get(tierId, userId)));
        return { ...selectWait.get(addWait.run(tierId, userId).lastInsertRowid) };
      });
    },
    async listWaitlist(userId) {
      return listWait.all(userId, clock.now()).map((entry) => ({ ...entry }));
    },
    async acceptWaitlist(userId, id, validate) {
      return transaction(() => {
        const entry = selectWait.get(id);
        const now = clock.now();
        const tier = entry ? getTier(entry.tierId) : undefined;
        validate(entry, userId, now, tier && getEvent(tier.eventId));
        const booking = createPending(tier, userId, 1, now);
        if (acceptOffer.run(booking.reference, id, now).changes !== 1) {
          throw new DomainError('OFFER_EXPIRED', 'This offer is no longer available');
        }
        return booking;
      });
    },
    async runMaintenance(assertExpiry) {
      return transaction(() => {
        const now = clock.now();
        const affected = new Set();
        const bookings = dueBookings.all(now);
        const offers = dueOffers.all(now);
        for (const { reference } of bookings) {
          const booking = getBooking(reference);
          assertExpiry(booking);
          changeBooking(booking, 'cancelled', 'expired');
          releaseSeats(booking.tierId, booking.quantity);
          affected.add(booking.tierId);
        }
        for (const { id, tierId } of offers) {
          if (expireOffer.run(id).changes !== 1) continue;
          releaseSeats(tierId, 1);
          affected.add(tierId);
        }
        for (const tierId of affected) offerAvailable(tierId, now);
        return { bookingsExpired: bookings.length, offersExpired: offers.length };
      });
    },
  };
}
