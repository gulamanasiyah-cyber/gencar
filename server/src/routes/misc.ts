import { Hono } from "hono";
import { eq, and, sql, isNull } from "drizzle-orm";
import { settings, generus, kegiatan, absensi, users, fcmTokens, desa, kelompok, facePhotoReviews } from "../../../shared/schema";
import { FEATURE_FLAGS_SETTING_KEY, type FeatureFlags } from "../../../shared/featureFlags";
import { getDb } from "../utils/db";
import { getFeatureFlags } from "../utils/featureFlags";
import { requireAuth, optionalAuth } from "../middleware/auth";
import { parseEmbedding, verifyFaceQualityWithKenari } from "../services/faceVerification";
import { normalizeStoredImageUrl, verifyStoredImageExistsInR2 } from "../utils/imageUrl";

type Env = { DB: D1Database; JWT_SECRET: string; APP_ENCRYPTION_KEY?: string; R2_BUCKET?: R2Bucket; LLM_API_BASE_URL?: string; LLM_API_KEY?: string; LLM_MODEL?: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateFixCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `GNC-${suffix}`;
}

async function isValidInviteOrFixToken(d1: any, rawToken: string): Promise<boolean> {
  const clean = rawToken.trim();
  if (!clean) return false;
  const hash = await sha256Hex(clean);
  const invite: any = await d1
    .prepare("SELECT status, expires_at FROM invites WHERE token_hash = ?")
    .bind(hash)
    .first();
  if (invite && invite.status !== "revoked" && (!invite.expires_at || new Date(invite.expires_at).getTime() >= Date.now())) {
    return true;
  }
  const upperHash = clean === clean.toUpperCase() ? hash : await sha256Hex(clean.toUpperCase());
  const fixToken: any = await d1
    .prepare("SELECT expires_at, consumed_at FROM magic_tokens WHERE token_hash = ? AND email LIKE 'fix:%'")
    .bind(upperHash)
    .first();
  if (fixToken && !fixToken.consumed_at && (!fixToken.expires_at || new Date(fixToken.expires_at).getTime() >= Date.now())) {
    return true;
  }
  return false;
}

// Cek kualitas wajah via Kenari System One (jev-1-14) — mendukung user login maupun token registrasi / kode perbaikan
r.post("/face/check-quality", optionalAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  if (!session) {
    const inviteToken = typeof body.inviteToken === "string" ? body.inviteToken.trim() : "";
    if (!inviteToken) return c.json({ error: "Autentikasi diperlukan" }, 401);
    const valid = await isValidInviteOrFixToken(c.env.DB as any, inviteToken);
    if (!valid) {
      return c.json({ error: "Token registrasi tidak valid atau kadaluarsa" }, 401);
    }
  }
  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  if (!imageBase64) return c.json({ error: "imageBase64 diperlukan" }, 400);
  const res = await verifyFaceQualityWithKenari(c.env as Record<string, unknown>, imageBase64);
  if (!res.ok) {
    return c.json({ ok: false, error: res.reason || "Wajah tidak terlihat jelas", wajahJelas: res.wajahJelas, bukanLayar: res.bukanLayar }, 400);
  }
  return c.json(res);
});

// scanner - POST validates QR token wilayah_qr or absensi scan
r.post("/scanner", requireAuth(), async (c) => {
  const body: any = await c.req.json().catch(() => ({}));
  const { token, kegiatanId, generusId } = body;
  if (!token && !kegiatanId) return c.json({ error: "token atau kegiatanId diperlukan" }, 400);
  return c.json({ success: true, token, kegiatanId, generusId });
});

// sholat - proxy jadwal sholat (no auth, cacheable)
r.get("/sholat", async (c) => {
  const kota = c.req.query("kota") || "Jakarta";
  const tanggal = c.req.query("tanggal") || new Date().toISOString().slice(0, 10);
  try {
    const res = await fetch(`https://api.myquran.com/v2/sholat/jadwal/${kota}/${tanggal}`);
    const data: any = await res.json().catch(() => ({}));
    return c.json(data);
  } catch { return c.json({ error: "Gagal mengambil jadwal sholat" }, 500); }
});

async function signImageToken(key: string, exp: number, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(`${key}:${exp}`));
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyImageToken(key: string, exp: number, token: string, secret: string): Promise<boolean> {
  if (exp < Date.now()) return false;
  const expected = await signImageToken(key, exp, secret);
  return expected === token;
}

