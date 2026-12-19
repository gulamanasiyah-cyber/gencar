-- Migration 0033: Tabel audit kualitas foto profil & tanda wajib upload ulang beserta alasan
CREATE TABLE IF NOT EXISTS `face_photo_reviews` (
  `id` text PRIMARY KEY NOT NULL,
  `generus_id` text NOT NULL REFERENCES `generus`(`id`) ON DELETE CASCADE,
  `foto_url` text,
  `status` text NOT NULL DEFAULT 'needs_reupload',
  `must_reupload` integer NOT NULL DEFAULT 1,
  `reason` text,
  `reason_codes` text,
  `wajah_jelas` real,
  `jarak_ideal` real,
  `pencahayaan_tajam` real,
  `menghadap_depan` real,
  `bukan_layar` real,
  `checked_by` text,
  `checked_at` text NOT NULL DEFAULT (datetime('now')),
  `resolved_at` text,
  `updated_at` text NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS `face_photo_reviews_generus_unique_idx` ON `face_photo_reviews` (`generus_id`);
CREATE INDEX IF NOT EXISTS `face_photo_reviews_status_idx` ON `face_photo_reviews` (`must_reupload`, `status`, `updated_at`);
