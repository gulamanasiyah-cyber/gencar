-- Soft delete columns for kegiatan, generus, and users + configurable absen open window (default 15 minutes)
ALTER TABLE kegiatan ADD COLUMN deleted_at TEXT;
ALTER TABLE kegiatan ADD COLUMN open_before_minutes INTEGER DEFAULT 15;
CREATE INDEX IF NOT EXISTS kegiatan_deleted_at_idx ON kegiatan(deleted_at);

ALTER TABLE generus ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS generus_deleted_at_idx ON generus(deleted_at);

ALTER TABLE users ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS users_deleted_at_idx ON users(deleted_at);
