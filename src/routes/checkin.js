import { requireRole } from '../http/guards.js';

export function addCheckinRoutes(router, auth, checkin) {
  const result = async (data) => ({ status: 200, data: await data });
  router.add('GET', '/api/bookings/:reference/ticket', ({ request, params }) =>
    result(checkin.ticket(requireRole(request, auth, 'attendee').id, params.reference)));
  router.add('POST', '/api/events/:id/staff', ({ request, params, body }) =>
    result(checkin.assign(requireRole(request, auth, 'organizer').id, params.id, body)));
  router.add('GET', '/api/staff/events', ({ request }) =>
    result(checkin.events(requireRole(request, auth, 'staff').id)));
  router.add('POST', '/api/checkin', ({ request, body }) =>
    result(checkin.scan(requireRole(request, auth, 'staff').id, body)));
}
