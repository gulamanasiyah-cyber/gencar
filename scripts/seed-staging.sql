-- Seed data khusus STAGING (gencar-db-staging) — idempotent (INSERT OR IGNORE)
-- Password semua akun staging: Staging123!

INSERT OR IGNORE INTO desa (id, nama) VALUES
  (1, 'Cengkareng Barat'),
  (2, 'Kapuk'),
  (3, 'Rawa Buaya');

INSERT OR IGNORE INTO kelompok (id, nama, desa_id) VALUES
  (1, 'Cengkareng Barat 1', 1),
  (2, 'Cengkareng Barat 2', 1),
  (3, 'Kapuk 1', 2),
  (4, 'Kapuk 2', 2),
  (5, 'Rawa Buaya 1', 3),
  (6, 'Rawa Buaya 2', 3);

-- Generus & USMAN (10 anggota lintas kelas 7-12 + USMAN untuk tes Wizard Kenaikan Kelas, Statistik & Kartu Anggota)
INSERT OR IGNORE INTO generus (
  id, nomor_unik, nama, jenis_kelamin, kategori_usia, kategori, kategori_muda_mudi,
  domisili_anak, is_domisili_ortu_sama, pendidikan, kelas, nama_sekolah, jurusan, semester,
  pekerjaan, jabatan, persetujuan_biodata, status_nikah, alamat, no_telp, nama_ortu, nama_ayah, nama_ibu,
  desa_id, kelompok_id, is_generus
) VALUES
  ('gen-stg-01', 'GNR100001', 'Rizky Pratama', 'L', 'Mandiri', 'USMAN', 'pribumi', 'Jl. Kamal Raya No. 12, Cengkareng Barat', 1, 'Sarjana', NULL, NULL, 'Teknik Informatika', NULL, 'Software Engineer', 'Staff IT', 1, 'Belum Menikah', 'Jl. Kamal Raya No. 12', '081234560001', 'Budi Santoso / Siti Aminah', 'Budi Santoso', 'Siti Aminah', 1, 1, 1),
  ('gen-stg-02', 'GNR100002', 'Nadia Rahmawati', 'P', 'Kuliah', 'USMAN', 'pribumi', 'Jl. Pedongkelan No. 5, Cengkareng Barat', 1, 'Sedang menempuh perguruan tinggi', NULL, NULL, 'Akuntansi', 'Semester 5', 'Mahasiswa', NULL, 1, 'Belum Menikah', 'Jl. Pedongkelan No. 5', '081234560002', 'Hendra Wijaya / Rina', 'Hendra Wijaya', 'Rina', 1, 2, 1),
  ('gen-stg-03', 'GNR100003', 'Ahmad Fauzan', 'L', 'SMP', 'Generus', 'pribumi', 'Jl. Cendrawasih No. 8, Cengkareng Barat', 1, 'SMP', 'Kelas 7', 'SMPN 45 Jakarta', NULL, NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Cendrawasih No. 8', '081234560003', 'Slamet Riyadi / Dewi', 'Slamet Riyadi', 'Dewi', 1, 1, 1),
  ('gen-stg-04', 'GNR100004', 'Siti Aisyah', 'P', 'SMP', 'Generus', 'pribumi', 'Jl. Kapuk Raya No. 21', 1, 'SMP', 'Kelas 8', 'SMPN 125 Jakarta', NULL, NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Kapuk Raya No. 21', '081234560004', 'Agus Salim / Nur', 'Agus Salim', 'Nur', 2, 3, 1),
  ('gen-stg-05', 'GNR100005', 'Dimas Saputra', 'L', 'SMP', 'Generus', 'pribumi', 'Jl. Kapuk Poglar No. 14', 1, 'SMP', 'Kelas 9', 'SMPN 125 Jakarta', NULL, NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Kapuk Poglar No. 14', '081234560005', 'Joko Susilo / Sri', 'Joko Susilo', 'Sri', 2, 4, 1),
  ('gen-stg-06', 'GNR100006', 'Putri Lestari', 'P', 'SMA', 'Generus', 'pribumi', 'Jl. Rawa Buaya Indah No. 3', 1, 'SMA', 'Kelas 10', 'SMAN 33 Jakarta', 'IPA', NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Rawa Buaya Indah No. 3', '081234560006', 'Wahyu / Ani', 'Wahyu', 'Ani', 3, 5, 1),
  ('gen-stg-07', 'GNR100007', 'Bagas Kurniawan', 'L', 'SMA', 'Generus', 'pribumi', 'Jl. Daan Mogot KM 12', 1, 'SMA', 'Kelas 11', 'SMKN 42 Jakarta', 'TKJ', NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Daan Mogot KM 12', '081234560007', 'Dedi / Ratna', 'Dedi', 'Ratna', 3, 6, 1),
  ('gen-stg-08', 'GNR100008', 'Farhan Hakim', 'L', 'SMA', 'Generus', 'pribumi', 'Jl. Utama Sakti No. 9, Cengkareng', 1, 'SMA', 'Kelas 12', 'SMAN 33 Jakarta', 'IPS', NULL, NULL, NULL, 1, 'Belum Menikah', 'Jl. Utama Sakti No. 9', '081234560008', 'Mulyono / Yuni', 'Mulyono', 'Yuni', 1, 1, 1),
  ('gen-stg-09', 'GNR100009', 'Aulia Zahra', 'P', 'SMA', 'Generus', 'perantauan', 'Kost Melati Cengkareng', 0, 'SMA', 'Kelas 12', 'SMAN 96 Jakarta', 'IPA', NULL, NULL, NULL, 1, 'Belum Menikah', 'Kost Melati Cengkareng', '081234560009', 'Heri / Lilis', 'Heri', 'Lilis', 2, 3, 1),
  ('gen-stg-10', 'GNR100010', 'Ilham Maulana', 'L', 'Mandiri', 'USMAN', 'perantauan', 'Jl. Bojong Raya No. 17', 0, 'SMA', NULL, NULL, NULL, NULL, 'Wirausaha', 'Pemilik Usaha Kuliner', 1, 'Belum Menikah', 'Jl. Bojong Raya No. 17', '081234560010', 'Suparno / Wati', 'Suparno', 'Wati', 3, 5, 1);

-- Users (Password: Staging123!)
INSERT OR IGNORE INTO users (id, name, email, password_hash, role, desa_id, kelompok_id, generus_id) VALUES
  ('usr-stg-admin', 'Admin Daerah Staging', 'admin@staging.gencar.id', '$2a$10$Gf0ItBM70awrpQ4w5QGN8e8y93bnkMEK9UQjEozP2zMypkpbFb4TS', 'admin_daerah', NULL, NULL, NULL),
  ('usr-stg-desa', 'Admin Desa Cengkareng Barat', 'admin.desa@staging.gencar.id', '$2a$10$Gf0ItBM70awrpQ4w5QGN8e8y93bnkMEK9UQjEozP2zMypkpbFb4TS', 'admin_desa', 1, NULL, NULL),
  ('usr-stg-member1', 'Rizky Pratama', 'member@staging.gencar.id', '$2a$10$Gf0ItBM70awrpQ4w5QGN8e8y93bnkMEK9UQjEozP2zMypkpbFb4TS', 'generus', 1, 1, 'gen-stg-01'),
  ('usr-stg-member2', 'Nadia Rahmawati', 'nadia@staging.gencar.id', '$2a$10$Gf0ItBM70awrpQ4w5QGN8e8y93bnkMEK9UQjEozP2zMypkpbFb4TS', 'generus', 1, 2, 'gen-stg-02'),
  ('usr-stg-member10', 'Ilham Maulana', 'ilham@staging.gencar.id', '$2a$10$Gf0ItBM70awrpQ4w5QGN8e8y93bnkMEK9UQjEozP2zMypkpbFb4TS', 'generus', 3, 5, 'gen-stg-10');

-- Kegiatan (2 selesai dengan absensi + 2 mendatang dengan GPS untuk tes Undangan WA)
INSERT OR IGNORE INTO kegiatan (
  id, judul, deskripsi, kategori_acara, tanggal, jam, jam_mulai, jam_selesai,
  lokasi, lat, lng, radius_m, gps_required, desa_id, kelompok_id, created_by
) VALUES
  ('keg-stg-01', 'Sambung Rutin Daerah Cengkareng - Desember', 'Kajian rutin muda-mudi se-Daerah Cengkareng.', 'sambung_rutin', '2026-12-01', '19:30', '19:30', '21:30', 'Masjid Al-Ikhlas Cengkareng Barat', -6.1485, 106.7351, 150, 1, NULL, NULL, 'usr-stg-admin'),
  ('keg-stg-02', 'Pemantapan Generus Desa Cengkareng Barat', 'Pemantapan materi & persiapan ujian akhir semester.', 'pemantapan', '2026-12-05', '15:30', '15:30', '17:30', 'Masjid Baitul Makmur', -6.1502, 106.7318, 100, 0, 1, NULL, 'usr-stg-desa'),
  ('keg-stg-03', 'Keakraban & Futsal Muda-Mudi Cengkareng', 'Olahraga bareng dan ramah tamah antar kelompok.', 'keakraban', '2026-12-13', '08:00', '08:00', '11:00', 'GOR Cengkareng, Jakarta Barat', -6.1449, 106.7342, 200, 1, NULL, NULL, 'usr-stg-admin'),
  ('keg-stg-04', 'Sambung Rutin Akhir Tahun 2026', 'Pengajian akhir tahun & refleksi bersama seluruh muda-mudi.', 'sambung_rutin', '2026-12-20', '19:00', '19:00', '21:30', 'Masjid Al-Hidayah Kapuk', -6.1398, 106.7524, 150, 1, NULL, NULL, 'usr-stg-admin');

-- Absensi sample (hadir tepat waktu, telat, izin, alpha)
INSERT OR IGNORE INTO absensi (id, kegiatan_id, generus_id, desa_id, kelompok_id, timestamp, keterangan, catatan) VALUES
  ('abs-stg-01', 'keg-stg-01', 'gen-stg-01', 1, 1, '2026-12-01 12:25:00', 'hadir', NULL),
  ('abs-stg-02', 'keg-stg-01', 'gen-stg-02', 1, 2, '2026-12-01 12:45:00', 'hadir', 'Telat macet'),
  ('abs-stg-03', 'keg-stg-01', 'gen-stg-03', 1, 1, '2026-12-01 12:20:00', 'hadir', NULL),
  ('abs-stg-04', 'keg-stg-01', 'gen-stg-04', 2, 3, '2026-12-01 12:28:00', 'hadir', NULL),
  ('abs-stg-05', 'keg-stg-01', 'gen-stg-05', 2, 4, '2026-12-01 12:00:00', 'izin', 'Ada tugas sekolah'),
  ('abs-stg-06', 'keg-stg-01', 'gen-stg-06', 3, 5, '2026-12-01 12:35:00', 'hadir', NULL),
  ('abs-stg-07', 'keg-stg-01', 'gen-stg-07', 3, 6, '2026-12-01 14:30:00', 'alpha', NULL),
  ('abs-stg-08', 'keg-stg-01', 'gen-stg-08', 1, 1, '2026-12-01 12:22:00', 'hadir', NULL),
  ('abs-stg-09', 'keg-stg-02', 'gen-stg-01', 1, 1, '2026-12-05 08:28:00', 'hadir', NULL),
  ('abs-stg-10', 'keg-stg-02', 'gen-stg-02', 1, 2, '2026-12-05 08:25:00', 'hadir', NULL),
  ('abs-stg-11', 'keg-stg-02', 'gen-stg-03', 1, 1, '2026-12-05 08:42:00', 'hadir', NULL),
  ('abs-stg-12', 'keg-stg-02', 'gen-stg-08', 1, 1, '2026-12-05 08:00:00', 'izin', 'Sakit demam');

-- Pengumuman & Polling Interaktif
INSERT OR IGNORE INTO pengumuman (
  id, tipe, judul, isi, kategori, pinned, desa_id, kelompok_id, poll_options, poll_allow_multiple, author_id
) VALUES
  ('pgm-stg-01', 'pengumuman', 'Selamat Datang di Gencar Staging!', 'Silakan uji coba fitur terbaru: Papan Pengumuman & Polling, Lapak Warga, Kartu Anggota Digital, Statistik Kehadiran, dan Wizard Kenaikan Kelas.', 'penting', 1, NULL, NULL, NULL, 0, 'usr-stg-admin'),
  ('pgm-stg-02', 'polling', 'Polling Waktu Keakraban Akhir Tahun', 'Pilih jadwal yang paling cocok untuk acara keakraban muda-mudi se-Daerah Cengkareng bulan ini:', 'kegiatan', 0, NULL, NULL, '[{"id":"opt-1","label":"Sabtu Malam (19 Des)"},{"id":"opt-2","label":"Minggu Pagi (20 Des)"},{"id":"opt-3","label":"Minggu Sore (20 Des)"}]', 0, 'usr-stg-admin');

-- Lowongan Kerja
INSERT OR IGNORE INTO lowongan (
  id, judul, deskripsi, pemberi, tipe, lokasi, kontak, expires_at, author_id, hidden
) VALUES
  ('lkr-stg-01', 'Admin Marketplace & CS Online', 'Dicari admin toko online yang teliti, bisa balas chat cepat, dan familiar dengan Shopee/Tokopedia. Jam kerja Senin–Sabtu 09.00–17.00.', 'Berkah Jaya Store', 'full_time', 'Cengkareng Barat, Jakarta Barat', '081234560001', '2027-03-01T23:59:59.000Z', 'usr-stg-member1', 0),
  ('lkr-stg-02', 'Freelance Video Editor Reels/TikTok', 'Butuh editor video pendek (CapCut/Premiere) untuk 12 konten per bulan. Bisa kerja remote dari rumah.', 'Studio Kreatif Cengkareng', 'freelance', 'Remote / WFH', 'hr@studiokreatif.example', '2027-03-01T23:59:59.000Z', 'usr-stg-admin', 0);

-- Lapak Usaha & Jasa Warga
INSERT OR IGNORE INTO lapak (
  id, nama_usaha, kategori, deskripsi, harga_mulai, lokasi, kontak, foto, author_id, hidden
) VALUES
  ('lpk-stg-01', 'Dimsum & Frozen Food Rumahan', 'kuliner', 'Tersedia dimsum ayam udang, basreng renyah, dan snack frozen siap goreng. Bisa pesan PO untuk acara pengajian atau kumpul keluarga.', 'Mulai Rp 15.000', 'Cengkareng Barat & Sekitarnya', '081234560010', NULL, 'usr-stg-member10', 0),
  ('lpk-stg-02', 'Jasa Instal Ulang Laptop & Servis Ringan', 'jasa', 'Terima instal Windows/Office, upgrade SSD/RAM, bersihkan kipas laptop lemot. Bisa antar-jemput area Cengkareng.', 'Mulai Rp 50.000', 'Cengkareng Barat 1', '081234560001', NULL, 'usr-stg-member1', 0),
  ('lpk-stg-03', 'Les Privat Matematika & Akuntansi SMP-SMA', 'les_privat', 'Bimbingan belajar privat 1-on-1 untuk persiapan ulangan dan ujian sekolah. Jadwal fleksibel sore atau akhir pekan.', 'Rp 60.000 / sesi', 'Cengkareng & Kapuk', '081234560002', NULL, 'usr-stg-member2', 0),
  ('lpk-stg-04', 'Jasa Desain Poster, Banner & Undangan Digital', 'desain_foto', 'Desain cepat untuk kebutuhan UMKM, poster kegiatan masjid, feed Instagram, hingga undangan digital.', 'Mulai Rp 35.000', 'Online / Se-Jakarta Barat', '@gencar.design', NULL, 'usr-stg-admin', 0);
