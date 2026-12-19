import { sql } from "drizzle-orm";
import { text, integer, sqliteTable, index, uniqueIndex, real } from "drizzle-orm/sqlite-core";

// ── Desa / Kelompok (tanpa tabel daerah — singleton Cengkareng implisit) ──
export const desa = sqliteTable("desa", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nama: text("nama").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
});

export const kelompok = sqliteTable("kelompok", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nama: text("nama").notNull(),
  desaId: integer("desa_id")
    .notNull()
    .references(() => desa.id, { onDelete: "cascade" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
});

// ── Generus (muda-mudi) — delta: perantauan/pribumi, domisili terbalik, pendidikan enum, shift JSON ──
export const generus = sqliteTable("generus", {
  id: text("id").primaryKey(),
  nomorUnik: text("nomor_unik").notNull().unique(),
  nama: text("nama").notNull(),
  namaOrtu: text("nama_ortu"),
  namaAyah: text("nama_ayah"),
  namaIbu: text("nama_ibu"),
  tempatLahir: text("tempat_lahir"),
  tanggalLahir: text("tanggal_lahir"),
  jenisKelamin: text("jenis_kelamin", { enum: ["L", "P"] }).notNull(),
  kategoriUsia: text("kategori_usia", {
    enum: ["PAUD", "TK", "SD", "SMP", "SMA", "SMK", "Kuliah", "Bekerja", "Mandiri"],
  }).notNull(),
  kategori: text("kategori", { enum: ["Generus", "USMAN", "Usia Mandiri"] }).default("Generus"),
  // P0: muda/mudi perantauan vs pribumi
  kategoriMudaMudi: text("kategori_muda_mudi", { enum: ["perantauan", "pribumi"] }),
  asalDaerah: text("asal_daerah"), // wajib jika perantauan
  // P0: domisili terbalik — anak wajib, ortu kondisional
  domisiliAnak: text("domisili_anak"),
  domisiliOrtu: text("domisili_ortu"),
  isDomisiliOrtuSama: integer("is_domisili_ortu_sama").default(1),
  // pendidikan P0 enum — SD/SMP/SMA/Sedang menempuh perguruan tinggi/Sarjana
  pendidikan: text("pendidikan"),
  kelas: text("kelas"),
  namaSekolah: text("nama_sekolah"),
  jurusan: text("jurusan"),
  semester: text("semester"),
  pekerjaan: text("pekerjaan"),
  jabatan: text("jabatan"),
  persetujuanBiodata: integer("persetujuan_biodata").default(0),
  statusNikah: text("status_nikah", { enum: ["Belum Menikah", "Menikah"] }).default("Belum Menikah"),
  // P1: shift fleksibel JSON {mode, masuk, pulang, shifts[]}
  shiftPekerjaan: text("shift_pekerjaan"), // JSON string nullable
  statusOrtuJamaah: text("status_ortu_jamaah", { enum: ["sudah", "belum"] }),
  alamat: text("alamat"),
  noTelp: text("no_telp"),
  noTelpOrtu: text("no_telp_ortu"),
  hobi: text("hobi"),
  hobiDetail: text("hobi_detail"),
  hobiUpdatedAt: text("hobi_updated_at"),
  makananMinumanFavorit: text("makanan_minuman_favorit"),
  suku: text("suku"),
  foto: text("foto"),
  faceEmbedding: text("face_embedding"),
  faceEnrolledAt: text("face_enrolled_at"),
  avatarId: text("avatar_id"),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "set null" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "set null" }),
  instagram: text("instagram"),
  kriteriaPasangan: text("kriteria_pasangan"),
  isGenerus: integer("is_generus").default(0),
  dapukan: text("dapukan"), // JSON array of dapukan tags (e.g. ["Pengurus","Sekretaris"])
  createdBy: text("created_by"),
  deletedAt: text("deleted_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  namaIdx: index("generus_nama_idx").on(table.nama),
  desaIdIdx: index("generus_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("generus_kelompok_id_idx").on(table.kelompokId),
  kategoriUsiaIdx: index("generus_kategori_usia_idx").on(table.kategoriUsia),
  jenisKelaminIdx: index("generus_jenis_kelamin_idx").on(table.jenisKelamin),
  statusNikahIdx: index("generus_status_nikah_idx").on(table.statusNikah),
  isGenerusIdx: index("generus_is_generus_idx").on(table.isGenerus),
  noTelpIdx: index("generus_no_telp_idx").on(table.noTelp),
  kategoriMudaMudiIdx: index("generus_kategori_muda_mudi_idx").on(table.kategoriMudaMudi),
  avatarIdIdx: index("generus_avatar_id_idx").on(table.avatarId),
  deletedAtIdx: index("generus_deleted_at_idx").on(table.deletedAt),
}));

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  passwordPlain: text("password_plain"),
  role: text("role", { enum: ["admin_daerah", "admin_desa", "admin_kelompok", "generus"] })
    .notNull()
    .default("generus"),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "set null" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "set null" }),
  generusId: text("generus_id").references(() => generus.id, { onDelete: "cascade" }),
  approvalStatus: text("approval_status", { enum: ["approved", "pending", "rejected"] })
    .notNull()
    .default("approved"),
  approvedBy: text("approved_by"),
  approvedAt: text("approved_at"),
  deletedAt: text("deleted_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  nameIdx: index("users_name_idx").on(table.name),
  emailIdx: index("users_email_idx").on(table.email),
  desaIdIdx: index("users_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("users_kelompok_id_idx").on(table.kelompokId),
  roleIdx: index("users_role_idx").on(table.role),
  generusIdIdx: index("users_generus_id_idx").on(table.generusId),
  approvalStatusIdx: index("users_approval_status_idx").on(table.approvalStatus),
  deletedAtIdx: index("users_deleted_at_idx").on(table.deletedAt),
}));

