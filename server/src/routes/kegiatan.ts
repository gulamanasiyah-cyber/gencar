import { Hono } from "hono";
import { eq, and, sql, or, isNull } from "drizzle-orm";

import { kegiatan, desa, kelompok, kegiatanPeserta, generus, absensi } from "../../../shared/schema";

function inList(column: any, values: any[]) {
  if (values.length === 0) return sql`1 = 0`;
  return sql`${column} IN (${sql.join(values.map((v) => sql`${v}`), sql`, `)})`;
}
import { getDb } from "../utils/db";
import { requireAuth } from "../middleware/auth";
import { getWibDateStr } from "../utils/kegiatanTime";
import { isGenerusEligibleForKegiatan } from "../utils/eligibility";
import { serializeStringArray } from "../../../shared/dapukan";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());

function isAdminRole(role?: string | null): boolean {
  return role === "admin_daerah" || role === "admin_desa" || role === "admin_kelompok";
}

function validateKegiatanPayload(body: any, opts: { requireCore: boolean }): string | null {
  const { judul, tanggal, tanggalSelesai, jamMulai, jamSelesai, lat, lng, radiusM, openBeforeMinutes } = body;
  if (opts.requireCore) {
    if (!judul || String(judul).trim().length < 2) return "Judul kegiatan minimal 2 karakter";
    if (!tanggal || !/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) return "Format tanggal tidak valid (YYYY-MM-DD)";
  } else {
    if (judul !== undefined && String(judul).trim().length < 2) return "Judul kegiatan minimal 2 karakter";
    if (tanggal !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) return "Format tanggal tidak valid (YYYY-MM-DD)";
  }
  if (tanggalSelesai) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggalSelesai))) return "Format tanggal selesai tidak valid (YYYY-MM-DD)";
    if (tanggal && String(tanggalSelesai) < String(tanggal)) return "Tanggal selesai tidak boleh lebih awal dari tanggal mulai";
  }
  const timeRe = /^\d{2}:\d{2}(:\d{2})?$/;
  if (jamMulai && !timeRe.test(String(jamMulai))) return "Format jam mulai tidak valid (HH:mm)";
  if (jamSelesai && !timeRe.test(String(jamSelesai))) return "Format jam selesai tidak valid (HH:mm)";
  if (jamMulai && jamSelesai && (!tanggalSelesai || tanggalSelesai === tanggal)) {
    if (String(jamSelesai) <= String(jamMulai)) return "Jam selesai harus lebih akhir dari jam mulai";
  }
  if (radiusM !== undefined && radiusM !== null && radiusM !== "") {
    const rad = Number(radiusM);
    if (!Number.isFinite(rad) || rad < 20 || rad > 5000) return "Radius GPS harus antara 20 hingga 5000 meter";
  }
  if (lat !== undefined && lat !== null && lat !== "") {
    const v = Number(lat);
    if (!Number.isFinite(v) || v < -90 || v > 90) return "Koordinat latitude tidak valid";
  }
  if (lng !== undefined && lng !== null && lng !== "") {
    const v = Number(lng);
    if (!Number.isFinite(v) || v < -180 || v > 180) return "Koordinat longitude tidak valid";
  }
  if (openBeforeMinutes !== undefined && openBeforeMinutes !== null && openBeforeMinutes !== "") {
    const ob = Number(openBeforeMinutes);
    if (!Number.isFinite(ob) || ob < 0 || ob > 120) return "Waktu buka absen harus antara 0 hingga 120 menit";
  }
  return null;
}

type PesertaInputEntry = { generusId?: string; kelompokId?: number; desaId?: number };

function extractTargetFilters(body: any): {
  values: {
    targetJenjang?: string | null;
    targetPendidikan?: string | null;
    targetJenisKelamin?: string | null;
    targetStatusNikah?: string | null;
    targetKategoriMudaMudi?: string | null;
    targetDapukan?: string | null;
  };
} {
  const pf = body?.pesertaFilters && typeof body.pesertaFilters === "object" ? body.pesertaFilters : null;
  const pick = (topKey: string, shortKey: string): { provided: boolean; raw: unknown } => {
    if (body && Object.prototype.hasOwnProperty.call(body, topKey)) {
      return { provided: true, raw: body[topKey] };
    }
    if (pf && Object.prototype.hasOwnProperty.call(pf, topKey)) {
      return { provided: true, raw: pf[topKey] };
    }
    if (pf && Object.prototype.hasOwnProperty.call(pf, shortKey)) {
      return { provided: true, raw: pf[shortKey] };
    }
    return { provided: false, raw: undefined };
  };

  const values: {
    targetJenjang?: string | null;
    targetPendidikan?: string | null;
    targetJenisKelamin?: string | null;
    targetStatusNikah?: string | null;
    targetKategoriMudaMudi?: string | null;
    targetDapukan?: string | null;
  } = {};

  const jenjang = pick("targetJenjang", "jenjang");
  if (jenjang.provided) values.targetJenjang = serializeStringArray(jenjang.raw);

  const pendidikan = pick("targetPendidikan", "pendidikan");
  if (pendidikan.provided) values.targetPendidikan = serializeStringArray(pendidikan.raw);

  const jk = pick("targetJenisKelamin", "jenisKelamin");
  if (jk.provided) values.targetJenisKelamin = serializeStringArray(jk.raw);

  const nikah = pick("targetStatusNikah", "statusNikah");
  if (nikah.provided) values.targetStatusNikah = serializeStringArray(nikah.raw);

  const mm = pick("targetKategoriMudaMudi", "kategoriMudaMudi");
  if (mm.provided) values.targetKategoriMudaMudi = serializeStringArray(mm.raw);

  const dap = pick("targetDapukan", "dapukan");
  if (dap.provided) values.targetDapukan = serializeStringArray(dap.raw);

  return { values };
}