// 1. Presign endpoint: Client requests permission/URL to upload directly to R2
r.post("/upload/presign", requireAuth(), async (c) => {
  const body: any = await c.req.json().catch(() => ({}));
  const filename = String(body.filename || "image.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
  const contentType = String(body.contentType || "image/jpeg");
  const key = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${filename}`;
  const secret = c.env.JWT_SECRET || "gencar-secret";

  // Expiry 15 minutes for upload ticket
  const uploadExpiry = Date.now() + 15 * 60 * 1000;
  const uploadToken = await signImageToken(key, uploadExpiry, secret);

  const directUploadUrl = `/api/upload/direct/${key}?token=${uploadToken}&exp=${uploadExpiry}`;
  const permanentViewUrl = `/api/images/${key}`;

  return c.json({
    key,
    uploadUrl: directUploadUrl,
    contentType,
    viewUrl: permanentViewUrl,
  });
});

// 1b. Presign endpoint khusus registrasi mandiri dengan invite token / kode perbaikan valid
r.post("/upload/presign-invite", async (c) => {
  const body: any = await c.req.json().catch(() => ({}));
  const inviteToken = String(body.inviteToken || "").trim();
  if (!inviteToken) return c.json({ error: "Token undangan wajib" }, 400);

  const valid = await isValidInviteOrFixToken(c.env.DB as any, inviteToken);
  if (!valid) {
    return c.json({ error: "Token undangan atau kode perbaikan tidak valid / telah kadaluarsa" }, 403);
  }

  const filename = String(body.filename || "profil.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
  const contentType = String(body.contentType || "image/jpeg");
  const key = `profil-${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${filename}`;
  const secret = c.env.JWT_SECRET || "gencar-secret";

  const uploadExpiry = Date.now() + 15 * 60 * 1000;
  const uploadToken = await signImageToken(key, uploadExpiry, secret);

  return c.json({
    key,
    uploadUrl: `/api/upload/direct/${key}?token=${uploadToken}&exp=${uploadExpiry}`,
    contentType,
    viewUrl: `/api/images/${key}`,
  });
});

// 2. Direct PUT to R2 from client
r.put("/upload/direct/:key", async (c) => {
  const key = c.req.param("key");
  const token = c.req.query("token") || "";
  const exp = Number(c.req.query("exp") || "0");
  const secret = c.env.JWT_SECRET || "gencar-secret";

  const valid = await verifyImageToken(key, exp, token, secret);
  if (!valid) return c.json({ error: "Upload token tidak valid atau telah kadaluarsa" }, 403);

  const contentType = c.req.header("content-type") || "application/octet-stream";
  const data = await c.req.arrayBuffer();

  if ((c.env as any).R2_BUCKET) {
    await (c.env as any).R2_BUCKET.put(`uploads/${key}`, data, {
      httpMetadata: { contentType },
    });
  }

  return c.json({ success: true, key });
});

// 3. Request temporary signed view URL for any stored image key
r.get("/images/sign", optionalAuth(), async (c) => {
  const rawKey = c.req.query("key") || "";
  if (!rawKey) return c.json({ error: "key diperlukan" }, 400);
  const key = rawKey.startsWith("/api/images/") ? rawKey.replace("/api/images/", "").split("?")[0] : rawKey.split("?")[0];
  const durationSeconds = Number(c.req.query("expiresIn") || 3600); // default 1 hour
  const exp = Date.now() + durationSeconds * 1000;
  const secret = c.env.JWT_SECRET || "gencar-secret";
  const token = await signImageToken(key, exp, secret);

  return c.json({
    url: `/api/images/${key}?token=${token}&exp=${exp}`,
    expiresAt: exp,
  });
});

// Legacy fallback upload - store to R2 if available, else echo
r.post("/upload", requireAuth(), async (c) => {
  const body: any = await c.req.parseBody().catch(() => ({}));
  const file = body.file as File | undefined;
  if (!file) { const json: any = await c.req.json().catch(() => ({})); if (json.url) return c.json({ url: json.url }); return c.json({ error: "file diperlukan" }, 400); }
  const filename = (file as any).name || "file.jpg";
  const key = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${filename}`;
  if ((c.env as any).R2_BUCKET) {
    await (c.env as any).R2_BUCKET.put(`uploads/${key}`, await (file as any).arrayBuffer(), { httpMetadata: { contentType: (file as any).type || "application/octet-stream" } });
    return c.json({ url: `/api/images/${key}`, key });
  }
  return c.json({ url: key, key });
});

// download - generate CSV export
r.get("/download", requireAuth(), async (c) => {
  const type = c.req.query("type") || "generus";
  const db = getDb(c.env);
  if (type === "generus") {
    const rows: any = await db.select().from(generus).limit(1000);
    const header = "id,nama,nomorUnik,jenisKelamin,kategoriUsia\n";
    const csvRows = rows.map((r: any) => `${r.id},"${r.nama}",${r.nomorUnik},${r.jenisKelamin},${r.kategoriUsia}`).join("\n");
    return new Response(header + csvRows, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename=\"export-${type}.csv\"` } });
  }
  return c.json([]);
});

// images/[filename] - serve from R2 (ignore legacy expired ?token= query params)
r.get("/images/:filename", async (c) => {
  const filename = c.req.param("filename");

  if ((c.env as any).R2_BUCKET) {
    const obj = await (c.env as any).R2_BUCKET.get(`uploads/${filename}`);
    if (obj) {
      return new Response(obj.body, {
        headers: {
          "Content-Type": obj.httpMetadata?.contentType || "image/jpeg",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }
    const obj2 = await (c.env as any).R2_BUCKET.get(filename);
    if (obj2) {
      return new Response(obj2.body, {
        headers: {
          "Content-Type": obj2.httpMetadata?.contentType || "image/jpeg",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }
  }
  return c.json({ error: "Not found" }, 404);
});

// dashboard stats
r.get("/dashboard/stats", requireAuth(), async (c) => {
  const db = getDb(c.env);
  const [gCount, kCount, aCount, uCount] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(generus).where(isNull(generus.deletedAt)).then((r: any) => Number(r[0]?.count || 0)),
    db.select({ count: sql<number>`count(*)` }).from(kegiatan).where(isNull(kegiatan.deletedAt)).then((r: any) => Number(r[0]?.count || 0)),
    db.select({ count: sql<number>`count(*)` }).from(absensi).then((r: any) => Number(r[0]?.count || 0)),
    db.select({ count: sql<number>`count(*)` }).from(users).where(isNull(users.deletedAt)).then((r: any) => Number(r[0]?.count || 0)),
  ]);
  return c.json({ generus: gCount, kegiatan: kCount, absensi: aCount, users: uCount });
});

// feature flags (pekerjaan, lapak, komunitas) — diatur khusus oleh Admin Daerah
r.get("/settings/features", optionalAuth(), async (c) => {
  const features = await getFeatureFlags(c.env);
  return c.json(features);
});
r.put("/settings/features", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mengubah pengaturan fitur" }, 403);
  }
  const body: any = await c.req.json().catch(() => ({}));
  const current = await getFeatureFlags(c.env);
  const next: FeatureFlags = {
    pekerjaan: typeof body.pekerjaan === "boolean" ? body.pekerjaan : current.pekerjaan,
    lapak: typeof body.lapak === "boolean" ? body.lapak : current.lapak,
    komunitas: typeof body.komunitas === "boolean" ? body.komunitas : current.komunitas,
    registrationApproval:
      typeof body.registrationApproval === "boolean"
        ? body.registrationApproval
        : current.registrationApproval,
    selfiePresensi:
      typeof body.selfiePresensi === "boolean"
        ? body.selfiePresensi
        : current.selfiePresensi,
  };
  const db = getDb(c.env);
  const existing: any = await db.query.settings.findFirst({ where: eq(settings.key, FEATURE_FLAGS_SETTING_KEY) });
  const serialized = JSON.stringify(next);
  if (existing) {
    await db.update(settings).set({ value: serialized, updatedAt: new Date().toISOString() }).where(eq(settings.key, FEATURE_FLAGS_SETTING_KEY));
  } else {
    await db.insert(settings).values({ key: FEATURE_FLAGS_SETTING_KEY, value: serialized } as any);
  }
  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "feature_flags_update",
      userId: session.userId,
      targetId: FEATURE_FLAGS_SETTING_KEY,
      details: next,
    });
  } catch {}
  return c.json({ success: true, features: next });
});

// settings
r.get("/settings", optionalAuth(), async (c) => {
  const db = getDb(c.env);
  const rows = await db.select().from(settings);
  const map: Record<string, string> = {};
  for (const row of rows as any[]) map[row.key] = row.value;
  return c.json(map);
});
r.post("/settings", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const body: any = await c.req.json().catch(() => ({}));
  if (FEATURE_FLAGS_SETTING_KEY in body && session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mengubah pengaturan fitur" }, 403);
  }
  const db = getDb(c.env);
  for (const [key, value] of Object.entries(body)) {
    const existing: any = await db.query.settings.findFirst({ where: eq(settings.key, key) });
    if (existing) await db.update(settings).set({ value: String(value), updatedAt: new Date().toISOString() }).where(eq(settings.key, key));
    else await db.insert(settings).values({ key, value: String(value) } as any);
  }
  return c.json({ success: true });
});
r.put("/settings", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const body: any = await c.req.json().catch(() => ({}));
  if (FEATURE_FLAGS_SETTING_KEY in body && session.role !== "admin_daerah") {
    return c.json({ error: "Hanya Admin Daerah yang dapat mengubah pengaturan fitur" }, 403);
  }
  const db = getDb(c.env);
  for (const [key, value] of Object.entries(body)) {
    const existing: any = await db.query.settings.findFirst({ where: eq(settings.key, key) });
    if (existing) await db.update(settings).set({ value: String(value), updatedAt: new Date().toISOString() }).where(eq(settings.key, key));
    else await db.insert(settings).values({ key, value: String(value) } as any);
  }
  return c.json({ success: true });
});

