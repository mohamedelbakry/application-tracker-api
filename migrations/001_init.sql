-- Applications the user has sent, and every status change made to them.
CREATE TABLE applications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  company     TEXT NOT NULL,
  role        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'applied'
                CHECK (status IN ('applied', 'interviewing', 'offer', 'rejected', 'withdrawn')),
  source      TEXT,
  url         TEXT,
  applied_on  TEXT NOT NULL,                -- ISO date, YYYY-MM-DD
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per status change, so the history is never lost.
CREATE TABLE status_changes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status    TEXT,
  to_status      TEXT NOT NULL,
  changed_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_applications_status ON applications (status);
CREATE INDEX idx_applications_applied_on ON applications (applied_on);
CREATE INDEX idx_status_changes_application ON status_changes (application_id);