function validateAndNormalizePeserta(body: any): {
  error?: string;
  provided: boolean;
  peserta: PesertaInputEntry[];
} {
  const hasPesertaField = body && Object.prototype.hasOwnProperty.call(body, "peserta");
  const hasTopLevelIds =
    Array.isArray(body?.generusIds) ||
    Array.isArray(body?.desaIds) ||
    Array.isArray(body?.kelompokIds);

  const rawPeserta: PesertaInputEntry[] = Array.isArray(body?.peserta) ? body.peserta : [];
  const generusIdSet = new Set<string>();
  const desaIdSet = new Set<number>();
  const kelompokIdSet = new Set<number>();

  for (const p of rawPeserta) {
    if (!p || typeof p !== "object") continue;
    if (p.generusId) generusIdSet.add(String(p.generusId));
    if (p.kelompokId != null && Number(p.kelompokId) > 0) kelompokIdSet.add(Number(p.kelompokId));
    else if (p.desaId != null && Number(p.desaId) > 0) desaIdSet.add(Number(p.desaId));
  }

  if (Array.isArray(body?.generusIds)) {
    for (const gid of body.generusIds) {
      if (gid) generusIdSet.add(String(gid));
    }
  }
  if (Array.isArray(body?.desaIds)) {
    for (const did of body.desaIds) {
      if (did != null && Number(did) > 0) desaIdSet.add(Number(did));
    }
  }
  if (Array.isArray(body?.kelompokIds)) {
    for (const kid of body.kelompokIds) {
      if (kid != null && Number(kid) > 0) kelompokIdSet.add(Number(kid));
    }
  }

  const hasBulkWilayahTarget = desaIdSet.size > 0 || kelompokIdSet.size > 0;
  const targetedPeserta = Boolean(body?.targetedPeserta);
  const hasCategoryTarget =
    (Array.isArray(body?.targetJenjang) && body.targetJenjang.length > 0) ||
    (Array.isArray(body?.targetPendidikan) && body.targetPendidikan.length > 0) ||
    (Array.isArray(body?.targetJenisKelamin) && body.targetJenisKelamin.length > 0) ||
    (Array.isArray(body?.targetStatusNikah) && body.targetStatusNikah.length > 0) ||
    (Array.isArray(body?.targetKategoriMudaMudi) && body.targetKategoriMudaMudi.length > 0) ||
    (Array.isArray(body?.targetDapukan) && body.targetDapukan.length > 0);

  if (targetedPeserta && !hasBulkWilayahTarget && (generusIdSet.size === 1 || (!hasCategoryTarget && generusIdSet.size <= 1))) {
    return {
      error: "Pemilihan peserta kegiatan wajib lebih dari 1 orang (minimal 2 peserta).",
      provided: true,
      peserta: [],
    };
  }

  if (!targetedPeserta && !hasBulkWilayahTarget && generusIdSet.size === 1) {
    return {
      error: "Pemilihan peserta kegiatan wajib lebih dari 1 orang (minimal 2 peserta).",
      provided: true,
      peserta: [],
    };
  }

  let normalizedPeserta: PesertaInputEntry[] = rawPeserta;
  if (!hasPesertaField && hasTopLevelIds) {
    normalizedPeserta = [
      ...Array.from(generusIdSet).map((generusId) => ({ generusId })),
      ...Array.from(desaIdSet).map((desaId) => ({ desaId })),
      ...Array.from(kelompokIdSet).map((kelompokId) => ({ kelompokId })),
    ];
  }

  return {
    provided: hasPesertaField || hasTopLevelIds,
    peserta: normalizedPeserta,
  };
}

// Helper: determine if peserta needs approval
// Returns true if the target is outside the creator's scope
function needsApproval(session: any, targetDesaId: number | null, targetKelompokId: number | null): boolean {
  // Admin daerah: no approval needed for anyone
  if (session.role === "admin_daerah") return false;
  // Admin desa: no approval for kelompok in same desa
  if (session.role === "admin_desa") {
    if (targetKelompokId && targetDesaId === session.desaId) return false; // same desa kelompok
    if (targetDesaId === session.desaId) return false; // same desa
    return true; // different desa or kelompok from other desa
  }
  // Admin kelompok: no approval for kelompok in same desa
  if (session.role === "admin_kelompok") {
    if (targetKelompokId && targetDesaId === session.desaId) return false; // same desa kelompok
    return true; // different desa or desa level
  }
  return true; // default: needs approval
}

