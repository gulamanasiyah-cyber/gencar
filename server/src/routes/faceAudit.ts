import { Hono } from "hono";
import { eq, and, isNull, desc } from "drizzle-orm";
import { generus, desa, kelompok, facePhotoReviews } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth } from "../middleware/auth";
import { parseEmbedding, verifyFaceQualityWithKenari } from "../services/faceVerification";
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

function isAdminRole(role: string): boolean {
  return ["admin_daerah", "admin_desa", "admin_kelompok"].includes(String(role || "").toLowerCase());
}

function parseCodes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function upsertFaceReview(
  db: any,
  payload: {
    generusId: string;
    fotoUrl: string | null;
    status: "ok" | "needs_reupload";
    mustReupload: number;
    reason: string | null;
    reasonCodes: string[];
    wajahJelas?: number | null;
    jarakIdeal?: number | null;
    pencahayaanTajam?: number | null;
    menghadapDepan?: number | null;
    bukanLayar?: number | null;
    checkedBy: string;
  }
) {
  const nowIso = new Date().toISOString();
  const existing: any = await db.query.facePhotoReviews.findFirst({
    where: eq(facePhotoReviews.generusId, payload.generusId),
  });

  const data = {
    fotoUrl: payload.fotoUrl,
    status: payload.status,
    mustReupload: payload.mustReupload,
    reason: payload.reason,
    reasonCodes: payload.reasonCodes.length ? JSON.stringify(payload.reasonCodes) : null,
    wajahJelas: payload.wajahJelas ?? null,
    jarakIdeal: payload.jarakIdeal ?? null,
    pencahayaanTajam: payload.pencahayaanTajam ?? null,
    menghadapDepan: payload.menghadapDepan ?? null,
    bukanLayar: payload.bukanLayar ?? null,
    checkedBy: payload.checkedBy,
    checkedAt: nowIso,
    resolvedAt: payload.mustReupload === 0 ? nowIso : null,
    updatedAt: nowIso,
  };

  if (existing) {
    await db
      .update(facePhotoReviews)
      .set(data as any)
      .where(eq(facePhotoReviews.generusId, payload.generusId));
  } else {
    await db.insert(facePhotoReviews).values({
      id: crypto.randomUUID(),
      generusId: payload.generusId,
      ...data,
    } as any);
  }
}