// profile change requests (member) — opsi B: satu pintu Ajukan Perubahan Data
r.get("/profile/requests", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
  if (!user?.generusId) return c.json([]);
  const { profileChangeRequests } = await import("../../../shared/schema");
  const rows: any = await db.select().from(profileChangeRequests).where(eq(profileChangeRequests.generusId, user.generusId)).orderBy(sql`${profileChangeRequests.createdAt} DESC`);
  return c.json(rows);
});
r.post("/profile/request", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
  if (!user?.generusId) return c.json({ error: "Akun belum taut generus" }, 400);
  const body: any = await c.req.json().catch(() => ({}));
  const { profileChangeRequestSchema } = await import("../../../shared/validation");
  const parsed = profileChangeRequestSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message || "Validasi gagal", details: parsed.error.flatten() }, 400);
  const { section, payload, reason, attachmentUrl } = parsed.data as any;
  const { profileChangeRequests } = await import("../../../shared/schema");
  const pending: any = await db.select().from(profileChangeRequests).where(and(eq(profileChangeRequests.generusId, user.generusId), eq(profileChangeRequests.section, section as any), eq(profileChangeRequests.status, "pending"))).limit(1);
  if (pending.length > 0) return c.json({ error: `Sudah ada pengajuan ${section} pending` }, 409);
  const id = crypto.randomUUID();
  await db.insert(profileChangeRequests).values({ id, generusId: user.generusId, section, payload: JSON.stringify(payload), reason, attachmentUrl: attachmentUrl || null, status: "pending" } as any);
  return c.json({ success: true, id });
});