r.get("/", async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const conditions: any[] = [isNull(kegiatan.deletedAt)];
  // Find kegiatan IDs where user's desa/kelompok is in peserta
  const pesertaKegiatanIds: string[] = [];
  if (session.role === "admin_desa" && session.desaId) {
    const pRows = await db.select({ kegiatanId: kegiatanPeserta.kegiatanId }).from(kegiatanPeserta).where(eq(kegiatanPeserta.desaId, session.desaId));
    pRows.forEach((r) => pesertaKegiatanIds.push(r.kegiatanId));
  } else if (session.role === "admin_kelompok" && session.kelompokId) {
    const pRows = await db.select({ kegiatanId: kegiatanPeserta.kegiatanId }).from(kegiatanPeserta).where(or(eq(kegiatanPeserta.kelompokId, session.kelompokId), eq(kegiatanPeserta.desaId, session.desaId ?? 0)));
    pRows.forEach((r) => pesertaKegiatanIds.push(r.kegiatanId));
  } else if (session.role === "generus") {
    // Generus can see activities targeted to their kelompok, desa, direct generus ID, or open daerah activities
    const orPeserta: any[] = [];
    if (session.kelompokId) orPeserta.push(eq(kegiatanPeserta.kelompokId, session.kelompokId));
    if (session.desaId) orPeserta.push(eq(kegiatanPeserta.desaId, session.desaId));
    if (session.generusId) orPeserta.push(eq(kegiatanPeserta.generusId, session.generusId));
    if (orPeserta.length > 0) {
      const pRows = await db.select({ kegiatanId: kegiatanPeserta.kegiatanId }).from(kegiatanPeserta).where(or(...orPeserta));
      pRows.forEach((r) => pesertaKegiatanIds.push(r.kegiatanId));
    }
  }

  const isDaerahCondition = or(
    and(isNull(kegiatan.desaId), isNull(kegiatan.kelompokId)),
    and(eq(kegiatan.desaId, 0), eq(kegiatan.kelompokId, 0)),
    and(isNull(kegiatan.desaId), eq(kegiatan.kelompokId, 0)),
    and(eq(kegiatan.desaId, 0), isNull(kegiatan.kelompokId))
  );

  if (session.role === "admin_desa" && session.desaId) {
    const ors = [eq(kegiatan.desaId, session.desaId), isDaerahCondition];
    if (pesertaKegiatanIds.length > 0) ors.push(inList(kegiatan.id, pesertaKegiatanIds));
    conditions.push(or(...ors));
  } else if (session.role === "admin_kelompok" && session.kelompokId && session.desaId) {
    const ors = [eq(kegiatan.kelompokId, session.kelompokId), and(eq(kegiatan.desaId, session.desaId), or(isNull(kegiatan.kelompokId), eq(kegiatan.kelompokId, 0))), isDaerahCondition];
    if (pesertaKegiatanIds.length > 0) ors.push(inList(kegiatan.id, pesertaKegiatanIds));
    conditions.push(or(...ors));
  } else if (session.role === "generus") {
    const ors: any[] = [isDaerahCondition];
    if (session.desaId) ors.push(and(eq(kegiatan.desaId, session.desaId), or(isNull(kegiatan.kelompokId), eq(kegiatan.kelompokId, 0))));
    if (session.kelompokId) ors.push(eq(kegiatan.kelompokId, session.kelompokId));
    if (pesertaKegiatanIds.length > 0) ors.push(inList(kegiatan.id, pesertaKegiatanIds));
    conditions.push(or(...ors));
  }
  const data = await db.select({ id: kegiatan.id, judul: kegiatan.judul, deskripsi: kegiatan.deskripsi, tanggal: kegiatan.tanggal, tanggalSelesai: kegiatan.tanggalSelesai, jam: kegiatan.jam, jamMulai: kegiatan.jamMulai, jamSelesai: kegiatan.jamSelesai, lokasi: kegiatan.lokasi, kategoriAcara: kegiatan.kategoriAcara, kategoriCustom: kegiatan.kategoriCustom, lat: kegiatan.lat, lng: kegiatan.lng, radiusM: kegiatan.radiusM, gpsRequired: kegiatan.gpsRequired, openBeforeMinutes: kegiatan.openBeforeMinutes, targetJenjang: kegiatan.targetJenjang, targetPendidikan: kegiatan.targetPendidikan, targetJenisKelamin: kegiatan.targetJenisKelamin, targetStatusNikah: kegiatan.targetStatusNikah, targetKategoriMudaMudi: kegiatan.targetKategoriMudaMudi, targetDapukan: kegiatan.targetDapukan, desaNama: desa.nama, kelompokNama: kelompok.nama, desaId: kegiatan.desaId, kelompokId: kegiatan.kelompokId, createdBy: kegiatan.createdBy, createdAt: kegiatan.createdAt }).from(kegiatan).leftJoin(desa, eq(kegiatan.desaId, desa.id)).leftJoin(kelompok, eq(kegiatan.kelompokId, kelompok.id)).where(conditions.length ? and(...conditions) : undefined).orderBy(sql`${kegiatan.tanggal} DESC`);
  // Get peserta counts per kegiatan
  const kegIds = data.map((k) => k.id);
  const pesertaCounts: Record<string, number> = {};
  const pendingCounts: Record<string, number> = {};
  if (kegIds.length > 0) {
    const pRows = await db.select({ kegiatanId: kegiatanPeserta.kegiatanId, count: sql<number>`count(*)` }).from(kegiatanPeserta).where(inList(kegiatanPeserta.kegiatanId, kegIds)).groupBy(kegiatanPeserta.kegiatanId);
    for (const r of pRows) pesertaCounts[r.kegiatanId] = Number(r.count);
    const pendRows = await db.select({ kegiatanId: kegiatanPeserta.kegiatanId, count: sql<number>`count(*)` }).from(kegiatanPeserta).where(and(inList(kegiatanPeserta.kegiatanId, kegIds), eq(kegiatanPeserta.status, "pending"))).groupBy(kegiatanPeserta.kegiatanId);
    for (const r of pendRows) pendingCounts[r.kegiatanId] = Number(r.count);
  }
  // Get ALL peserta entries per kegiatan (with desa/kelompok names)
  const allPesertaEntries: Record<string, { id: string; status: string; catatan: string | null; desaNama: string | null; kelompokNama: string | null; desaId: number | null; kelompokId: number | null }[]> = {};
  // Also get current user's own peserta entry
  const myPesertaStatus: Record<string, string> = {};
  const myPesertaId: Record<string, string> = {};
  const myPesertaCatatan: Record<string, string | null> = {};
  if (kegIds.length > 0) {
    const allRows = await db.select({
      kegiatanId: kegiatanPeserta.kegiatanId, id: kegiatanPeserta.id, status: kegiatanPeserta.status,
      catatan: kegiatanPeserta.catatan, desaId: kegiatanPeserta.desaId, kelompokId: kegiatanPeserta.kelompokId,
      desaNama: desa.nama, kelompokNama: kelompok.nama,
    }).from(kegiatanPeserta)
      .leftJoin(desa, eq(kegiatanPeserta.desaId, desa.id))
      .leftJoin(kelompok, eq(kegiatanPeserta.kelompokId, kelompok.id))
      .where(inList(kegiatanPeserta.kegiatanId, kegIds));
    for (const r of allRows) {
      if (!allPesertaEntries[r.kegiatanId]) allPesertaEntries[r.kegiatanId] = [];
      allPesertaEntries[r.kegiatanId].push({ id: r.id, status: r.status, catatan: r.catatan ?? null, desaNama: r.desaNama ?? null, kelompokNama: r.kelompokNama ?? null, desaId: r.desaId, kelompokId: r.kelompokId });
      // Check if this is current user's entry
      if (session.role === "admin_desa" && r.desaId === session.desaId) {
        myPesertaStatus[r.kegiatanId] = r.status; myPesertaId[r.kegiatanId] = r.id; myPesertaCatatan[r.kegiatanId] = r.catatan ?? null;
      } else if (session.role === "admin_kelompok" && (r.kelompokId === session.kelompokId || r.desaId === session.desaId)) {
        myPesertaStatus[r.kegiatanId] = r.status; myPesertaId[r.kegiatanId] = r.id; myPesertaCatatan[r.kegiatanId] = r.catatan ?? null;
      }
    }
  }
  let enriched = data.map((k) => ({ ...k, pesertaCount: pesertaCounts[k.id] ?? 0, pendingPesertaCount: pendingCounts[k.id] ?? 0, pesertaStatus: myPesertaStatus[k.id] || null, myPesertaId: myPesertaId[k.id] || null, pesertaCatatan: myPesertaCatatan[k.id] || null, pesertaEntries: allPesertaEntries[k.id] || [] }));

  // Filter ketat untuk member (generus): hanya tampilkan kegiatan yang memang wajib diikuti
  if (session.role === "generus" && session.generusId) {
    const genRow: any = await db.query.generus.findFirst({ where: and(eq(generus.id, session.generusId), isNull(generus.deletedAt)) });
    if (genRow) {
      const scope = {
        id: genRow.id,
        desaId: genRow.desaId ?? null,
        kelompokId: genRow.kelompokId ?? null,
        kategoriUsia: genRow.kategoriUsia ?? null,
        kategori: genRow.kategori ?? null,
        jenisKelamin: genRow.jenisKelamin ?? null,
        statusNikah: genRow.statusNikah ?? null,
        kategoriMudaMudi: genRow.kategoriMudaMudi ?? null,
        dapukan: genRow.dapukan ?? null,
        pendidikan: genRow.pendidikan ?? null,
        tanggalLahir: genRow.tanggalLahir ?? null,
      };
      const allRawPeserta = kegIds.length > 0
        ? await db.select().from(kegiatanPeserta).where(inList(kegiatanPeserta.kegiatanId, kegIds))
        : [];
      enriched = enriched.filter((k) => isGenerusEligibleForKegiatan(scope, k, allRawPeserta, null, { skipGps: true }));
    }
  }

  return c.json({ data: enriched, meta: { total: enriched.length } } as unknown as typeof enriched, 200, { "Cache-Control": "no-store" } as any);
});