// ── Kegiatan — delta: kategoriAcara enum + kategoriCustom + judul template + GPS ──
export const kegiatan = sqliteTable("kegiatan", {
  id: text("id").primaryKey(),
  judul: text("judul").notNull(),
  deskripsi: text("deskripsi"),
  kategoriAcara: text("kategori_acara", { enum: ["sambung_rutin", "keakraban", "pemantapan", "lainnya"] }).default("sambung_rutin"),
  kategoriCustom: text("kategori_custom"),
  tanggal: text("tanggal").notNull(),           // Tanggal Mulai (YYYY-MM-DD)
  tanggalSelesai: text("tanggal_selesai"),      // Tanggal Selesai (YYYY-MM-DD, nullable)
  jam: text("jam"),                             // Deprecated fallback / display
  jamMulai: text("jam_mulai"),                  // Jam Mulai (HH:mm)
  jamSelesai: text("jam_selesai"),              // Jam Selesai / Waktu Pulang (HH:mm)
  lokasi: text("lokasi"),
  lat: real("lat"),
  lng: real("lng"),
  radiusM: integer("radius_m").default(100),
  gpsRequired: integer("gps_required").default(0),
  openBeforeMinutes: integer("open_before_minutes").default(15),
  targetJenjang: text("target_jenjang"), // JSON array of jenjang (Generus / USMAN)
  targetPendidikan: text("target_pendidikan"), // JSON array of pendidikan (SMP / SMA / Kuliah / Sarjana)
  targetJenisKelamin: text("target_jenis_kelamin"), // JSON array of ["L","P"]
  targetStatusNikah: text("target_status_nikah"), // JSON array of ["Belum Menikah","Menikah"]
  targetKategoriMudaMudi: text("target_kategori_muda_mudi"), // JSON array of ["perantauan","pribumi"]
  targetDapukan: text("target_dapukan"), // JSON array of dapukan tags
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "cascade" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "cascade" }),
  createdBy: text("created_by"),
  alphaProcessedAt: text("alpha_processed_at"), // Timestamp saat sweep alpha selesai memproses
  deletedAt: text("deleted_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  desaIdIdx: index("kegiatan_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("kegiatan_kelompok_id_idx").on(table.kelompokId),
  tanggalIdx: index("kegiatan_tanggal_idx").on(table.tanggal),
  kategoriAcaraIdx: index("kegiatan_kategori_acara_idx").on(table.kategoriAcara),
  alphaProcessedAtIdx: index("kegiatan_alpha_processed_at_idx").on(table.alphaProcessedAt),
  deletedAtIdx: index("kegiatan_deleted_at_idx").on(table.deletedAt),
}));

