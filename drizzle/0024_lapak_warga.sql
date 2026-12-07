CREATE TABLE IF NOT EXISTS `lapak` (
	`id` text PRIMARY KEY NOT NULL,
	`nama_usaha` text NOT NULL,
	`kategori` text DEFAULT 'lainnya' NOT NULL,
	`deskripsi` text NOT NULL,
	`harga_mulai` text,
	`lokasi` text NOT NULL,
	`kontak` text NOT NULL,
	`foto` text,
	`author_id` text,
	`hidden` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')),
	`updated_at` text DEFAULT (datetime('now')),
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lapak_hidden_created_idx` ON `lapak` (`hidden`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lapak_kategori_idx` ON `lapak` (`kategori`);
