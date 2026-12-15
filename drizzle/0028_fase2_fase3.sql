-- Migration 0028: Fase 2 & Fase 3 (Dapukan, Multi-select Target Kegiatan, Foto Kegiatan, Ticketing, FCM user/generus link)

-- 1. Generus dapukan (JSON array of tags)
ALTER TABLE generus ADD COLUMN dapukan TEXT;

-- 2. Kegiatan multi-select target kategori wajib
ALTER TABLE kegiatan ADD COLUMN target_jenjang TEXT;
ALTER TABLE kegiatan ADD COLUMN target_jenis_kelamin TEXT;
ALTER TABLE kegiatan ADD COLUMN target_status_nikah TEXT;
ALTER TABLE kegiatan ADD COLUMN target_kategori_muda_mudi TEXT;
ALTER TABLE kegiatan ADD COLUMN target_dapukan TEXT;

-- 3. Extend fcm_tokens with user/generus linkage
ALTER TABLE fcm_tokens ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE fcm_tokens ADD COLUMN generus_id TEXT REFERENCES generus(id) ON DELETE CASCADE;
ALTER TABLE fcm_tokens ADD COLUMN platform TEXT;
ALTER TABLE fcm_tokens ADD COLUMN updated_at TEXT DEFAULT (datetime('now'));
CREATE INDEX IF NOT EXISTS fcm_tokens_user_id_idx ON fcm_tokens(user_id);
CREATE INDEX IF NOT EXISTS fcm_tokens_generus_id_idx ON fcm_tokens(generus_id);

-- 4. Foto Dokumentasi Kegiatan
CREATE TABLE IF NOT EXISTS kegiatan_foto (
  id TEXT PRIMARY KEY NOT NULL,
  kegiatan_id TEXT NOT NULL REFERENCES kegiatan(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption TEXT,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS kegiatan_foto_kegiatan_id_idx ON kegiatan_foto(kegiatan_id);

-- 5. Ticketing (Bug Report & Feature Request)
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generus_id TEXT REFERENCES generus(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'bug',
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  screenshot_url TEXT,
  admin_note TEXT,
  resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tickets_user_id_idx ON tickets(user_id);
CREATE INDEX IF NOT EXISTS tickets_status_idx ON tickets(status);
CREATE INDEX IF NOT EXISTS tickets_type_idx ON tickets(type);
