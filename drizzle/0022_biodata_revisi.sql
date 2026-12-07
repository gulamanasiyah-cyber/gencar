-- Revisi Biodata 3 Langkah: nama ayah/ibu, jenjang Generus/USMAN, detail pendidikan & pekerjaan, persetujuan
ALTER TABLE `generus` ADD `nama_ayah` text;
ALTER TABLE `generus` ADD `nama_ibu` text;
ALTER TABLE `generus` ADD `kelas` text;
ALTER TABLE `generus` ADD `nama_sekolah` text;
ALTER TABLE `generus` ADD `jurusan` text;
ALTER TABLE `generus` ADD `semester` text;
ALTER TABLE `generus` ADD `jabatan` text;
ALTER TABLE `generus` ADD `persetujuan_biodata` integer DEFAULT 0;