r.post("/", async (c) => {
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session.role)) return c.json({ error: "Hanya admin yang dapat membuat kegiatan" }, 403);
  const body: any = await c.req.json().catch(() => ({}));
  const { judul, deskripsi, tanggal, tanggalSelesai, jam, jamMulai, jamSelesai, lokasi, desaId, kelompokId, kategoriAcara, kategoriCustom, lat, lng, radiusM, gpsRequired, openBeforeMinutes } = body;
  const valErr = validateKegiatanPayload(body, { requireCore: true });
  if (valErr) return c.json({ error: valErr }, 400);
  const pesertaCheck = validateAndNormalizePeserta(body);
  if (pesertaCheck.error) return c.json({ error: pesertaCheck.error }, 400);
  const { values: targetFilters } = extractTargetFilters(body);
  const id = crypto.randomUUID();
  let finalDesaId = desaId ? Number(desaId) : null;
  let finalKelompokId = kelompokId ? Number(kelompokId) : null;
  if (session.role === "admin_desa") {
    if (!session.desaId) return c.json({ error: "Akun admin desa tidak memiliki wilayah" }, 403);
    finalDesaId = session.desaId;
    finalKelompokId = null;
  } else if (session.role === "admin_kelompok") {
    if (!session.desaId || !session.kelompokId) return c.json({ error: "Akun admin kelompok tidak memiliki wilayah" }, 403);
    finalDesaId = session.desaId;
    finalKelompokId = session.kelompokId;
  }
  const peserta = pesertaCheck.peserta;
  const parsedOpenBefore = openBeforeMinutes !== undefined && openBeforeMinutes !== null && openBeforeMinutes !== ""
    ? Number(openBeforeMinutes)
    : 15;
  const db = getDb(c.env);
  const createdRow = {
    id,
    judul: String(judul).trim(),
    deskripsi,
    tanggal,
    tanggalSelesai: tanggalSelesai || null,
    jam,
    jamMulai: jamMulai || jam || null,
    jamSelesai: jamSelesai || null,
    lokasi,
    desaId: finalDesaId,
    kelompokId: finalKelompokId,
    kategoriAcara: kategoriAcara || "sambung_rutin",
    kategoriCustom: kategoriCustom || null,
    lat: lat != null && lat !== "" ? Number(lat) : null,
    lng: lng != null && lng !== "" ? Number(lng) : null,
    radiusM: radiusM ? Number(radiusM) : 100,
    gpsRequired: gpsRequired ? 1 : 0,
    openBeforeMinutes: parsedOpenBefore,
    targetJenjang: targetFilters.targetJenjang ?? null,
    targetPendidikan: targetFilters.targetPendidikan ?? null,
    targetJenisKelamin: targetFilters.targetJenisKelamin ?? null,
    targetStatusNikah: targetFilters.targetStatusNikah ?? null,
    targetKategoriMudaMudi: targetFilters.targetKategoriMudaMudi ?? null,
    targetDapukan: targetFilters.targetDapukan ?? null,
    createdBy: session.userId,
  };
  await db.insert(kegiatan).values(createdRow as any);
  if (peserta && peserta.length > 0) {
    await db.insert(kegiatanPeserta).values(peserta.map((p) => {
      const targetDesaId = p.desaId ? Number(p.desaId) : null;
      const targetKelompokId = p.kelompokId ? Number(p.kelompokId) : null;
      const pending = needsApproval(session, targetDesaId, targetKelompokId);
      return {
        id: crypto.randomUUID(),
        kegiatanId: id,
        generusId: p.generusId || null,
        kelompokId: targetKelompokId,
        desaId: targetDesaId,
        status: pending ? "pending" as const : "approved" as const,
        requestedBy: session.userId,
        approvedBy: pending ? null : session.userId,
      };
    }));
  }
  try {
    // @ts-ignore optional FCM notification helper
    const { notifyNewKegiatan } = await import("../utils/fcm");
    const p = notifyNewKegiatan(c.env as any, createdRow);
    if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(p);
    else void p;
  } catch {}
  return c.json({ success: true, id });
});