// admin review for profile requests
r.get("/admin/profile-requests", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const db = getDb(c.env);
  const { profileChangeRequests, generus } = await import("../../../shared/schema");
  const status = c.req.query("status") || "pending";
  const conditions: any[] = [];
  // Wilayah scoping: admin_desa hanya lihat generus di desanya, admin_kelompok di kelompoknya
  if (session.role === "admin_desa" && session.desaId) conditions.push(eq(generus.desaId, session.desaId));
  else if (session.role === "admin_kelompok" && session.kelompokId) conditions.push(eq(generus.kelompokId, session.kelompokId));
  let q: any = db
    .select({
      id: profileChangeRequests.id,
      generusId: profileChangeRequests.generusId,
      generusNama: sql<string>`COALESCE(${generus.nama}, (SELECT name FROM users WHERE id = ${profileChangeRequests.generusId} LIMIT 1), 'Anggota')`,
      generusNomorUnik: generus.nomorUnik,
      generusFoto: generus.foto,
      section: profileChangeRequests.section,
      payload: profileChangeRequests.payload,
      reason: profileChangeRequests.reason,
      attachmentUrl: profileChangeRequests.attachmentUrl,
      status: profileChangeRequests.status,
      reviewedBy: profileChangeRequests.reviewedBy,
      reviewedAt: profileChangeRequests.reviewedAt,
      createdAt: profileChangeRequests.createdAt,
    })
    .from(profileChangeRequests)
    .leftJoin(generus, eq(profileChangeRequests.generusId, generus.id));
  if (status !== "all") conditions.push(eq(profileChangeRequests.status, status as any));
  if (conditions.length > 0) q = q.where(and(...conditions));
  const rows: any = await q.orderBy(sql`${profileChangeRequests.createdAt} DESC`).limit(100);
  return c.json(rows);
});
r.post("/admin/profile-requests/:id/approve", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const id = c.req.param("id");
  const db = getDb(c.env);
  const { profileChangeRequests } = await import("../../../shared/schema");
  const row: any = await db.query.profileChangeRequests.findFirst({ where: eq(profileChangeRequests.id, id) });
  if (!row) return c.json({ error: "Tidak ditemukan" }, 404);
  if (row.status !== "pending") return c.json({ error: "Sudah diproses" }, 400);
  // Wilayah scoping: pastikan generus ajuan ini berada di wilayah admin yang meng-approve
  if (session.role === "admin_desa" || session.role === "admin_kelompok") {
    const gen: any = await db.query.generus.findFirst({ where: eq(generus.id, row.generusId) });
    if (!gen) return c.json({ error: "Generus tidak ditemukan" }, 404);
    if (session.role === "admin_desa" && gen.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
    if (session.role === "admin_kelompok" && gen.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  }
  const payload = JSON.parse(row.payload);
  const allowed: Record<string, string[]> = {
    kontak: ["noTelp", "pendidikan", "pekerjaan"],
    wilayah: ["domisiliAnak", "domisiliOrtu", "isDomisiliOrtuSama", "asalDaerah", "kategoriMudaMudi", "alamat", "desaId", "kelompokId"],
    identitas: ["nama", "namaOrtu", "tempatLahir", "tanggalLahir", "suku", "pekerjaan", "foto", "avatarId"],
  };
  const keys = allowed[row.section] || [];
  const update: any = { updatedAt: new Date().toISOString() };
  for (const k of keys) if (payload[k] !== undefined) update[k] = payload[k];
  if (Object.keys(update).length > 1) await db.update(generus).set(update).where(eq(generus.id, row.generusId));
  await db.update(profileChangeRequests).set({ status: "approved", reviewedBy: session.userId, reviewedAt: new Date().toISOString() } as any).where(eq(profileChangeRequests.id, id));
  try { const { logAuditActivity } = await import("../utils/audit"); await logAuditActivity(c.env as any, { action: "profile_request_approve", userId: session.userId, targetId: id, details: { generusId: row.generusId, section: row.section } }); } catch {}
  return c.json({ success: true });
});
r.post("/admin/profile-requests/:id/reject", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const id = c.req.param("id");
  const db = getDb(c.env);
  const { profileChangeRequests } = await import("../../../shared/schema");
  const row: any = await db.query.profileChangeRequests.findFirst({ where: eq(profileChangeRequests.id, id) });
  if (!row) return c.json({ error: "Tidak ditemukan" }, 404);
  if (row.status !== "pending") return c.json({ error: "Sudah diproses" }, 400);
  // Wilayah scoping
  if (session.role === "admin_desa" || session.role === "admin_kelompok") {
    const gen: any = await db.query.generus.findFirst({ where: eq(generus.id, row.generusId) });
    if (!gen) return c.json({ error: "Generus tidak ditemukan" }, 404);
    if (session.role === "admin_desa" && gen.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
    if (session.role === "admin_kelompok" && gen.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  }
  await db.update(profileChangeRequests).set({ status: "rejected", reviewedBy: session.userId, reviewedAt: new Date().toISOString() } as any).where(eq(profileChangeRequests.id, id));
  try { const { logAuditActivity } = await import("../utils/audit"); await logAuditActivity(c.env as any, { action: "profile_request_reject", userId: session.userId, targetId: id, details: { generusId: row.generusId, section: row.section } }); } catch {}
  return c.json({ success: true });
});

// ── Admin: Approval Pendaftaran Anggota Baru (scoped: Daerah = semua, Desa = desanya, Kelompok = kelompoknya) ──
r.get("/admin/registrations", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  const db = getDb(c.env);
  const status = c.req.query("status") || "pending";
  const conditions: any[] = [eq(users.role, "generus")];
  if (status !== "all" && ["pending", "approved", "rejected"].includes(status)) {
    conditions.push(eq(users.approvalStatus, status as any));
  }
  if (session.role === "admin_desa") {
    if (!session.desaId) return c.json([]);
    conditions.push(eq(users.desaId, Number(session.desaId)));
  } else if (session.role === "admin_kelompok") {
    if (!session.kelompokId) return c.json([]);
    conditions.push(eq(users.kelompokId, Number(session.kelompokId)));
  }

  const rows: any = await db
    .select({
      userId: users.id,
      generusId: users.generusId,
      name: users.name,
      email: users.email,
      desaId: users.desaId,
      kelompokId: users.kelompokId,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
      approvalStatus: users.approvalStatus,
      approvedBy: users.approvedBy,
      approvedAt: users.approvedAt,
      createdAt: users.createdAt,
      nomorUnik: generus.nomorUnik,
      jenisKelamin: generus.jenisKelamin,
      kategori: generus.kategori,
      kategoriUsia: generus.kategoriUsia,
      pendidikan: generus.pendidikan,
      kelas: generus.kelas,
      pekerjaan: generus.pekerjaan,
      noTelp: generus.noTelp,
      namaOrtu: generus.namaOrtu,
      domisiliAnak: generus.domisiliAnak,
      foto: generus.foto,
    })
    .from(users)
    .leftJoin(generus, eq(users.generusId, generus.id))
    .leftJoin(desa, eq(users.desaId, desa.id))
    .leftJoin(kelompok, eq(users.kelompokId, kelompok.id))
    .where(and(...conditions))
    .orderBy(sql`${users.createdAt} DESC`)
    .limit(200);
  return c.json(rows);
});

r.post("/admin/registrations/:userId/approve", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  const targetUserId = c.req.param("userId");
  const db = getDb(c.env);
  const target: any = await db.query.users.findFirst({ where: eq(users.id, targetUserId) });
  if (!target || target.role !== "generus") return c.json({ error: "Pendaftaran anggota tidak ditemukan" }, 404);

  // Scope wilayah ketat
  if (session.role === "admin_desa" && Number(target.desaId) !== Number(session.desaId)) {
    return c.json({ error: "Admin Desa hanya dapat menyetujui pendaftaran di desanya sendiri" }, 403);
  }
  if (session.role === "admin_kelompok" && Number(target.kelompokId) !== Number(session.kelompokId)) {
    return c.json({ error: "Admin Kelompok hanya dapat menyetujui pendaftaran di kelompoknya sendiri" }, 403);
  }

  await db
    .update(users)
    .set({
      approvalStatus: "approved",
      approvedBy: session.userId,
      approvedAt: new Date().toISOString(),
    } as any)
    .where(eq(users.id, targetUserId));

  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "registration_approve",
      userId: session.userId,
      targetId: targetUserId,
      details: { email: target.email, desaId: target.desaId, kelompokId: target.kelompokId },
    });
  } catch {}
  return c.json({ success: true });
});

