import { Hono } from "hono";
import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { appErrors } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { extractToken, requireAuth, verifyToken, type JWTPayload } from "../middleware/auth";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

function safeSlice(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

export function buildErrorFingerprint(source: string, message: string, route?: string | null): string {
  const normMsg = message
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b\d{4,}\b/g, "<num>")
    .slice(0, 180)
    .toLowerCase();
  const normRoute = (route || "").split("?")[0].slice(0, 100).toLowerCase();
  return `${source}:${normRoute}:${normMsg}`.slice(0, 260);
}

export async function recordAppError(
  env: Env,
  input: {
    source: "frontend" | "backend";
    level?: "error" | "warning" | "fatal";
    message: string;
    stack?: string | null;
    route?: string | null;
    httpMethod?: string | null;
    statusCode?: number | null;
    userId?: string | null;
    userRole?: string | null;
    userName?: string | null;
    userAgent?: string | null;
    metaJson?: string | null;
  },
): Promise<string | null> {
  try {
    const cleanMsg = safeSlice(input.message, 600);
    if (!cleanMsg) return null;
    const fp = buildErrorFingerprint(input.source, cleanMsg, input.route);
    const level = input.level === "warning" || input.level === "fatal" ? input.level : "error";

    // Deduplicate against an existing OPEN error with same fingerprint
    const existing: any = await env.DB.prepare(
      `SELECT id FROM app_errors WHERE fingerprint = ? AND status = 'open' ORDER BY last_seen_at DESC LIMIT 1`,
    )
      .bind(fp)
      .first();

    if (existing?.id) {
      await env.DB.prepare(
        `UPDATE app_errors
         SET occurrences = occurrences + 1,
             last_seen_at = datetime('now'),
             stack = COALESCE(?, stack),
             user_id = COALESCE(?, user_id),
             user_role = COALESCE(?, user_role),
             user_name = COALESCE(?, user_name),
             user_agent = COALESCE(?, user_agent),
             meta_json = COALESCE(?, meta_json)
         WHERE id = ?`,
      )
        .bind(
          safeSlice(input.stack, 4000),
          safeSlice(input.userId, 80),
          safeSlice(input.userRole, 40),
          safeSlice(input.userName, 120),
          safeSlice(input.userAgent, 300),
          safeSlice(input.metaJson, 2000),
          existing.id,
        )
        .run();
      return String(existing.id);
    }

    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO app_errors
        (id, fingerprint, source, level, message, stack, route, http_method, status_code,
         user_id, user_role, user_name, user_agent, meta_json, occurrences, status, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'open', datetime('now'), datetime('now'))`,
    )
      .bind(
        id,
        fp,
        input.source,
        level,
        cleanMsg,
        safeSlice(input.stack, 4000),
        safeSlice(input.route, 250),
        safeSlice(input.httpMethod, 12),
        typeof input.statusCode === "number" ? input.statusCode : null,
        safeSlice(input.userId, 80),
        safeSlice(input.userRole, 40),
        safeSlice(input.userName, 120),
        safeSlice(input.userAgent, 300),
        safeSlice(input.metaJson, 2000),
      )
      .run();
    return id;
  } catch (e) {
    console.error("[recordAppError] failed:", e);
    return null;
  }
}

// ── POST /api/errors/report (public/authenticated frontend error ingestion) ──
r.post("/report", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const message = safeSlice(body?.message, 600);
  if (!message) return c.json({ ok: false, error: "message wajib" }, 400);

  let userId: string | null = null;
  let userRole: string | null = null;
  let userName: string | null = null;
  try {
    const token = extractToken(c);
    if (token) {
      const payload: any = await verifyToken(token, c.env);
      if (payload) {
        userId = payload.sub || payload.userId || null;
        userRole = payload.role || null;
        userName = payload.nama || payload.username || null;
      }
    }
  } catch {
    // ignore auth parse failure
  }

  const id = await recordAppError(c.env, {
    source: "frontend",
    level: body?.level === "warning" || body?.level === "fatal" ? body.level : "error",
    message,
    stack: safeSlice(body?.stack, 4000),
    route: safeSlice(body?.route, 250),
    userId,
    userRole,
    userName,
    userAgent: safeSlice(c.req.header("user-agent"), 300),
    metaJson: body?.meta ? safeSlice(JSON.stringify(body.meta), 2000) : null,
  });

  return c.json({ ok: true, id });
});

// ── Admin Daerah Only Endpoints ──
function ensureAdminDaerah(c: any): JWTPayload | null {
  const session = c.get("user" as any) as JWTPayload | undefined;
  if (!session || session.role !== "admin_daerah") return null;
  return session;
}

r.get("/stats", requireAuth(), async (c) => {
  if (!ensureAdminDaerah(c)) return c.json({ error: "Hanya Admin Daerah yang dapat mengakses dashboard error" }, 403);

  const summary: any = await c.env.DB.prepare(
    `SELECT
      COUNT(*) AS totalGroups,
      COALESCE(SUM(occurrences), 0) AS totalEvents,
      SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS openGroups,
      COALESCE(SUM(CASE WHEN status = 'open' THEN occurrences ELSE 0 END), 0) AS openEvents,
      SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolvedGroups,
      SUM(CASE WHEN source = 'frontend' AND status = 'open' THEN 1 ELSE 0 END) AS frontendOpen,
      SUM(CASE WHEN source = 'backend' AND status = 'open' THEN 1 ELSE 0 END) AS backendOpen,
      SUM(CASE WHEN last_seen_at >= datetime('now', '-24 hours') THEN occurrences ELSE 0 END) AS last24hEvents
     FROM app_errors`,
  ).first();

  const daily = await c.env.DB.prepare(
    `SELECT substr(last_seen_at, 1, 10) AS day,
            SUM(CASE WHEN source = 'frontend' THEN occurrences ELSE 0 END) AS frontend,
            SUM(CASE WHEN source = 'backend' THEN occurrences ELSE 0 END) AS backend
     FROM app_errors
     WHERE last_seen_at >= datetime('now', '-14 days')
     GROUP BY substr(last_seen_at, 1, 10)
     ORDER BY day ASC`,
  ).all();

  return c.json({
    summary: {
      totalGroups: Number(summary?.totalGroups ?? 0),
      totalEvents: Number(summary?.totalEvents ?? 0),
      openGroups: Number(summary?.openGroups ?? 0),
      openEvents: Number(summary?.openEvents ?? 0),
      resolvedGroups: Number(summary?.resolvedGroups ?? 0),
      frontendOpen: Number(summary?.frontendOpen ?? 0),
      backendOpen: Number(summary?.backendOpen ?? 0),
      last24hEvents: Number(summary?.last24hEvents ?? 0),
    },
    daily: daily.results || [],
  });
});

r.get("/", requireAuth(), async (c) => {
  if (!ensureAdminDaerah(c)) return c.json({ error: "Hanya Admin Daerah yang dapat mengakses dashboard error" }, 403);

  const status = (c.req.query("status") || "open").trim();
  const source = (c.req.query("source") || "all").trim();
  const q = (c.req.query("q") || "").trim();
  const limit = Math.min(100, Math.max(10, Number(c.req.query("limit") || 50)));

  const db = getDb(c.env);
  const conds: any[] = [];
  if (status === "open" || status === "resolved" || status === "ignored") {
    conds.push(eq(appErrors.status, status));
  }
  if (source === "frontend" || source === "backend") {
    conds.push(eq(appErrors.source, source));
  }
  if (q) {
    const pat = `%${q}%`;
    conds.push(or(like(appErrors.message, pat), like(appErrors.route, pat), like(appErrors.userName, pat)));
  }

  const rows = await db
    .select()
    .from(appErrors)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(appErrors.lastSeenAt))
    .limit(limit);

  return c.json({ items: rows });
});

r.patch("/:id/status", requireAuth(), async (c) => {
  const session = ensureAdminDaerah(c);
  if (!session) return c.json({ error: "Hanya Admin Daerah yang dapat mengubah status error" }, 403);

  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({} as any));
  const nextStatus = body?.status;
  if (nextStatus !== "open" && nextStatus !== "resolved" && nextStatus !== "ignored") {
    return c.json({ error: "Status tidak valid" }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE app_errors
     SET status = ?,
         resolved_by = ?,
         resolved_at = CASE WHEN ? = 'resolved' THEN datetime('now') ELSE NULL END
     WHERE id = ?`,
  )
    .bind(nextStatus, nextStatus === "resolved" ? session.userId : null, nextStatus, id)
    .run();

  return c.json({ ok: true });
});

r.post("/bulk-resolve", requireAuth(), async (c) => {
  const session = ensureAdminDaerah(c);
  if (!session) return c.json({ error: "Hanya Admin Daerah" }, 403);

  const res = await c.env.DB.prepare(
    `UPDATE app_errors
     SET status = 'resolved', resolved_by = ?, resolved_at = datetime('now')
     WHERE status = 'open'`,
  )
    .bind(session.userId)
    .run();

  return c.json({ ok: true, updated: res.meta?.changes ?? 0 });
});

r.delete("/:id", requireAuth(), async (c) => {
  if (!ensureAdminDaerah(c)) return c.json({ error: "Hanya Admin Daerah" }, 403);
  const id = c.req.param("id");
  await c.env.DB.prepare(`DELETE FROM app_errors WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

export default r;
