import { Hono } from "hono";
import { eq, and, desc, or, like } from "drizzle-orm";
import { lapak, users } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireFeatureEnabled } from "../utils/featureFlags";
import { requireAuth, type JWTPayload } from "../middleware/auth";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());
r.use("/*", requireFeatureEnabled("lapak"));

const VALID_KATEGORI = ["kuliner", "jasa", "desain_foto", "les_privat", "fashion", "lainnya"] as const;
type LapakKategori = (typeof VALID_KATEGORI)[number];

function isAdminRole(role: string): boolean {
  return ["admin_daerah", "admin_desa", "admin_kelompok"].includes(role);
}

function isAdminDaerah(role: string): boolean {
  return role === "admin_daerah";
}

// ── GET /api/lapak ──
r.get("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const q = (c.req.query("q") || "").trim();
  const kategori = c.req.query("kategori");
  const mine = c.req.query("mine") === "1" || c.req.query("mine") === "true";
  const isDaerah = isAdminDaerah(session.role);
  const allowHidden = isDaerah && (c.req.query("includeHidden") === "1" || c.req.query("includeHidden") === "true");

  const conds: any[] = [];
  if (kategori && (VALID_KATEGORI as readonly string[]).includes(kategori)) {
    conds.push(eq(lapak.kategori, kategori as LapakKategori));
  }
  if (mine) {
    conds.push(eq(lapak.authorId, session.userId));
  }
  if (q) {
    conds.push(
      or(
        like(lapak.namaUsaha, `%${q}%`),
        like(lapak.deskripsi, `%${q}%`),
        like(lapak.lokasi, `%${q}%`),
        like(lapak.hargaMulai, `%${q}%`),
      ),
    );
  }
  if (!allowHidden) {
    conds.push(or(eq(lapak.hidden, 0), eq(lapak.authorId, session.userId)));
  }

  const where = conds.length ? and(...conds) : undefined;
  const rows = await db
    .select({
      id: lapak.id,
      namaUsaha: lapak.namaUsaha,
      kategori: lapak.kategori,
      deskripsi: lapak.deskripsi,
      hargaMulai: lapak.hargaMulai,
      lokasi: lapak.lokasi,
      kontak: lapak.kontak,
      foto: lapak.foto,
      authorId: lapak.authorId,
      authorName: users.name,
      authorRole: users.role,
      hidden: lapak.hidden,
      createdAt: lapak.createdAt,
      updatedAt: lapak.updatedAt,
    })
    .from(lapak)
    .leftJoin(users, eq(lapak.authorId, users.id))
    .where(where)
    .orderBy(desc(lapak.createdAt))
    .limit(100);

  return c.json({
    data: rows.map((row) => ({
      ...row,
      isOwner: row.authorId === session.userId,
    })),
    total: rows.length,
  });
});

// ── POST /api/lapak ──
r.post("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const body: any = await c.req.json().catch(() => ({}));

  const namaUsaha = String(body.namaUsaha ?? "").trim();
  const deskripsi = String(body.deskripsi ?? "").trim();
  const lokasi = String(body.lokasi ?? "").trim();
  const kontak = String(body.kontak ?? "").trim();
  const hargaMulai = body.hargaMulai ? String(body.hargaMulai).trim() : null;
  const foto = body.foto ? String(body.foto).trim() : null;
  const kategoriRaw = String(body.kategori ?? "lainnya");
  const kategori: LapakKategori = (VALID_KATEGORI as readonly string[]).includes(kategoriRaw)
    ? (kategoriRaw as LapakKategori)
    : "lainnya";

  if (namaUsaha.length < 2) return c.json({ error: "Nama usaha/jasa minimal 2 karakter" }, 400);
  if (deskripsi.length < 5) return c.json({ error: "Deskripsi minimal 5 karakter" }, 400);
  if (lokasi.length < 2) return c.json({ error: "Lokasi wajib diisi" }, 400);
  if (kontak.length < 5) return c.json({ error: "Kontak (WA/Telp/IG) wajib diisi" }, 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const isDaerah = isAdminDaerah(session.role);
  const initialHidden = isDaerah ? 0 : 1;

  await db.insert(lapak).values({
    id,
    namaUsaha: namaUsaha.slice(0, 120),
    kategori,
    deskripsi: deskripsi.slice(0, 1500),
    hargaMulai: hargaMulai ? hargaMulai.slice(0, 80) : null,
    lokasi: lokasi.slice(0, 140),
    kontak: kontak.slice(0, 140),
    foto: foto ? foto.slice(0, 500) : null,
    authorId: session.userId,
    hidden: initialHidden,
    createdAt: now,
    updatedAt: now,
  });

  return c.json({ id, ok: true, pendingApproval: !isDaerah }, 201);
});