// ── Absensi — delta: lat/lng/accuracy/isGpsValid + qrWilayahLevel ──
export const absensi = sqliteTable("absensi", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id")
    .notNull()
    .references(() => kegiatan.id),
  generusId: text("generus_id")
    .notNull()
    .references(() => generus.id),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "set null" }),         // Snapshot Desa
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "set null" }), // Snapshot Kelompok
  timestamp: text("timestamp").default(sql`(datetime('now'))`),
  keterangan: text("keterangan", { enum: ["hadir", "izin", "alpha"] }).default("hadir"),
  catatan: text("catatan"),                                                                // Keterangan / Alasan
  buktiFoto: text("bukti_foto"),                                                           // URL foto bukti izin
  selfieFoto: text("selfie_foto"),                                                         // URL foto selfie verifikasi absensi
  faceDistance: real("face_distance"),                                                     // Euclidean distance 1:1 embedding
  faceQualityScore: real("face_quality_score"),                                            // Skor Kenari jev-1-14 wajah_jelas
  faceVerified: integer("face_verified"),                                                  // 1 = lolos verifikasi wajah 1:1
  izinSumber: text("izin_sumber", { enum: ["ajuan", "bentrok"] }),                        // Asal status izin
  lat: real("lat"),
  lng: real("lng"),
  accuracy: real("accuracy"),
  isGpsValid: integer("is_gps_valid"),
  qrWilayahLevel: text("qr_wilayah_level", { enum: ["kelompok", "desa", "daerah"] }),
}, (table) => ({
  kegiatanIdIdx: index("absensi_kegiatan_id_idx").on(table.kegiatanId),
  generusIdIdx: index("absensi_generus_id_idx").on(table.generusId),
  desaIdIdx: index("absensi_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("absensi_kelompok_id_idx").on(table.kelompokId),
  izinSumberIdx: index("absensi_izin_sumber_idx").on(table.izinSumber),
}));

// ── Kegiatan Peserta Wajib — target peserta yang wajib hadir ──
export const kegiatanPeserta = sqliteTable("kegiatan_peserta", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").notNull().references(() => kegiatan.id, { onDelete: "cascade" }),
  generusId: text("generus_id").references(() => generus.id, { onDelete: "cascade" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "cascade" }),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).default("approved").notNull(),
  requestedBy: text("requested_by"),
  approvedBy: text("approved_by"),
  catatan: text("catatan"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("kegiatan_peserta_kegiatan_id_idx").on(table.kegiatanId),
  generusIdIdx: index("kegiatan_peserta_generus_id_idx").on(table.generusId),
  kelompokIdIdx: index("kegiatan_peserta_kelompok_id_idx").on(table.kelompokId),
  desaIdIdx: index("kegiatan_peserta_desa_id_idx").on(table.desaId),
  statusIdx: index("kegiatan_peserta_status_idx").on(table.status),
}));

// ── Magic tokens — onboarding 30m sekali pakai ──
export const magicTokens = sqliteTable("magic_tokens", {
  id: text("id").primaryKey(),
  generusId: text("generus_id").references(() => generus.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  tokenHashIdx: index("magic_tokens_token_hash_idx").on(table.tokenHash),
  emailIdx: index("magic_tokens_email_idx").on(table.email),
  generusIdIdx: index("magic_tokens_generus_id_idx").on(table.generusId),
}));

// ── Invites — registrasi mandiri scoped per admin dengan durasi fleksibel ──
export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  rawToken: text("raw_token"),
  scopeRole: text("scope_role", { enum: ["admin_daerah", "admin_desa", "admin_kelompok"] }).notNull(),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "cascade" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "cascade" }),
  createdBy: text("created_by").notNull(),
  status: text("status", { enum: ["open", "used", "revoked"] }).default("open").notNull(),
  durationLabel: text("duration_label"),
  expiresAt: text("expires_at"),
  consumedAt: text("consumed_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  tokenHashIdx: index("invites_token_hash_idx").on(table.tokenHash),
  scopeRoleIdx: index("invites_scope_role_idx").on(table.scopeRole),
  desaIdIdx: index("invites_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("invites_kelompok_id_idx").on(table.kelompokId),
  createdByIdx: index("invites_created_by_idx").on(table.createdBy),
  statusIdx: index("invites_status_idx").on(table.status),
}));

// ── Wilayah QR statis — 1 per kelompok/desa/daerah ──
export const wilayahQr = sqliteTable("wilayah_qr", {
  id: text("id").primaryKey(),
  level: text("level", { enum: ["kelompok", "desa", "daerah"] }).notNull(),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "cascade" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "cascade" }),
  qrToken: text("qr_token").notNull().unique(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  qrTokenIdx: index("wilayah_qr_token_idx").on(table.qrToken),
  levelIdx: index("wilayah_qr_level_idx").on(table.level),
  desaIdIdx: index("wilayah_qr_desa_id_idx").on(table.desaId),
  kelompokIdIdx: index("wilayah_qr_kelompok_id_idx").on(table.kelompokId),
}));

