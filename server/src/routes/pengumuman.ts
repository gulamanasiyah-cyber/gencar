import { Hono } from "hono";
import { eq, and, or, desc, isNull, sql } from "drizzle-orm";
import { pengumuman, pengumumanReads, pengumumanVotes, users, desa, kelompok, generus } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth, type JWTPayload } from "../middleware/auth";
import { normalizeExpiresAtToUtc } from "../../../shared/validation";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());

function isAdminRole(role: string): boolean {
  return ["admin_daerah", "admin_desa", "admin_kelompok"].includes(role);
}

type RawOption = { id: string; label: string };

function parseOptions(raw: string | null | undefined): RawOption[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.label === "string" && x.label.trim())
      .map((x, idx) => ({ id: String(x.id || `opt_${idx + 1}`), label: String(x.label).trim() }));
  } catch {
    return [];
  }
}

function buildPollSummary(
  options: RawOption[],
  votes: { optionId: string; userId: string }[],
  myUserId: string
) {
  const voterSet = new Set<string>();
  const myVoteSet = new Set<string>();
  const countByOpt = new Map<string, number>();

  for (const v of votes) {
    voterSet.add(v.userId);
    if (v.userId === myUserId) myVoteSet.add(v.optionId);
    countByOpt.set(v.optionId, (countByOpt.get(v.optionId) || 0) + 1);
  }

  const totalVoters = voterSet.size;
  const totalVotes = votes.length;

  const pollResults = options.map((opt) => {
    const count = countByOpt.get(opt.id) || 0;
    const percent = totalVoters > 0 ? Math.round((count / totalVoters) * 100) : 0;
    return {
      id: opt.id,
      label: opt.label,
      votes: count,
      percent,
      votedByMe: myVoteSet.has(opt.id),
    };
  });

  return {
    pollResults,
    totalVoters,
    totalVotes,
    myVoteOptionIds: Array.from(myVoteSet),
  };
}

