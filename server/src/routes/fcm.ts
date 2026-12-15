import { Hono } from "hono";
import { and, eq, inArray } from "drizzle-orm";
import { fcmTokens, generus, users } from "../../../shared/schema";
import { requireAuth, requireRole, type JWTPayload } from "../middleware/auth";
import { getDb } from "../utils/db";
import { isFcmConfigured, sendFcmToTokens } from "../utils/fcm";

type Env = {
  DB: D1Database;
  JWT_SECRET?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_VAPID_KEY?: string;
  FIREBASE_WEB_API_KEY?: string;
  FIREBASE_WEB_AUTH_DOMAIN?: string;
  FIREBASE_WEB_PROJECT_ID?: string;
  FIREBASE_WEB_MESSAGING_SENDER_ID?: string;
  FIREBASE_WEB_APP_ID?: string;
  [k: string]: unknown;
};

const r = new Hono<{ Bindings: Env }>();

function getPublicFirebaseWebConfig(env: Env) {
  const apiKey = typeof env.FIREBASE_WEB_API_KEY === "string" ? env.FIREBASE_WEB_API_KEY.trim() : "";
  const authDomain = typeof env.FIREBASE_WEB_AUTH_DOMAIN === "string" ? env.FIREBASE_WEB_AUTH_DOMAIN.trim() : "";
  const projectId =
    (typeof env.FIREBASE_WEB_PROJECT_ID === "string" ? env.FIREBASE_WEB_PROJECT_ID.trim() : "") ||
    (typeof env.FIREBASE_PROJECT_ID === "string" ? env.FIREBASE_PROJECT_ID.trim() : "");
  const messagingSenderId =
    typeof env.FIREBASE_WEB_MESSAGING_SENDER_ID === "string" ? env.FIREBASE_WEB_MESSAGING_SENDER_ID.trim() : "";
  const appId = typeof env.FIREBASE_WEB_APP_ID === "string" ? env.FIREBASE_WEB_APP_ID.trim() : "";

  if (!apiKey || !projectId || !messagingSenderId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
    projectId,
    messagingSenderId,
    appId,
  };
}

// GET /api/fcm/status — cek konfigurasi FCM server & status registrasi user
r.get("/status", requireAuth(), async (c) => {
  const session = c.get("user" as never) as JWTPayload;
  const db = getDb(c.env);

  const rows = await db
    .select({ id: fcmTokens.id })
    .from(fcmTokens)
    .where(eq(fcmTokens.userId, session.userId));

  const vapidKey =
    typeof c.env.FIREBASE_VAPID_KEY === "string" && c.env.FIREBASE_VAPID_KEY.trim()
      ? c.env.FIREBASE_VAPID_KEY.trim()
      : null;

  return c.json({
    configured: isFcmConfigured(c.env as Record<string, unknown>),
    registered: rows.length > 0,
    tokenCount: rows.length,
    vapidKey,
    firebaseConfig: getPublicFirebaseWebConfig(c.env),
  });
});

// POST /api/fcm/register — daftarkan atau perbarui token FCM perangkat user
r.post("/register", requireAuth(), async (c) => {
  const session = c.get("user" as never) as JWTPayload;
  const body = (await c.req.json().catch(() => ({}))) as {
    token?: unknown;
    platform?: unknown;
    phone?: unknown;
  };

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || token.length < 10 || token.length > 4096) {
    return c.json({ error: "Token notifikasi tidak valid" }, 400);
  }

  const platform =
    typeof body.platform === "string" && body.platform.trim()
      ? body.platform.trim().slice(0, 64)
      : "web";

  const db = getDb(c.env);

  let generusId: string | null = session.generusId ?? null;
  if (!generusId) {
    const userRow = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { generusId: true },
    });
    generusId = userRow?.generusId ?? null;
  }

  let phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!phone && generusId) {
    const genRow = await db.query.generus.findFirst({
      where: eq(generus.id, generusId),
      columns: { noTelp: true },
    });
    phone = genRow?.noTelp?.trim() ?? "";
  }

  const nowIso = new Date().toISOString();
  const existing = await db.query.fcmTokens.findFirst({
    where: eq(fcmTokens.token, token),
    columns: { id: true },
  });

  if (existing) {
    await db
      .update(fcmTokens)
      .set({
        userId: session.userId,
        generusId,
        phone,
        platform,
        updatedAt: nowIso,
      })
      .where(eq(fcmTokens.token, token));
  } else {
    await db.insert(fcmTokens).values({
      id: crypto.randomUUID(),
      userId: session.userId,
      generusId,
      phone,
      token,
      platform,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return c.json({ success: true, registered: true });
});

// DELETE /api/fcm/unregister — hapus token perangkat (atau semua token user jika token tidak dikirim)
r.delete("/unregister", requireAuth(), async (c) => {
  const session = c.get("user" as never) as JWTPayload;
  const body = (await c.req.json().catch(() => ({}))) as { token?: unknown };
  const token = typeof body.token === "string" ? body.token.trim() : "";

  const db = getDb(c.env);

  if (token) {
    await db
      .delete(fcmTokens)
      .where(and(eq(fcmTokens.userId, session.userId), eq(fcmTokens.token, token)));
  } else {
    await db.delete(fcmTokens).where(eq(fcmTokens.userId, session.userId));
  }

  return c.json({ success: true, unregistered: true });
});

// POST /api/fcm/test — kirim notifikasi tes ke perangkat admin_daerah pemanggil
r.post("/test", requireAuth(), requireRole(["admin_daerah"]), async (c) => {
  const session = c.get("user" as never) as JWTPayload;

  if (!isFcmConfigured(c.env as Record<string, unknown>)) {
    return c.json(
      {
        success: false,
        sent: 0,
        failed: 0,
        skipped: true,
        reason: "fcm_not_configured",
        error: "FCM belum dikonfigurasi di server.",
      },
      400
    );
  }

  const db = getDb(c.env);
  const rows = await db
    .select({ token: fcmTokens.token })
    .from(fcmTokens)
    .where(eq(fcmTokens.userId, session.userId));

  const tokens = rows.map((row) => row.token).filter(Boolean);
  if (tokens.length === 0) {
    return c.json(
      {
        success: false,
        sent: 0,
        failed: 0,
        error: "Belum ada perangkat terdaftar. Aktifkan notifikasi pada perangkat ini terlebih dahulu.",
      },
      400
    );
  }

  const result = await sendFcmToTokens(c.env as Record<string, unknown>, tokens, {
    title: "Tes Notifikasi GENCAR",
    body: `Notifikasi push berhasil terkirim untuk ${session.name || "Admin Daerah"}.`,
    data: {
      type: "test",
      url: "/?tab=kegiatan",
    },
  });

  if (result.invalidTokens.length > 0) {
    await db.delete(fcmTokens).where(inArray(fcmTokens.token, result.invalidTokens));
  }

  return c.json({
    success: result.sent > 0,
    sent: result.sent,
    failed: result.failed,
    invalidTokensRemoved: result.invalidTokens.length,
  });
});

export default r;