// ── Artikel / Berita (publik via status) ──
export const artikel = sqliteTable("artikel", {
  id: text("id").primaryKey(),
  slug: text("slug").unique(),
  judul: text("judul").notNull(),
  konten: text("konten").notNull(),
  ringkasan: text("ringkasan"),
  kategori: text("kategori").default("Tuntunan Ibadah"),
  coverImage: text("cover_image"),
  status: text("status", { enum: ["pending", "published", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  tipe: text("tipe", { enum: ["berita", "artikel"] })
    .notNull()
    .default("artikel"),
  authorId: text("author_id")
    .references(() => users.id, { onDelete: "set null" }),
  publishedAt: text("published_at"),
  ratingSum: integer("rating_sum").default(0),
  ratingCount: integer("rating_count").default(0),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  slugIdx: index("artikel_slug_idx").on(table.slug),
}));

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value"),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
});

export const visitorStats = sqliteTable("visitor_stats", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  countryCode: text("country_code").notNull().unique(),
  countryName: text("country_name").notNull(),
  count: integer("count").notNull().default(0),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
});

export const pengurusLevelEnum = ["pimpinan", "sekretariat", "bidang", "koordinator"] as const;

export const organisasiPengurus = sqliteTable("organisasi_pengurus", {
  id: text("id").primaryKey(),
  nama: text("nama").notNull(),
  dapukan: text("dapukan").notNull(),
  foto: text("foto"),
  level: text("level", { enum: ["pimpinan", "sekretariat", "bidang", "koordinator"] }).default("bidang"),
  bio: text("bio"),
  kontakWa: text("kontak_wa"),
  urutan: integer("urutan").default(0),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
});

export const kegiatanPublik = sqliteTable("kegiatan_publik", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  judul: text("judul").notNull(),
  excerpt: text("excerpt"),
  konten: text("konten"),
  coverImage: text("cover_image"),
  kategori: text("kategori").default("Sambung Rutin"),
  kategoriAcara: text("kategori_acara", { enum: ["sambung_rutin", "keakraban", "pemantapan", "lainnya"] }).default("lainnya"),
  kategoriCustom: text("kategori_custom"),
  tanggal: text("tanggal").notNull(),
  jam: text("jam"),
  lokasi: text("lokasi"),
  lat: real("lat"),
  lng: real("lng"),
  status: text("status", { enum: ["draft", "pending_review", "published", "rejected"] }).notNull().default("draft"),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  publishedAt: text("published_at"),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (t) => ({
  slugIdx: index("kegiatan_publik_slug_idx").on(t.slug),
  statusIdx: index("kegiatan_publik_status_idx").on(t.status),
  tanggalIdx: index("kegiatan_publik_tanggal_idx").on(t.tanggal),
}));

export const galeri = sqliteTable("galeri", {
  id: text("id").primaryKey(),
  judul: text("judul").notNull(),
  image: text("image").notNull(),
  kategori: text("kategori").default("Kegiatan"),
  type: text("type", { enum: ["photo", "reel", "quote"] }).default("photo"),
  aspectRatio: text("aspect_ratio", { enum: ["portrait", "landscape", "square", "tall"] }).default("portrait"),
  deskripsi: text("deskripsi"),
  quote: text("quote"),
  author: text("author"),
  durasi: text("durasi"),
  tanggal: text("tanggal"),
  lokasi: text("lokasi"),
  status: text("status", { enum: ["draft", "pending_review", "published", "rejected"] }).notNull().default("pending_review"),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (t) => ({
  statusIdx: index("galeri_status_idx").on(t.status),
  kategoriIdx: index("galeri_kategori_idx").on(t.kategori),
}));

export const saranMasukan = sqliteTable("saran_masukan", {
  id: text("id").primaryKey(),
  untuk: text("untuk").notNull(),
  kepada: text("kepada"),
  saran: text("saran").notNull(),
  nama: text("nama"), userId: text("user_id"),
  isAnonim: integer("is_anonim").default(0),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
});

export const profileChangeRequests = sqliteTable("profile_change_requests", {
  id: text("id").primaryKey(),
  generusId: text("generus_id").notNull().references(() => generus.id, { onDelete: "cascade" }),
  section: text("section", { enum: ["kontak", "wilayah", "identitas"] }).notNull(),
  payload: text("payload").notNull(),
  reason: text("reason").notNull(),
  attachmentUrl: text("attachment_url"),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: text("reviewed_at"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  generusIdIdx: index("profile_change_requests_generus_id_idx").on(table.generusId),
  statusIdx: index("profile_change_requests_status_idx").on(table.status),
}));

export type ProfileChangeRequest = typeof profileChangeRequests.$inferSelect;

export type Desa = typeof desa.$inferSelect;
export type Kelompok = typeof kelompok.$inferSelect;
export type User = typeof users.$inferSelect;
export type Generus = typeof generus.$inferSelect;
export type Kegiatan = typeof kegiatan.$inferSelect;
export type Absensi = typeof absensi.$inferSelect;
export type Artikel = typeof artikel.$inferSelect;
export type VisitorStats = typeof visitorStats.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type KegiatanPublik = typeof kegiatanPublik.$inferSelect;
export type Galeri = typeof galeri.$inferSelect;
export type MagicToken = typeof magicTokens.$inferSelect;
export type WilayahQr = typeof wilayahQr.$inferSelect;
export type Invite = typeof invites.$inferSelect;

export type NewDesa = typeof desa.$inferInsert;
export type NewKelompok = typeof kelompok.$inferInsert;
export type NewUser = typeof users.$inferInsert;
export type NewGenerus = typeof generus.$inferInsert;
export type NewKegiatan = typeof kegiatan.$inferInsert;
export type NewAbsensi = typeof absensi.$inferInsert;
export type NewArtikel = typeof artikel.$inferInsert;
export type NewVisitorStats = typeof visitorStats.$inferInsert;
export type NewSettings = typeof settings.$inferInsert;
export type NewKegiatanPublik = typeof kegiatanPublik.$inferInsert;
export type NewGaleri = typeof galeri.$inferInsert;
export type NewOrganisasiPengurus = typeof organisasiPengurus.$inferInsert;
export type NewSaranMasukan = typeof saranMasukan.$inferInsert;
export type NewProfileChangeRequest = typeof profileChangeRequests.$inferInsert;
export type NewMagicToken = typeof magicTokens.$inferInsert;
export type NewWilayahQr = typeof wilayahQr.$inferInsert;
export type NewInvite = typeof invites.$inferInsert;

export const rab = sqliteTable("rab", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").references(() => kegiatan.id, { onDelete: "cascade" }),
  item: text("item").notNull(),
  volume: integer("volume").notNull(),
  satuan: text("satuan").notNull(),
  hargaSatuan: integer("harga_satuan").notNull(),
  totalHarga: integer("total_harga").notNull(),
  keterangan: text("keterangan"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("rab_kegiatan_id_idx").on(table.kegiatanId),
}));

