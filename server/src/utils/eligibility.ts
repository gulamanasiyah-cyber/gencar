import { haversineM, mapJenisKelaminToDb, normalizeJenjang } from "../../../shared/validation";
import { parseJsonStringArray, matchesDapukanTarget } from "../../../shared/dapukan";

export function calculateAge(birthDateStr?: string | null, referenceDate: Date = new Date()): number | null {
  if (!birthDateStr) return null;
  const b = new Date(birthDateStr);
  if (Number.isNaN(b.getTime())) return null;
  let age = referenceDate.getFullYear() - b.getFullYear();
  const m = referenceDate.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && referenceDate.getDate() < b.getDate())) {
    age--;
  }
  return age;
}

export type KegiatanEligibilityInput = {
  id: string;
  desaId?: number | null;
  kelompokId?: number | null;
  gpsRequired?: number | null;
  lat?: number | null;
  lng?: number | null;
  radiusM?: number | null;
  targetJenjang?: string | null;
  targetJenisKelamin?: string | null;
  targetStatusNikah?: string | null;
  targetKategoriMudaMudi?: string | null;
  targetDapukan?: string | null;
  targetPendidikan?: string | null;
  targetUsiaMin?: number | null;
  targetUsiaMax?: number | null;
};

export type GenerusEligibilityInput = {
  id: string;
  desaId: number | null;
  kelompokId: number | null;
  kategoriUsia?: string | null;
  kategori?: string | null;
  jenisKelamin?: string | null;
  statusNikah?: string | null;
  kategoriMudaMudi?: string | null;
  dapukan?: string | null;
  pendidikan?: string | null;
  tanggalLahir?: string | null;
};

export type GenerusScope = GenerusEligibilityInput;

const USMAN_KATEGORI_USIA = new Set(["kuliah", "bekerja", "mandiri"]);

function normalizeGenderToken(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  const mapped = mapJenisKelaminToDb(trimmed);
  if (mapped) return mapped;
  const lower = trimmed.toLowerCase();
  if (lower === "l" || lower === "laki-laki" || lower === "laki" || lower === "pria") return "L";
  if (lower === "p" || lower === "perempuan" || lower === "wanita") return "P";
  return trimmed.toUpperCase();
}

function matchesTargetJenjang(targets: string[], generus: GenerusEligibilityInput): boolean {
  const targetSet = new Set(targets.map((t) => t.toLowerCase()));
  const genKatUsia = (generus.kategoriUsia ?? "").trim().toLowerCase();
  const genKat = (generus.kategori ?? "").trim().toLowerCase();

  if (genKatUsia && targetSet.has(genKatUsia)) return true;
  if (genKat && targetSet.has(genKat)) return true;

  const wantsUsman = targetSet.has("usman") || targetSet.has("usia mandiri");
  if (wantsUsman) {
    if (generus.kategori && normalizeJenjang(generus.kategori) === "USMAN") return true;
    if (genKatUsia && USMAN_KATEGORI_USIA.has(genKatUsia)) return true;
  }

  const wantsGenerus = targetSet.has("generus");
  if (wantsGenerus) {
    if (generus.kategori && normalizeJenjang(generus.kategori) === "Generus") return true;
    if (!generus.kategori && genKatUsia && !USMAN_KATEGORI_USIA.has(genKatUsia)) return true;
  }

  return false;
}

