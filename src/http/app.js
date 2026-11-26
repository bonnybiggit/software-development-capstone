import { readFile, realpath, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../domain/errors.js';
import { openDatabase } from '../db/connection.js';
import { systemClock } from '../lib/clock.js';
import * as mockGateway from '../lib/mockPaymentGateway.js';
import { createAuthRepository } from '../repositories/auth.js';
import { createSqliteRepository } from '../repositories/sqlite.js';
import { addAuthRoutes } from '../routes/auth.js';
import { createAuthService } from '../services/authService.js';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { createWaitlistService } from '../services/waitlistService.js';
import { createRouter } from './router.js';
import { addApiRoutes } from './routes.js';

const domainStatuses = new Map([
  ['VALIDATION', 400],
  ['UNAUTHENTICATED', 401],
  ['INVALID_CREDENTIALS', 401],
  ['PAYMENT_DECLINED', 402],
  ['FORBIDDEN', 403],
  ['NOT_FOUND', 404],
  ['INVALID_STATE', 409],
  ['INVALID_TRANSITION', 409],
  ['EMAIL_TAKEN', 409],
  ['SOLD_OUT', 409],
  ['EVENT_STARTED', 409],
  ['BOOKING_EXPIRED', 409],
  ['NOT_SOLD_OUT', 409],
  ['ALREADY_ON_WAITLIST', 409],
  ['OFFER_EXPIRED', 409],
  ['REFUND_CHANGED', 409],
]);

const publicDirectory = fileURLToPath(new URL('../../public/', import.meta.url));
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.svg', 'image/svg+xml'],
]);

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

function sendError(response, status, code, message) {
  sendJson(response, status, { error: { code, message } });
}

function inside(directory, filename) {
  const path = relative(directory, filename);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function serveStatic(method, pathname, response) {
  const path = decodeURIComponent(pathname);
  if (path.includes('\0') || path.includes('\\') || path.includes(':')) return false;

  const root = await realpath(publicDirectory);
  const filename = resolve(root, path === '/' ? 'index.html' : `.${path}`);
  if (!inside(root, filename)) return false;

  try {
    const actualFile = await realpath(filename);
    if (!inside(root, actualFile) || !(await stat(actualFile)).isFile()) return false;

    const content = await readFile(actualFile);
    response.writeHead(200, {
      'Content-Type': contentTypes.get(extname(filename).toLowerCase()) ?? 'application/octet-stream',
      'Content-Length': content.length,
    });
    response.end(method === 'HEAD' ? undefined : content);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

export function createApp({ repository, gateway = mockGateway, auth, clock = systemClock } = {}) {
  const temporaryDb = auth && repository ? undefined : openDatabase(':memory:');
  auth ??= createAuthService(createAuthRepository(temporaryDb), { secret: randomBytes(32).toString('hex') });
  repository ??= createSqliteRepository(temporaryDb, { clock });
  const router = createRouter();
  router.add('GET', '/health', () => ({ status: 200, data: { status: 'ok' } }));
  addAuthRoutes(router, auth);
  addApiRoutes(router, createEventService(repository), createBookingService(repository, gateway, clock),
    createWaitlistService(repository), auth);

  const server = createServer(async (request, response) => {
    try {
      const { pathname, searchParams } = new URL(request.url, 'http://localhost');
      const route = router.match(request.method, pathname);
      const isApi = pathname === '/api' || pathname.startsWith('/api/');
      let body = {};
      if (isApi && request.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json') {
        let text = '';
        for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
          text += chunk;
          if (text.length > 64 * 1024) {
            response.setHeader('Connection', 'close');
            return sendError(response, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
          }
        }
        try {
          body = JSON.parse(text);
        } catch {
          return sendError(response, 400, 'BAD_JSON', 'Request body must be valid JSON');
        }
        if (route && (!body || typeof body !== 'object' || Array.isArray(body))) {
          return sendError(response, 400, 'VALIDATION', 'Request body must be a JSON object');
        }
      } else if (isApi && route && (Number(request.headers['content-length']) > 0
          || request.headers['transfer-encoding'])) {
        return sendError(response, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json for request bodies');
      }

      if (route) {
        const { status, data } = await route.handler({ request, params: route.params, query: searchParams, body });
        return sendJson(response, status, data);
      }
      if (!isApi && (request.method === 'GET' || request.method === 'HEAD')
          && await serveStatic(request.method, pathname, response)) return;
      sendError(response, 404, 'NOT_FOUND', 'Resource not found');
    } catch (error) {
      const status = error instanceof DomainError && domainStatuses.get(error.code);
      if (status) return sendError(response, status, error.code, error.message);
      if (error instanceof URIError || error.code === 'ERR_INVALID_URL') {
        return sendError(response, 400, 'BAD_REQUEST', 'Invalid request URL');
      }
      sendError(response, 500, 'INTERNAL_ERROR', 'Internal server error');
    }
  });
  if (temporaryDb) server.once('close', () => temporaryDb.close());
  return server;
}