export const rabApproval = sqliteTable("rab_approval", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").references(() => kegiatan.id, { onDelete: "cascade" }),
  statusPengurus: text("status_pengurus", { enum: ["pending", "approved", "rejected"] }).default("pending"),
  statusAdmin: text("status_admin", { enum: ["pending", "approved", "rejected"] }).default("pending"),
  isSubmitted: integer("is_submitted").default(0),
  catatanPengurus: text("catatan_pengurus"),
  catatanAdmin: text("catatan_admin"),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("rab_approval_kegiatan_id_idx").on(table.kegiatanId),
}));

export const rundown = sqliteTable("rundown", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").references(() => kegiatan.id, { onDelete: "cascade" }),
  waktu: text("waktu").notNull(),
  agenda: text("agenda").notNull(),
  pic: text("pic"),
  keterangan: text("keterangan"),
  order: integer("order").notNull().default(0),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("rundown_kegiatan_id_idx").on(table.kegiatanId),
}));

export const rundownApproval = sqliteTable("rundown_approval", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").references(() => kegiatan.id, { onDelete: "cascade" }),
  statusPengurus: text("status_pengurus", { enum: ["pending", "approved", "rejected"] }).default("pending"),
  isSubmitted: integer("is_submitted").default(0),
  catatanPengurus: text("catatan_pengurus"),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("rundown_approval_kegiatan_id_idx").on(table.kegiatanId),
}));

export type Rab = typeof rab.$inferSelect;
export type RabApproval = typeof rabApproval.$inferSelect;
export type Rundown = typeof rundown.$inferSelect;
export type RundownApproval = typeof rundownApproval.$inferSelect;
export type NewRab = typeof rab.$inferInsert;
export type NewRabApproval = typeof rabApproval.$inferInsert;
export type NewRundown = typeof rundown.$inferInsert;
export type NewRundownApproval = typeof rundownApproval.$inferInsert;

