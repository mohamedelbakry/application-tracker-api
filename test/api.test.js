import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sampleApplication, startTestServer } from './helpers.js';

describe('applications API', () => {
  let api;
  before(async () => {
    api = await startTestServer();
  });
  after(async () => {
    await api.close();
  });

  it('reports health', async () => {
    const res = await api.request('GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  it('creates an application and returns it with a Location header', async () => {
    const res = await api.request('POST', '/applications', sampleApplication);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.company, 'OpenTrain');
    assert.equal(res.body.data.status, 'applied', 'status defaults to applied');
    assert.equal(res.headers.get('location'), `/applications/${res.body.data.id}`);
    assert.ok(res.body.data.created_at);
  });

  it('rejects a missing company', async () => {
    const res = await api.request('POST', '/applications', { role: 'Dev', applied_on: '2026-12-01' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_request');
    assert.equal(res.body.error.field, 'company');
  });

  it('rejects an unknown status', async () => {
    const res = await api.request('POST', '/applications', { ...sampleApplication, status: 'hired' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.field, 'status');
    assert.match(res.body.error.message, /applied, interviewing, offer, rejected, withdrawn/);
  });

  it('rejects a date that does not exist', async () => {
    const res = await api.request('POST', '/applications', { ...sampleApplication, applied_on: '2026-02-31' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.field, 'applied_on');
  });

  it('rejects a non-http url', async () => {
    const res = await api.request('POST', '/applications', { ...sampleApplication, url: 'javascript:alert(1)' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.field, 'url');
  });

  it('rejects a body that is not JSON', async () => {
    const res = await fetch(`${api.base}/applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'invalid_json');
  });

  it('records the first status in the history', async () => {
    const created = await api.request('POST', '/applications', { ...sampleApplication, status: 'applied' });
    const res = await api.request('GET', `/applications/${created.body.data.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status_history.length, 1);
    assert.equal(res.body.data.status_history[0].from_status, null);
    assert.equal(res.body.data.status_history[0].to_status, 'applied');
  });

  it('records a status change in the history', async () => {
    const created = await api.request('POST', '/applications', sampleApplication);
    const id = created.body.data.id;

    const patched = await api.request('PATCH', `/applications/${id}`, { status: 'interviewing' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.status, 'interviewing');

    const res = await api.request('GET', `/applications/${id}`);
    assert.equal(res.body.data.status_history.length, 2);
    assert.equal(res.body.data.status_history[1].from_status, 'applied');
    assert.equal(res.body.data.status_history[1].to_status, 'interviewing');
  });

  it('does not add a history row when the status is unchanged', async () => {
    const created = await api.request('POST', '/applications', sampleApplication);
    const id = created.body.data.id;
    await api.request('PATCH', `/applications/${id}`, { status: 'applied', notes: 'same status' });

    const res = await api.request('GET', `/applications/${id}`);
    assert.equal(res.body.data.status_history.length, 1);
    assert.equal(res.body.data.notes, 'same status');
  });

  it('rejects a patch with nothing to change', async () => {
    const created = await api.request('POST', '/applications', sampleApplication);
    const res = await api.request('PATCH', `/applications/${created.body.data.id}`, {});
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'invalid_request');
  });

  it('returns 404 for a missing application', async () => {
    const res = await api.request('GET', '/applications/999999');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'not_found');
  });

  it('deletes an application and then reports it missing', async () => {
    const created = await api.request('POST', '/applications', sampleApplication);
    const id = created.body.data.id;

    const deleted = await api.request('DELETE', `/applications/${id}`);
    assert.equal(deleted.status, 204);

    const res = await api.request('GET', `/applications/${id}`);
    assert.equal(res.status, 404);
  });

  it('cascades status history when an application is deleted', async () => {
    const created = await api.request('POST', '/applications', sampleApplication);
    const id = created.body.data.id;
    await api.request('PATCH', `/applications/${id}`, { status: 'offer' });
    await api.request('DELETE', `/applications/${id}`);

    const { count } = api.db
      .prepare('SELECT count(*) AS count FROM status_changes WHERE application_id = ?')
      .get(id);
    assert.equal(count, 0);
  });

  it('pages through results with a total', async () => {
    const fresh = await startTestServer();
    try {
      for (const company of ['A', 'B', 'C']) {
        await fresh.request('POST', '/applications', { ...sampleApplication, company });
      }
      const res = await fresh.request('GET', '/applications?limit=2&offset=0');
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 2);
      assert.deepEqual(res.body.meta, { total: 3, limit: 2, offset: 0 });

      const second = await fresh.request('GET', '/applications?limit=2&offset=2');
      assert.equal(second.body.data.length, 1);
    } finally {
      await fresh.close();
    }
  });

  it('filters by status', async () => {
    const fresh = await startTestServer();
    try {
      await fresh.request('POST', '/applications', { ...sampleApplication, company: 'A', status: 'applied' });
      await fresh.request('POST', '/applications', { ...sampleApplication, company: 'B', status: 'rejected' });

      const res = await fresh.request('GET', '/applications?status=rejected');
      assert.equal(res.body.data.length, 1);
      assert.equal(res.body.data[0].company, 'B');
      assert.equal(res.body.meta.total, 1);
    } finally {
      await fresh.close();
    }
  });

  it('rejects a bad limit', async () => {
    const res = await api.request('GET', '/applications?limit=500');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.field, 'limit');
  });

  it('answers 405 for an unsupported method on a known path', async () => {
    const res = await api.request('PUT', '/applications', sampleApplication);
    assert.equal(res.status, 405);
    assert.equal(res.body.error.code, 'method_not_allowed');
  });

  it('answers 404 for an unknown path', async () => {
    const res = await api.request('GET', '/nope');
    assert.equal(res.status, 404);
  });
});

describe('stats endpoint', () => {
  let api;
  before(async () => {
    api = await startTestServer();
    await api.request('POST', '/applications', {
      ...sampleApplication,
      company: 'A',
      status: 'applied',
      applied_on: '2026-12-01',
    });
    await api.request('POST', '/applications', {
      ...sampleApplication,
      company: 'B',
      status: 'interviewing',
      applied_on: '2026-12-02',
    });
    await api.request('POST', '/applications', {
      ...sampleApplication,
      company: 'C',
      status: 'offer',
      applied_on: '2026-12-09',
    });
  });
  after(async () => {
    await api.close();
  });

  it('counts applications by status', async () => {
    const res = await api.request('GET', '/stats');
    assert.equal(res.status, 200);
    const counts = Object.fromEntries(res.body.data.by_status.map((r) => [r.status, r.count]));
    assert.deepEqual(counts, { applied: 1, interviewing: 1, offer: 1 });
    assert.equal(res.body.data.total, 3);
  });

  it('groups applications by week', async () => {
    const res = await api.request('GET', '/stats');
    const weeks = res.body.data.per_week;
    assert.equal(weeks.length, 2, 'two different weeks');
    assert.equal(weeks.reduce((sum, w) => sum + w.count, 0), 3);
    assert.ok(weeks[0].week > weeks[1].week, 'newest week first');
  });

  it('calculates interview and offer rates', async () => {
    const res = await api.request('GET', '/stats');
    assert.equal(res.body.data.interview_rate_percent, 66.7);
    assert.equal(res.body.data.offer_rate_percent, 33.3);
  });

  it('returns zeros on an empty database', async () => {
    const empty = await startTestServer();
    try {
      const res = await empty.request('GET', '/stats');
      assert.equal(res.body.data.total, 0);
      assert.deepEqual(res.body.data.by_status, []);
      assert.equal(res.body.data.interview_rate_percent, 0);
    } finally {
      await empty.close();
    }
  });
});