// ── GET /api/pengumuman ──
r.get("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const tipe = c.req.query("tipe"); // pengumuman | polling
  const includeExpired = c.req.query("includeExpired") === "1" && isAdminRole(session.role);
  const limit = Math.min(50, Math.max(1, Number(c.req.query("limit") || "30")));
  const isAdmin = isAdminRole(session.role);

  // Resolve member desaId & kelompokId if not on JWT
  let userDesaId: number | null = session.desaId ?? null;
  let userKelompokId: number | null = session.kelompokId ?? null;
  if (!isAdmin && (userDesaId == null || userKelompokId == null)) {
    const uRow = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
    if (uRow?.generusId) {
      const gRow = await db.query.generus.findFirst({ where: eq(generus.id, uRow.generusId) });
      if (gRow) {
        userDesaId = gRow.desaId ?? userDesaId;
        userKelompokId = gRow.kelompokId ?? userKelompokId;
      }
    }
  }

  const conds: any[] = [];
  if (tipe === "pengumuman" || tipe === "polling") {
    conds.push(eq(pengumuman.tipe, tipe));
  }

  if (session.role === "admin_daerah") {
    // Admin daerah melihat semua
  } else if (session.role === "admin_desa" && userDesaId != null) {
    conds.push(or(isNull(pengumuman.desaId), eq(pengumuman.desaId, userDesaId)));
  } else {
    // admin_kelompok & member: Daerah + Desa mereka (tanpa kelompok spesifik) + Kelompok mereka
    const scopeOpts: any[] = [and(isNull(pengumuman.desaId), isNull(pengumuman.kelompokId))];
    if (userDesaId != null) {
      scopeOpts.push(and(eq(pengumuman.desaId, userDesaId), isNull(pengumuman.kelompokId)));
    }
    if (userKelompokId != null) {
      scopeOpts.push(eq(pengumuman.kelompokId, userKelompokId));
    }
    conds.push(or(...scopeOpts));
  }

  const where = conds.length ? and(...conds) : undefined;
  const rows = await db
    .select({
      id: pengumuman.id,
      tipe: pengumuman.tipe,
      judul: pengumuman.judul,
      isi: pengumuman.isi,
      kategori: pengumuman.kategori,
      pinned: pengumuman.pinned,
      desaId: pengumuman.desaId,
      kelompokId: pengumuman.kelompokId,
      pollOptions: pengumuman.pollOptions,
      pollAllowMultiple: pengumuman.pollAllowMultiple,
      expiresAt: pengumuman.expiresAt,
      authorId: pengumuman.authorId,
      authorName: users.name,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
      createdAt: pengumuman.createdAt,
      updatedAt: pengumuman.updatedAt,
    })
    .from(pengumuman)
    .leftJoin(users, eq(pengumuman.authorId, users.id))
    .leftJoin(desa, eq(pengumuman.desaId, desa.id))
    .leftJoin(kelompok, eq(pengumuman.kelompokId, kelompok.id))
    .where(where)
    .orderBy(desc(pengumuman.pinned), desc(pengumuman.createdAt));

  const now = Date.now();
  const filtered = rows
    .filter((row) => {
      if (includeExpired || !row.expiresAt) return true;
      const exp = Date.parse(row.expiresAt);
      if (isNaN(exp)) return true;
      // Keep expired polls visible for 7 days as "ditutup", hide expired announcements
      if (row.tipe === "polling") return exp + 7 * 86400000 >= now;
      return exp >= now;
    })
    .slice(0, limit);

  const [allReads, allVotes] = await Promise.all([
    db.select({ pengumumanId: pengumumanReads.pengumumanId, userId: pengumumanReads.userId }).from(pengumumanReads),
    db.select({ pengumumanId: pengumumanVotes.pengumumanId, optionId: pengumumanVotes.optionId, userId: pengumumanVotes.userId }).from(pengumumanVotes),
  ]);

  const readsByItem = new Map<string, Set<string>>();
  for (const rd of allReads) {
    let set = readsByItem.get(rd.pengumumanId);
    if (!set) {
      set = new Set();
      readsByItem.set(rd.pengumumanId, set);
    }
    set.add(rd.userId);
  }

  const votesByItem = new Map<string, { optionId: string; userId: string }[]>();
  for (const vt of allVotes) {
    let arr = votesByItem.get(vt.pengumumanId);
    if (!arr) {
      arr = [];
      votesByItem.set(vt.pengumumanId, arr);
    }
    arr.push({ optionId: vt.optionId, userId: vt.userId });
  }

  const data = filtered.map((row) => {
    const readSet = readsByItem.get(row.id);
    const options = parseOptions(row.pollOptions);
    const votes = votesByItem.get(row.id) || [];
    const pollStats = row.tipe === "polling" ? buildPollSummary(options, votes, session.userId) : null;
    const isClosed = row.expiresAt ? Date.parse(row.expiresAt) < now : false;
    const scopeLabel = row.kelompokNama
      ? `Kelompok ${row.kelompokNama}`
      : row.desaNama
      ? `Desa ${row.desaNama}`
      : "Daerah Cengkareng";

    return {
      id: row.id,
      tipe: row.tipe,
      judul: row.judul,
      isi: row.isi,
      kategori: row.kategori,
      pinned: row.pinned === 1,
      desaId: row.desaId,
      kelompokId: row.kelompokId,
      scopeLabel,
      pollAllowMultiple: row.pollAllowMultiple === 1,
      pollOptions: options,
      pollResults: pollStats?.pollResults ?? [],
      totalVoters: pollStats?.totalVoters ?? 0,
      myVoteOptionIds: pollStats?.myVoteOptionIds ?? [],
      expiresAt: row.expiresAt,
      isClosed,
      authorId: row.authorId,
      authorName: row.authorName || "Pengurus",
      readCount: readSet ? readSet.size : 0,
      isReadByMe: readSet ? readSet.has(session.userId) : false,
      canEdit: session.role === "admin_daerah" || (isAdmin && row.authorId === session.userId),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  return c.json({ data, total: data.length });
});

// ── POST /api/pengumuman ──
r.post("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session.role)) {
    return c.json({ error: "Hanya pengurus yang dapat membuat pengumuman atau polling" }, 403);
  }

  const db = getDb(c.env);
  const body: any = await c.req.json().catch(() => ({}));
  const tipe = body.tipe === "polling" ? "polling" : "pengumuman";
  const judul = String(body.judul || "").trim();
  const isi = String(body.isi || "").trim();
  const kategori = ["info", "penting", "kegiatan"].includes(body.kategori) ? body.kategori : "info";
  const pinned = body.pinned ? 1 : 0;
  const pollAllowMultiple = body.pollAllowMultiple ? 1 : 0;

  if (judul.length < 3 || judul.length > 140) {
    return c.json({ error: "Judul harus 3–140 karakter" }, 400);
  }
  if (isi.length < 5 || isi.length > 4000) {
    return c.json({ error: "Isi pengumuman/deskripsi polling minimal 5 karakter" }, 400);
  }

  let pollOptionsJson: string | null = null;
  if (tipe === "polling") {
    const rawOpts: string[] = Array.isArray(body.pollOptions)
      ? body.pollOptions.map((x: any) => (typeof x === "string" ? x.trim() : String(x?.label || "").trim())).filter(Boolean)
      : [];
    if (rawOpts.length < 2 || rawOpts.length > 6) {
      return c.json({ error: "Polling harus memiliki 2 sampai 6 pilihan jawaban" }, 400);
    }
    const opts: RawOption[] = rawOpts.map((label, idx) => ({ id: `opt_${idx + 1}`, label: label.slice(0, 120) }));
    pollOptionsJson = JSON.stringify(opts);
  }

  // Enforce wilayah scope by role
  let targetDesaId: number | null = body.desaId ? Number(body.desaId) : null;
  let targetKelompokId: number | null = body.kelompokId ? Number(body.kelompokId) : null;
  if (session.role === "admin_desa") {
    targetDesaId = session.desaId ?? null;
  } else if (session.role === "admin_kelompok") {
    targetDesaId = session.desaId ?? null;
    targetKelompokId = session.kelompokId ?? null;
  }

  let expiresAt: string | null = null;
  if (typeof body.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.expiresAt.trim())) {
    expiresAt = normalizeExpiresAtToUtc(body.expiresAt.trim());
  }

  const id = crypto.randomUUID();
  await db.insert(pengumuman).values({
    id,
    tipe,
    judul,
    isi,
    kategori,
    pinned,
    desaId: targetDesaId,
    kelompokId: targetKelompokId,
    pollOptions: pollOptionsJson,
    pollAllowMultiple,
    expiresAt,
    authorId: session.userId,
  } as any);

  return c.json({ success: true, id }, 201);
});

