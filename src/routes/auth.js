import { requireUser } from '../http/guards.js';

export function addAuthRoutes(router, auth) {
  router.add('POST', '/api/auth/signup', async ({ body }) => ({ status: 201, data: await auth.signup(body) }));
  router.add('POST', '/api/auth/login', async ({ body }) => ({ status: 200, data: await auth.login(body) }));
  router.add('GET', '/api/auth/me', ({ request }) => ({ status: 200, data: requireUser(request, auth).user }));
  router.add('POST', '/api/auth/logout', ({ request }) => ({
    status: 200, data: auth.logout(requireUser(request, auth).sessionId),
  }));
}
