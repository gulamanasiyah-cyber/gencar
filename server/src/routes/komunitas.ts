import { Hono } from "hono";
import { eq, and, desc, or, like, sql } from "drizzle-orm";
import {
  komunitasGrup,
  komunitasMembers,
  ajakBareng,
  ajakBarengPeserta,
  generus,
  users,
  desa,
  kelompok,
} from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireFeatureEnabled } from "../utils/featureFlags";
import { requireAuth, type JWTPayload } from "../middleware/auth";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());
r.use("/*", requireFeatureEnabled("komunitas"));

const VALID_GRUP_KAT = ["olahraga", "kajian", "kreatif_it", "bisnis", "perantauan", "wilayah", "hobi", "lainnya"] as const;
const VALID_AJAK_KAT = ["olahraga", "nebeng", "belajar", "nongkrong", "kajian", "lainnya"] as const;

function isAdminRole(role: string): boolean {
  return ["admin_daerah", "admin_desa", "admin_kelompok"].includes(role);
}

function isAdminDaerah(role: string): boolean {
  return role === "admin_daerah";
}

function parseHobiList(raw?: string | null): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x).toLowerCase().trim()).filter(Boolean);
    } catch {
      // fall through
    }
  }
  return trimmed
    .split(",")
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean);
}

// ═══════════════════════════════════════════════════════
// 1. PINTU MASUK GRUP WA & LINGKAR MINAT
// ═══════════════════════════════════════════════════════

r.get("/grup", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const q = (c.req.query("q") || "").trim();
  const kategori = c.req.query("kategori");
  const isDaerah = isAdminDaerah(session.role);
  const includeInactive = isDaerah && (c.req.query("includeInactive") === "1" || c.req.query("includeInactive") === "true");

  // Ambil hobi user saat ini untuk rekomendasi "Cocok dengan hobimu"
  let myHobbies: string[] = [];
  if (session.generusId) {
    const [meRow] = await db
      .select({ hobi: generus.hobi })
      .from(generus)
      .where(eq(generus.id, session.generusId))
      .limit(1);
    myHobbies = parseHobiList(meRow?.hobi);
  }
  const myHobbySet = new Set(myHobbies);

  const conds: any[] = [];
  if (!includeInactive) conds.push(eq(komunitasGrup.active, 1));
  if (kategori && (VALID_GRUP_KAT as readonly string[]).includes(kategori)) {
    conds.push(eq(komunitasGrup.kategori, kategori as any));
  }
  if (q) {
    conds.push(
      or(
        like(komunitasGrup.nama, `%${q}%`),
        like(komunitasGrup.deskripsi, `%${q}%`),
        like(komunitasGrup.picNama, `%${q}%`),
        like(komunitasGrup.lokasiRutin, `%${q}%`),
      ),
    );
  }

  const rows = await db
    .select({
      id: komunitasGrup.id,
      nama: komunitasGrup.nama,
      kategori: komunitasGrup.kategori,
      deskripsi: komunitasGrup.deskripsi,
      jadwalRutin: komunitasGrup.jadwalRutin,
      lokasiRutin: komunitasGrup.lokasiRutin,
      picNama: komunitasGrup.picNama,
      picKontak: komunitasGrup.picKontak,
      waLink: komunitasGrup.waLink,
      hobiTag: komunitasGrup.hobiTag,
      desaId: komunitasGrup.desaId,
      desaNama: desa.nama,
      active: komunitasGrup.active,
      createdAt: komunitasGrup.createdAt,
    })
    .from(komunitasGrup)
    .leftJoin(desa, eq(komunitasGrup.desaId, desa.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(komunitasGrup.createdAt));

  const allMembers = await db
    .select({ grupId: komunitasMembers.grupId, userId: komunitasMembers.userId })
    .from(komunitasMembers);

  const countMap = new Map<string, number>();
  const joinedSet = new Set<string>();
  for (const m of allMembers) {
    countMap.set(m.grupId, (countMap.get(m.grupId) || 0) + 1);
    if (m.userId === session.userId) joinedSet.add(m.grupId);
  }

  const enriched = rows.map((row) => ({
    ...row,
    memberCount: countMap.get(row.id) || 0,
    joined: joinedSet.has(row.id),
    isMatchHobi: Boolean(row.hobiTag && myHobbySet.has(row.hobiTag.toLowerCase())),
  }));

  // Urutkan yang cocok hobi & sudah gabung di atas
  enriched.sort((a, b) => Number(b.isMatchHobi) - Number(a.isMatchHobi) || b.memberCount - a.memberCount);

  return c.json({ data: enriched, myHobbies });
});