r.get("/:id", async (c) => {
  const id = c.req.param("id");
  const db = getDb(c.env);
  const row: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, id) });
  if (!row) return c.json({ error: "Tidak ditemukan" }, 404);
  return c.json(row);
});

r.get("/:id/peserta-entries", async (c) => {
  const id = c.req.param("id");
  const db = getDb(c.env);
  const rows = await db.select().from(kegiatanPeserta).where(eq(kegiatanPeserta.kegiatanId, id));
  return c.json(rows);
});

r.get("/:id/peserta", async (c) => {
  const id = c.req.param("id");
  const db = getDb(c.env);
  // Get raw peserta entries
  const rows = await db.select().from(kegiatanPeserta).where(eq(kegiatanPeserta.kegiatanId, id));
  // Expand to individual generus
  const allGenerusIds = new Set<string>();
  const desaIds = rows.filter((r) => r.desaId).map((r) => r.desaId!);
  const kelompokIds = rows.filter((r) => r.kelompokId).map((r) => r.kelompokId!);
  const directGenerusIds = rows.filter((r) => r.generusId).map((r) => r.generusId!);
  directGenerusIds.forEach((gid) => allGenerusIds.add(gid));
  // Expand desa → all generus in those desa
  if (desaIds.length > 0) {
    const genRows = await db.select({ id: generus.id }).from(generus).where(inList(generus.desaId, desaIds));
    genRows.forEach((g) => allGenerusIds.add(g.id));
  }
  // Expand kelompok → all generus in those kelompok
  if (kelompokIds.length > 0) {
    const genRows = await db.select({ id: generus.id }).from(generus).where(inList(generus.kelompokId, kelompokIds));
    genRows.forEach((g) => allGenerusIds.add(g.id));
  }
  // Get attendance for this kegiatan
  const absensiRows = await db.select({ generusId: absensi.generusId, keterangan: absensi.keterangan }).from(absensi).where(eq(absensi.kegiatanId, id));
  const hadirMap = new Map(absensiRows.map((a) => [a.generusId, a.keterangan]));
  // Get generus details
  const generusIds = [...allGenerusIds];
  let generusDetails: { id: string; nama: string; desaNama: string | null; kelompokNama: string | null }[] = [];
  if (generusIds.length > 0) {
    generusDetails = await db.select({ id: generus.id, nama: generus.nama, desaNama: desa.nama, kelompokNama: kelompok.nama }).from(generus).leftJoin(desa, eq(generus.desaId, desa.id)).leftJoin(kelompok, eq(generus.kelompokId, kelompok.id)).where(inList(generus.id, generusIds));
  }
  const result = generusDetails.map((g) => ({
    ...g,
    status: hadirMap.get(g.id) ?? "belum",
  }));
  return c.json({ total: result.length, hadir: result.filter((r) => r.status === "hadir").length, izin: result.filter((r) => r.status === "izin").length, alpha: result.filter((r) => r.status === "alpha").length, belum: result.filter((r) => r.status === "belum").length, peserta: result });
});

function parseTimestampMs(ts: string | null | undefined): number | null {
  if (!ts) return null;
  const s = ts.trim();
  if (!s) return null;
  const iso = s.includes("T") ? s : s.replace(" ", "T") + "Z";
  const ms = Date.parse(iso);
  return isNaN(ms) ? null : ms;
}

function calcLateMinutesWib(tanggal: string | null | undefined, jamMulai: string | null | undefined, ts: string | null | undefined): { lateMin: number | null; jamAbsen: string | null } {
  const absMs = parseTimestampMs(ts);
  if (absMs == null) return { lateMin: null, jamAbsen: null };
  const wibAbs = new Date(absMs + 7 * 60 * 60 * 1000);
  const jamAbsen = `${String(wibAbs.getUTCHours()).padStart(2, "0")}:${String(wibAbs.getUTCMinutes()).padStart(2, "0")}`;
  if (!tanggal || !jamMulai) return { lateMin: null, jamAbsen };
  const m = jamMulai.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return { lateMin: null, jamAbsen };
  const hh = String(Number(m[1])).padStart(2, "0");
  const mm = String(Number(m[2])).padStart(2, "0");
  const startMs = Date.parse(`${tanggal}T${hh}:${mm}:00+07:00`);
  if (isNaN(startMs)) return { lateMin: null, jamAbsen };
  const diffMin = Math.round((absMs - startMs) / 60000);
  return { lateMin: diffMin, jamAbsen };
}

