import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, openDatabase } from '../src/db.js';

describe('migrate', () => {
  it('applies migrations once and is idempotent', async () => {
    const db = openDatabase(':memory:');

    const first = await migrate(db);
    assert.ok(first.length >= 1, 'at least one migration runs');
    assert.ok(first.every((f) => f.endsWith('.sql')));

    const second = await migrate(db);
    assert.deepEqual(second, [], 'a second run applies nothing');

    const { count } = db.prepare('SELECT count(*) AS count FROM schema_migrations').get();
    assert.equal(count, first.length);
    db.close();
  });

  it('enforces the status check constraint in the schema', async () => {
    const db = openDatabase(':memory:');
    await migrate(db);
    assert.throws(
      () =>
        db
          .prepare(
            `INSERT INTO applications (company, role, status, applied_on)
             VALUES ('A', 'B', 'hired', '2026-12-01')`,
          )
          .run(),
      /CHECK constraint failed/,
    );
    db.close();
  });

  it('enforces the foreign key from status_changes', async () => {
    const db = openDatabase(':memory:');
    await migrate(db);
    assert.throws(
      () =>
        db
          .prepare('INSERT INTO status_changes (application_id, to_status) VALUES (999, ?)')
          .run('applied'),
      /FOREIGN KEY constraint failed/,
    );
    db.close();
  });
});
