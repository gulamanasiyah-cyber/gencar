CREATE TABLE IF NOT EXISTS `komunitas_grup` (
	`id` text PRIMARY KEY NOT NULL,
	`nama` text NOT NULL,
	`kategori` text DEFAULT 'hobi' NOT NULL,
	`deskripsi` text NOT NULL,
	`jadwal_rutin` text,
	`lokasi_rutin` text,
	`pic_nama` text,
	`pic_kontak` text,
	`wa_link` text,
	`hobi_tag` text,
	`desa_id` integer,
	`active` integer DEFAULT 1 NOT NULL,
	`created_by` text,
	`created_at` text DEFAULT (datetime('now')),
	`updated_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`desa_id`) REFERENCES `desa`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `komunitas_grup_active_kat_idx` ON `komunitas_grup` (`active`, `kategori`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `komunitas_members` (
	`id` text PRIMARY KEY NOT NULL,
	`grup_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`grup_id`) REFERENCES `komunitas_grup`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `komunitas_members_unique_idx` ON `komunitas_members` (`grup_id`, `user_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `komunitas_members_grup_idx` ON `komunitas_members` (`grup_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ajak_bareng` (
	`id` text PRIMARY KEY NOT NULL,
	`judul` text NOT NULL,
	`kategori` text DEFAULT 'lainnya' NOT NULL,
	`deskripsi` text NOT NULL,
	`tanggal` text NOT NULL,
	`jam` text,
	`lokasi` text NOT NULL,
	`kuota` integer DEFAULT 6 NOT NULL,
	`kontak_wa` text NOT NULL,
	`author_id` text,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	`updated_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ajak_bareng_status_tgl_idx` ON `ajak_bareng` (`status`, `tanggal`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `ajak_bareng_peserta` (
	`id` text PRIMARY KEY NOT NULL,
	`ajak_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`ajak_id`) REFERENCES `ajak_bareng`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `ajak_bareng_peserta_unique_idx` ON `ajak_bareng_peserta` (`ajak_id`, `user_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `ajak_bareng_peserta_ajak_idx` ON `ajak_bareng_peserta` (`ajak_id`);