// ── PATCH /api/pengumuman/:id ──
r.patch("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session.role)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const id = c.req.param("id");
  const db = getDb(c.env);
  const existing = await db.query.pengumuman.findFirst({ where: eq(pengumuman.id, id) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);

  if (session.role !== "admin_daerah" && existing.authorId !== session.userId) {
    return c.json({ error: "Hanya pembuat atau Admin Daerah yang dapat mengubah" }, 403);
  }

  const body: any = await c.req.json().catch(() => ({}));
  const updates: Record<string, unknown> = { updatedAt: sql`(datetime('now'))` };

  if (body.judul !== undefined) {
    const j = String(body.judul).trim();
    if (j.length < 3 || j.length > 140) return c.json({ error: "Judul harus 3–140 karakter" }, 400);
    updates.judul = j;
  }
  if (body.isi !== undefined) {
    const t = String(body.isi).trim();
    if (t.length < 5) return c.json({ error: "Isi minimal 5 karakter" }, 400);
    updates.isi = t;
  }
  if (body.kategori !== undefined && ["info", "penting", "kegiatan"].includes(body.kategori)) {
    updates.kategori = body.kategori;
  }
  if (body.pinned !== undefined) {
    updates.pinned = body.pinned ? 1 : 0;
  }
  if (body.pollAllowMultiple !== undefined) {
    updates.pollAllowMultiple = body.pollAllowMultiple ? 1 : 0;
  }
  if (body.expiresAt !== undefined) {
    if (!body.expiresAt) updates.expiresAt = null;
    else if (typeof body.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.expiresAt.trim())) {
      updates.expiresAt = normalizeExpiresAtToUtc(body.expiresAt.trim());
    }
  }
  if (existing.tipe === "polling" && Array.isArray(body.pollOptions)) {
    const prevOpts = parseOptions(existing.pollOptions);
    const nextOpts: RawOption[] = body.pollOptions
      .map((x: any, idx: number) => {
        const label = typeof x === "string" ? x.trim() : String(x?.label || "").trim();
        const optId = typeof x === "object" && x?.id ? String(x.id) : prevOpts[idx]?.id || `opt_${idx + 1}`;
        return { id: optId, label: label.slice(0, 120) };
      })
      .filter((o: RawOption) => o.label.length > 0);
    if (nextOpts.length >= 2 && nextOpts.length <= 6) {
      updates.pollOptions = JSON.stringify(nextOpts);
    }
  }

  await db.update(pengumuman).set(updates as any).where(eq(pengumuman.id, id));
  return c.json({ success: true });
});