// GET /api/face-audit/photos — daftar semua generus yang punya foto + status vector & audit upload ulang
r.get("/photos", async (c) => {
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session?.role)) return c.json({ error: "Akses hanya untuk admin" }, 403);

  const db = getDb(c.env);
  const filter = (c.req.query("filter") || "all").toLowerCase();
  const q = (c.req.query("q") || "").trim().toLowerCase();

  const conds: any[] = [isNull(generus.deletedAt)];
  if (session.role === "admin_desa" && session.desaId) {
    conds.push(eq(generus.desaId, session.desaId));
  } else if (session.role === "admin_kelompok" && session.kelompokId) {
    conds.push(eq(generus.kelompokId, session.kelompokId));
  }

  const rows: any[] = await db
    .select({
      id: generus.id,
      nama: generus.nama,
      nomorUnik: generus.nomorUnik,
      foto: generus.foto,
      faceEmbedding: generus.faceEmbedding,
      faceEnrolledAt: generus.faceEnrolledAt,
      desaId: generus.desaId,
      kelompokId: generus.kelompokId,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
    })
    .from(generus)
    .leftJoin(desa, eq(generus.desaId, desa.id))
    .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
    .where(and(...conds))
    .orderBy(desc(generus.updatedAt));

  const reviewRows: any[] = await db.select().from(facePhotoReviews).catch(() => []);
  const reviewMap = new Map<string, any>();
  for (const rv of reviewRows) {
    reviewMap.set(rv.generusId, rv);
  }

  const withPhoto = rows.filter((row) => Boolean(String(row.foto ?? "").trim()));
  let hasVectorCount = 0;
  let missingVectorCount = 0;
  let needsReuploadCount = 0;

  const items = withPhoto.map((row) => {
    const hasVec = Boolean(parseEmbedding(row.faceEmbedding));
    const rv = reviewMap.get(row.id) ?? null;
    const mustReupload = Boolean(rv && Number(rv.mustReupload) === 1);

    if (hasVec) hasVectorCount++;
    else missingVectorCount++;
    if (mustReupload) needsReuploadCount++;

    return {
      id: row.id,
      nama: row.nama,
      nomorUnik: row.nomorUnik ?? "",
      desaNama: row.desaNama ?? "",
      kelompokNama: row.kelompokNama ?? "",
      foto: normalizeStoredImageUrl(row.foto) || row.foto,
      hasFaceEmbedding: hasVec,
      faceEnrolledAt: row.faceEnrolledAt ?? null,
      review: rv
        ? {
            status: rv.status,
            mustReupload,
            reason: rv.reason ?? null,
            reasonCodes: parseCodes(rv.reasonCodes),
            wajahJelas: rv.wajahJelas ?? null,
            jarakIdeal: rv.jarakIdeal ?? null,
            pencahayaanTajam: rv.pencahayaanTajam ?? null,
            menghadapDepan: rv.menghadapDepan ?? null,
            bukanLayar: rv.bukanLayar ?? null,
            checkedAt: rv.checkedAt ?? null,
            resolvedAt: rv.resolvedAt ?? null,
          }
        : null,
    };
  });

  const filtered = items.filter((item) => {
    if (filter === "missing_vector" && (item.hasFaceEmbedding || item.review?.mustReupload)) return false;
    if (filter === "needs_reupload" && !item.review?.mustReupload) return false;
    if (filter === "has_vector" && !item.hasFaceEmbedding) return false;
    if (q) {
      const hay = `${item.nama} ${item.nomorUnik} ${item.desaNama} ${item.kelompokNama} ${item.review?.reason ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return c.json({
    summary: {
      totalWithPhoto: withPhoto.length,
      hasVector: hasVectorCount,
      missingVector: missingVectorCount,
      needsReupload: needsReuploadCount,
    },
    items: filtered,
  });
});

// POST /api/face-audit/process/:generusId — cek kualitas (client + Kenari), buat vektor jika lolos, atau tandai wajib upload ulang + alasan
r.post("/process/:generusId", async (c) => {
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session?.role)) return c.json({ error: "Akses hanya untuk admin" }, 403);

  const generusId = c.req.param("generusId");
  const body: any = await c.req.json().catch(() => ({}));
  const db = getDb(c.env);

  const target: any = await db.query.generus.findFirst({
    where: and(eq(generus.id, generusId), isNull(generus.deletedAt)),
  });
  if (!target) return c.json({ error: "Generus tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && session.desaId && target.desaId !== session.desaId) {
    return c.json({ error: "Di luar wilayah desa Anda" }, 403);
  }
  if (session.role === "admin_kelompok" && session.kelompokId && target.kelompokId !== session.kelompokId) {
    return c.json({ error: "Di luar wilayah kelompok Anda" }, 403);
  }

  const cleanFoto = normalizeStoredImageUrl(target.foto);
  if (!cleanFoto) {
    return c.json({ error: "Generus ini belum memiliki foto profil" }, 400);
  }

  // Pastikan file foto benar-benar ada di R2
  const existsInR2 = await verifyStoredImageExistsInR2(c.env.R2_BUCKET, cleanFoto);
  if (!existsInR2) {
    const reason = "File foto profil tidak ditemukan di penyimpanan (rusak/hilang). Wajib upload ulang.";
    await upsertFaceReview(db, {
      generusId,
      fotoUrl: cleanFoto,
      status: "needs_reupload",
      mustReupload: 1,
      reason,
      reasonCodes: ["file_missing"],
      checkedBy: session.userId,
    });
    return c.json({ ok: false, status: "needs_reupload", reason, reasonCodes: ["file_missing"] });
  }

  // Kasus 1: Pra-cek di browser gagal (wajah tidak terlihat, terlalu jauh, terlalu gelap, miring, banyak wajah, gagal muat)
  if (body.clientRejected === true) {
    const reason = String(body.reason || "Foto tidak memenuhi syarat kualitas wajah. Harap upload ulang.").trim();
    const reasonCodes = Array.isArray(body.reasonCodes)
      ? body.reasonCodes.map((x: unknown) => String(x)).filter(Boolean)
      : ["client_quality_failed"];
    await upsertFaceReview(db, {
      generusId,
      fotoUrl: cleanFoto,
      status: "needs_reupload",
      mustReupload: 1,
      reason,
      reasonCodes,
      checkedBy: session.userId,
    });
    return c.json({ ok: false, status: "needs_reupload", reason, reasonCodes });
  }

  // Kasus 2: Browser berhasil ekstrak vektor 128-d -> cek kualitas & aksesoris via Kenari sebelum simpan vektor
  const parsedVec = parseEmbedding(body.faceEmbedding);
  if (!parsedVec) {
    const reason = "Gagal membuat vektor wajah dari foto ini. Harap upload ulang foto close-up yang jelas.";
    await upsertFaceReview(db, {
      generusId,
      fotoUrl: cleanFoto,
      status: "needs_reupload",
      mustReupload: 1,
      reason,
      reasonCodes: ["invalid_embedding"],
      checkedBy: session.userId,
    });
    return c.json({ ok: false, status: "needs_reupload", reason, reasonCodes: ["invalid_embedding"] });
  }

  const rawImg = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  if (rawImg) {
    const quality = await verifyFaceQualityWithKenari(c.env as Record<string, unknown>, rawImg);
    if (!quality.ok) {
      const reason = quality.reason || "Kualitas foto tidak memenuhi syarat (terlalu jauh, gelap, atau memakai aksesoris pengganggu).";
      const reasonCodes = quality.reasonCodes?.length ? quality.reasonCodes : ["quality_failed"];
      await upsertFaceReview(db, {
        generusId,
        fotoUrl: cleanFoto,
        status: "needs_reupload",
        mustReupload: 1,
        reason,
        reasonCodes,
        wajahJelas: quality.wajahJelas,
        jarakIdeal: quality.jarakIdeal,
        pencahayaanTajam: quality.pencahayaanTajam,
        menghadapDepan: quality.menghadapDepan,
        bukanLayar: quality.bukanLayar,
        checkedBy: session.userId,
      });
      return c.json({
        ok: false,
        status: "needs_reupload",
        reason,
        reasonCodes,
        scores: {
          wajahJelas: quality.wajahJelas,
          jarakIdeal: quality.jarakIdeal,
          pencahayaanTajam: quality.pencahayaanTajam,
          menghadapDepan: quality.menghadapDepan,
          bukanLayar: quality.bukanLayar,
        },
      });
    }

    // Lolos kualitas -> simpan vektor ke generus & tandai status ok
    const nowIso = new Date().toISOString();
    await db
      .update(generus)
      .set({
        faceEmbedding: JSON.stringify(parsedVec),
        faceEnrolledAt: nowIso,
        updatedAt: nowIso,
      } as any)
      .where(eq(generus.id, generusId));

    await upsertFaceReview(db, {
      generusId,
      fotoUrl: cleanFoto,
      status: "ok",
      mustReupload: 0,
      reason: null,
      reasonCodes: [],
      wajahJelas: quality.wajahJelas,
      jarakIdeal: quality.jarakIdeal,
      pencahayaanTajam: quality.pencahayaanTajam,
      menghadapDepan: quality.menghadapDepan,
      bukanLayar: quality.bukanLayar,
      checkedBy: session.userId,
    });

    return c.json({ ok: true, status: "ok", enrolledAt: nowIso });
  }

  // Fallback jika imageBase64 kosong namun embedding valid
  const nowIso = new Date().toISOString();
  await db
    .update(generus)
    .set({
      faceEmbedding: JSON.stringify(parsedVec),
      faceEnrolledAt: nowIso,
      updatedAt: nowIso,
    } as any)
    .where(eq(generus.id, generusId));

  await upsertFaceReview(db, {
    generusId,
    fotoUrl: cleanFoto,
    status: "ok",
    mustReupload: 0,
    reason: null,
    reasonCodes: [],
    checkedBy: session.userId,
  });

  return c.json({ ok: true, status: "ok", enrolledAt: nowIso });
});

// POST /api/face-audit/flag/:generusId — tandai manual wajib upload ulang (atau bersihkan tanda)
r.post("/flag/:generusId", async (c) => {
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session?.role)) return c.json({ error: "Akses hanya untuk admin" }, 403);

  const generusId = c.req.param("generusId");
  const body: any = await c.req.json().catch(() => ({}));
  const db = getDb(c.env);

  const target: any = await db.query.generus.findFirst({
    where: and(eq(generus.id, generusId), isNull(generus.deletedAt)),
  });
  if (!target) return c.json({ error: "Generus tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && session.desaId && target.desaId !== session.desaId) {
    return c.json({ error: "Di luar wilayah desa Anda" }, 403);
  }
  if (session.role === "admin_kelompok" && session.kelompokId && target.kelompokId !== session.kelompokId) {
    return c.json({ error: "Di luar wilayah kelompok Anda" }, 403);
  }

  const mustReupload = body.mustReupload === false ? 0 : 1;
  const reason = mustReupload
    ? String(body.reason || "Foto profil perlu diunggah ulang agar wajah terlihat jelas.").trim()
    : null;
  const reasonCodes = mustReupload && Array.isArray(body.reasonCodes)
    ? body.reasonCodes.map((x: unknown) => String(x)).filter(Boolean)
    : mustReupload
      ? ["manual_flag"]
      : [];

  await upsertFaceReview(db, {
    generusId,
    fotoUrl: normalizeStoredImageUrl(target.foto) || target.foto || null,
    status: mustReupload ? "needs_reupload" : "ok",
    mustReupload,
    reason,
    reasonCodes,
    checkedBy: session.userId,
  });

  // Jika ditandai manual wajib upload ulang, hapus embedding lama agar tidak dipakai absensi sebelum foto baru diunggah
  if (mustReupload && body.clearEmbedding !== false) {
    await db
      .update(generus)
      .set({ faceEmbedding: null, faceEnrolledAt: null, updatedAt: new Date().toISOString() } as any)
      .where(eq(generus.id, generusId));
  }

  return c.json({ success: true, mustReupload: Boolean(mustReupload), reason });
});

// POST /api/face-audit/replace-photo/:generusId — admin membantu crop & ganti foto profil + simpan vektor 128-d baru
r.post("/replace-photo/:generusId", async (c) => {
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session?.role)) return c.json({ error: "Akses hanya untuk admin" }, 403);

  const generusId = c.req.param("generusId");
  const body: any = await c.req.json().catch(() => ({}));
  const db = getDb(c.env);

  const target: any = await db.query.generus.findFirst({
    where: and(eq(generus.id, generusId), isNull(generus.deletedAt)),
  });
  if (!target) return c.json({ error: "Generus tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && session.desaId && target.desaId !== session.desaId) {
    return c.json({ error: "Di luar wilayah desa Anda" }, 403);
  }
  if (session.role === "admin_kelompok" && session.kelompokId && target.kelompokId !== session.kelompokId) {
    return c.json({ error: "Di luar wilayah kelompok Anda" }, 403);
  }

  const cleanFoto = normalizeStoredImageUrl(body.fotoUrl);
  if (!cleanFoto) {
    return c.json({ error: "URL foto hasil crop tidak valid" }, 400);
  }

  const existsInR2 = await verifyStoredImageExistsInR2(c.env.R2_BUCKET, cleanFoto);
  if (!existsInR2) {
    return c.json({ error: "File foto hasil crop belum tersimpan di server. Coba ulangi." }, 400);
  }

  const parsedVec = parseEmbedding(body.faceEmbedding);
  if (!parsedVec) {
    return c.json({ error: "Vektor wajah 128-d tidak valid. Pastikan wajah terlihat jelas setelah di-crop." }, 400);
  }

  const nowIso = new Date().toISOString();
  await db
    .update(generus)
    .set({
      foto: cleanFoto,
      faceEmbedding: JSON.stringify(parsedVec),
      faceEnrolledAt: nowIso,
      updatedAt: nowIso,
    } as any)
    .where(eq(generus.id, generusId));

  await upsertFaceReview(db, {
    generusId,
    fotoUrl: cleanFoto,
    status: "ok",
    mustReupload: 0,
    reason: null,
    reasonCodes: [],
    checkedBy: session.userId,
  });

  return c.json({
    ok: true,
    foto: cleanFoto,
    enrolledAt: nowIso,
    status: "ok",
  });
});

export default r;