r.post("/admin/registrations/:userId/reject", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  const targetUserId = c.req.param("userId");
  const db = getDb(c.env);
  const target: any = await db.query.users.findFirst({ where: eq(users.id, targetUserId) });
  if (!target || target.role !== "generus") return c.json({ error: "Pendaftaran anggota tidak ditemukan" }, 404);

  // Scope wilayah ketat
  if (session.role === "admin_desa" && Number(target.desaId) !== Number(session.desaId)) {
    return c.json({ error: "Admin Desa hanya dapat menolak pendaftaran di desanya sendiri" }, 403);
  }
  if (session.role === "admin_kelompok" && Number(target.kelompokId) !== Number(session.kelompokId)) {
    return c.json({ error: "Admin Kelompok hanya dapat menolak pendaftaran di kelompoknya sendiri" }, 403);
  }

  const nowIso = new Date().toISOString();
  const originalEmail = target.email;
  const archivedEmail = `rejected_${Date.now()}_${originalEmail}`;

  await db
    .update(users)
    .set({
      approvalStatus: "rejected",
      approvedBy: session.userId,
      approvedAt: nowIso,
      deletedAt: nowIso,
      email: archivedEmail,
    } as any)
    .where(eq(users.id, targetUserId));

  // Soft-delete data generus terkait agar tidak menjadi data yatim di daftar anggota
  if (target.generusId) {
    await db
      .update(generus)
      .set({ deletedAt: nowIso, updatedAt: nowIso } as any)
      .where(eq(generus.id, target.generusId));
  }

  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "registration_reject",
      userId: session.userId,
      targetId: targetUserId,
      details: { email: originalEmail, archivedEmail, generusId: target.generusId ?? null, desaId: target.desaId, kelompokId: target.kelompokId },
    });
  } catch {}
  return c.json({ success: true });
});