// ── PATCH /api/lapak/:id ──
r.patch("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(lapak).where(eq(lapak.id, id)).limit(1);
  if (!existing) return c.json({ error: "Lapak tidak ditemukan" }, 404);

  const isAdmin = isAdminRole(session.role);
  if (existing.authorId !== session.userId && !isAdmin) {
    return c.json({ error: "Anda tidak memiliki izin mengubah lapak ini" }, 403);
  }

  const body: any = await c.req.json().catch(() => ({}));
  const updates: Record<string, any> = { updatedAt: new Date().toISOString() };

  if (body.namaUsaha !== undefined) {
    const v = String(body.namaUsaha).trim();
    if (v.length < 2) return c.json({ error: "Nama usaha minimal 2 karakter" }, 400);
    updates.namaUsaha = v.slice(0, 120);
  }
  if (body.kategori !== undefined && (VALID_KATEGORI as readonly string[]).includes(String(body.kategori))) {
    updates.kategori = String(body.kategori);
  }
  if (body.deskripsi !== undefined) {
    const v = String(body.deskripsi).trim();
    if (v.length < 5) return c.json({ error: "Deskripsi minimal 5 karakter" }, 400);
    updates.deskripsi = v.slice(0, 1500);
  }
  if (body.hargaMulai !== undefined) {
    updates.hargaMulai = body.hargaMulai ? String(body.hargaMulai).trim().slice(0, 80) : null;
  }
  if (body.lokasi !== undefined) {
    const v = String(body.lokasi).trim();
    if (v.length < 2) return c.json({ error: "Lokasi wajib diisi" }, 400);
    updates.lokasi = v.slice(0, 140);
  }
  if (body.kontak !== undefined) {
    const v = String(body.kontak).trim();
    if (v.length < 5) return c.json({ error: "Kontak wajib diisi" }, 400);
    updates.kontak = v.slice(0, 140);
  }
  if (body.foto !== undefined) {
    updates.foto = body.foto ? String(body.foto).trim().slice(0, 500) : null;
  }

  await db.update(lapak).set(updates).where(eq(lapak.id, id));
  return c.json({ ok: true });
});

// ── POST /api/lapak/:id/toggle-hide (admin daerah only — approve / sembunyikan) ──
r.post("/:id/toggle-hide", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminDaerah(session.role)) return c.json({ error: "Hanya Admin Daerah yang dapat menyetujui atau menyembunyikan lapak warga" }, 403);
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(lapak).where(eq(lapak.id, id)).limit(1);
  if (!existing) return c.json({ error: "Lapak tidak ditemukan" }, 404);

  const nextHidden = existing.hidden ? 0 : 1;
  await db.update(lapak).set({ hidden: nextHidden, updatedAt: new Date().toISOString() }).where(eq(lapak.id, id));
  return c.json({ ok: true, hidden: nextHidden });
});

// ── DELETE /api/lapak/:id ──
r.delete("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");
  const [existing] = await db.select().from(lapak).where(eq(lapak.id, id)).limit(1);
  if (!existing) return c.json({ error: "Lapak tidak ditemukan" }, 404);

  const isAdmin = isAdminRole(session.role);
  if (existing.authorId !== session.userId && !isAdmin) {
    return c.json({ error: "Anda tidak memiliki izin menghapus lapak ini" }, 403);
  }

  await db.delete(lapak).where(eq(lapak.id, id));
  return c.json({ ok: true });
});

export default r;