r.get("/:id/statistik", async (c) => {
  const id = c.req.param("id");
  const db = getDb(c.env);
  const keg: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, id) });
  if (!keg) return c.json({ error: "Kegiatan tidak ditemukan" }, 404);

  const absRows = await db
    .select({
      id: absensi.id,
      generusId: absensi.generusId,
      keterangan: absensi.keterangan,
      catatan: absensi.catatan,
      izinSumber: absensi.izinSumber,
      timestamp: absensi.timestamp,
      qrWilayahLevel: absensi.qrWilayahLevel,
      isGpsValid: absensi.isGpsValid,
      nama: generus.nama,
      jenisKelamin: generus.jenisKelamin,
      kategori: generus.kategori,
      kategoriMudaMudi: generus.kategoriMudaMudi,
      pendidikan: generus.pendidikan,
      kelas: generus.kelas,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
    })
    .from(absensi)
    .innerJoin(generus, eq(absensi.generusId, generus.id))
    .leftJoin(desa, eq(sql`COALESCE(${absensi.desaId}, ${generus.desaId})`, desa.id))
    .leftJoin(kelompok, eq(sql`COALESCE(${absensi.kelompokId}, ${generus.kelompokId})`, kelompok.id))
    .where(eq(absensi.kegiatanId, id));

  // Hitung target sasaran peserta
  const pesertaEntries = await db.select().from(kegiatanPeserta).where(and(eq(kegiatanPeserta.kegiatanId, id), eq(kegiatanPeserta.status, "approved")));
  let totalTarget = 0;
  if (pesertaEntries.length > 0) {
    const targetIds = new Set<string>();
    const dIds = pesertaEntries.filter((p) => p.desaId).map((p) => p.desaId!);
    const kIds = pesertaEntries.filter((p) => p.kelompokId).map((p) => p.kelompokId!);
    pesertaEntries.filter((p) => p.generusId).forEach((p) => targetIds.add(p.generusId!));
    if (dIds.length > 0) {
      const gRows = await db.select({ id: generus.id }).from(generus).where(and(eq(generus.isGenerus, 1), inList(generus.desaId, dIds)));
      gRows.forEach((g) => targetIds.add(g.id));
    }
    if (kIds.length > 0) {
      const gRows = await db.select({ id: generus.id }).from(generus).where(and(eq(generus.isGenerus, 1), inList(generus.kelompokId, kIds)));
      gRows.forEach((g) => targetIds.add(g.id));
    }
    totalTarget = targetIds.size;
  } else {
    const tConds: any[] = [
      eq(generus.isGenerus, 1),
      sql`${generus.id} NOT IN (SELECT generus_id FROM users WHERE generus_id IS NOT NULL AND role IN ('admin_daerah', 'admin_desa', 'admin_kelompok'))`,
    ];
    if (keg.kelompokId != null) tConds.push(eq(generus.kelompokId, keg.kelompokId));
    else if (keg.desaId != null) tConds.push(eq(generus.desaId, keg.desaId));
    const cntRes = await db.select({ count: sql<number>`count(*)` }).from(generus).where(and(...tConds));
    totalTarget = Number(cntRes[0]?.count || 0);
  }

  let hadir = 0, izin = 0, alpha = 0;
  let tepatWaktu = 0, telatCount = 0, sumTelat = 0, maxTelatMenit = 0;
  let qrCount = 0, manualCount = 0;
  const arrivalBuckets: Record<string, number> = {
    "Sebelum Mulai": 0,
    "Tepat (0–5 mnt)": 0,
    "Telat 6–15 mnt": 0,
    "Telat 16–30 mnt": 0,
    "Telat > 30 mnt": 0,
  };

  type GroupStat = { hadir: number; izin: number; alpha: number; total: number; desa?: string };
  const desaMap = new Map<string, GroupStat>();
  const kelompokMap = new Map<string, GroupStat>();
  const genderMap = new Map<string, GroupStat>();
  const jenjangMap = new Map<string, GroupStat>();
  const mudaMudiMap = new Map<string, GroupStat>();

  const daftarTelat: { nama: string; desa: string; kelompok: string; jamAbsen: string; telatMenit: number }[] = [];
  const daftarIzin: { nama: string; desa: string; kelompok: string; catatan: string; izinSumber: string | null }[] = [];
  const daftarAlpha: { nama: string; desa: string; kelompok: string }[] = [];

  const bump = (map: Map<string, GroupStat>, key: string, status: string, desaLabel?: string) => {
    const cur = map.get(key) || { hadir: 0, izin: 0, alpha: 0, total: 0, desa: desaLabel };
    cur.total += 1;
    if (status === "hadir") cur.hadir += 1;
    else if (status === "izin") cur.izin += 1;
    else if (status === "alpha") cur.alpha += 1;
    map.set(key, cur);
  };

  const jamRef = keg.jamMulai || keg.jam || null;

  for (const row of absRows) {
    const status = row.keterangan || "hadir";
    const dName = row.desaNama || "Tanpa Desa";
    const kName = row.kelompokNama || "Tanpa Kelompok";
    const gLabel = row.jenisKelamin === "P" ? "Perempuan" : "Laki-laki";
    const jLabel = row.kategori === "USMAN" || row.kategori === "Usia Mandiri" ? "USMAN" : "Generus";
    const mmLabel = String(row.kategoriMudaMudi || "").toLowerCase() === "perantauan" ? "Perantauan" : "Pribumi";

    bump(desaMap, dName, status);
    bump(kelompokMap, `${kName}__${dName}`, status, dName);
    bump(genderMap, gLabel, status);
    bump(jenjangMap, jLabel, status);
    bump(mudaMudiMap, mmLabel, status);

    if (status === "hadir") {
      hadir += 1;
      if (row.qrWilayahLevel) qrCount += 1;
      else manualCount += 1;

      const { lateMin, jamAbsen } = calcLateMinutesWib(keg.tanggal, jamRef, row.timestamp);
      if (lateMin != null) {
        if (lateMin <= 0) {
          tepatWaktu += 1;
          arrivalBuckets["Sebelum Mulai"] += 1;
        } else if (lateMin <= 5) {
          tepatWaktu += 1;
          arrivalBuckets["Tepat (0–5 mnt)"] += 1;
        } else {
          telatCount += 1;
          sumTelat += lateMin;
          if (lateMin > maxTelatMenit) maxTelatMenit = lateMin;
          if (lateMin <= 15) arrivalBuckets["Telat 6–15 mnt"] += 1;
          else if (lateMin <= 30) arrivalBuckets["Telat 16–30 mnt"] += 1;
          else arrivalBuckets["Telat > 30 mnt"] += 1;
          daftarTelat.push({ nama: row.nama, desa: dName, kelompok: kName, jamAbsen: jamAbsen || "—", telatMenit: lateMin });
        }
      }
    } else if (status === "izin") {
      izin += 1;
      daftarIzin.push({ nama: row.nama, desa: dName, kelompok: kName, catatan: row.catatan || "—", izinSumber: row.izinSumber || null });
    } else if (status === "alpha") {
      alpha += 1;
      daftarAlpha.push({ nama: row.nama, desa: dName, kelompok: kName });
    }
  }

  daftarTelat.sort((a, b) => b.telatMenit - a.telatMenit);

  const totalTercatat = absRows.length;
  const belumAbsen = Math.max(0, totalTarget - totalTercatat);
  const hadirRate = totalTercatat > 0 ? Math.round((hadir / totalTercatat) * 100) : 0;
  const partisipasiRate = totalTarget > 0 ? Math.round((hadir / totalTarget) * 100) : hadirRate;
  const evaluatedArrival = tepatWaktu + telatCount;
  const persenTepatWaktu = evaluatedArrival > 0 ? Math.round((tepatWaktu / evaluatedArrival) * 100) : 100;
  const rataRataTelatMenit = telatCount > 0 ? Math.round(sumTelat / telatCount) : 0;

  const toRankedList = (map: Map<string, GroupStat>, stripKeySuffix = false) =>
    Array.from(map.entries())
      .map(([k, v]) => ({
        name: stripKeySuffix ? k.split("__")[0] : k,
        desa: v.desa,
        hadir: v.hadir,
        izin: v.izin,
        alpha: v.alpha,
        total: v.total,
        rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.rate - a.rate || b.hadir - a.hadir);

  return c.json({
    kegiatan: {
      id: keg.id,
      judul: keg.judul,
      tanggal: keg.tanggal,
      tanggalSelesai: keg.tanggalSelesai,
      jamMulai: keg.jamMulai || keg.jam,
      jamSelesai: keg.jamSelesai,
      lokasi: keg.lokasi,
      kategoriAcara: keg.kategoriAcara,
    },
    summary: {
      totalTarget,
      totalTercatat,
      belumAbsen,
      hadir,
      izin,
      alpha,
      hadirRate,
      partisipasiRate,
    },
    keterlambatan: {
      tepatWaktu,
      telatCount,
      persenTepatWaktu,
      rataRataTelatMenit,
      maxTelatMenit,
      distribusiKedatangan: Object.entries(arrivalBuckets).map(([name, value]) => ({ name, value })),
      daftarTelat,
    },
    metode: [
      { name: "Scan QR", value: qrCount },
      { name: "Manual / Pengurus", value: manualCount },
    ].filter((m) => m.value > 0),
    byDesa: toRankedList(desaMap),
    byKelompok: toRankedList(kelompokMap, true),
    byGender: toRankedList(genderMap),
    byJenjang: toRankedList(jenjangMap),
    byMudaMudi: toRankedList(mudaMudiMap),
    daftarIzin,
    daftarAlpha,
  });
});

