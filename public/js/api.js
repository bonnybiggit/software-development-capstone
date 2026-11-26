import { clearSession, currentSession } from './session.js';

export function createApi({ fetcher = fetch, token = () => currentSession()?.token, onExpired = clearSession } = {}) {
  async function request(path, { method = 'GET', body, authenticated = false } = {}) {
    const headers = {};
    const bearer = authenticated ? token() : undefined;
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetcher(`/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) {
      if (data.error?.code === 'UNAUTHENTICATED' && bearer) onExpired();
      throw Object.assign(new Error(data.error?.message ?? 'Request failed'), {
        code: data.error?.code, checkedInAt: data.error?.checkedInAt,
      });
    }
    return data;
  }

  function secured(path, method = 'GET', body) {
    return request(path, { method, body, authenticated: true });
  }

  const id = encodeURIComponent;
  return {
    listEvents(criteria = {}, sort = 'date') {
      const query = new URLSearchParams({ sort });
      for (const [key, value] of Object.entries(criteria)) {
        if (value !== undefined && value !== '') query.set(key, value);
      }
      return request(`/events?${query}`);
    },
    getEvent: (eventId) => request(`/events/${id(eventId)}`),
    createBooking: (body) => secured('/bookings', 'POST', body),
    pay: (reference, body = {}) => secured(`/bookings/${id(reference)}/pay`, 'POST', body),
    refundQuote: (reference) => secured(`/bookings/${id(reference)}/refund-quote`),
    cancelBooking: (reference, body) => secured(`/bookings/${id(reference)}/cancel`, 'POST', body),
    listBookings: () => secured('/bookings'),
    ticket: (reference) => secured(`/bookings/${id(reference)}/ticket`),
    assignStaff: (eventId, email) => secured(`/events/${id(eventId)}/staff`, 'POST', { email }),
    staffEvents: () => secured('/staff/events'),
    checkIn: (body) => secured('/checkin', 'POST', body),
    joinWaitlist: (tierId) => secured('/waitlist', 'POST', { tierId }),
    listWaitlist: () => secured('/waitlist'),
    acceptWaitlist: (offerId) => secured(`/waitlist/${id(offerId)}/accept`, 'POST'),
    signup: (body) => request('/auth/signup', { method: 'POST', body }),
    login: (body) => request('/auth/login', { method: 'POST', body }),
    me: () => secured('/auth/me'),
    logout: () => secured('/auth/logout', 'POST'),
    ownedEvents: () => secured('/organizer/events'),
    createEvent: (body) => secured('/events', 'POST', body),
    editEvent: (eventId, body) => secured(`/events/${id(eventId)}`, 'PATCH', body),
    addTier: (eventId, body) => secured(`/events/${id(eventId)}/tiers`, 'POST', body),
    publish: (eventId, status) => secured(`/events/${id(eventId)}/${status ? 'publish' : 'unpublish'}`, 'POST'),
  };
}

export const api = createApi();
export const { listEvents, getEvent, createBooking, pay } = api;