r.post("/grup", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminDaerah(session.role)) return c.json({ error: "Hanya Admin Daerah yang dapat membuat grup komunitas" }, 403);
  const db = getDb(c.env);
  const body: any = await c.req.json().catch(() => ({}));

  const nama = String(body.nama ?? "").trim();
  const deskripsi = String(body.deskripsi ?? "").trim();
  const kategoriRaw = String(body.kategori ?? "hobi");
  const kategori = (VALID_GRUP_KAT as readonly string[]).includes(kategoriRaw) ? (kategoriRaw as any) : "hobi";

  if (nama.length < 2) return c.json({ error: "Nama komunitas wajib diisi" }, 400);
  if (deskripsi.length < 5) return c.json({ error: "Deskripsi singkat wajib diisi" }, 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.insert(komunitasGrup).values({
    id,
    nama: nama.slice(0, 120),
    kategori,
    deskripsi: deskripsi.slice(0, 1000),
    jadwalRutin: body.jadwalRutin ? String(body.jadwalRutin).trim().slice(0, 120) : null,
    lokasiRutin: body.lokasiRutin ? String(body.lokasiRutin).trim().slice(0, 140) : null,
    picNama: body.picNama ? String(body.picNama).trim().slice(0, 100) : null,
    picKontak: body.picKontak ? String(body.picKontak).trim().slice(0, 80) : null,
    waLink: body.waLink ? String(body.waLink).trim().slice(0, 300) : null,
    hobiTag: body.hobiTag ? String(body.hobiTag).trim().toLowerCase().slice(0, 40) : null,
    desaId: body.desaId ? Number(body.desaId) : null,
    active: body.active === 0 || body.active === false ? 0 : 1,
    createdBy: session.userId,
    createdAt: now,
    updatedAt: now,
  });

  return c.json({ id, ok: true }, 201);
});

r.patch("/grup/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session.role)) return c.json({ error: "Hanya admin" }, 403);
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(komunitasGrup).where(eq(komunitasGrup.id, id)).limit(1);
  if (!existing) return c.json({ error: "Komunitas tidak ditemukan" }, 404);

  const body: any = await c.req.json().catch(() => ({}));
  const updates: Record<string, any> = { updatedAt: new Date().toISOString() };

  if (body.nama !== undefined) updates.nama = String(body.nama).trim().slice(0, 120);
  if (body.kategori !== undefined && (VALID_GRUP_KAT as readonly string[]).includes(String(body.kategori))) {
    updates.kategori = String(body.kategori);
  }
  if (body.deskripsi !== undefined) updates.deskripsi = String(body.deskripsi).trim().slice(0, 1000);
  if (body.jadwalRutin !== undefined) updates.jadwalRutin = body.jadwalRutin ? String(body.jadwalRutin).trim().slice(0, 120) : null;
  if (body.lokasiRutin !== undefined) updates.lokasiRutin = body.lokasiRutin ? String(body.lokasiRutin).trim().slice(0, 140) : null;
  if (body.picNama !== undefined) updates.picNama = body.picNama ? String(body.picNama).trim().slice(0, 100) : null;
  if (body.picKontak !== undefined) updates.picKontak = body.picKontak ? String(body.picKontak).trim().slice(0, 80) : null;
  if (body.waLink !== undefined) updates.waLink = body.waLink ? String(body.waLink).trim().slice(0, 300) : null;
  if (body.hobiTag !== undefined) updates.hobiTag = body.hobiTag ? String(body.hobiTag).trim().toLowerCase().slice(0, 40) : null;
  if (body.active !== undefined) updates.active = body.active ? 1 : 0;

  await db.update(komunitasGrup).set(updates).where(eq(komunitasGrup.id, id));
  return c.json({ ok: true });
});

