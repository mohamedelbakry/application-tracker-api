import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { migrate, openDatabase } from '../src/db.js';

/**
 * Boot the API on a random free port with a fresh in-memory database.
 * Tests talk to it over real HTTP, so routing, JSON parsing and status codes
 * are all exercised the same way a client would use them.
 */
export async function startTestServer() {
  const db = openDatabase(':memory:');
  await migrate(db);

  const server = createServer(createApp({ db, logger: { error() {} } }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const base = `http://127.0.0.1:${server.address().port}`;

  const request = async (method, path, body) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      body: text ? JSON.parse(text) : null,
    };
  };

  return {
    db,
    base,
    request,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export const sampleApplication = {
  company: 'OpenTrain',
  role: 'Junior Software Engineer',
  applied_on: '2026-12-01',
  source: 'company site',
  url: 'https://example.com/jobs/123',
};
