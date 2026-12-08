-- Approval pendaftaran anggota baru (default 'approved' agar semua akun lama tetap bisa login)
ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN approved_by TEXT;
ALTER TABLE users ADD COLUMN approved_at TEXT;

CREATE INDEX IF NOT EXISTS users_approval_status_idx ON users(approval_status);
