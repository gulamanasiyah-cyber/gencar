import { Hono } from "hono";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { modalPopups, modalPopupViews, users } from "../../../shared/schema";
import releasePopupsData from "../../../shared/releasePopups.json";
import { getDb } from "../utils/db";
import { requireAuth, type JWTPayload } from "../middleware/auth";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());

interface ReleasePopupSeed {
  id: string;
  targetAudience: "admin" | "member";
  title: string;
  content: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  isActive?: boolean;
  startAt?: string | null;
  endAt?: string | null;
}

let releaseSyncedInIsolate = false;

async function syncReleasePopupsFromJson(env: Env, force = false): Promise<number> {
  if (releaseSyncedInIsolate && !force) return 0;
  const seeds = (Array.isArray(releasePopupsData) ? releasePopupsData : []) as ReleasePopupSeed[];
  let inserted = 0;
  for (const item of seeds) {
    if (!item?.id || !item.title || !item.content) continue;
    if (item.targetAudience !== "admin" && item.targetAudience !== "member") continue;
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO modal_popups
        (id, title, content, image_url, cta_label, cta_url, target_audience, is_active, start_at, end_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now'), datetime('now'))`,
    )
      .bind(
        String(item.id).trim(),
        String(item.title).trim().slice(0, 160),
        String(item.content).trim().slice(0, 4000),
        item.imageUrl ? String(item.imageUrl).trim().slice(0, 500) : null,
        item.ctaLabel ? String(item.ctaLabel).trim().slice(0, 60) : null,
        item.ctaUrl ? String(item.ctaUrl).trim().slice(0, 500) : null,
        item.targetAudience,
        item.isActive === false ? 0 : 1,
        item.startAt ? String(item.startAt).trim().slice(0, 40) : null,
        item.endAt ? String(item.endAt).trim().slice(0, 40) : null,
      )
      .run();
    if ((res.meta?.changes ?? 0) > 0) inserted += 1;
  }
  releaseSyncedInIsolate = true;
  return inserted;
}

const ADMIN_ROLES = ["admin_daerah", "admin_desa", "admin_kelompok"] as const;
const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLES);
const VALID_AUDIENCES = new Set(["admin", "member"]);

function isAdminRole(role: string): boolean {
  return ADMIN_ROLE_SET.has(role);
}