export const fcmTokens = sqliteTable("fcm_tokens", {
  id: text("id").primaryKey(),
  phone: text("phone").notNull(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  generusId: text("generus_id").references(() => generus.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  platform: text("platform"),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  phoneIdx: index("fcm_tokens_phone_idx").on(table.phone),
  userIdIdx: index("fcm_tokens_user_id_idx").on(table.userId),
  generusIdIdx: index("fcm_tokens_generus_id_idx").on(table.generusId),
}));

export type FcmToken = typeof fcmTokens.$inferSelect;
export type NewFcmToken = typeof fcmTokens.$inferInsert;

// ── Foto Dokumentasi Kegiatan ──
export const kegiatanFoto = sqliteTable("kegiatan_foto", {
  id: text("id").primaryKey(),
  kegiatanId: text("kegiatan_id").notNull().references(() => kegiatan.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  caption: text("caption"),
  uploadedBy: text("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  kegiatanIdIdx: index("kegiatan_foto_kegiatan_id_idx").on(table.kegiatanId),
}));

export type KegiatanFoto = typeof kegiatanFoto.$inferSelect;
export type NewKegiatanFoto = typeof kegiatanFoto.$inferInsert;

// ── Ticketing Bug Report & Feature Request ──
export const tickets = sqliteTable("tickets", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  generusId: text("generus_id").references(() => generus.id, { onDelete: "set null" }),
  type: text("type", { enum: ["bug", "feature"] }).notNull().default("bug"),
  title: text("title").notNull(),
  description: text("description").notNull(),
  priority: text("priority", { enum: ["low", "medium", "high"] }).notNull().default("medium"),
  status: text("status", { enum: ["open", "in_progress", "resolved", "closed"] }).notNull().default("open"),
  screenshotUrl: text("screenshot_url"),
  adminNote: text("admin_note"),
  resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  userIdIdx: index("tickets_user_id_idx").on(table.userId),
  statusIdx: index("tickets_status_idx").on(table.status),
  typeIdx: index("tickets_type_idx").on(table.type),
}));

export type Ticket = typeof tickets.$inferSelect;
export type NewTicket = typeof tickets.$inferInsert;

export const lowongan = sqliteTable("lowongan", {
  id: text("id").primaryKey(),
  judul: text("judul").notNull(),
  deskripsi: text("deskripsi").notNull(),
  pemberi: text("pemberi").notNull(),
  tipe: text("tipe", { enum: ["full_time", "part_time", "freelance", "sampingan"] }).notNull(),
  lokasi: text("lokasi").notNull(),
  kontak: text("kontak").notNull(),
  expiresAt: text("expires_at").notNull(),
  authorId: text("author_id").references(() => users.id, { onDelete: "cascade" }),
  reportCount: integer("report_count").default(0).notNull(),
  hidden: integer("hidden").default(0).notNull(),
  hiddenReason: text("hidden_reason", { enum: ["auto_report", "admin"] }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  hiddenExpiresIdx: index("lowongan_hidden_expires_idx").on(table.hidden, table.expiresAt),
  tipeIdx: index("lowongan_tipe_idx").on(table.tipe),
}));

export const lowonganReports = sqliteTable("lowongan_reports", {
  id: text("id").primaryKey(),
  lowonganId: text("lowongan_id").notNull().references(() => lowongan.id, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  lowonganReporterUniqueIdx: uniqueIndex("lowongan_reports_unique_idx").on(table.lowonganId, table.reporterId),
  lowonganIdIdx: index("lowongan_reports_lowongan_id_idx").on(table.lowonganId),
}));

export type Lowongan = typeof lowongan.$inferSelect;
export type NewLowongan = typeof lowongan.$inferInsert;
export type LowonganReport = typeof lowonganReports.$inferSelect;
export type NewLowonganReport = typeof lowonganReports.$inferInsert;

// ── Papan Pengumuman & Polling Komunitas ──
export const pengumuman = sqliteTable("pengumuman", {
  id: text("id").primaryKey(),
  tipe: text("tipe", { enum: ["pengumuman", "polling"] }).default("pengumuman").notNull(),
  judul: text("judul").notNull(),
  isi: text("isi").notNull(),
  kategori: text("kategori", { enum: ["info", "penting", "kegiatan"] }).default("info").notNull(),
  pinned: integer("pinned").default(0).notNull(),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "cascade" }),
  kelompokId: integer("kelompok_id").references(() => kelompok.id, { onDelete: "cascade" }),
  pollOptions: text("poll_options"), // JSON array of { id: string, label: string }
  pollAllowMultiple: integer("poll_allow_multiple").default(0).notNull(),
  expiresAt: text("expires_at"),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  pinnedCreatedIdx: index("pengumuman_pinned_created_idx").on(table.pinned, table.createdAt),
  wilayahIdx: index("pengumuman_wilayah_idx").on(table.desaId, table.kelompokId),
}));

export const pengumumanReads = sqliteTable("pengumuman_reads", {
  id: text("id").primaryKey(),
  pengumumanId: text("pengumuman_id").notNull().references(() => pengumuman.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  pengumumanReadUniqueIdx: uniqueIndex("pengumuman_reads_unique_idx").on(table.pengumumanId, table.userId),
  pengumumanIdIdx: index("pengumuman_reads_pengumuman_id_idx").on(table.pengumumanId),
}));