r.put("/:id", async (c) => {
  const id = c.req.param("id");
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session.role)) return c.json({ error: "Hanya admin yang dapat mengubah kegiatan" }, 403);
  const body: any = await c.req.json().catch(() => ({}));
  const valErr = validateKegiatanPayload(body, { requireCore: false });
  if (valErr) return c.json({ error: valErr }, 400);
  const pesertaCheck = validateAndNormalizePeserta(body);
  if (pesertaCheck.error) return c.json({ error: pesertaCheck.error }, 400);
  const { values: targetFilters } = extractTargetFilters(body);
  const { judul, deskripsi, tanggal, tanggalSelesai, jam, jamMulai, jamSelesai, lokasi, desaId, kelompokId, kategoriAcara, kategoriCustom, lat, lng, radiusM, gpsRequired, openBeforeMinutes } = body;
  const db = getDb(c.env);
  const existing: any = await db.query.kegiatan.findFirst({ where: and(eq(kegiatan.id, id), isNull(kegiatan.deletedAt)) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && (!session.desaId || existing.desaId !== session.desaId)) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && (!session.kelompokId || existing.kelompokId !== session.kelompokId)) return c.json({ error: "Forbidden" }, 403);
  // Cegah edit kegiatan yang sudah lewat (pakai WIB)
  const todayWib = getWibDateStr();
  const kegiatanTanggal = existing.tanggalSelesai || existing.tanggal;
  if (kegiatanTanggal && kegiatanTanggal < todayWib) {
    return c.json({ error: "Kegiatan yang sudah lewat tidak dapat diedit" }, 400);
  }
  // Cegah eskalasi scope wilayah oleh admin_desa / admin_kelompok
  const nextDesaId = session.role === "admin_daerah"
    ? (desaId !== undefined ? (desaId ? Number(desaId) : null) : undefined)
    : undefined;
  const nextKelompokId = session.role === "admin_daerah"
    ? (kelompokId !== undefined ? (kelompokId ? Number(kelompokId) : null) : undefined)
    : undefined;
  await db.update(kegiatan).set({ judul: judul !== undefined ? String(judul).trim() : undefined, deskripsi, tanggal, tanggalSelesai: tanggalSelesai !== undefined ? (tanggalSelesai || null) : undefined, jam, jamMulai: jamMulai !== undefined ? (jamMulai || jam || null) : undefined, jamSelesai: jamSelesai !== undefined ? (jamSelesai || null) : undefined, lokasi, desaId: nextDesaId, kelompokId: nextKelompokId, kategoriAcara, kategoriCustom, lat: lat !== undefined ? (lat != null && lat !== "" ? Number(lat) : null) : undefined, lng: lng !== undefined ? (lng != null && lng !== "" ? Number(lng) : null) : undefined, radiusM: radiusM !== undefined ? Number(radiusM) : undefined, gpsRequired: gpsRequired !== undefined ? (gpsRequired ? 1 : 0) : undefined, openBeforeMinutes: openBeforeMinutes !== undefined ? Number(openBeforeMinutes) : undefined, ...targetFilters } as any).where(eq(kegiatan.id, id));
  // Replace peserta if provided
  if (pesertaCheck.provided) {
    const peserta = pesertaCheck.peserta;
    await db.delete(kegiatanPeserta).where(eq(kegiatanPeserta.kegiatanId, id));
    if (peserta.length > 0) {
      await db.insert(kegiatanPeserta).values(peserta.map((p) => {
        const targetDesaId = p.desaId ? Number(p.desaId) : null;
        const targetKelompokId = p.kelompokId ? Number(p.kelompokId) : null;
        const pending = needsApproval(session, targetDesaId, targetKelompokId);
        return {
          id: crypto.randomUUID(),
          kegiatanId: id,
          generusId: p.generusId || null,
          kelompokId: targetKelompokId,
          desaId: targetDesaId,
          status: pending ? "pending" as const : "approved" as const,
          requestedBy: session.userId,
          approvedBy: pending ? null : session.userId,
        };
      }));
    }
  }
  return c.json({ success: true });
});