// ── Admin: Buat link + kode khusus perbaikan data untuk pendaftaran yang ditolak ──
r.post("/admin/registrations/:userId/fix-link", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  const targetUserId = c.req.param("userId");
  const db = getDb(c.env);
  const target: any = await db.query.users.findFirst({ where: eq(users.id, targetUserId) });
  if (!target || target.role !== "generus") {
    return c.json({ error: "Pendaftaran anggota tidak ditemukan" }, 404);
  }
  if (target.approvalStatus !== "rejected") {
    return c.json({ error: "Link perbaikan hanya dapat dibuat untuk pendaftaran berstatus ditolak" }, 400);
  }

  // Scope wilayah ketat
  if (session.role === "admin_desa" && Number(target.desaId) !== Number(session.desaId)) {
    return c.json({ error: "Admin Desa hanya dapat membuat link perbaikan di desanya sendiri" }, 403);
  }
  if (session.role === "admin_kelompok" && Number(target.kelompokId) !== Number(session.kelompokId)) {
    return c.json({ error: "Admin Kelompok hanya dapat membuat link perbaikan di kelompoknya sendiri" }, 403);
  }

  const d1 = c.env.DB as any;
  const fixEmailKey = `fix:${targetUserId}`;
  const nowIso = new Date().toISOString();

  // Cabut kode lama yang belum dipakai untuk user ini agar selalu 1 kode aktif
  await d1
    .prepare("UPDATE magic_tokens SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL")
    .bind(nowIso, fixEmailKey)
    .run();

  const code = generateFixCode();
  const tokenHash = await sha256Hex(code);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await d1
    .prepare(
      "INSERT INTO magic_tokens (id, generus_id, email, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .bind(crypto.randomUUID(), target.generusId ?? null, fixEmailKey, tokenHash, expiresAt, nowIso)
    .run();

  return c.json({
    code,
    path: `/daftar?kode=${encodeURIComponent(code)}`,
    expiresAt,
  });
});

// ── Admin: list ajuan izin member (izinSumber="ajuan"), scope wilayah ──
r.get("/admin/izin", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const db = getDb(c.env);
  let q: any = db.select({
    id: absensi.id,
    kegiatanId: absensi.kegiatanId,
    generusId: absensi.generusId,
    keterangan: absensi.keterangan,
    catatan: absensi.catatan,
    izinSumber: absensi.izinSumber,
    timestamp: absensi.timestamp,
    generusNama: generus.nama,
    generusNomorUnik: generus.nomorUnik,
    generusDesaId: generus.desaId,
    generusKelompokId: generus.kelompokId,
    desaNama: desa.nama,
    kelompokNama: kelompok.nama,
    judul: kegiatan.judul,
    tanggal: kegiatan.tanggal,
    jamMulai: kegiatan.jamMulai ?? kegiatan.jam ?? null,
    lokasi: kegiatan.lokasi,
    kegiatanDesaId: kegiatan.desaId,
    kegiatanKelompokId: kegiatan.kelompokId,
  })
    .from(absensi)
    .innerJoin(generus, eq(absensi.generusId, generus.id))
    .innerJoin(kegiatan, eq(absensi.kegiatanId, kegiatan.id))
    .leftJoin(desa, eq(generus.desaId, desa.id))
    .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
    .where(eq(absensi.izinSumber, "ajuan"));
  if (session.role === "admin_desa" && session.desaId) q = q.where(eq(generus.desaId, session.desaId));
  if (session.role === "admin_kelompok" && session.kelompokId) q = q.where(eq(generus.kelompokId, session.kelompokId));
  const rows: any = await q.orderBy(sql`${absensi.timestamp} DESC`).limit(100);
  return c.json(rows);
});
r.post("/admin/izin/:absensiId/reject", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) return c.json({ error: "Unauthorized" }, 401);
  const id = c.req.param("absensiId");
  const db = getDb(c.env);
  const row: any = await db.query.absensi.findFirst({ where: eq(absensi.id, id) });
  if (!row) return c.json({ error: "Tidak ditemukan" }, 404);
  if (row.izinSumber !== "ajuan") return c.json({ error: "Bukan ajuan izin" }, 400);
  const gen: any = await db.query.generus.findFirst({ where: eq(generus.id, row.generusId) });
  if (session.role === "admin_desa" && session.desaId && gen?.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && session.kelompokId && gen?.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  // Juga cek scope kegiatan — pastikan kegiatan berada di wilayah admin
  const keg: any = await db.query.kegiatan.findFirst({ where: eq(kegiatan.id, row.kegiatanId) });
  if (session.role === "admin_desa" && session.desaId && keg?.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && session.kelompokId && keg?.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  await db.delete(absensi).where(eq(absensi.id, id));
  try { const { logAuditActivity } = await import("../utils/audit"); await logAuditActivity(c.env as any, { action: "izin_reject", userId: session.userId, targetId: id, details: { generusId: row.generusId, kegiatanId: row.kegiatanId } }); } catch {}
  return c.json({ success: true });
});

