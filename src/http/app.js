import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouter } from './router.js';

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
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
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

export function createApp() {
  const router = createRouter();
  router.add('GET', '/health', () => ({ status: 'ok' }));

  return createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      const route = router.match(request.method, pathname);
      const isApi = pathname === '/api' || pathname.startsWith('/api/');
      if (isApi && request.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json') {
        let body = '';
        for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
          body += chunk;
          if (body.length > 64 * 1024) {
            response.setHeader('Connection', 'close');
            return sendError(response, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
          }
        }
        try {
          JSON.parse(body);
        } catch {
          return sendError(response, 400, 'BAD_JSON', 'Request body must be valid JSON');
        }
      }

      if (route) return sendJson(response, 200, route.handler(route.params));
      if (!isApi && (request.method === 'GET' || request.method === 'HEAD')
          && await serveStatic(request.method, pathname, response)) return;
      sendError(response, 404, 'NOT_FOUND', 'Resource not found');
    } catch (error) {
      if (error instanceof URIError || error.code === 'ERR_INVALID_URL') {
        return sendError(response, 400, 'BAD_REQUEST', 'Invalid request URL');
      }
      sendError(response, 500, 'INTERNAL_ERROR', 'Internal server error');
    }
  });
}