export function isGenerusEligibleForKegiatan(
  generus: GenerusEligibilityInput,
  kegiatan: KegiatanEligibilityInput & Record<string, any>,
  pesertaEntries: any[],
  userLocation?: { lat: number; lng: number } | null,
  opts?: { skipGps?: boolean }
): boolean {
  if (!opts?.skipGps && kegiatan.gpsRequired === 1 && kegiatan.lat != null && kegiatan.lng != null) {
    if (!userLocation) return false;
    const dist = haversineM(userLocation.lat, userLocation.lng, kegiatan.lat, kegiatan.lng);
    if (dist > (kegiatan.radiusM || 100)) return false;
  }

  const entriesForKegiatan = pesertaEntries.filter((p) => p.kegiatanId === kegiatan.id);
  const hasExplicitPeserta = entriesForKegiatan.length > 0;
  const directApproved = entriesForKegiatan.some(
    (p) =>
      p.status === "approved" &&
      ((p.generusId && p.generusId === generus.id) ||
        (p.kelompokId != null && p.kelompokId === generus.kelompokId) ||
        (p.desaId != null && p.desaId === generus.desaId))
  );

  if (hasExplicitPeserta) {
    // Jika kegiatan menentukan peserta wajib secara eksplisit, HANYA peserta yang approved di daftar tersebut yang wajib
    return directApproved;
  }

  let isInScope = false;
  const isDaerahKegiatan =
    (kegiatan.desaId == null || kegiatan.desaId === 0) &&
    (kegiatan.kelompokId == null || kegiatan.kelompokId === 0);
  const isDesaKegiatan =
    kegiatan.desaId != null &&
    kegiatan.desaId !== 0 &&
    (kegiatan.kelompokId == null || kegiatan.kelompokId === 0);
  const isKelompokKegiatan = kegiatan.kelompokId != null && kegiatan.kelompokId !== 0;

  if (isDaerahKegiatan) {
    isInScope = true;
  } else if (isDesaKegiatan && kegiatan.desaId === generus.desaId) {
    isInScope = true;
  } else if (isKelompokKegiatan && kegiatan.kelompokId === generus.kelompokId) {
    isInScope = true;
  }

  if (!isInScope) return false;

  // Multi-select target category filters
  const targetJenjang = parseJsonStringArray(kegiatan.targetJenjang);
  if (targetJenjang.length > 0 && !matchesTargetJenjang(targetJenjang, generus)) {
    return false;
  }

  const targetJenisKelamin = parseJsonStringArray(kegiatan.targetJenisKelamin)
    .map((v) => normalizeGenderToken(v))
    .filter((v): v is string => Boolean(v));
  if (targetJenisKelamin.length > 0) {
    const genGender = normalizeGenderToken(generus.jenisKelamin);
    if (!genGender || !targetJenisKelamin.includes(genGender)) return false;
  }

  const targetStatusNikah = parseJsonStringArray(kegiatan.targetStatusNikah).map((v) => v.toLowerCase());
  if (targetStatusNikah.length > 0) {
    const genStatus = (generus.statusNikah ?? "").trim().toLowerCase();
    if (!genStatus || !targetStatusNikah.includes(genStatus)) return false;
  }

  const targetKategoriMudaMudi = parseJsonStringArray(kegiatan.targetKategoriMudaMudi).map((v) => v.toLowerCase());
  if (targetKategoriMudaMudi.length > 0) {
    const genMM = (generus.kategoriMudaMudi ?? "").trim().toLowerCase();
    if (!genMM || !targetKategoriMudaMudi.includes(genMM)) return false;
  }

  const targetDapukan = parseJsonStringArray(kegiatan.targetDapukan);
  if (targetDapukan.length > 0) {
    const genDapukan = parseJsonStringArray(generus.dapukan);
    if (!matchesDapukanTarget(genDapukan, targetDapukan)) return false;
  }

  const targetPendidikan = parseJsonStringArray(kegiatan.targetPendidikan).map((v) => v.toLowerCase());
  if (targetPendidikan.length > 0) {
    const genPend = (generus.pendidikan ?? "").trim().toLowerCase();
    const genKatUsia = (generus.kategoriUsia ?? "").trim().toLowerCase();
    const matched =
      (genPend && targetPendidikan.includes(genPend)) ||
      (genKatUsia && targetPendidikan.includes(genKatUsia));
    if (!matched) return false;
  }

  const age = calculateAge(generus.tanggalLahir);
  if (kegiatan.targetUsiaMin != null && (age == null || age < kegiatan.targetUsiaMin)) return false;
  if (kegiatan.targetUsiaMax != null && (age == null || age > kegiatan.targetUsiaMax)) return false;

  return true;
}

export function matchesQrScope(
  kegiatan: any,
  qrLevel: "kelompok" | "desa" | "daerah",
  qrDesaId: number | null,
  qrKelompokId: number | null
): boolean {
  const isDaerahKegiatan =
    (kegiatan.desaId == null || kegiatan.desaId === 0) &&
    (kegiatan.kelompokId == null || kegiatan.kelompokId === 0);
  // Kegiatan tingkat daerah berlaku di semua QR (Daerah, Desa, maupun Kelompok di daerah tersebut)
  if (isDaerahKegiatan) {
    return true;
  }

  const isDesaKegiatan =
    kegiatan.desaId != null &&
    kegiatan.desaId !== 0 &&
    (kegiatan.kelompokId == null || kegiatan.kelompokId === 0);
  if (isDesaKegiatan) {
    if (qrLevel === "daerah") return true;
    if (qrLevel === "desa") return kegiatan.desaId === qrDesaId;
    if (qrLevel === "kelompok") return qrDesaId != null && kegiatan.desaId === qrDesaId;
    return true;
  }

  if (kegiatan.kelompokId != null && kegiatan.kelompokId !== 0) {
    if (qrLevel === "kelompok") return kegiatan.kelompokId === qrKelompokId;
    if (qrLevel === "desa") return qrDesaId != null && kegiatan.desaId === qrDesaId;
    if (qrLevel === "daerah") return true;
    return true;
  }

  return true;
}