// profile
r.get("/profile", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
  if (!user) return c.json({ error: "User tidak ditemukan" }, 404);
  let gen: any = null;
  if (user.generusId) {
    gen = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
    if (gen) {
      if (gen.desaId) {
        const d: any = await db.query.desa.findFirst({ where: eq(desa.id, gen.desaId) });
        gen.desaNama = d?.nama ?? "";
      }
      if (gen.kelompokId) {
        const k: any = await db.query.kelompok.findFirst({ where: eq(kelompok.id, gen.kelompokId) });
        gen.kelompokNama = k?.nama ?? "";
      }
      if (gen.foto) {
        const cleanFoto = normalizeStoredImageUrl(gen.foto);
        const exists = await verifyStoredImageExistsInR2(c.env.R2_BUCKET, cleanFoto);
        if (!exists) {
          // File foto di R2 benar-benar hilang -> kosongkan agar member diminta upload ulang
          await db.update(generus).set({ foto: null, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, gen.id));
          gen.foto = null;
        } else if (cleanFoto !== gen.foto) {
          await db.update(generus).set({ foto: cleanFoto, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, gen.id));
          gen.foto = cleanFoto;
        }
      }
      gen.hasFaceEmbedding = Boolean(gen.faceEmbedding);
      delete gen.faceEmbedding;
      try {
        const rv: any = await db.query.facePhotoReviews.findFirst({ where: eq(facePhotoReviews.generusId, gen.id) });
        if (rv && Number(rv.mustReupload) === 1) {
          let codes: string[] = [];
          try { codes = rv.reasonCodes ? JSON.parse(rv.reasonCodes) : []; } catch {}
          gen.facePhotoReview = {
            mustReupload: true,
            reason: rv.reason ?? "Foto profil perlu diunggah ulang agar wajah terlihat jelas.",
            reasonCodes: Array.isArray(codes) ? codes : [],
            checkedAt: rv.checkedAt ?? null,
          };
        } else {
          gen.facePhotoReview = null;
        }
      } catch {
        gen.facePhotoReview = null;
      }
    }
  }
  return c.json({ user, generus: gen });
});
r.put("/profile", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
  if (!user) return c.json({ error: "User tidak ditemukan" }, 404);
  if (body.name) await db.update(users).set({ name: body.name } as any).where(eq(users.id, session.userId));
  if (user.generusId) {
    const gUpdate: any = {};
    if (body.nama) gUpdate.nama = body.nama;
    if (body.alamat !== undefined) gUpdate.alamat = body.alamat;
    if (body.noTelp !== undefined) gUpdate.noTelp = body.noTelp;
    if (body.pekerjaan !== undefined) gUpdate.pekerjaan = body.pekerjaan;
    if (body.dapukan !== undefined) {
      if (Array.isArray(body.dapukan)) {
        const clean = Array.from(new Set(body.dapukan.map((x: unknown) => String(x ?? "").trim()).filter(Boolean)));
        gUpdate.dapukan = clean.length ? JSON.stringify(clean) : null;
      } else if (typeof body.dapukan === "string") {
        const s = body.dapukan.trim();
        gUpdate.dapukan = s || null;
      } else if (body.dapukan === null) {
        gUpdate.dapukan = null;
      }
    }
    let fotoChangedWithoutEmbedding = false;
    if (body.foto !== undefined) {
      const normalizedFoto = normalizeStoredImageUrl(body.foto);
      if (normalizedFoto && typeof body.faceImageBase64 === "string" && body.faceImageBase64.trim()) {
        const quality = await verifyFaceQualityWithKenari(c.env as Record<string, unknown>, body.faceImageBase64);
        if (!quality.ok) {
          return c.json({
            error: quality.reason || "Wajah pada foto profil tidak terlihat jelas.",
            code: "FACE_QUALITY_FAILED",
            wajahJelas: quality.wajahJelas,
            bukanLayar: quality.bukanLayar,
          }, 400);
        }
      }
      gUpdate.foto = normalizedFoto;
      if (!normalizedFoto && body.faceEmbedding === undefined) {
        gUpdate.faceEmbedding = null;
        gUpdate.faceEnrolledAt = null;
      } else if (normalizedFoto && body.faceEmbedding === undefined) {
        // Jika member upload foto baru tanpa faceEmbedding (mis. saat selfiePresensi nonaktif),
        // kosongkan vektor lama agar tidak mismatch dan biarkan admin scan di /admin/face-audit.
        const existingGen: any = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
        const prevFoto = normalizeStoredImageUrl(existingGen?.foto);
        if (normalizedFoto !== prevFoto) {
          gUpdate.faceEmbedding = null;
          gUpdate.faceEnrolledAt = null;
          fotoChangedWithoutEmbedding = true;
        }
      }
    }
    if (body.faceEmbedding !== undefined) {
      if (body.faceEmbedding === null) {
        gUpdate.faceEmbedding = null;
        gUpdate.faceEnrolledAt = null;
      } else {
        const parsedVec = parseEmbedding(body.faceEmbedding);
        if (!parsedVec) {
          return c.json({ error: "Format vektor wajah (faceEmbedding) tidak valid." }, 400);
        }
        gUpdate.faceEmbedding = JSON.stringify(parsedVec);
        gUpdate.faceEnrolledAt = new Date().toISOString();
      }
    }
    if (body.avatarId !== undefined) gUpdate.avatarId = body.avatarId;
    if (body.avatarStyle !== undefined) gUpdate.avatarId = body.avatarStyle;
    // Jika upload custom foto, kosongkan avatarId
    if (gUpdate.foto && !body.avatarId) {
      gUpdate.avatarId = null;
    }
    // Jika pilih avatar, kosongkan foto custom
    if (body.avatarId && !gUpdate.foto) {
      gUpdate.foto = null;
      if (body.faceEmbedding === undefined) {
        gUpdate.faceEmbedding = null;
        gUpdate.faceEnrolledAt = null;
      }
    }
    if (body.jenisKelamin !== undefined) {
      gUpdate.jenisKelamin = body.jenisKelamin === "cowok" ? "L" : body.jenisKelamin === "cewek" ? "P" : body.jenisKelamin;
    }
    if (body.hobi !== undefined || body.hobiDetail !== undefined) {
      // Cooldown 30 hari HANYA jika nilai hobi benar-benar berubah.
      const currentGen: any = await db.query.generus.findFirst({ where: eq(generus.id, user.generusId) });
      const hobiBerubah =
        (body.hobi !== undefined && String(body.hobi ?? "") !== String(currentGen?.hobi ?? "")) ||
        (body.hobiDetail !== undefined && String(body.hobiDetail ?? "") !== String(currentGen?.hobiDetail ?? ""));
      if (hobiBerubah && currentGen?.hobiUpdatedAt) {
        const lastUpdated = new Date(currentGen.hobiUpdatedAt).getTime();
        const diffDays = (Date.now() - lastUpdated) / (1000 * 60 * 60 * 24);
        if (diffDays < 30) {
          const remainingDays = Math.ceil(30 - diffDays);
          return c.json({ error: `Hobi hanya bisa diubah sebulan sekali. Silakan tunggu ${remainingDays} hari lagi.` }, 400);
        }
      }
      if (body.hobi !== undefined) gUpdate.hobi = body.hobi;
      if (body.hobiDetail !== undefined) gUpdate.hobiDetail = body.hobiDetail;
      if (hobiBerubah) gUpdate.hobiUpdatedAt = new Date().toISOString();
    }
    if (Object.keys(gUpdate).length > 0) {
      gUpdate.updatedAt = new Date().toISOString();
      await db.update(generus).set(gUpdate).where(eq(generus.id, user.generusId));
      // Jika member baru saja menyimpan foto + faceEmbedding yang valid, otomatis bersihkan tanda wajib upload ulang
      if (typeof gUpdate.faceEmbedding === "string" && gUpdate.faceEmbedding.length > 0) {
        try {
          const nowIso = new Date().toISOString();
          await db
            .update(facePhotoReviews)
            .set({
              fotoUrl: gUpdate.foto ?? undefined,
              status: "ok",
              mustReupload: 0,
              reason: null,
              reasonCodes: null,
              resolvedAt: nowIso,
              updatedAt: nowIso,
            } as any)
            .where(eq(facePhotoReviews.generusId, user.generusId));
        } catch {}
      } else if (fotoChangedWithoutEmbedding && typeof gUpdate.foto === "string" && gUpdate.foto.length > 0) {
        // Saat fitur absen wajah nonaktif, member upload ulang foto baru tanpa scan di browser:
        // buka blokir modal wajib upload ulang, tetapi tandai pending agar admin bisa scan di /admin/face-audit.
        try {
          const nowIso = new Date().toISOString();
          await db
            .update(facePhotoReviews)
            .set({
              fotoUrl: gUpdate.foto,
              status: "pending",
              mustReupload: 0,
              reason: null,
              reasonCodes: null,
              resolvedAt: nowIso,
              updatedAt: nowIso,
            } as any)
            .where(eq(facePhotoReviews.generusId, user.generusId));
        } catch {}
      }
    }
  }
  if (body.password) {
    let hash: string;
    try { const bcrypt = await import("bcryptjs"); hash = (bcrypt as any).hashSync(String(body.password), 12); } catch { hash = String(body.password); }
    let plain: string | null = null;
    try { const { encryptPasswordSymmetric } = await import("../services/crypto"); plain = await encryptPasswordSymmetric(c.env, String(body.password)); } catch {}
    await db.update(users).set({ passwordHash: hash, passwordPlain: plain } as any).where(eq(users.id, session.userId));
  }
  return c.json({ success: true });
});

// fcm register
r.post("/fcm/register", async (c) => {
  const { phone, token } = await c.req.json().catch(() => ({} as any));
  if (!phone || !token) return c.json({ error: "phone dan token wajib" }, 400);
  const db = getDb(c.env);
  const existing: any = await db.query.fcmTokens.findFirst({ where: eq(fcmTokens.token, token) });
  if (!existing) await db.insert(fcmTokens).values({ id: crypto.randomUUID(), phone: String(phone), token: String(token) } as any);
  return c.json({ success: true });
});

// webhook fonnte
r.post("/webhook/fonnte", async (c) => {
  const body: any = await c.req.json().catch(() => ({}));
  return c.json({ success: true, received: body });
});
r.get("/webhook/fonnte", async (c) => c.json({ status: "ok" }));

export default r;