export const pengumumanVotes = sqliteTable("pengumuman_votes", {
  id: text("id").primaryKey(),
  pengumumanId: text("pengumuman_id").notNull().references(() => pengumuman.id, { onDelete: "cascade" }),
  optionId: text("option_id").notNull(),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  pengumumanVoteUniqueIdx: uniqueIndex("pengumuman_votes_unique_idx").on(table.pengumumanId, table.optionId, table.userId),
  pengumumanIdIdx: index("pengumuman_votes_pengumuman_id_idx").on(table.pengumumanId),
}));

export type Pengumuman = typeof pengumuman.$inferSelect;
export type NewPengumuman = typeof pengumuman.$inferInsert;

// ── Lapak / Direktori Usaha & Jasa Warga ──
export const lapak = sqliteTable("lapak", {
  id: text("id").primaryKey(),
  namaUsaha: text("nama_usaha").notNull(),
  kategori: text("kategori", { enum: ["kuliner", "jasa", "desain_foto", "les_privat", "fashion", "lainnya"] }).default("lainnya").notNull(),
  deskripsi: text("deskripsi").notNull(),
  hargaMulai: text("harga_mulai"),
  lokasi: text("lokasi").notNull(),
  kontak: text("kontak").notNull(),
  foto: text("foto"),
  authorId: text("author_id").references(() => users.id, { onDelete: "cascade" }),
  hidden: integer("hidden").default(0).notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  hiddenCreatedIdx: index("lapak_hidden_created_idx").on(table.hidden, table.createdAt),
  kategoriIdx: index("lapak_kategori_idx").on(table.kategori),
}));

export type Lapak = typeof lapak.$inferSelect;
export type NewLapak = typeof lapak.$inferInsert;

// ── Hub Komunitas: Pintu Masuk Grup WA, Ajak Bareng & Kenalan Se-Minat ──
export const komunitasGrup = sqliteTable("komunitas_grup", {
  id: text("id").primaryKey(),
  nama: text("nama").notNull(),
  kategori: text("kategori", {
    enum: ["olahraga", "kajian", "kreatif_it", "bisnis", "perantauan", "wilayah", "hobi", "lainnya"],
  }).default("hobi").notNull(),
  deskripsi: text("deskripsi").notNull(),
  jadwalRutin: text("jadwal_rutin"),
  lokasiRutin: text("lokasi_rutin"),
  picNama: text("pic_nama"),
  picKontak: text("pic_kontak"),
  waLink: text("wa_link"),
  hobiTag: text("hobi_tag"),
  desaId: integer("desa_id").references(() => desa.id, { onDelete: "set null" }),
  active: integer("active").default(1).notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  activeKatIdx: index("komunitas_grup_active_kat_idx").on(table.active, table.kategori),
}));

export const komunitasMembers = sqliteTable("komunitas_members", {
  id: text("id").primaryKey(),
  grupId: text("grup_id").notNull().references(() => komunitasGrup.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  grupUserUniqueIdx: uniqueIndex("komunitas_members_unique_idx").on(table.grupId, table.userId),
  grupIdIdx: index("komunitas_members_grup_idx").on(table.grupId),
}));

export const ajakBareng = sqliteTable("ajak_bareng", {
  id: text("id").primaryKey(),
  judul: text("judul").notNull(),
  kategori: text("kategori", {
    enum: ["olahraga", "nebeng", "belajar", "nongkrong", "kajian", "lainnya"],
  }).default("lainnya").notNull(),
  deskripsi: text("deskripsi").notNull(),
  tanggal: text("tanggal").notNull(),
  jam: text("jam"),
  lokasi: text("lokasi").notNull(),
  kuota: integer("kuota").default(6).notNull(),
  kontakWa: text("kontak_wa").notNull(),
  authorId: text("author_id").references(() => users.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["open", "closed"] }).default("open").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  statusTglIdx: index("ajak_bareng_status_tgl_idx").on(table.status, table.tanggal),
}));