function isWithinSchedule(startAt: string | null | undefined, endAt: string | null | undefined): boolean {
  const nowMs = Date.now();
  if (startAt) {
    const startMs = Date.parse(startAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (endAt) {
    const endMs = Date.parse(endAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  return true;
}

function sanitizeOptionalString(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

// ── GET /api/popups/active?audience=admin|member ──
// Mengembalikan popup aktif yang BELUM dilihat oleh user yang sedang login
r.get("/active", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const audience = (c.req.query("audience") || "").trim().toLowerCase();

  if (!VALID_AUDIENCES.has(audience)) {
    return c.json({ error: "Parameter audience harus 'admin' atau 'member'" }, 400);
  }

  // Pastikan portal cocok dengan role user
  if (audience === "admin" && !isAdminRole(session.role)) {
    return c.json({ items: [] });
  }
  if (audience === "member" && session.role !== "generus") {
    return c.json({ items: [] });
  }

  await syncReleasePopupsFromJson(c.env);
  const db = getDb(c.env);

  const activeRows = await db
    .select()
    .from(modalPopups)
    .where(and(eq(modalPopups.targetAudience, audience as "admin" | "member"), eq(modalPopups.isActive, 1)))
    .orderBy(desc(modalPopups.createdAt));

  if (activeRows.length === 0) {
    return c.json({ items: [] });
  }

  const seenRows = await db
    .select({ popupId: modalPopupViews.popupId })
    .from(modalPopupViews)
    .where(eq(modalPopupViews.userId, session.userId));

  const seenSet = new Set(seenRows.map((row) => row.popupId));

  const unseen = activeRows.filter(
    (p) => !seenSet.has(p.id) && isWithinSchedule(p.startAt, p.endAt),
  );

  return c.json({ items: unseen });
});

// ── POST /api/popups/:id/seen ──
// Mencatat bahwa user yang sedang login sudah melihat popup ini
r.post("/:id/seen", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const popupId = c.req.param("id");
  const db = getDb(c.env);

  const [popup] = await db.select().from(modalPopups).where(eq(modalPopups.id, popupId)).limit(1);
  if (!popup) {
    return c.json({ error: "Popup tidak ditemukan" }, 404);
  }

  // Cegah pencatatan silang audience
  if (popup.targetAudience === "admin" && !isAdminRole(session.role)) {
    return c.json({ error: "Akses ditolak" }, 403);
  }
  if (popup.targetAudience === "member" && session.role !== "generus") {
    return c.json({ error: "Akses ditolak" }, 403);
  }

  const viewId = crypto.randomUUID();
  await c.env.DB.prepare(
    "INSERT OR IGNORE INTO modal_popup_views (id, popup_id, user_id, viewed_at) VALUES (?, ?, ?, datetime('now'))",
  )
    .bind(viewId, popupId, session.userId)
    .run();

  return c.json({ ok: true, popupId, userId: session.userId });
});

// ── POST /api/popups/sync-releases (Admin Daerah: sinkronisasi ulang dari shared/releasePopups.json) ──
r.post("/sync-releases", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat menyinkronkan popup rilis" }, 403);
  }
  const inserted = await syncReleasePopupsFromJson(c.env, true);
  return c.json({ ok: true, inserted });
});

// ── GET /api/popups (Admin Daerah: daftar semua popup + statistik pembaca) ──
r.get("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mengelola modal popup" }, 403);
  }

  await syncReleasePopupsFromJson(c.env);
  const audienceParam = (c.req.query("audience") || "").trim().toLowerCase();
  const db = getDb(c.env);

  const rows = VALID_AUDIENCES.has(audienceParam)
    ? await db
        .select()
        .from(modalPopups)
        .where(eq(modalPopups.targetAudience, audienceParam as "admin" | "member"))
        .orderBy(desc(modalPopups.createdAt))
    : await db.select().from(modalPopups).orderBy(desc(modalPopups.createdAt));

  // Hitung total target user per audience (yang aktif dan belum dihapus)
  const [adminCountRes, memberCountRes, viewCountsRes] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM users WHERE role IN ('admin_daerah','admin_desa','admin_kelompok') AND deleted_at IS NULL",
    ).first<{ cnt: number }>(),
    c.env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM users WHERE role = 'generus' AND deleted_at IS NULL",
    ).first<{ cnt: number }>(),
    c.env.DB.prepare(
      "SELECT popup_id, COUNT(*) as cnt FROM modal_popup_views GROUP BY popup_id",
    ).all<{ popup_id: string; cnt: number }>(),
  ]);

  const adminTotal = Number(adminCountRes?.cnt ?? 0);
  const memberTotal = Number(memberCountRes?.cnt ?? 0);
  const viewMap = new Map<string, number>();
  for (const row of viewCountsRes.results ?? []) {
    viewMap.set(row.popup_id, Number(row.cnt ?? 0));
  }

  const items = rows.map((p) => {
    const viewCount = viewMap.get(p.id) ?? 0;
    const targetTotal = p.targetAudience === "admin" ? adminTotal : memberTotal;
    return {
      ...p,
      viewCount,
      targetTotal,
    };
  });

  return c.json({
    items,
    totals: {
      adminUsers: adminTotal,
      memberUsers: memberTotal,
    },
  });
});

// ── POST /api/popups (Admin Daerah: buat popup baru) ──
r.post("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat membuat modal popup" }, 403);
  }

  const body = await c.req.json().catch(() => ({} as any));
  const title = sanitizeOptionalString(body.title, 160);
  const content = sanitizeOptionalString(body.content, 4000);
  const targetAudience = String(body.targetAudience || "").trim().toLowerCase();

  if (!title) return c.json({ error: "Judul popup wajib diisi" }, 400);
  if (!content) return c.json({ error: "Isi pesan popup wajib diisi" }, 400);
  if (!VALID_AUDIENCES.has(targetAudience)) {
    return c.json({ error: "Target harus 'admin' atau 'member'" }, 400);
  }

  const imageUrl = sanitizeOptionalString(body.imageUrl, 500);
  const ctaLabel = sanitizeOptionalString(body.ctaLabel, 60);
  const ctaUrl = sanitizeOptionalString(body.ctaUrl, 500);
  const startAt = sanitizeOptionalString(body.startAt, 40);
  const endAt = sanitizeOptionalString(body.endAt, 40);
  const isActive = body.isActive === false || body.isActive === 0 ? 0 : 1;

  const db = getDb(c.env);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.insert(modalPopups).values({
    id,
    title,
    content,
    imageUrl,
    ctaLabel,
    ctaUrl,
    targetAudience: targetAudience as "admin" | "member",
    isActive,
    startAt,
    endAt,
    createdBy: session.userId,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  return c.json({ item: created }, 201);
});

