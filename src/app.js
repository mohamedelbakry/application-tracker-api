import { getStats } from './routes/stats.js';
import {
  createApplication,
  deleteApplication,
  getApplication,
  listApplications,
  updateApplication,
} from './routes/applications.js';
import { Invalid } from './validate.js';

const MAX_BODY_BYTES = 64 * 1024;

const ROUTES = [
  ['GET', /^\/health$/, () => ({ status: 200, body: { status: 'ok' } })],
  ['GET', /^\/applications$/, listApplications],
  ['POST', /^\/applications$/, createApplication],
  ['GET', /^\/applications\/(?<id>\d+)$/, getApplication],
  ['PATCH', /^\/applications\/(?<id>\d+)$/, updateApplication],
  ['DELETE', /^\/applications\/(?<id>\d+)$/, deleteApplication],
  ['GET', /^\/stats$/, getStats],
];

/**
 * Build a request handler bound to one database.
 * Separated from the server so tests can drive it without opening a port,
 * and so the same handler can run behind any other HTTP runner.
 */
export function createApp({ db, logger = console }) {
  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');

    try {
      // Match on path and method together, so a path that exists with a
      // different verb answers 405 instead of running the wrong handler.
      const match = ROUTES.map(([method, pattern, handler]) => ({
        method,
        params: pattern.exec(url.pathname),
        handler,
      })).find((r) => r.params && r.method === req.method);

      if (!match) {
        const pathExists = ROUTES.some(([, pattern]) => pattern.test(url.pathname));
        return send(res, pathExists ? 405 : 404, {
          error: {
            code: pathExists ? 'method_not_allowed' : 'not_found',
            message: pathExists
              ? `${req.method} is not supported on ${url.pathname}`
              : `no route for ${url.pathname}`,
          },
        });
      }

      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readJson(req) : undefined;
      const result = await match.handler({ db, params: match.params.groups ?? {}, url, body, req });

      if (result.status === 204) {
        res.writeHead(204);
        return res.end();
      }

      const headers = result.location ? { Location: result.location } : {};
      return send(res, result.status, result.body, headers);
    } catch (err) {
      if (err instanceof Invalid) {
        return send(res, 400, {
          error: { code: 'invalid_request', message: err.message, field: err.field },
        });
      }
      if (err instanceof HttpError) {
        return send(res, err.status, { error: { code: err.code, message: err.message } });
      }
      logger.error('unhandled error', err);
      return send(res, 500, {
        error: { code: 'internal_error', message: 'something went wrong' },
      });
    }
  };
}

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function send(res, status, payload, extraHeaders = {}) {
  const json = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(json),
    ...extraHeaders,
  });
  res.end(json);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, 'payload_too_large', 'request body is larger than 64 KB'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, 'invalid_json', 'request body is not valid JSON'));
      }
    });
  });
}
