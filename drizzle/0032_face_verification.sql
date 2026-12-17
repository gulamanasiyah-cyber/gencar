-- Migration 0032: Face verification (biometric embedding on generus + selfie check on absensi)
ALTER TABLE `generus` ADD COLUMN `face_embedding` text;
ALTER TABLE `generus` ADD COLUMN `face_enrolled_at` text;

ALTER TABLE `absensi` ADD COLUMN `selfie_foto` text;
ALTER TABLE `absensi` ADD COLUMN `face_distance` real;
ALTER TABLE `absensi` ADD COLUMN `face_quality_score` real;
ALTER TABLE `absensi` ADD COLUMN `face_verified` integer;
