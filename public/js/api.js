import { mockEvents } from './mockData.js';

export const HOLD_MS = 5 * 60 * 1000;
const storageKey = 'group38-build6-bookings';

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function dateBound(value, endOfDay = false) {
  if (!value) return undefined;
  const time = Date.parse(value);
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!Number.isFinite(time) || (dayOnly && new Date(time).toISOString().slice(0, 10) !== value)) {
    fail('VALIDATION', 'Enter a valid date.');
  }
  return time + (dayOnly && endOfDay ? 86_399_999 : 0);
}

function compareText(first, second) {
  return first < second ? -1 : first > second ? 1 : 0;
}

const sorters = new Map([
  ['date', (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)],
  ['price', (a, b) => a.minPriceCents - b.minPriceCents],
  ['availability', (a, b) => b.seatsLeft - a.seatsLeft],
]);

// The browser's mock adapter is the only data access point for both pages.
export function createMockApi({ now = () => Date.now(), bookings = [], save = () => {} } = {}) {
  const stored = new Map(bookings.map((booking) => [booking.reference, { ...booking }]));

  function eventById(id) {
    const event = mockEvents.find((entry) => entry.id === id);
    if (!event) fail('NOT_FOUND', 'This event could not be found.');
    return event;
  }

  function availableTier(tier, time) {
    let reserved = 0;
    for (const booking of stored.values()) {
      if (booking.tierId === tier.id && (booking.status === 'paid' || booking.expiresAt > time)) {
        reserved += booking.quantity;
      }
    }
    return { ...tier, seatsLeft: tier.seatsLeft - reserved };
  }

  function storeBooking(booking) {
    stored.set(booking.reference, booking);
    save([...stored.values()]);
    return { ...booking };
  }

  return {
    async listEvents({ q = '', city = '', maxPriceCents, from, to, onlyAvailable = false } = {}, sort = 'date') {
      const compare = sorters.get(sort);
      if (!compare) fail('VALIDATION', 'Choose a supported sort option.');
      if (maxPriceCents !== undefined && (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)) {
        fail('VALIDATION', 'Enter a valid maximum price.');
      }
      const earliest = dateBound(from) ?? -Infinity;
      const latest = dateBound(to, true) ?? Infinity;
      if (earliest > latest) fail('VALIDATION', 'The end date must be on or after the start date.');
      const query = q.trim().toLowerCase();
      const wantedCity = city.trim().toLowerCase();
      const time = now();
      const results = mockEvents.map(({ tiers, ...event }) => ({
        ...event,
        status: 'published',
        tierCount: tiers.length,
        minPriceCents: Math.min(...tiers.map(({ priceCents }) => priceCents)),
        seatsLeft: tiers.reduce((total, tier) => total + availableTier(tier, time).seatsLeft, 0),
      })).filter((event) => {
        const date = Date.parse(event.startsAt);
        return (!query || event.title.toLowerCase().includes(query) || event.venue.toLowerCase().includes(query))
          && (!wantedCity || event.city.toLowerCase() === wantedCity)
          && date >= earliest && date <= latest
          && (maxPriceCents === undefined || event.minPriceCents <= maxPriceCents)
          && (!onlyAvailable || event.seatsLeft > 0);
      });
      return results.sort((a, b) => compare(a, b)
        || compareText(a.title.toLowerCase(), b.title.toLowerCase()) || compareText(a.id, b.id));
    },
    async getEvent(id) {
      const event = eventById(id);
      const time = now();
      return { ...event, status: 'published', tiers: event.tiers.map((tier) => availableTier(tier, time)) };
    },
    async createBooking({ tierId, quantity }) {
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        fail('VALIDATION', 'Choose between 1 and 10 tickets.');
      }
      const tier = mockEvents.flatMap((event) => event.tiers).find((entry) => entry.id === tierId);
      if (!tier) fail('NOT_FOUND', 'This ticket tier could not be found.');
      const time = now();
      const { seatsLeft } = availableTier(tier, time);
      if (quantity > seatsLeft) {
        fail('SOLD_OUT', seatsLeft === 0 ? 'This ticket tier is sold out.' : `Only ${seatsLeft} tickets are available.`);
      }
      const id = crypto.randomUUID();
      return storeBooking({
        id, reference: `DEMO-${id.slice(0, 8).toUpperCase()}`, userId: 'demo-attendee',
        tierId, quantity, amountCents: tier.priceCents * quantity, status: 'pending',
        createdAt: new Date(time).toISOString(), expiresAt: time + HOLD_MS,
      });
    },
    async pay(reference, { decline = false } = {}) {
      const booking = stored.get(reference);
      if (!booking) fail('NOT_FOUND', 'This booking could not be found.');
      if (booking.status !== 'pending') fail('INVALID_TRANSITION', 'This booking has already been paid.');
      if (booking.expiresAt <= now()) fail('EXPIRED', 'Your checkout expired. Choose tickets again.');
      if (decline) fail('PAYMENT_DECLINED', 'The demo card was declined. Select Approve payment to try again.');
      return storeBooking({ ...booking, status: 'paid' });
    },
  };
}

function loadBookings() {
  try {
    const current = JSON.parse(globalThis.sessionStorage?.getItem(storageKey) ?? '[]');
    return Array.isArray(current) ? current : [];
  } catch {
    return [];
  }
}

const mockApi = createMockApi({
  bookings: loadBookings(),
  save(bookings) {
    try {
      globalThis.sessionStorage?.setItem(storageKey, JSON.stringify(bookings));
    } catch {
      // The current page can still use its in-memory demo state.
    }
  },
});

export const { listEvents, getEvent, createBooking, pay } = mockApi;
