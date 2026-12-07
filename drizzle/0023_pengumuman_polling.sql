-- 0023: Tabel pengumuman, pengumuman_reads, dan pengumuman_votes untuk Papan Pengumuman & Polling
CREATE TABLE IF NOT EXISTS `pengumuman` (
	`id` text PRIMARY KEY NOT NULL,
	`tipe` text DEFAULT 'pengumuman' NOT NULL,
	`judul` text NOT NULL,
	`isi` text NOT NULL,
	`kategori` text DEFAULT 'info' NOT NULL,
	`pinned` integer DEFAULT 0 NOT NULL,
	`desa_id` integer,
	`kelompok_id` integer,
	`poll_options` text,
	`poll_allow_multiple` integer DEFAULT 0 NOT NULL,
	`expires_at` text,
	`author_id` text,
	`created_at` text DEFAULT (datetime('now')),
	`updated_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`desa_id`) REFERENCES `desa`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`kelompok_id`) REFERENCES `kelompok`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `pengumuman_pinned_created_idx` ON `pengumuman` (`pinned`, `created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `pengumuman_wilayah_idx` ON `pengumuman` (`desa_id`, `kelompok_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `pengumuman_reads` (
	`id` text PRIMARY KEY NOT NULL,
	`pengumuman_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`pengumuman_id`) REFERENCES `pengumuman`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `pengumuman_reads_unique_idx` ON `pengumuman_reads` (`pengumuman_id`, `user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `pengumuman_reads_pengumuman_id_idx` ON `pengumuman_reads` (`pengumuman_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `pengumuman_votes` (
	`id` text PRIMARY KEY NOT NULL,
	`pengumuman_id` text NOT NULL,
	`option_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`pengumuman_id`) REFERENCES `pengumuman`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `pengumuman_votes_unique_idx` ON `pengumuman_votes` (`pengumuman_id`, `option_id`, `user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `pengumuman_votes_pengumuman_id_idx` ON `pengumuman_votes` (`pengumuman_id`);--> statement-breakpoint