r.delete("/grup/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminDaerah(session.role)) return c.json({ error: "Hanya Admin Daerah yang dapat menghapus grup komunitas" }, 403);
  const db = getDb(c.env);
  const id = c.req.param("id");
  await db.delete(komunitasGrup).where(eq(komunitasGrup.id, id));
  return c.json({ ok: true });
});

r.post("/grup/:id/toggle-join", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const grupId = c.req.param("id");

  const [grup] = await db.select({ id: komunitasGrup.id }).from(komunitasGrup).where(eq(komunitasGrup.id, grupId)).limit(1);
  if (!grup) return c.json({ error: "Komunitas tidak ditemukan" }, 404);

  const [existing] = await db
    .select({ id: komunitasMembers.id })
    .from(komunitasMembers)
    .where(and(eq(komunitasMembers.grupId, grupId), eq(komunitasMembers.userId, session.userId)))
    .limit(1);

  let joined = false;
  if (existing) {
    await db.delete(komunitasMembers).where(eq(komunitasMembers.id, existing.id));
    joined = false;
  } else {
    await db.insert(komunitasMembers).values({
      id: crypto.randomUUID(),
      grupId,
      userId: session.userId,
      createdAt: new Date().toISOString(),
    });
    joined = true;
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(komunitasMembers)
    .where(eq(komunitasMembers.grupId, grupId));

  return c.json({ ok: true, joined, memberCount: Number(count || 0) });
});

// ═══════════════════════════════════════════════════════
// 2. PAPAN AJAK BARENG (MINI EVENT / MABAR / NEBENG)
// ═══════════════════════════════════════════════════════

r.get("/ajak", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const q = (c.req.query("q") || "").trim();
  const kategori = c.req.query("kategori");
  const includePast = c.req.query("includePast") === "1" || c.req.query("includePast") === "true";

  const conds: any[] = [];
  if (kategori && (VALID_AJAK_KAT as readonly string[]).includes(kategori)) {
    conds.push(eq(ajakBareng.kategori, kategori as any));
  }
  if (q) {
    conds.push(
      or(
        like(ajakBareng.judul, `%${q}%`),
        like(ajakBareng.deskripsi, `%${q}%`),
        like(ajakBareng.lokasi, `%${q}%`),
      ),
    );
  }

  const rows = await db
    .select({
      id: ajakBareng.id,
      judul: ajakBareng.judul,
      kategori: ajakBareng.kategori,
      deskripsi: ajakBareng.deskripsi,
      tanggal: ajakBareng.tanggal,
      jam: ajakBareng.jam,
      lokasi: ajakBareng.lokasi,
      kuota: ajakBareng.kuota,
      kontakWa: ajakBareng.kontakWa,
      authorId: ajakBareng.authorId,
      authorName: users.name,
      status: ajakBareng.status,
      createdAt: ajakBareng.createdAt,
    })
    .from(ajakBareng)
    .leftJoin(users, eq(ajakBareng.authorId, users.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(ajakBareng.tanggal), desc(ajakBareng.createdAt))
    .limit(80);

  const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const filteredRows = includePast ? rows : rows.filter((row) => row.tanggal >= todayWib);

  const allPeserta = await db
    .select({
      ajakId: ajakBarengPeserta.ajakId,
      userId: ajakBarengPeserta.userId,
      name: users.name,
    })
    .from(ajakBarengPeserta)
    .leftJoin(users, eq(ajakBarengPeserta.userId, users.id));

  const pesertaMap = new Map<string, { userId: string; name: string }[]>();
  for (const p of allPeserta) {
    const arr = pesertaMap.get(p.ajakId) || [];
    arr.push({ userId: p.userId, name: p.name || "Warga" });
    pesertaMap.set(p.ajakId, arr);
  }

  const data = filteredRows.map((row) => {
    const peserta = pesertaMap.get(row.id) || [];
    return {
      ...row,
      peserta,
      pesertaCount: peserta.length,
      joined: peserta.some((p) => p.userId === session.userId),
      isOwner: row.authorId === session.userId,
      isPast: row.tanggal < todayWib,
    };
  });

  return c.json({ data });
});