r.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const session = c.get("user" as any) as any;
  if (!isAdminRole(session.role)) return c.json({ error: "Hanya admin yang dapat menghapus kegiatan" }, 403);
  const db = getDb(c.env);
  const existing: any = await db.query.kegiatan.findFirst({ where: and(eq(kegiatan.id, id), isNull(kegiatan.deletedAt)) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && (!session.desaId || existing.desaId !== session.desaId)) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && (!session.kelompokId || existing.kelompokId !== session.kelompokId)) return c.json({ error: "Forbidden" }, 403);
  const nowIso = new Date().toISOString();
  await db.update(kegiatan).set({ deletedAt: nowIso } as any).where(eq(kegiatan.id, id));
  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "kegiatan_soft_delete",
      userId: session.userId,
      targetId: id,
      details: { judul: existing.judul, tanggal: existing.tanggal },
    });
  } catch {}
  return c.json({ success: true, softDeleted: true });
});

// GET /undangan-masuk — daftar undangan pending untuk admin yang login
r.get("/undangan-masuk", async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  // Find peserta entries where the target matches the admin's scope and status is pending
  const conditions: any[] = [eq(kegiatanPeserta.status, "pending")];
  if (session.role === "admin_desa" && session.desaId) {
    conditions.push(eq(kegiatanPeserta.desaId, session.desaId));
  } else if (session.role === "admin_kelompok" && session.kelompokId) {
    conditions.push(eq(kegiatanPeserta.kelompokId, session.kelompokId));
  } else if (session.role === "admin_kelompok" && session.desaId) {
    // Also show desa-level undangan for kelompok admin
    conditions.push(or(eq(kegiatanPeserta.kelompokId, session.kelompokId), eq(kegiatanPeserta.desaId, session.desaId)));
  }
  const rows = await db.select({
    pesertaId: kegiatanPeserta.id,
    kegiatanId: kegiatanPeserta.kegiatanId,
    desaId: kegiatanPeserta.desaId,
    kelompokId: kegiatanPeserta.kelompokId,
    requestedBy: kegiatanPeserta.requestedBy,
    createdAt: kegiatanPeserta.createdAt,
    kegiatanJudul: kegiatan.judul,
    kegiatanTanggal: kegiatan.tanggal,
    kegiatanJam: kegiatan.jam,
    kegiatanLokasi: kegiatan.lokasi,
    desaNama: desa.nama,
    kelompokNama: kelompok.nama,
  }).from(kegiatanPeserta)
    .leftJoin(kegiatan, eq(kegiatanPeserta.kegiatanId, kegiatan.id))
    .leftJoin(desa, eq(kegiatanPeserta.desaId, desa.id))
    .leftJoin(kelompok, eq(kegiatanPeserta.kelompokId, kelompok.id))
    .where(and(...conditions))
    .orderBy(sql`${kegiatanPeserta.createdAt} DESC`);
  return c.json(rows);
});

// PUT /:id/peserta/:pesertaId/approve — approve undangan
r.put("/:id/peserta/:pesertaId/approve", async (c) => {
  const pesertaId = c.req.param("pesertaId");
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const existing: any = await db.query.kegiatanPeserta.findFirst({ where: eq(kegiatanPeserta.id, pesertaId) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (existing.status !== "pending") return c.json({ error: "Sudah diproses" }, 400);
  // Verify the admin has authority to approve this
  if (session.role === "admin_desa" && existing.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && existing.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  await db.update(kegiatanPeserta).set({ status: "approved", approvedBy: session.userId, updatedAt: new Date().toISOString() }).where(eq(kegiatanPeserta.id, pesertaId));
  return c.json({ success: true });
});

// PUT /:id/peserta/:pesertaId/reject — tolak undangan
r.put("/:id/peserta/:pesertaId/reject", async (c) => {
  const pesertaId = c.req.param("pesertaId");
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const catatan = body.catatan || null;
  const db = getDb(c.env);
  const existing: any = await db.query.kegiatanPeserta.findFirst({ where: eq(kegiatanPeserta.id, pesertaId) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (existing.status !== "pending") return c.json({ error: "Sudah diproses" }, 400);
  if (session.role === "admin_desa" && existing.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && existing.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  await db.update(kegiatanPeserta).set({ status: "rejected", approvedBy: session.userId, catatan, updatedAt: new Date().toISOString() }).where(eq(kegiatanPeserta.id, pesertaId));
  return c.json({ success: true });
});

export default r;
