import { Hono } from "hono";
import { eq, and, like, or, sql, isNull } from "drizzle-orm";
import { absensi, generus, kegiatan, desa, kelompok, kegiatanPeserta } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { isDiundang } from "../utils/undangan";
import { isEventActiveNow, getWibDateStr } from "../utils/kegiatanTime";
import { isGenerusEligibleForKegiatan, matchesQrScope } from "../utils/eligibility";
import { requireAuth } from "../middleware/auth";
import {
  FACE_MATCH_MAX_DISTANCE,
  euclideanDistance,
  parseEmbedding,
  stripDataUrlPrefix,
  verifyFaceQualityWithKenari,
} from "../services/faceVerification";
import { getFeatureFlags } from "../utils/featureFlags";
import { normalizeStoredImageUrl, verifyStoredImageExistsInR2 } from "../utils/imageUrl";

type Env = {
  DB: D1Database;
  JWT_SECRET: string;
  R2_BUCKET?: R2Bucket;
  LLM_API_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  [k: string]: unknown;
};
const r = new Hono<{ Bindings: Env }>();
r.use("/*", requireAuth());

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifySelfieForAbsensi(
  env: Env,
  db: any,
  resolvedGenerus: any,
  body: any
): Promise<
  | { ok: true; selfieFoto: string | null; faceDistance: number | null; faceQualityScore: number | null; faceVerified: number }
  | { ok: false; status: 400 | 403; error: string; code: string; faceDistance?: number; wajahJelas?: number | null; bukanLayar?: number | null }