r.post("/ajak", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const body: any = await c.req.json().catch(() => ({}));

  const judul = String(body.judul ?? "").trim();
  const deskripsi = String(body.deskripsi ?? "").trim();
  const tanggal = String(body.tanggal ?? "").trim();
  const lokasi = String(body.lokasi ?? "").trim();
  const kontakWa = String(body.kontakWa ?? "").trim();
  const kuota = Math.min(50, Math.max(2, Number(body.kuota || 6)));
  const kategoriRaw = String(body.kategori ?? "lainnya");
  const kategori = (VALID_AJAK_KAT as readonly string[]).includes(kategoriRaw) ? (kategoriRaw as any) : "lainnya";

  if (judul.length < 3) return c.json({ error: "Judul ajakan minimal 3 karakter" }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return c.json({ error: "Tanggal wajib diisi (YYYY-MM-DD)" }, 400);
  if (lokasi.length < 2) return c.json({ error: "Lokasi wajib diisi" }, 400);
  if (kontakWa.length < 5) return c.json({ error: "Kontak WA wajib diisi" }, 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.insert(ajakBareng).values({
    id,
    judul: judul.slice(0, 120),
    kategori,
    deskripsi: (deskripsi || judul).slice(0, 1000),
    tanggal,
    jam: body.jam ? String(body.jam).trim().slice(0, 20) : null,
    lokasi: lokasi.slice(0, 140),
    kuota,
    kontakWa: kontakWa.slice(0, 80),
    authorId: session.userId,
    status: "open",
    createdAt: now,
    updatedAt: now,
  });

  // Pembuat ajakan otomatis masuk sebagai peserta pertama
  await db.insert(ajakBarengPeserta).values({
    id: crypto.randomUUID(),
    ajakId: id,
    userId: session.userId,
    createdAt: now,
  });

  return c.json({ id, ok: true }, 201);
});

r.patch("/ajak/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(ajakBareng).where(eq(ajakBareng.id, id)).limit(1);
  if (!existing) return c.json({ error: "Ajakan tidak ditemukan" }, 404);
  if (existing.authorId !== session.userId && !isAdminRole(session.role)) {
    return c.json({ error: "Tidak memiliki izin" }, 403);
  }

  const body: any = await c.req.json().catch(() => ({}));
  const updates: Record<string, any> = { updatedAt: new Date().toISOString() };
  if (body.status === "open" || body.status === "closed") updates.status = body.status;
  if (body.judul !== undefined) updates.judul = String(body.judul).trim().slice(0, 120);
  if (body.deskripsi !== undefined) updates.deskripsi = String(body.deskripsi).trim().slice(0, 1000);
  if (body.lokasi !== undefined) updates.lokasi = String(body.lokasi).trim().slice(0, 140);
  if (body.jam !== undefined) updates.jam = body.jam ? String(body.jam).trim().slice(0, 20) : null;
  if (body.kuota !== undefined) updates.kuota = Math.min(50, Math.max(2, Number(body.kuota || 6)));

  await db.update(ajakBareng).set(updates).where(eq(ajakBareng.id, id));
  return c.json({ ok: true });
});

r.delete("/ajak/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(ajakBareng).where(eq(ajakBareng.id, id)).limit(1);
  if (!existing) return c.json({ error: "Ajakan tidak ditemukan" }, 404);
  if (existing.authorId !== session.userId && !isAdminRole(session.role)) {
    return c.json({ error: "Tidak memiliki izin" }, 403);
  }
  await db.delete(ajakBareng).where(eq(ajakBareng.id, id));
  return c.json({ ok: true });
});

r.post("/ajak/:id/toggle-join", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const ajakId = c.req.param("id");

  const [item] = await db.select().from(ajakBareng).where(eq(ajakBareng.id, ajakId)).limit(1);
  if (!item) return c.json({ error: "Ajakan tidak ditemukan" }, 404);

  const [existing] = await db
    .select({ id: ajakBarengPeserta.id })
    .from(ajakBarengPeserta)
    .where(and(eq(ajakBarengPeserta.ajakId, ajakId), eq(ajakBarengPeserta.userId, session.userId)))
    .limit(1);

  if (existing) {
    await db.delete(ajakBarengPeserta).where(eq(ajakBarengPeserta.id, existing.id));
    return c.json({ ok: true, joined: false });
  }

  if (item.status !== "open") return c.json({ error: "Ajakan ini sudah ditutup" }, 400);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(ajakBarengPeserta)
    .where(eq(ajakBarengPeserta.ajakId, ajakId));

  if (Number(count || 0) >= item.kuota) {
    return c.json({ error: "Kuota peserta sudah penuh" }, 400);
  }

  await db.insert(ajakBarengPeserta).values({
    id: crypto.randomUUID(),
    ajakId,
    userId: session.userId,
    createdAt: new Date().toISOString(),
  });

  return c.json({ ok: true, joined: true });
});

