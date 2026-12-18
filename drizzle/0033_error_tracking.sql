-- Error tracking table for frontend & backend runtime errors (Admin Daerah dashboard)
CREATE TABLE IF NOT EXISTS app_errors (
  id TEXT PRIMARY KEY NOT NULL,
  fingerprint TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('frontend', 'backend')),
  level TEXT NOT NULL DEFAULT 'error' CHECK (level IN ('error', 'warning', 'fatal')),
  message TEXT NOT NULL,
  stack TEXT,
  route TEXT,
  http_method TEXT,
  status_code INTEGER,
  user_id TEXT,
  user_role TEXT,
  user_name TEXT,
  user_agent TEXT,
  meta_json TEXT,
  occurrences INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  resolved_by TEXT,
  resolved_at TEXT,
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS app_errors_fingerprint_status_idx ON app_errors(fingerprint, status);
CREATE INDEX IF NOT EXISTS app_errors_status_last_seen_idx ON app_errors(status, last_seen_at);
CREATE INDEX IF NOT EXISTS app_errors_source_last_seen_idx ON app_errors(source, last_seen_at);