> {
  const selfieVec = parseEmbedding(body.faceEmbedding);
  if (!selfieVec) {
    return { ok: false, status: 400, error: "Data vektor wajah selfie tidak valid. Ulangi pengambilan selfie.", code: "INVALID_EMBEDDING" };
  }
  const rawSelfie = typeof body.selfieImageBase64 === "string" ? body.selfieImageBase64.trim() : "";
  if (!rawSelfie) {
    return { ok: false, status: 400, error: "Foto selfie diperlukan untuk verifikasi wajah.", code: "SELFIE_REQUIRED" };
  }

  // 1. Gate kualitas wajah via Kenari System One (jev-1-14)
  const quality = await verifyFaceQualityWithKenari(env as Record<string, unknown>, rawSelfie);
  if (!quality.ok) {
    return {
      ok: false,
      status: 400,
      error: quality.reason || "Wajah pada selfie tidak terlihat jelas. Lepas masker/topi dan coba di tempat terang.",
      code: "FACE_QUALITY_FAILED",
      wajahJelas: quality.wajahJelas,
      bukanLayar: quality.bukanLayar,
    };
  }

  // 2. Bandingkan 1:1 dengan embedding profil tersimpan (atau auto-enroll jika akun lama belum punya embedding)
  let faceDistance: number | null = null;
  const storedVec = parseEmbedding(resolvedGenerus.faceEmbedding);
  if (storedVec) {
    faceDistance = Number(euclideanDistance(storedVec, selfieVec).toFixed(4));
    if (faceDistance > FACE_MATCH_MAX_DISTANCE) {
      return {
        ok: false,
        status: 403,
        error: `Wajah selfie tidak cocok dengan foto profil kamu (jarak ${faceDistance.toFixed(2)} > ${FACE_MATCH_MAX_DISTANCE}). Pastikan wajah menghadap kamera di tempat terang.`,
        code: "FACE_MISMATCH",
        faceDistance,
      };
    }
  } else {
    faceDistance = 0;
  }

  // 3. Simpan foto selfie ke R2 jika tersedia
  let selfieFoto: string | null = null;
  if (env.R2_BUCKET) {
    const parsedImg = stripDataUrlPrefix(rawSelfie);
    if (parsedImg) {
      const ext = parsedImg.format === "png" ? "png" : "jpg";
      const key = `selfie-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      try {
        await env.R2_BUCKET.put(`uploads/${key}`, base64ToUint8Array(parsedImg.base64), {
          httpMetadata: { contentType: ext === "png" ? "image/png" : "image/jpeg" },
        });
        selfieFoto = `/api/images/${key}`;
      } catch {
        selfieFoto = null;
      }
    }
  }

  // 4. Hardening & self-healing profil:
  //    - Auto-enroll faceEmbedding jika akun belum punya embedding / corrupt
  //    - Cek apakah foto profil di DB kosong atau objek R2-nya hilang -> pulihkan pakai selfie terverifikasi
  //      (atau kosongkan jika selfie gagal tersimpan agar tidak menyisakan link rusak)
  const generusPatch: Record<string, unknown> = {};
  const nowIso = new Date().toISOString();
  if (!storedVec) {
    generusPatch.faceEmbedding = JSON.stringify(selfieVec);
    generusPatch.faceEnrolledAt = nowIso;
  }

  const rawExistingFoto = typeof resolvedGenerus.foto === "string" ? resolvedGenerus.foto.trim() : "";
  const cleanExistingFoto = normalizeStoredImageUrl(rawExistingFoto);
  const existingFotoValid = cleanExistingFoto
    ? await verifyStoredImageExistsInR2(env.R2_BUCKET, cleanExistingFoto)
    : false;

  if (!cleanExistingFoto || !existingFotoValid) {
    if (selfieFoto) {
      generusPatch.foto = selfieFoto;
      generusPatch.avatarId = null;
    } else if (rawExistingFoto) {
      generusPatch.foto = null;
    }
  } else if (cleanExistingFoto !== rawExistingFoto) {
    generusPatch.foto = cleanExistingFoto;
  }

  if (Object.keys(generusPatch).length > 0) {
    generusPatch.updatedAt = nowIso;
    await db
      .update(generus)
      .set(generusPatch as any)
      .where(eq(generus.id, resolvedGenerus.id));
  }

  return {
    ok: true,
    selfieFoto,
    faceDistance,
    faceQualityScore: quality.wajahJelas,
    faceVerified: 1,
  };
}

// Riwayat absensi milik user sendiri (member beranda) — dukung filter status & limit
r.get("/mine", async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq((await import("../../../shared/schema")).users.id, session.userId) });
  if (!user?.generusId) return c.json([]);
  const statusF = c.req.query("status");
  const limitRaw = parseInt(c.req.query("limit") || "50", 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : 50;
  const conds: any[] = [eq(absensi.generusId, user.generusId)];
  if (statusF && ["hadir", "izin", "alpha"].includes(statusF)) conds.push(eq(absensi.keterangan, statusF as any));
  const rows: any = await db.select({
    id: absensi.id,
    kegiatanId: absensi.kegiatanId,
    keterangan: absensi.keterangan,
    catatan: absensi.catatan,
    izinSumber: absensi.izinSumber,
    timestamp: absensi.timestamp,
    judul: kegiatan.judul,
    tanggal: kegiatan.tanggal,
    tanggalSelesai: kegiatan.tanggalSelesai,
    jamMulai: kegiatan.jamMulai,
    jamSelesai: kegiatan.jamSelesai,
    jam: kegiatan.jamMulai ?? kegiatan.jam ?? null,
  }).from(absensi)
    .innerJoin(kegiatan, eq(absensi.kegiatanId, kegiatan.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(sql`${absensi.timestamp} DESC`).limit(limit);
  return c.json(rows);
});

// Kegiatan mendatang yang eligible utk dropdown ajukan izin (tanpa record absensi)
r.get("/upcoming", async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq((await import("../../../shared/schema")).users.id, session.userId) });
  if (!user?.generusId) return c.json([]);
  const resolvedGenerus: any = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
  if (!resolvedGenerus) return c.json([]);

  // Semua kegiatan aktif (belum dihapus) yang dilihat generus (eligible scope)
  const allKegiatan: any[] = await db.select().from(kegiatan).where(isNull(kegiatan.deletedAt));
  const existingRows: any[] = await db.select({ kegiatanId: absensi.kegiatanId }).from(absensi).where(eq(absensi.generusId, resolvedGenerus.id));
  const doneSet = new Set(existingRows.map((r: any) => r.kegiatanId));
  const { isGenerusEligibleForKegiatan } = await import("../utils/eligibility");
  const pesertaRows: any[] = await db.select().from(kegiatanPeserta).catch(() => []);
  const byKegiatan = new Map<string, any[]>();
  for (const p of pesertaRows) {
    if (!byKegiatan.has(p.kegiatanId)) byKegiatan.set(p.kegiatanId, []);
    byKegiatan.get(p.kegiatanId)!.push(p);
  }
  const scope = {
    id: resolvedGenerus.id,
    desaId: resolvedGenerus.desaId ?? null,
    kelompokId: resolvedGenerus.kelompokId ?? null,
    kategoriUsia: resolvedGenerus.kategoriUsia ?? null,
    kategori: resolvedGenerus.kategori ?? null,
    jenisKelamin: resolvedGenerus.jenisKelamin ?? null,
    statusNikah: resolvedGenerus.statusNikah ?? null,
    kategoriMudaMudi: resolvedGenerus.kategoriMudaMudi ?? null,
    dapukan: resolvedGenerus.dapukan ?? null,
    pendidikan: resolvedGenerus.pendidikan ?? null,
    tanggalLahir: resolvedGenerus.tanggalLahir ?? null,
  };
  const todayStr = getWibDateStr();
  const upcoming = allKegiatan.filter((k: any) => {
    if (doneSet.has(k.id)) return false;
    const tgl = k.tanggalSelesai || k.tanggal;
    if (!tgl || tgl < todayStr) return false; // sudah lewat
    return isGenerusEligibleForKegiatan(scope, k, byKegiatan.get(k.id) ?? [], null, { skipGps: true });
  });
  return c.json(upcoming.map((k: any) => ({
    id: k.id,
    judul: k.judul,
    tanggal: k.tanggal,
    tanggalSelesai: k.tanggalSelesai ?? null,
    jamMulai: k.jamMulai ?? k.jam ?? null,
    jamSelesai: k.jamSelesai ?? null,
    lokasi: k.lokasi ?? null,
    tingkat: k.kelompokId ? "kelompok" : k.desaId ? "desa" : "daerah",
  })));
});

// Ajukan izin utk kegiatan mendatang (langsung tercatat, admin bisa tolak/hapus)
r.post("/izin", async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const { kegiatanId, alasan, buktiFoto } = body;
  if (!kegiatanId) return c.json({ error: "kegiatanId diperlukan" }, 400);
  if (!alasan || String(alasan).trim().length < 5) return c.json({ error: "Alasan minimal 5 karakter" }, 400);
  const cleanBukti = typeof buktiFoto === "string" ? buktiFoto.trim() : "";
  if (!cleanBukti) return c.json({ error: "Foto bukti izin wajib diunggah" }, 400);
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq((await import("../../../shared/schema")).users.id, session.userId) });
  if (!user?.generusId) return c.json({ error: "Akun belum taut generus" }, 400);
  const resolvedGenerus: any = await db.query.generus.findFirst({ where: and(eq(generus.id, user.generusId), isNull(generus.deletedAt)) });
  if (!resolvedGenerus) return c.json({ error: "Generus tidak ditemukan" }, 404);
  const target: any = await db.query.kegiatan.findFirst({ where: and(eq(kegiatan.id, kegiatanId), isNull(kegiatan.deletedAt)) });
  if (!target) return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  // Pastikan generus memang wajib ikut kegiatan ini
  const targetPesertaRows: any[] = await db.select().from(kegiatanPeserta).where(eq(kegiatanPeserta.kegiatanId, kegiatanId)).catch(() => []);
  const scope = {
    id: resolvedGenerus.id,
    desaId: resolvedGenerus.desaId ?? null,
    kelompokId: resolvedGenerus.kelompokId ?? null,
    kategoriUsia: resolvedGenerus.kategoriUsia ?? null,
    kategori: resolvedGenerus.kategori ?? null,
    jenisKelamin: resolvedGenerus.jenisKelamin ?? null,
    statusNikah: resolvedGenerus.statusNikah ?? null,
    kategoriMudaMudi: resolvedGenerus.kategoriMudaMudi ?? null,
    dapukan: resolvedGenerus.dapukan ?? null,
    pendidikan: resolvedGenerus.pendidikan ?? null,
    tanggalLahir: resolvedGenerus.tanggalLahir ?? null,
  };
  if (!isGenerusEligibleForKegiatan(scope, target, targetPesertaRows, null, { skipGps: true })) {
    return c.json({ error: "Kamu tidak termasuk peserta wajib untuk kegiatan ini, sehingga tidak perlu mengajukan izin" }, 403);
  }
  // Kegiatan harus MENDATANG (belum lewat)
  const todayStr = getWibDateStr();
  const targetEndTanggal = target.tanggalSelesai || target.tanggal;
  if (targetEndTanggal < todayStr) return c.json({ error: "Kegiatan sudah lewat, tidak bisa mengajukan izin" }, 400);
  // Belum ada record absensi utk user+kegiatan
  const existing: any = await db.query.absensi.findFirst({
    where: and(eq(absensi.kegiatanId, kegiatanId), eq(absensi.generusId, resolvedGenerus.id)),
  });
  if (existing) return c.json({ error: "Kamu sudah punya catatan hadir/izin untuk kegiatan ini" }, 409);
  await db.insert(absensi).values({
    id: crypto.randomUUID(),
    kegiatanId,
    generusId: resolvedGenerus.id,
    desaId: resolvedGenerus.desaId ?? null,
    kelompokId: resolvedGenerus.kelompokId ?? null,
    keterangan: "izin",
    catatan: `Izin (ajuan): ${String(alasan).trim()}`,
    buktiFoto: cleanBukti,
    izinSumber: "ajuan",
    timestamp: new Date().toISOString(),
  } as any);
  return c.json({ success: true });
});

r.get("/", async (c) => {
  const session = c.get("user" as any) as any;
  const kegiatanId = c.req.query("kegiatanId");
  if (!kegiatanId) return c.json({ error: "kegiatanId diperlukan" }, 400);
  const db = getDb(c.env);
  const targetKegiatan: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, kegiatanId) });
  if (!targetKegiatan) return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && targetKegiatan.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
  if (session.role === "admin_kelompok") {
    if (targetKegiatan.kelompokId !== null && targetKegiatan.kelompokId != session.kelompokId) return c.json({ error: "Tidak diizinkan" }, 403);
    if (targetKegiatan.desaId !== null && targetKegiatan.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
  }
  const data = await db.select({ id: absensi.id, kegiatanId: absensi.kegiatanId, generusId: absensi.generusId, timestamp: absensi.timestamp, keterangan: absensi.keterangan, catatan: absensi.catatan, buktiFoto: absensi.buktiFoto, generusNama: generus.nama, generusNomorUnik: generus.nomorUnik, generusKategori: generus.kategori, generusJenisKelamin: generus.jenisKelamin, desaId: generus.desaId, desaNama: desa.nama, kelompokId: generus.kelompokId, kelompokNama: kelompok.nama }).from(absensi).leftJoin(generus, eq(absensi.generusId, generus.id)).leftJoin(desa, eq(generus.desaId, desa.id)).leftJoin(kelompok, eq(generus.kelompokId, kelompok.id)).where(eq(absensi.kegiatanId, kegiatanId));
  return c.json(data, 200, { "Cache-Control": "no-store" } as any);
});

// search generus for QR / manual attendance
r.get("/search", async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Tidak diizinkan" }, 403);
  }
  const q = (c.req.query("q") || "").trim();
  if (!q) return c.json([]);
  const conditions: any[] = [
    isNull(generus.deletedAt),
    or(like(generus.nama, `%${q}%`), like(generus.nomorUnik, `%${q}%`)),
  ];
  if (session.role === "admin_desa" && session.desaId) conditions.push(eq(generus.desaId, session.desaId));
  else if (session.role === "admin_kelompok" && session.kelompokId) conditions.push(eq(generus.kelompokId, session.kelompokId));
  const db = getDb(c.env);
  const data = await db
    .select({
      id: generus.id,
      nama: generus.nama,
      nomorUnik: generus.nomorUnik,
      jenisKelamin: generus.jenisKelamin,
      kategori: generus.kategori,
      desaId: generus.desaId,
      desaNama: desa.nama,
      kelompokId: generus.kelompokId,
      kelompokNama: kelompok.nama,
    })
    .from(generus)
    .leftJoin(desa, eq(generus.desaId, desa.id))
    .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
    .where(and(...conditions))
    .limit(20);
  return c.json(data);
});

r.post("/", async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Hanya admin yang dapat mencatat absensi" }, 403);
  }
  const body: any = await c.req.json().catch(() => ({}));
  const { kegiatanId, generusId: rawGenerusIdInput, keterangan, catatan, allowUpdate, lat, lng, accuracy, qrWilayahLevel } = body;
  const rawGenerusId = String(rawGenerusIdInput || "").trim();
  if (!kegiatanId || !rawGenerusId) return c.json({ error: "kegiatanId dan generusId diperlukan" }, 400);
  if (rawGenerusId.startsWith("gencar-absen|")) {
    return c.json({ error: "Ini adalah QR Wilayah, bukan QR Kartu Anggota. Scan QR pada Kartu Anggota Muda Mudi." }, 400);
  }
  const cleanKeterangan: "hadir" | "izin" | "alpha" =
    keterangan === "izin" || keterangan === "alpha" ? keterangan : "hadir";
  const cleanCatatan = typeof catatan === "string" && catatan.trim() ? catatan.trim() : null;

  const db = getDb(c.env);
  const kegiatanExists: any = await db.query.kegiatan.findFirst({ where: and(eq(kegiatan.id, kegiatanId), isNull(kegiatan.deletedAt)) });
  if (!kegiatanExists) return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && kegiatanExists.desaId && kegiatanExists.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
  if (session.role === "admin_kelompok") {
    if (kegiatanExists.desaId && kegiatanExists.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
    if (kegiatanExists.kelompokId && kegiatanExists.kelompokId != session.kelompokId) return c.json({ error: "Tidak diizinkan" }, 403);
  }
  let resolvedGenerus: any = await db.query.generus.findFirst({ where: and(eq(generus.id, rawGenerusId), isNull(generus.deletedAt)) });
  if (!resolvedGenerus) resolvedGenerus = await db.query.generus.findFirst({ where: and(eq(generus.nomorUnik, rawGenerusId), isNull(generus.deletedAt)) });
  if (!resolvedGenerus) return c.json({ error: "Anggota tidak ditemukan. Pastikan QR atau nomor unik valid." }, 404);
  if (kegiatanExists.kelompokId && resolvedGenerus.kelompokId != kegiatanExists.kelompokId) {
    // Di luar scope pemilik — beri kesempatan lewat undangan approved (acara gabungan)
    const diundang = await isDiundang(db, kegiatanId, resolvedGenerus);
    if (!diundang) return c.json({ error: `${resolvedGenerus.nama} bukan bagian dari kelompok kegiatan ini` }, 403);
  } else if (kegiatanExists.desaId && !kegiatanExists.kelompokId && resolvedGenerus.desaId != kegiatanExists.desaId) {
    const diundang = await isDiundang(db, kegiatanId, resolvedGenerus);
    if (!diundang) return c.json({ error: `${resolvedGenerus.nama} bukan bagian dari desa kegiatan ini` }, 403);
  }

  const [desaRow, kelompokRow] = await Promise.all([
    resolvedGenerus.desaId ? db.query.desa.findFirst({ where: eq(desa.id, resolvedGenerus.desaId) }) : null,
    resolvedGenerus.kelompokId ? db.query.kelompok.findFirst({ where: eq(kelompok.id, resolvedGenerus.kelompokId) }) : null,
  ]);
  const desaNama = (desaRow as any)?.nama ?? null;
  const kelompokNama = (kelompokRow as any)?.nama ?? null;

  const resolvedGenerusId = resolvedGenerus.id;
  const existing: any = await db.query.absensi.findFirst({ where: and(eq(absensi.kegiatanId, kegiatanId), eq(absensi.generusId, resolvedGenerusId)) });
  const nowIso = new Date().toISOString();
  if (existing) {
    if (allowUpdate) {
      await db
        .update(absensi)
        .set({
          keterangan: cleanKeterangan,
          catatan: cleanCatatan ?? existing.catatan ?? null,
          timestamp: nowIso,
        } as any)
        .where(eq(absensi.id, existing.id));
      return c.json({
        success: true,
        updated: true,
        id: existing.id,
        generusId: resolvedGenerusId,
        generusNama: resolvedGenerus.nama,
        generusNomorUnik: resolvedGenerus.nomorUnik ?? null,
        desaNama,
        kelompokNama,
        keterangan: cleanKeterangan,
        catatan: cleanCatatan ?? existing.catatan ?? null,
        timestamp: nowIso,
      });
    }
    return c.json(
      {
        error: `${resolvedGenerus.nama} sudah tercatat (${existing.keterangan})`,
        existing,
        existingKeterangan: existing.keterangan,
        generusId: resolvedGenerusId,
        generusNama: resolvedGenerus.nama,
        generusNomorUnik: resolvedGenerus.nomorUnik ?? null,
        desaNama,
        kelompokNama,
      },
      409
    );
  }

  const id = crypto.randomUUID();
  await db.insert(absensi).values({
    id,
    kegiatanId,
    generusId: resolvedGenerusId,
    desaId: resolvedGenerus.desaId ?? null,
    kelompokId: resolvedGenerus.kelompokId ?? null,
    keterangan: cleanKeterangan,
    catatan: cleanCatatan,
    timestamp: nowIso,
    lat: lat ? Number(lat) : null,
    lng: lng ? Number(lng) : null,
    accuracy: accuracy ? Number(accuracy) : null,
    qrWilayahLevel: qrWilayahLevel || null,
  } as any);
  return c.json({
    success: true,
    updated: false,
    id,
    generusId: resolvedGenerusId,
    generusNama: resolvedGenerus.nama,
    generusNomorUnik: resolvedGenerus.nomorUnik ?? null,
    desaNama,
    kelompokNama,
    keterangan: cleanKeterangan,
    catatan: cleanCatatan,
    timestamp: nowIso,
  });
});

// ── Auto-detect scan: evaluasi kegiatan eligible saat scan QR wilayah ──
function parseQrToken(raw: string): { level: "kelompok" | "desa" | "daerah"; nama: string } | null {
  const t = String(raw || "").trim();
  if (!t.startsWith("gencar-absen|")) return null;
  const [, level = "", nama = ""] = t.split("|");
  if (level !== "kelompok" && level !== "desa" && level !== "daerah") return null;
  return { level, nama: (nama || "").trim() };
}

async function resolveQrWilayah(db: any, qr: { level: "kelompok" | "desa" | "daerah"; nama: string }) {
  if (qr.level === "kelompok") {
    const k: any = await db.query.kelompok.findFirst({
      where: like(kelompok.nama, qr.nama),
    });
    if (!k) return null;
    const d: any = k.desaId ? await db.query.desa.findFirst({ where: eq(desa.id, k.desaId) }) : null;
    return { level: qr.level as const, kelompokId: k.id as number, desaId: (k.desaId ?? null) as number | null, nama: k.nama };
  }
  if (qr.level === "desa") {
    const d: any = await db.query.desa.findFirst({ where: like(desa.nama, qr.nama) });
    if (!d) return null;
    return { level: qr.level as const, kelompokId: null, desaId: d.id as number, nama: d.nama };
  }
  return { level: "daerah" as const, kelompokId: null, desaId: null, nama: "Cengkareng" };
}

async function buildEligibleSets(
  db: any,
  resolvedGenerus: any,
  qr: { level: "kelompok" | "desa" | "daerah"; kelompokId: number | null; desaId: number | null },
  userLocation: { lat: number; lng: number } | null,
  now: Date
) {
  const allKegiatan: any[] = await db.select().from(kegiatan).where(isNull(kegiatan.deletedAt));
  const active = allKegiatan.filter((k: any) => isEventActiveNow(k, now));
  const kegIds = active.map((k: any) => k.id);
  let pesertaRows: any[] = [];
  if (kegIds.length > 0) {
    pesertaRows = await db.select().from(kegiatanPeserta).where(
      sql`${kegiatanPeserta.kegiatanId} IN (${sql.join(kegIds.map((id: string) => sql`${id}`), sql`, `)})`
    ).catch(() => []);
  }
  const byKegiatan = new Map<string, any[]>();
  for (const p of pesertaRows) {
    if (!byKegiatan.has(p.kegiatanId)) byKegiatan.set(p.kegiatanId, []);
    byKegiatan.get(p.kegiatanId)!.push(p);
  }
  const scope = {
    id: resolvedGenerus.id,
    desaId: resolvedGenerus.desaId ?? null,
    kelompokId: resolvedGenerus.kelompokId ?? null,
    kategoriUsia: resolvedGenerus.kategoriUsia ?? null,
    kategori: resolvedGenerus.kategori ?? null,
    jenisKelamin: resolvedGenerus.jenisKelamin ?? null,
    statusNikah: resolvedGenerus.statusNikah ?? null,
    kategoriMudaMudi: resolvedGenerus.kategoriMudaMudi ?? null,
    dapukan: resolvedGenerus.dapukan ?? null,
    pendidikan: resolvedGenerus.pendidikan ?? null,
    tanggalLahir: resolvedGenerus.tanggalLahir ?? null,
  };
  const A = active.filter((k: any) =>
    isGenerusEligibleForKegiatan(scope, k, byKegiatan.get(k.id) ?? [], userLocation)
  );
  const B = A.filter((k: any) => matchesQrScope(k, qr.level, qr.desaId, qr.kelompokId));

  // Kandidat yang cocok QR + kriteria tapi terhalang GPS (untuk pesan error spesifik)
  const { haversineM } = await import("../../../shared/validation");
  const gpsBlocked: { kegiatan: any; reason: "no_gps" | "out_of_range"; dist: number | null; radiusM: number }[] = [];
  for (const k: any of active) {
    if (!matchesQrScope(k, qr.level, qr.desaId, qr.kelompokId)) continue;
    if (B.includes(k)) continue;
    const okNoGps = isGenerusEligibleForKegiatan(scope, k, byKegiatan.get(k.id) ?? [], null, { skipGps: true });
    if (!okNoGps) continue;
    if (!(k.gpsRequired === 1 && k.lat != null && k.lng != null)) continue;
    const radiusM = k.radiusM || 100;
    if (!userLocation) {
      gpsBlocked.push({ kegiatan: k, reason: "no_gps", dist: null, radiusM });
    } else {
      const dist = Math.round(haversineM(userLocation.lat, userLocation.lng, k.lat, k.lng));
      if (dist > radiusM) gpsBlocked.push({ kegiatan: k, reason: "out_of_range", dist, radiusM });
    }
  }
  return { A, B, gpsBlocked };
}

function toKegiatanCard(k: any) {
  return {
    id: k.id,
    judul: k.judul,
    tanggal: k.tanggal,
    tanggalSelesai: k.tanggalSelesai ?? null,
    jam: k.jam ?? null,
    jamMulai: k.jamMulai ?? k.jam ?? null,
    jamSelesai: k.jamSelesai ?? null,
    lokasi: k.lokasi ?? null,
    lat: k.lat ?? null,
    lng: k.lng ?? null,
    radiusM: k.radiusM ?? 100,
    desaId: k.desaId ?? null,
    kelompokId: k.kelompokId ?? null,
  };
}

r.post("/scan", async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const { qrToken, lat, lng, accuracy } = body;
  if (!qrToken) return c.json({ error: "qrToken diperlukan" }, 400);
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq((await import("../../../shared/schema")).users.id, session.userId) });
  if (!user?.generusId) return c.json({ error: "Akun belum taut generus" }, 400);
  const resolvedGenerus: any = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
  if (!resolvedGenerus) return c.json({ error: "Generus tidak ditemukan" }, 404);

  const parsed = parseQrToken(qrToken);
  if (!parsed) return c.json({ error: "QR tidak dikenali" }, 400);
  const qr = await resolveQrWilayah(db, parsed);
  if (!qr) return c.json({ error: "QR wilayah tidak terdaftar" }, 404);

  // QR harus milik wilayah asal generus sendiri
  if (qr.level === "kelompok" && qr.kelompokId !== resolvedGenerus.kelompokId) {
    return c.json({ error: "QR ini bukan milik kelompok kamu" }, 403);
  }
  if (qr.level === "desa" && qr.desaId !== resolvedGenerus.desaId) {
    return c.json({ error: "QR ini bukan milik desa kamu" }, 403);
  }

  const userLocation = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng) } : null;
  const now = new Date();
  const { A, B, gpsBlocked } = await buildEligibleSets(db, resolvedGenerus, qr, userLocation, now);

  // Filter yang sudah diabsen hari ini untuk kegiatan tersebut
  const existing: any[] = await db.select().from(absensi).where(eq(absensi.generusId, resolvedGenerus.id));
  const doneSet = new Set(existing.map((a: any) => a.kegiatanId));
  const freshB = B.filter((k: any) => !doneSet.has(k.id));

  if (freshB.length === 0) {
    const freshGps = gpsBlocked.filter((g) => !doneSet.has(g.kegiatan.id));
    if (freshGps.length > 0) {
      const g = freshGps[0];
      return c.json({
        status: "gps_required",
        message: g.reason === "no_gps"
          ? `Kegiatan "${g.kegiatan.judul}" membutuhkan GPS. Aktifkan lokasi di HP lalu scan ulang.`
          : `Kamu di luar radius ${g.radiusM}m dari "${g.kegiatan.judul}" (jarak ~${g.dist}m). Mendekat ke lokasi dulu lalu scan ulang.`,
        kegiatan: toKegiatanCard(g.kegiatan),
        reason: g.reason,
        dist: g.dist,
        radiusM: g.radiusM,
      });
    }
    return c.json({ status: "no_event", message: "Tidak ada kegiatan aktif untuk wilayah ini saat ini." });
  }
  const flags = await getFeatureFlags(c.env as any);
  const requireSelfie = Boolean(flags.selfiePresensi);

  if (freshB.length === 1) {
    let verif: {
      selfieFoto: string | null;
      faceDistance: number | null;
      faceQualityScore: number | null;
      faceVerified: number;
    } = { selfieFoto: null, faceDistance: null, faceQualityScore: null, faceVerified: 0 };

    if (requireSelfie) {
      // Minta verifikasi selfie + embedding 1:1 jika belum dikirim
      if (!body.faceEmbedding && !body.selfieImageBase64) {
        return c.json({
          status: "selfie_required",
          qrWilayahLevel: qr.level,
          eligibleKegiatan: freshB.map(toKegiatanCard),
          allConcurrentKegiatan: A.filter((k: any) => !doneSet.has(k.id)).map(toKegiatanCard),
          hasEnrolledFace: Boolean(resolvedGenerus.faceEmbedding),
        });
      }
      const checked = await verifySelfieForAbsensi(c.env, db, resolvedGenerus, body);
      if (!checked.ok) {
        return c.json(
          {
            error: checked.error,
            code: checked.code,
            faceDistance: checked.faceDistance,
            wajahJelas: checked.wajahJelas,
            bukanLayar: checked.bukanLayar,
          },
          checked.status
        );
      }
      verif = {
        selfieFoto: checked.selfieFoto,
        faceDistance: checked.faceDistance,
        faceQualityScore: checked.faceQualityScore,
        faceVerified: checked.faceVerified,
      };
    }

    const target = freshB[0];
    const id = crypto.randomUUID();
    await db.insert(absensi).values({
      id,
      kegiatanId: target.id,
      generusId: resolvedGenerus.id,
      desaId: resolvedGenerus.desaId ?? null,
      kelompokId: resolvedGenerus.kelompokId ?? null,
      keterangan: "hadir",
      timestamp: now.toISOString(),
      lat: lat != null ? Number(lat) : null,
      lng: lng != null ? Number(lng) : null,
      accuracy: accuracy != null ? Number(accuracy) : null,
      qrWilayahLevel: qr.level,
      selfieFoto: verif.selfieFoto,
      faceDistance: verif.faceDistance,
      faceQualityScore: verif.faceQualityScore,
      faceVerified: verif.faceVerified,
    } as any);
    const others = A.filter((k: any) => k.id !== target.id && !doneSet.has(k.id));
    for (const o of others) {
      await db.insert(absensi).values({
        id: crypto.randomUUID(),
        kegiatanId: o.id,
        generusId: resolvedGenerus.id,
        desaId: resolvedGenerus.desaId ?? null,
        kelompokId: resolvedGenerus.kelompokId ?? null,
        keterangan: "izin",
        catatan: `Menghadiri kegiatan ${target.judul}`,
        izinSumber: "bentrok",
        timestamp: now.toISOString(),
        qrWilayahLevel: qr.level,
      } as any);
    }
    return c.json({
      status: "success",
      attendedKegiatan: toKegiatanCard(target),
      autoIzinKegiatan: others.map(toKegiatanCard),
      faceDistance: verif.faceDistance,
      faceQualityScore: verif.faceQualityScore,
    });
  }
  return c.json({
    status: "multiple",
    qrWilayahLevel: qr.level,
    eligibleKegiatan: freshB.map(toKegiatanCard),
    allConcurrentKegiatan: A.filter((k: any) => !doneSet.has(k.id)).map(toKegiatanCard),
    hasEnrolledFace: Boolean(resolvedGenerus.faceEmbedding),
    requireSelfie,
  });
});

r.post("/resolve", async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const { selectedKegiatanId, allEligibleKegiatanIds, lat, lng, accuracy, qrWilayahLevel } = body;
  if (!selectedKegiatanId || !Array.isArray(allEligibleKegiatanIds)) {
    return c.json({ error: "selectedKegiatanId dan allEligibleKegiatanIds diperlukan" }, 400);
  }
  const db = getDb(c.env);
  const { users } = await import("../../../shared/schema");
  const user: any = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
  if (!user?.generusId) return c.json({ error: "Akun belum taut generus" }, 400);
  const resolvedGenerus: any = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
  if (!resolvedGenerus) return c.json({ error: "Generus tidak ditemukan" }, 404);
  const target: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, selectedKegiatanId) });
  if (!target) return c.json({ error: "Kegiatan tidak ditemukan" }, 404);

  const flags = await getFeatureFlags(c.env as any);
  let verif: {
    selfieFoto: string | null;
    faceDistance: number | null;
    faceQualityScore: number | null;
    faceVerified: number;
  } = { selfieFoto: null, faceDistance: null, faceQualityScore: null, faceVerified: 0 };

  if (flags.selfiePresensi) {
    const checked = await verifySelfieForAbsensi(c.env, db, resolvedGenerus, body);
    if (!checked.ok) {
      return c.json(
        {
          error: checked.error,
          code: checked.code,
          faceDistance: checked.faceDistance,
          wajahJelas: checked.wajahJelas,
          bukanLayar: checked.bukanLayar,
        },
        checked.status
      );
    }
    verif = {
      selfieFoto: checked.selfieFoto,
      faceDistance: checked.faceDistance,
      faceQualityScore: checked.faceQualityScore,
      faceVerified: checked.faceVerified,
    };
  }

  const now = new Date();
  const existing: any = await db.query.absensi.findFirst({
    where: and(eq(absensi.kegiatanId, selectedKegiatanId), eq(absensi.generusId, resolvedGenerus.id)),
  });
  if (!existing) {
    await db.insert(absensi).values({
      id: crypto.randomUUID(),
      kegiatanId: selectedKegiatanId,
      generusId: resolvedGenerus.id,
      desaId: resolvedGenerus.desaId ?? null,
      kelompokId: resolvedGenerus.kelompokId ?? null,
      keterangan: "hadir",
      timestamp: now.toISOString(),
      lat: lat != null ? Number(lat) : null,
      lng: lng != null ? Number(lng) : null,
      accuracy: accuracy != null ? Number(accuracy) : null,
      qrWilayahLevel: qrWilayahLevel || null,
      selfieFoto: verif.selfieFoto,
      faceDistance: verif.faceDistance,
      faceQualityScore: verif.faceQualityScore,
      faceVerified: verif.faceVerified,
    } as any);
  }
  const others = (allEligibleKegiatanIds as string[]).filter((id) => id !== selectedKegiatanId);
  for (const oid of others) {
    const done: any = await db.query.absensi.findFirst({
      where: and(eq(absensi.kegiatanId, oid), eq(absensi.generusId, resolvedGenerus.id)),
    });
    if (done) continue;
    await db.insert(absensi).values({
      id: crypto.randomUUID(),
      kegiatanId: oid,
      generusId: resolvedGenerus.id,
      desaId: resolvedGenerus.desaId ?? null,
      kelompokId: resolvedGenerus.kelompokId ?? null,
      keterangan: "izin",
      catatan: `Menghadiri kegiatan ${target.judul}`,
      izinSumber: "bentrok",
      timestamp: now.toISOString(),
      qrWilayahLevel: qrWilayahLevel || null,
    } as any);
  }
  return c.json({ success: true, message: "Absensi dan izin otomatis berhasil dicatat." });
});

r.delete("/", async (c) => {  const session = c.get("user" as any) as any;
  const id = c.req.query("id");
  if (!id) return c.json({ error: "id absensi diperlukan" }, 400);
  const db = getDb(c.env);
  const existing: any = await db.query.absensi.findFirst({ where: eq(absensi.id, id) });
  if (!existing) return c.json({ error: "Absensi tidak ditemukan" }, 404);
  if (session.role === "admin_desa" || session.role === "admin_kelompok") {
    const relatedKegiatan: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, existing.kegiatanId) });
    if (session.role === "admin_desa" && relatedKegiatan?.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
    if (session.role === "admin_kelompok") {
      if (relatedKegiatan?.kelompokId !== null && relatedKegiatan?.kelompokId != session.kelompokId) return c.json({ error: "Tidak diizinkan" }, 403);
      if (relatedKegiatan?.desaId !== null && relatedKegiatan?.desaId != session.desaId) return c.json({ error: "Tidak diizinkan" }, 403);
    }
  }
  await db.delete(absensi).where(eq(absensi.id, id));
  return c.json({ success: true });
});

export default r;