// ═══════════════════════════════════════════════════════
// 3. DIREKTORI KENALAN SE-MINAT (PRIVASI AMAN — TANPA NO HP/ALAMAT)
// ═══════════════════════════════════════════════════════

r.get("/kenalan", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const q = (c.req.query("q") || "").trim().toLowerCase();
  const hobiFilter = (c.req.query("hobi") || "").trim().toLowerCase();
  const kategoriMudaMudi = (c.req.query("kategoriMudaMudi") || "").trim().toLowerCase();

  let myHobbies: string[] = [];
  if (session.generusId) {
    const [meRow] = await db
      .select({ hobi: generus.hobi })
      .from(generus)
      .where(eq(generus.id, session.generusId))
      .limit(1);
    myHobbies = parseHobiList(meRow?.hobi);
  }
  const myHobbySet = new Set(myHobbies);

  const rows = await db
    .select({
      id: generus.id,
      nama: generus.nama,
      foto: generus.foto,
      avatarId: generus.avatarId,
      jenisKelamin: generus.jenisKelamin,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
      kategoriMudaMudi: generus.kategoriMudaMudi,
      asalDaerah: generus.asalDaerah,
      pendidikan: generus.pendidikan,
      pekerjaan: generus.pekerjaan,
      hobi: generus.hobi,
    })
    .from(generus)
    .leftJoin(desa, eq(generus.desaId, desa.id))
    .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
    .where(
      and(
        eq(generus.isGenerus, 1),
        sql`${generus.id} NOT IN (SELECT generus_id FROM users WHERE generus_id IS NOT NULL AND role IN ('admin_daerah', 'admin_desa', 'admin_kelompok'))`,
      ),
    )
    .limit(200);

  let mapped = rows
    .filter((row) => row.id !== session.generusId)
    .map((row) => {
      const hobbies = parseHobiList(row.hobi);
      const sharedHobbies = hobbies.filter((h) => myHobbySet.has(h));
      return {
        id: row.id,
        nama: row.nama,
        foto: row.foto,
        avatarId: row.avatarId,
        jenisKelamin: row.jenisKelamin === "L" ? "cowok" : row.jenisKelamin === "P" ? "cewek" : null,
        desaNama: row.desaNama || "—",
        kelompokNama: row.kelompokNama || "—",
        kategoriMudaMudi: row.kategoriMudaMudi || "pribumi",
        asalDaerah: row.asalDaerah,
        pendidikan: row.pendidikan,
        pekerjaan: row.pekerjaan,
        hobbies,
        sharedHobbies,
      };
    });

  if (hobiFilter && hobiFilter !== "semua") {
    mapped = mapped.filter((m) => m.hobbies.includes(hobiFilter));
  }
  if (kategoriMudaMudi === "pribumi" || kategoriMudaMudi === "perantauan") {
    mapped = mapped.filter((m) => m.kategoriMudaMudi === kategoriMudaMudi);
  }
  if (q) {
    mapped = mapped.filter(
      (m) =>
        m.nama.toLowerCase().includes(q) ||
        m.desaNama.toLowerCase().includes(q) ||
        m.kelompokNama.toLowerCase().includes(q) ||
        (m.pekerjaan || "").toLowerCase().includes(q) ||
        (m.asalDaerah || "").toLowerCase().includes(q) ||
        m.hobbies.some((h) => h.includes(q)),
    );
  }

  mapped.sort((a, b) => b.sharedHobbies.length - a.sharedHobbies.length || a.nama.localeCompare(b.nama));

  return c.json({ data: mapped, myHobbies });
});

export default r;
