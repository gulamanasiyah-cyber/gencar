import { Hono } from "hono";
import { eq, desc } from "drizzle-orm";
import { tickets, users } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth, type JWTPayload } from "../middleware/auth";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

r.use("/*", requireAuth());

const ADMIN_ROLES = new Set(["admin_daerah", "admin_desa", "admin_kelompok"]);
const VALID_TYPES = new Set(["bug", "feature"]);
const VALID_PRIORITIES = new Set(["low", "medium", "high"]);
const VALID_STATUSES = new Set(["open", "in_progress", "resolved", "closed"]);

function isAdminRole(role: string): boolean {
  return ADMIN_ROLES.has(role);
}

// ── GET /api/tickets ──
r.get("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const isAdmin = isAdminRole(session.role);

  const statusFilter = (c.req.query("status") || "").trim();
  const typeFilter = (c.req.query("type") || "").trim();
  const q = (c.req.query("q") || "").trim().toLowerCase();

  const baseQuery = db
    .select({
      id: tickets.id,
      userId: tickets.userId,
      generusId: tickets.generusId,
      type: tickets.type,
      title: tickets.title,
      description: tickets.description,
      priority: tickets.priority,
      status: tickets.status,
      screenshotUrl: tickets.screenshotUrl,
      adminNote: tickets.adminNote,
      resolvedBy: tickets.resolvedBy,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
      reporterName: users.name,
      reporterEmail: users.email,
      reporterRole: users.role,
    })
    .from(tickets)
    .leftJoin(users, eq(tickets.userId, users.id));

  const scopedRows = isAdmin
    ? await baseQuery.orderBy(desc(tickets.createdAt))
    : await baseQuery.where(eq(tickets.userId, session.userId)).orderBy(desc(tickets.createdAt));

  const stats = {
    total: scopedRows.length,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
  };

  for (const row of scopedRows) {
    if (row.status === "open") stats.open += 1;
    else if (row.status === "in_progress") stats.inProgress += 1;
    else if (row.status === "resolved") stats.resolved += 1;
    else if (row.status === "closed") stats.closed += 1;
  }

  const items = scopedRows.filter((row) => {
    if (statusFilter && VALID_STATUSES.has(statusFilter) && row.status !== statusFilter) {
      return false;
    }
    if (typeFilter && VALID_TYPES.has(typeFilter) && row.type !== typeFilter) {
      return false;
    }
    if (q) {
      const haystack = [
        row.title,
        row.description,
        row.adminNote || "",
        isAdmin ? row.reporterName || "" : "",
        isAdmin ? row.reporterEmail || "" : "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return c.json({ items, stats });
});

// ── POST /api/tickets ──
r.post("/", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const body: any = await c.req.json().catch(() => null);

  if (!body || typeof body !== "object") {
    return c.json({ error: "Body JSON tidak valid" }, 400);
  }

  const type = String(body.type || "").trim();
  if (!VALID_TYPES.has(type)) {
    return c.json({ error: "Tipe tiket harus 'bug' atau 'feature'" }, 400);
  }

  const title = String(body.title || "").trim();
  if (title.length < 3 || title.length > 150) {
    return c.json({ error: "Judul tiket harus antara 3 hingga 150 karakter" }, 400);
  }

  const description = String(body.description || "").trim();
  if (description.length < 5 || description.length > 3000) {
    return c.json({ error: "Deskripsi tiket harus antara 5 hingga 3000 karakter" }, 400);
  }

  const priority = body.priority !== undefined && body.priority !== null && body.priority !== ""
    ? String(body.priority).trim()
    : "medium";
  if (!VALID_PRIORITIES.has(priority)) {
    return c.json({ error: "Prioritas harus 'low', 'medium', atau 'high'" }, 400);
  }

  let screenshotUrl: string | null = null;
  if (body.screenshotUrl !== undefined && body.screenshotUrl !== null && String(body.screenshotUrl).trim() !== "") {
    const rawUrl = String(body.screenshotUrl).trim();
    if (rawUrl.length > 1000) {
      return c.json({ error: "URL screenshot terlalu panjang" }, 400);
    }
    screenshotUrl = rawUrl;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.insert(tickets).values({
    id,
    userId: session.userId,
    generusId: session.generusId ?? null,
    type: type as "bug" | "feature",
    title,
    description,
    priority: priority as "low" | "medium" | "high",
    status: "open",
    screenshotUrl,
    adminNote: null,
    resolvedBy: null,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await db
    .select({
      id: tickets.id,
      userId: tickets.userId,
      generusId: tickets.generusId,
      type: tickets.type,
      title: tickets.title,
      description: tickets.description,
      priority: tickets.priority,
      status: tickets.status,
      screenshotUrl: tickets.screenshotUrl,
      adminNote: tickets.adminNote,
      resolvedBy: tickets.resolvedBy,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
      reporterName: users.name,
      reporterEmail: users.email,
      reporterRole: users.role,
    })
    .from(tickets)
    .leftJoin(users, eq(tickets.userId, users.id))
    .where(eq(tickets.id, id));

  return c.json({ item: created }, 201);
});

// ── PUT /api/tickets/:id ──
r.put("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");
  const body: any = await c.req.json().catch(() => null);

  if (!body || typeof body !== "object") {
    return c.json({ error: "Body JSON tidak valid" }, 400);
  }

  const existing = await db.query.tickets.findFirst({ where: eq(tickets.id, id) });
  if (!existing) {
    return c.json({ error: "Tiket tidak ditemukan" }, 404);
  }

  const isAdmin = isAdminRole(session.role);
  const isOwner = existing.userId === session.userId;
  const now = new Date().toISOString();

  if (isAdmin) {
    const patch: Record<string, any> = { updatedAt: now };

    if (body.status !== undefined) {
      const nextStatus = String(body.status).trim();
      if (!VALID_STATUSES.has(nextStatus)) {
        return c.json({ error: "Status tiket tidak valid" }, 400);
      }
      patch.status = nextStatus;
      if (nextStatus === "resolved" || nextStatus === "closed") {
        patch.resolvedBy = session.userId;
      } else {
        patch.resolvedBy = null;
      }
    }

    if (body.priority !== undefined) {
      const nextPriority = String(body.priority).trim();
      if (!VALID_PRIORITIES.has(nextPriority)) {
        return c.json({ error: "Prioritas tiket tidak valid" }, 400);
      }
      patch.priority = nextPriority;
    }

    if (body.adminNote !== undefined) {
      if (body.adminNote === null || String(body.adminNote).trim() === "") {
        patch.adminNote = null;
      } else {
        const note = String(body.adminNote).trim();
        if (note.length > 3000) {
          return c.json({ error: "Catatan admin maksimal 3000 karakter" }, 400);
        }
        patch.adminNote = note;
      }
    }

    await db.update(tickets).set(patch).where(eq(tickets.id, id));
  } else {
    if (!isOwner) {
      return c.json({ error: "Tidak memiliki izin mengubah tiket ini" }, 403);
    }
    if (existing.status !== "open") {
      return c.json({ error: "Tiket hanya dapat diubah saat status masih open" }, 400);
    }

    const patch: Record<string, any> = { updatedAt: now };

    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (title.length < 3 || title.length > 150) {
        return c.json({ error: "Judul tiket harus antara 3 hingga 150 karakter" }, 400);
      }
      patch.title = title;
    }

    if (body.description !== undefined) {
      const description = String(body.description).trim();
      if (description.length < 5 || description.length > 3000) {
        return c.json({ error: "Deskripsi tiket harus antara 5 hingga 3000 karakter" }, 400);
      }
      patch.description = description;
    }

    if (body.priority !== undefined) {
      const priority = String(body.priority).trim();
      if (!VALID_PRIORITIES.has(priority)) {
        return c.json({ error: "Prioritas harus 'low', 'medium', atau 'high'" }, 400);
      }
      patch.priority = priority;
    }

    if (body.screenshotUrl !== undefined) {
      if (body.screenshotUrl === null || String(body.screenshotUrl).trim() === "") {
        patch.screenshotUrl = null;
      } else {
        const rawUrl = String(body.screenshotUrl).trim();
        if (rawUrl.length > 1000) {
          return c.json({ error: "URL screenshot terlalu panjang" }, 400);
        }
        patch.screenshotUrl = rawUrl;
      }
    }

    await db.update(tickets).set(patch).where(eq(tickets.id, id));
  }

  const [updated] = await db
    .select({
      id: tickets.id,
      userId: tickets.userId,
      generusId: tickets.generusId,
      type: tickets.type,
      title: tickets.title,
      description: tickets.description,
      priority: tickets.priority,
      status: tickets.status,
      screenshotUrl: tickets.screenshotUrl,
      adminNote: tickets.adminNote,
      resolvedBy: tickets.resolvedBy,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
      reporterName: users.name,
      reporterEmail: users.email,
      reporterRole: users.role,
    })
    .from(tickets)
    .leftJoin(users, eq(tickets.userId, users.id))
    .where(eq(tickets.id, id));

  return c.json({ item: updated });
});

// ── DELETE /api/tickets/:id ──
r.delete("/:id", async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  const db = getDb(c.env);
  const id = c.req.param("id");

  const existing = await db.query.tickets.findFirst({ where: eq(tickets.id, id) });
  if (!existing) {
    return c.json({ error: "Tiket tidak ditemukan" }, 404);
  }

  const isSuperAdmin = session.role === "admin_daerah";
  const isOwner = existing.userId === session.userId;

  if (!isSuperAdmin) {
    if (!isOwner) {
      return c.json({ error: "Tidak memiliki izin menghapus tiket ini" }, 403);
    }
    if (existing.status !== "open") {
      return c.json({ error: "Tiket yang sudah diproses tidak dapat dihapus" }, 400);
    }
  }

  await db.delete(tickets).where(eq(tickets.id, id));
  return c.json({ success: true, id });
});

export default r;
