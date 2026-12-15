-- Modal Popups (terpisah antara portal Admin dan Member) + tracking siapa yang sudah melihat
CREATE TABLE IF NOT EXISTS modal_popups (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  image_url TEXT,
  cta_label TEXT,
  cta_url TEXT,
  target_audience TEXT NOT NULL CHECK(target_audience IN ('admin', 'member')),
  is_active INTEGER NOT NULL DEFAULT 1,
  start_at TEXT,
  end_at TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS modal_popups_audience_active_idx
  ON modal_popups (target_audience, is_active, created_at);

CREATE TABLE IF NOT EXISTS modal_popup_views (
  id TEXT PRIMARY KEY,
  popup_id TEXT NOT NULL REFERENCES modal_popups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS modal_popup_views_unique_idx
  ON modal_popup_views (popup_id, user_id);

CREATE INDEX IF NOT EXISTS modal_popup_views_popup_idx
  ON modal_popup_views (popup_id);

CREATE INDEX IF NOT EXISTS modal_popup_views_user_idx
  ON modal_popup_views (user_id);