// ── DELETE /api/pengumuman/:id ──
r.delete("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session.role)) return c.json({ error: "Forbidden" }, 403);

  const id = c.req.param("id");
  const db = getDb(c.env);
  const existing = await db.query.pengumuman.findFirst({ where: eq(pengumuman.id, id) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);

  if (session.role !== "admin_daerah" && existing.authorId !== session.userId) {
    return c.json({ error: "Hanya pembuat atau Admin Daerah yang dapat menghapus" }, 403);
  }

  await db.delete(pengumuman).where(eq(pengumuman.id, id));
  return c.json({ success: true });
});

// ── POST /api/pengumuman/:id/read ──
r.post("/:id/read", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const id = c.req.param("id");
  const db = getDb(c.env);

  const existing = await db.query.pengumumanReads.findFirst({
    where: and(eq(pengumumanReads.pengumumanId, id), eq(pengumumanReads.userId, session.userId)),
  });
  if (!existing) {
    await db
      .insert(pengumumanReads)
      .values({ id: crypto.randomUUID(), pengumumanId: id, userId: session.userId })
      .catch(() => {});
  }
  return c.json({ success: true });
});

// ── POST /api/pengumuman/:id/vote ──
r.post("/:id/vote", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const id = c.req.param("id");
  const db = getDb(c.env);

  const existing = await db.query.pengumuman.findFirst({ where: eq(pengumuman.id, id) });
  if (!existing) return c.json({ error: "Polling tidak ditemukan" }, 404);
  if (existing.tipe !== "polling") return c.json({ error: "Bukan postingan polling" }, 400);
  if (existing.expiresAt && Date.parse(existing.expiresAt) < Date.now()) {
    return c.json({ error: "Polling sudah ditutup" }, 400);
  }

  const options = parseOptions(existing.pollOptions);
  const validOptIds = new Set(options.map((o) => o.id));
  const body: any = await c.req.json().catch(() => ({}));
  const rawSelected: string[] = Array.isArray(body.optionIds)
    ? body.optionIds.map(String)
    : body.optionId
    ? [String(body.optionId)]
    : [];

  const uniqueSelected = Array.from(new Set(rawSelected)).filter((oid) => validOptIds.has(oid));
  if (uniqueSelected.length === 0) {
    return c.json({ error: "Pilih minimal 1 opsi yang valid" }, 400);
  }
  if (existing.pollAllowMultiple !== 1 && uniqueSelected.length > 1) {
    return c.json({ error: "Polling ini hanya memperbolehkan 1 pilihan" }, 400);
  }

  // Replace user's existing votes for this poll
  await db
    .delete(pengumumanVotes)
    .where(and(eq(pengumumanVotes.pengumumanId, id), eq(pengumumanVotes.userId, session.userId)));

  await db.insert(pengumumanVotes).values(
    uniqueSelected.map((optionId) => ({
      id: crypto.randomUUID(),
      pengumumanId: id,
      optionId,
      userId: session.userId,
    }))
  );

  // Also mark as read automatically
  const readHit = await db.query.pengumumanReads.findFirst({
    where: and(eq(pengumumanReads.pengumumanId, id), eq(pengumumanReads.userId, session.userId)),
  });
  if (!readHit) {
    await db
      .insert(pengumumanReads)
      .values({ id: crypto.randomUUID(), pengumumanId: id, userId: session.userId })
      .catch(() => {});
  }

  const allVotes = await db
    .select({ optionId: pengumumanVotes.optionId, userId: pengumumanVotes.userId })
    .from(pengumumanVotes)
    .where(eq(pengumumanVotes.pengumumanId, id));

  const summary = buildPollSummary(options, allVotes, session.userId);
  return c.json({ success: true, ...summary });
});

export default r;