export const ajakBarengPeserta = sqliteTable("ajak_bareng_peserta", {
  id: text("id").primaryKey(),
  ajakId: text("ajak_id").notNull().references(() => ajakBareng.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
}, (table) => ({
  ajakUserUniqueIdx: uniqueIndex("ajak_bareng_peserta_unique_idx").on(table.ajakId, table.userId),
  ajakIdIdx: index("ajak_bareng_peserta_ajak_idx").on(table.ajakId),
}));

export type KomunitasGrup = typeof komunitasGrup.$inferSelect;
export type AjakBareng = typeof ajakBareng.$inferSelect;

// ── Modal Popups (terpisah Admin vs Member + tracking per user) ──
export const modalPopups = sqliteTable("modal_popups", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  imageUrl: text("image_url"),
  ctaLabel: text("cta_label"),
  ctaUrl: text("cta_url"),
  targetAudience: text("target_audience", { enum: ["admin", "member"] }).notNull(),
  isActive: integer("is_active").default(1).notNull(),
  startAt: text("start_at"),
  endAt: text("end_at"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: text("created_at").default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`),
}, (table) => ({
  audienceActiveIdx: index("modal_popups_audience_active_idx").on(table.targetAudience, table.isActive, table.createdAt),
}));

export const modalPopupViews = sqliteTable("modal_popup_views", {
  id: text("id").primaryKey(),
  popupId: text("popup_id").notNull().references(() => modalPopups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  viewedAt: text("viewed_at").default(sql`(datetime('now'))`).notNull(),
}, (table) => ({
  popupUserUniqueIdx: uniqueIndex("modal_popup_views_unique_idx").on(table.popupId, table.userId),
  popupIdIdx: index("modal_popup_views_popup_idx").on(table.popupId),
  userIdIdx: index("modal_popup_views_user_idx").on(table.userId),
}));

export type ModalPopup = typeof modalPopups.$inferSelect;
export type NewModalPopup = typeof modalPopups.$inferInsert;
export type ModalPopupView = typeof modalPopupViews.$inferSelect;

// ── Error Tracking (Frontend & Backend runtime errors, khusus dashboard Admin Daerah) ──
export const appErrors = sqliteTable("app_errors", {
  id: text("id").primaryKey(),
  fingerprint: text("fingerprint").notNull(),
  source: text("source", { enum: ["frontend", "backend"] }).notNull(),
  level: text("level", { enum: ["error", "warning", "fatal"] }).default("error").notNull(),
  message: text("message").notNull(),
  stack: text("stack"),
  route: text("route"),
  httpMethod: text("http_method"),
  statusCode: integer("status_code"),
  userId: text("user_id"),
  userRole: text("user_role"),
  userName: text("user_name"),
  userAgent: text("user_agent"),
  metaJson: text("meta_json"),
  occurrences: integer("occurrences").default(1).notNull(),
  status: text("status", { enum: ["open", "resolved", "ignored"] }).default("open").notNull(),
  resolvedBy: text("resolved_by"),
  resolvedAt: text("resolved_at"),
  firstSeenAt: text("first_seen_at").default(sql`(datetime('now'))`).notNull(),
  lastSeenAt: text("last_seen_at").default(sql`(datetime('now'))`).notNull(),
}, (table) => ({
  fingerprintStatusIdx: index("app_errors_fingerprint_status_idx").on(table.fingerprint, table.status),
  statusLastSeenIdx: index("app_errors_status_last_seen_idx").on(table.status, table.lastSeenAt),
  sourceLastSeenIdx: index("app_errors_source_last_seen_idx").on(table.source, table.lastSeenAt),
}));

export type AppErrorRecord = typeof appErrors.$inferSelect;
export type NewAppErrorRecord = typeof appErrors.$inferInsert;

// ── Audit Kualitas Foto Profil & Tanda Wajib Upload Ulang (Face Vector Backfill) ──
export const facePhotoReviews = sqliteTable("face_photo_reviews", {
  id: text("id").primaryKey(),
  generusId: text("generus_id").notNull().references(() => generus.id, { onDelete: "cascade" }),
  fotoUrl: text("foto_url"),
  status: text("status", { enum: ["ok", "needs_reupload"] }).default("needs_reupload").notNull(),
  mustReupload: integer("must_reupload").default(1).notNull(),
  reason: text("reason"),
  reasonCodes: text("reason_codes"), // JSON string array e.g. ["too_far","too_dark","accessory_or_occluded"]
  wajahJelas: real("wajah_jelas"),
  jarakIdeal: real("jarak_ideal"),
  pencahayaanTajam: real("pencahayaan_tajam"),
  menghadapDepan: real("menghadap_depan"),
  bukanLayar: real("bukan_layar"),
  checkedBy: text("checked_by"),
  checkedAt: text("checked_at").default(sql`(datetime('now'))`).notNull(),
  resolvedAt: text("resolved_at"),
  updatedAt: text("updated_at").default(sql`(datetime('now'))`).notNull(),
}, (table) => ({
  generusUniqueIdx: uniqueIndex("face_photo_reviews_generus_unique_idx").on(table.generusId),
  statusIdx: index("face_photo_reviews_status_idx").on(table.mustReupload, table.status, table.updatedAt),
}));

export type FacePhotoReview = typeof facePhotoReviews.$inferSelect;
export type NewFacePhotoReview = typeof facePhotoReviews.$inferInsert;
