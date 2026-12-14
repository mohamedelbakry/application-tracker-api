import { validateCreate, validatePatch, validatePagination } from '../validate.js';

const SELECT_FIELDS = `
  id, company, role, status, source, url, applied_on, notes, created_at, updated_at
`;

export function listApplications({ db, url }) {
  const { limit, offset, status } = validatePagination(url.searchParams);

  const where = status ? 'WHERE status = ?' : '';
  const args = status ? [status] : [];

  const { total } = db.prepare(`SELECT count(*) AS total FROM applications ${where}`).get(...args);
  const rows = db
    .prepare(
      `SELECT ${SELECT_FIELDS} FROM applications ${where}
       ORDER BY applied_on DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...args, limit, offset);

  return {
    status: 200,
    body: { data: rows, meta: { total, limit, offset } },
  };
}

export function getApplication({ db, params }) {
  const row = db.prepare(`SELECT ${SELECT_FIELDS} FROM applications WHERE id = ?`).get(params.id);
  if (!row) return notFound(params.id);

  const history = db
    .prepare(
      `SELECT from_status, to_status, changed_at
       FROM status_changes WHERE application_id = ?
       ORDER BY changed_at ASC, id ASC`,
    )
    .all(params.id);

  return { status: 200, body: { data: { ...row, status_history: history } } };
}

export function createApplication({ db, body }) {
  const input = validateCreate(body);

  const insert = db.prepare(
    `INSERT INTO applications (company, role, status, source, url, applied_on, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const info = insert.run(
    input.company,
    input.role,
    input.status,
    input.source,
    input.url,
    input.applied_on,
    input.notes,
  );

  // The first status is part of the history too, so a timeline is complete.
  db.prepare(
    'INSERT INTO status_changes (application_id, from_status, to_status) VALUES (?, NULL, ?)',
  ).run(info.lastInsertRowid, input.status);

  const row = db.prepare(`SELECT ${SELECT_FIELDS} FROM applications WHERE id = ?`).get(info.lastInsertRowid);
  return { status: 201, body: { data: row }, location: `/applications/${row.id}` };
}

export function updateApplication({ db, params, body }) {
  const current = db.prepare(`SELECT ${SELECT_FIELDS} FROM applications WHERE id = ?`).get(params.id);
  if (!current) return notFound(params.id);

  const patch = validatePatch(body);
  const fields = Object.keys(patch);
  const assignments = fields.map((f) => `${f} = ?`).join(', ');

  // Update the row and record the status change together, or not at all.
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE applications SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...fields.map((f) => patch[f]), params.id);

    if (patch.status && patch.status !== current.status) {
      db.prepare(
        'INSERT INTO status_changes (application_id, from_status, to_status) VALUES (?, ?, ?)',
      ).run(params.id, current.status, patch.status);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const row = db.prepare(`SELECT ${SELECT_FIELDS} FROM applications WHERE id = ?`).get(params.id);
  return { status: 200, body: { data: row } };
}

export function deleteApplication({ db, params }) {
  const info = db.prepare('DELETE FROM applications WHERE id = ?').run(params.id);
  if (info.changes === 0) return notFound(params.id);
  return { status: 204, body: null };
}

function notFound(id) {
  return {
    status: 404,
    body: { error: { code: 'not_found', message: `no application with id ${id}` } },
  };
}
