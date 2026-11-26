import { DomainError } from '../domain/errors.js';
import { requireRole } from './guards.js';

function searchOptions(query) {
  const maxPrice = query.get('maxPriceCents');
  if (maxPrice !== null && !/^\d+$/.test(maxPrice)) {
    throw new DomainError('VALIDATION', 'maxPriceCents must be a nonnegative whole number');
  }
  const available = query.get('onlyAvailable');
  if (available !== null && available !== 'true' && available !== 'false') {
    throw new DomainError('VALIDATION', 'onlyAvailable must be true or false');
  }
  return {
    q: query.get('q') ?? undefined,
    city: query.get('city') ?? undefined,
    from: query.get('from') ?? undefined,
    to: query.get('to') ?? undefined,
    maxPriceCents: maxPrice === null ? undefined : Number(maxPrice),
    onlyAvailable: available === 'true',
  };
}

export function addApiRoutes(router, events, bookings, waitlist, auth) {
  const organizer = (request) => requireRole(request, auth, 'organizer').id;
  const attendee = (request) => requireRole(request, auth, 'attendee').id;
  function add(method, path, status, handler) {
    router.add(method, path, async (context) => ({
      status,
      data: await handler(context),
    }));
  }

  add('GET', '/api/organizer/events', 200, ({ request }) => events.owned(organizer(request)));
  add('POST', '/api/events', 201, ({ request, body }) => events.create(organizer(request), body));
  add('PATCH', '/api/events/:id', 200, ({ request, params, body }) => events.edit(organizer(request), params.id, body));
  add('POST', '/api/events/:id/tiers', 201,
    ({ request, params, body }) => events.addTier(organizer(request), params.id, body));
  add('POST', '/api/events/:id/publish', 200,
    ({ request, params }) => events.publish(organizer(request), params.id));
  add('POST', '/api/events/:id/unpublish', 200,
    ({ request, params }) => events.unpublish(organizer(request), params.id));
  add('GET', '/api/events', 200,
    ({ query }) => events.search(searchOptions(query), query.get('sort') ?? undefined));
  add('GET', '/api/events/:id', 200, ({ params }) => events.details(params.id));
  add('GET', '/api/bookings', 200, ({ request }) => bookings.list(attendee(request)));
  add('GET', '/api/bookings/:reference', 200, ({ request, params }) => bookings.read(attendee(request), params.reference));
  add('POST', '/api/bookings', 201, ({ request, body }) => bookings.book(attendee(request), body));
  add('POST', '/api/bookings/:reference/pay', 200,
    ({ request, params, body }) => bookings.pay(attendee(request), params.reference, body));
  add('GET', '/api/bookings/:reference/refund-quote', 200,
    ({ request, params }) => bookings.quoteCancellation(attendee(request), params.reference));
  add('POST', '/api/bookings/:reference/cancel', 200,
    ({ request, params, body }) => bookings.cancel(attendee(request), params.reference, body));
  add('GET', '/api/waitlist', 200, ({ request }) => waitlist.list(attendee(request)));
  add('POST', '/api/waitlist', 201, ({ request, body }) => waitlist.join(attendee(request), body));
  add('POST', '/api/waitlist/:id/accept', 201,
    ({ request, params }) => waitlist.accept(attendee(request), params.id));
}
