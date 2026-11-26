import { DomainError } from '../domain/errors.js';

function caller(request) {
  const userId = request.headers['x-user-id']?.trim();
  if (!userId) throw new DomainError('UNAUTHORIZED', 'x-user-id is required');
  return userId;
}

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

export function addApiRoutes(router, events, bookings) {
  function add(method, path, status, handler) {
    router.add(method, path, async (context) => ({
      status,
      data: await handler(context),
    }));
  }

  add('POST', '/api/events', 201, ({ request, body }) => events.create(caller(request), body));
  add('POST', '/api/events/:id/tiers', 201,
    ({ request, params, body }) => events.addTier(caller(request), params.id, body));
  add('POST', '/api/events/:id/publish', 200,
    ({ request, params }) => events.publish(caller(request), params.id));
  add('POST', '/api/events/:id/unpublish', 200,
    ({ request, params }) => events.unpublish(caller(request), params.id));
  add('GET', '/api/events', 200,
    ({ query }) => events.search(searchOptions(query), query.get('sort') ?? undefined));
  add('POST', '/api/bookings', 201, ({ request, body }) => bookings.book(caller(request), body));
  add('POST', '/api/bookings/:reference/pay', 200,
    ({ request, params, body }) => bookings.pay(caller(request), params.reference, body));
  add('POST', '/api/bookings/:reference/cancel', 200,
    ({ request, params }) => bookings.cancel(caller(request), params.reference));
}