// ── PUT /api/popups/:id (Admin Daerah: edit popup) ──
r.put("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mengubah modal popup" }, 403);
  }

  const id = c.req.param("id");
  const db = getDb(c.env);
  const [existing] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  if (!existing) {
    return c.json({ error: "Popup tidak ditemukan" }, 404);
  }

  const body = await c.req.json().catch(() => ({} as any));
  const updates: Partial<typeof modalPopups.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };

  if (body.title !== undefined) {
    const title = sanitizeOptionalString(body.title, 160);
    if (!title) return c.json({ error: "Judul popup wajib diisi" }, 400);
    updates.title = title;
  }
  if (body.content !== undefined) {
    const content = sanitizeOptionalString(body.content, 4000);
    if (!content) return c.json({ error: "Isi pesan popup wajib diisi" }, 400);
    updates.content = content;
  }
  if (body.targetAudience !== undefined) {
    const targetAudience = String(body.targetAudience).trim().toLowerCase();
    if (!VALID_AUDIENCES.has(targetAudience)) {
      return c.json({ error: "Target harus 'admin' atau 'member'" }, 400);
    }
    updates.targetAudience = targetAudience as "admin" | "member";
  }
  if (body.imageUrl !== undefined) updates.imageUrl = sanitizeOptionalString(body.imageUrl, 500);
  if (body.ctaLabel !== undefined) updates.ctaLabel = sanitizeOptionalString(body.ctaLabel, 60);
  if (body.ctaUrl !== undefined) updates.ctaUrl = sanitizeOptionalString(body.ctaUrl, 500);
  if (body.startAt !== undefined) updates.startAt = sanitizeOptionalString(body.startAt, 40);
  if (body.endAt !== undefined) updates.endAt = sanitizeOptionalString(body.endAt, 40);
  if (body.isActive !== undefined) {
    updates.isActive = body.isActive === false || body.isActive === 0 ? 0 : 1;
  }

  await db.update(modalPopups).set(updates).where(eq(modalPopups.id, id));
  const [updated] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  return c.json({ item: updated });
});

// ── DELETE /api/popups/:id (Admin Daerah: hapus popup) ──
r.delete("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat menghapus modal popup" }, 403);
  }

  const id = c.req.param("id");
  const db = getDb(c.env);
  const [existing] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  if (!existing) {
    return c.json({ error: "Popup tidak ditemukan" }, 404);
  }

  await db.delete(modalPopups).where(eq(modalPopups.id, id));
  return c.json({ ok: true });
});

// ── GET /api/popups/:id/views (Admin Daerah: daftar user yang sudah & belum melihat) ──
r.get("/:id/views", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat melihat status pembaca" }, 403);
  }

  const id = c.req.param("id");
  const db = getDb(c.env);
  const [popup] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  if (!popup) {
    return c.json({ error: "Popup tidak ditemukan" }, 404);
  }

  const targetRoles = popup.targetAudience === "admin" ? [...ADMIN_ROLES] : ["generus"];

  const [allTargetUsers, viewRows] = await Promise.all([
    db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(and(inArray(users.role, targetRoles as any), sql`${users.deletedAt} IS NULL`)),
    db
      .select({
        userId: modalPopupViews.userId,
        viewedAt: modalPopupViews.viewedAt,
      })
      .from(modalPopupViews)
      .where(eq(modalPopupViews.popupId, id)),
  ]);

  const viewTimeMap = new Map<string, string>();
  for (const v of viewRows) {
    viewTimeMap.set(v.userId, v.viewedAt);
  }

  const seenUsers: { userId: string; name: string; email: string; role: string; viewedAt: string }[] = [];
  const unseenUsers: { userId: string; name: string; email: string; role: string }[] = [];

  for (const u of allTargetUsers) {
    const viewedAt = viewTimeMap.get(u.userId);
    if (viewedAt) {
      seenUsers.push({ ...u, viewedAt });
    } else {
      unseenUsers.push(u);
    }
  }

  seenUsers.sort((a, b) => (b.viewedAt || "").localeCompare(a.viewedAt || ""));
  unseenUsers.sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  return c.json({
    popup,
    totalTarget: allTargetUsers.length,
    seenCount: seenUsers.length,
    unseenCount: unseenUsers.length,
    seenUsers,
    unseenUsers,
  });
});

// ── POST /api/popups/:id/reset-views (Admin Daerah: reset catatan dilihat agar tampil ulang) ──
r.post("/:id/reset-views", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mereset pembaca popup" }, 403);
  }

  const id = c.req.param("id");
  const db = getDb(c.env);
  const [popup] = await db.select().from(modalPopups).where(eq(modalPopups.id, id)).limit(1);
  if (!popup) {
    return c.json({ error: "Popup tidak ditemukan" }, 404);
  }

  await db.delete(modalPopupViews).where(eq(modalPopupViews.popupId, id));
  return c.json({ ok: true });
});

export default r;
