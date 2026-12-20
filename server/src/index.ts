import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../shared/schema";
import { haversineM } from "../../shared/validation";
import authRoutes from "./routes/auth";
import generusRoutes from "./routes/generus";
import kegiatanRoutes from "./routes/kegiatan";
import absensiRoutes from "./routes/absensi";
import artikelRoutes from "./routes/artikel";
import beritaRoutes from "./routes/berita";
import statistikRoutes from "./routes/statistik";
import adminRoutes from "./routes/admin";
import rabRoutes from "./routes/rab";
import rundownRoutes from "./routes/rundown";
import miscRoutes from "./routes/misc";
import publicRoutes from "./routes/public";
import cmsRoutes from "./routes/cms";
import lowonganRoutes from "./routes/lowongan";
import pengumumanRoutes from "./routes/pengumuman";
import lapakRoutes from "./routes/lapak";
import komunitasRoutes from "./routes/komunitas";
import kegiatanFotoRoutes from "./routes/kegiatanFoto";
import ticketsRoutes from "./routes/tickets";
import fcmRoutes from "./routes/fcm";
import popupsRoutes from "./routes/popups";
import errorsRoutes, { recordAppError } from "./routes/errors";
import faceAuditRoutes from "./routes/faceAudit";
import { uaBlock, rateLimitAuth, bodyLimit, hideDbErrors } from "./middleware/security";
import { requireCsrf } from "./middleware/csrf";

type Env = { DB: D1Database; KV?: KVNamespace; R2_BUCKET?: R2Bucket; JWT_SECRET: string; DAERAH_NAMA?: string } & Record<string, unknown>;

const app = new Hono<{ Bindings: Env }>();

// Frontend SPA disajikan dari origin yang sama; cross-origin hanya untuk origin yang dikenal.
const ALLOWED_ORIGIN = /^https:\/\/((www\.)?gencar\.my\.id|gencar-v2(-staging)?\.[a-z0-9-]+\.workers\.dev|gencar\.lamanin\.id)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(
  "/*",
  secureHeaders({
    strictTransportSecurity: "max-age=31536000; includeSubDomains",
    xFrameOptions: "DENY",
    referrerPolicy: "strict-origin-when-cross-origin",
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
  }),
);
app.use(
  "/*",
  cors({
    origin: (origin: string) => (origin && ALLOWED_ORIGIN.test(origin) ? origin : null),
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-CSRF-Token"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);
app.use("/*", hideDbErrors());
app.use("/*", uaBlock());
app.use("/*", rateLimitAuth());
app.use("/*", bodyLimit());
app.use("/*", requireCsrf());

app.onError((err, c) => {
  const stack = err instanceof Error ? err.stack || err.message : String(err);
  const message = err instanceof Error ? err.message : String(err);
  console.error("[onError]", stack);
  try {
    const p = recordAppError(c.env, {
      source: "backend",
      level: "error",
      message: message || "Unhandled server error",
      stack,
      route: c.req.path,
      httpMethod: c.req.method,
      statusCode: 500,
      userAgent: c.req.header("user-agent") || null,
    });
    if (c.executionCtx && typeof c.executionCtx.waitUntil === "function") {
      c.executionCtx.waitUntil(p);
    }
  } catch {
    // never fail error response
  }
  // Return JSON even for DELETE — ensure 500 body is readable
  try {
    return c.json({ error: "Terjadi kesalahan pada server" }, 500);
  } catch {
    return c.text("Internal Server Error", 500);
  }
});

app.get("/api/health", (c) => c.json({ ok: true, daerah: (c.env.DAERAH_NAMA as string) || "Cengkareng" }));

function db(c: any) { return drizzle(c.env.DB, { schema }); }

// ── Auth (no prefix auth needed — mounted at /api/auth) ──
app.route("/api/auth", authRoutes);

// ── Core domain routes ──
app.route("/api/generus", generusRoutes);
app.route("/api/kegiatan", kegiatanFotoRoutes);
app.route("/api/kegiatan", kegiatanRoutes);
app.route("/api/absensi", absensiRoutes);
app.route("/api/artikel", artikelRoutes);
app.route("/api/berita", beritaRoutes);
app.route("/api/statistik", statistikRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/rab", rabRoutes);
app.route("/api/rundown", rundownRoutes);
app.route("/api/public", publicRoutes);
app.route("/api/cms", cmsRoutes);
app.route("/api/lowongan", lowonganRoutes);
app.route("/api/pengumuman", pengumumanRoutes);
app.route("/api/lapak", lapakRoutes);
app.route("/api/komunitas", komunitasRoutes);
app.route("/api/tickets", ticketsRoutes);
app.route("/api/fcm", fcmRoutes);
app.route("/api/popups", popupsRoutes);
app.route("/api/errors", errorsRoutes);
app.route("/api/face-audit", faceAuditRoutes);
// misc hosts /api/scanner, /api/sholat, /api/upload, /api/download, /api/images, /api/dashboard/stats, /api/settings, /api/profile, /api/webhook
app.route("/api", miscRoutes);

// ── Magic link (Buka Akses Login) — 15 menit, sekali pakai ──
app.post("/api/auth/magic/generate", async (c) => {
  // Admin-only: require valid session
  const { extractToken, verifyToken } = await import("./middleware/auth");
  const token = extractToken(c);
  const payload: any = token ? await verifyToken(token, c.env) : null;
  if (!payload) return c.json({ error: "Unauthorized" }, 401);
  const role = String(payload.role ?? "").toLowerCase();
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(role)) return c.json({ error: "Hanya admin dapat membuat magic link" }, 403);

  const { generusId } = await c.req.json().catch(() => ({} as any));
  if (!generusId) return c.json({ error: "generusId wajib" }, 400);
  // Pastikan generus ada dan dalam scope admin
  const exists: any = await (c.env.DB as any).prepare("SELECT id, desa_id, kelompok_id FROM generus WHERE id = ?").bind(String(generusId)).first();
  if (!exists) return c.json({ error: "Generus tidak ditemukan" }, 404);
  if (role === "admin_kelompok" && payload.kelompokId && exists.kelompok_id !== payload.kelompokId) {
    return c.json({ error: "Tidak diizinkan membuat link untuk generus di luar kelompok Anda" }, 403);
  }
  if (role === "admin_desa" && payload.desaId && exists.desa_id !== payload.desaId) {
    return c.json({ error: "Tidak diizinkan membuat link untuk generus di luar desa Anda" }, 403);
  }

  const rawToken = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const hash = await sha256(rawToken);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const d = db(c);
  await d.insert(schema.magicTokens).values({ id: crypto.randomUUID(), generusId: String(generusId), email: String(generusId), tokenHash: hash, expiresAt } as any);
  return c.json({ token: rawToken, expiresAt });
});

app.get("/api/auth/magic/verify", async (c) => {
  const token = c.req.query("token") || "";
  if (!token) return c.json({ error: "token wajib" }, 400);
  const hash = await sha256(token);
  const found: any = await (c.env.DB as any).prepare("SELECT * FROM magic_tokens WHERE token_hash = ?").bind(hash).first();
  if (!found) return c.json({ error: "Token tidak valid" }, 401);
  if (found.consumed_at) return c.json({ error: "Token sudah dipakai" }, 401);
  if (new Date(found.expires_at).getTime() < Date.now()) return c.json({ error: "Token kadaluarsa" }, 401);

  // Cari user & generus info beserta desa & kelompok
  const generusId = String(found.generus_id);
  const userRow: any = await (c.env.DB as any).prepare("SELECT email FROM users WHERE generus_id = ?").bind(generusId).first();
  const generusRow: any = await (c.env.DB as any).prepare(`
    SELECT g.nama, g.nomor_unik, d.nama as desa_nama, k.nama as kelompok_nama 
    FROM generus g 
    LEFT JOIN desa d ON g.desa_id = d.id 
    LEFT JOIN kelompok k ON g.kelompok_id = k.id 
    WHERE g.id = ?
  `).bind(generusId).first();

  return c.json({
    ok: true,
    generusId: found.generus_id,
    expiresAt: found.expires_at,
    email: userRow?.email ?? null,
    nama: generusRow?.nama ?? null,
    nomorUnik: generusRow?.nomor_unik ?? null,
    desa: generusRow?.desa_nama ?? null,
    kelompok: generusRow?.kelompok_nama ?? null,
  });
});

app.post("/api/auth/magic/set-password", async (c) => {
  const { token, password, email } = await c.req.json().catch(() => ({} as any));
  if (!token || !password) return c.json({ error: "Token dan password wajib" }, 400);
  if (String(password).length < 8) return c.json({ error: "Password minimal 8 karakter" }, 400);
  const hash = await sha256(String(token));
  const found: any = await (c.env.DB as any).prepare("SELECT * FROM magic_tokens WHERE token_hash = ?").bind(hash).first();
  if (!found) return c.json({ error: "Token tidak valid" }, 401);
  if (found.consumed_at) return c.json({ error: "Token sudah dipakai" }, 401);
  if (new Date(found.expires_at).getTime() < Date.now()) return c.json({ error: "Token kadaluarsa" }, 401);
  const generusId = String(found.generus_id);
  const dbInst = db(c);
  const { users } = schema;
  const { eq, and, ne } = await import("drizzle-orm");
  const user: any = await dbInst.query.users.findFirst({ where: eq(users.generusId, generusId) });
  if (!user) return c.json({ error: "User untuk generus ini tidak ditemukan. Hubungi admin." }, 404);

  let finalEmail = user.email;
  if (email && typeof email === "string" && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return c.json({ error: "Format email tidak valid" }, 400);
    }
    const existingOther: any = await dbInst.query.users.findFirst({
      where: and(eq(users.email, cleanEmail), ne(users.id, user.id)),
    });
    if (existingOther) {
      return c.json({ error: "Email sudah digunakan oleh akun lain" }, 409);
    }
    finalEmail = cleanEmail;
  }

  let passwordHash: string;
  try {
    const bcrypt: any = await import("bcryptjs");
    passwordHash = bcrypt.hashSync(String(password), 12);
  } catch { passwordHash = String(password); }
  let passwordPlain: string | null = null;
  try {
    const { encryptPasswordSymmetric } = await import("./services/crypto");
    passwordPlain = await encryptPasswordSymmetric(c.env as any, String(password));
  } catch {}
  await dbInst.update(users).set({ email: finalEmail, passwordHash, passwordPlain } as any).where(eq(users.id, user.id));
  await (c.env.DB as any).prepare("UPDATE magic_tokens SET consumed_at = datetime('now') WHERE token_hash = ?").bind(hash).run();
  // Auto-login: create session cookie
  const { setSessionCookie } = await import("./middleware/auth");
  const { setCsrfCookie } = await import("./middleware/csrf");
  const bearer = await setSessionCookie(c, { userId: user.id, email: finalEmail, name: user.name, role: user.role, desaId: user.desaId, kelompokId: user.kelompokId, generusId: user.generusId } as any, c.env);
  setCsrfCookie(c);
  return c.json({ success: true, token: bearer, email: finalEmail });
});

// ── Registrasi Mandiri via Invite Link (Scoped per Admin) ──
app.post("/api/auth/invite/create", async (c) => {
  const { extractToken, verifyToken } = await import("./middleware/auth");
  const token = extractToken(c);
  const payload: any = token ? await verifyToken(token, c.env) : null;
  if (!payload) return c.json({ error: "Unauthorized" }, 401);
  const role = String(payload.role ?? "").toLowerCase();
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(role)) {
    return c.json({ error: "Hanya admin yang dapat membuat link registrasi" }, 403);
  }

  const { durationMinutes, durationLabel, desaId: reqDesaId, kelompokId: reqKelompokId } = await c.req.json().catch(() => ({} as any));

  let desaId: number | null = null;
  let kelompokId: number | null = null;

  if (role === "admin_kelompok") {
    desaId = payload.desaId ? Number(payload.desaId) : null;
    kelompokId = payload.kelompokId ? Number(payload.kelompokId) : null;
  } else if (role === "admin_desa") {
    desaId = payload.desaId ? Number(payload.desaId) : null;
    kelompokId = reqKelompokId ? Number(reqKelompokId) : null;
  } else {
    // admin_daerah
    desaId = reqDesaId ? Number(reqDesaId) : null;
    kelompokId = reqKelompokId ? Number(reqKelompokId) : null;
  }

  let expiresAt: string | null = null;
  if (typeof durationMinutes === "number" && durationMinutes > 0) {
    expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();
  }

  const rawToken = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const hash = await sha256(rawToken);
  const inviteId = crypto.randomUUID();

  const d = db(c);
  await d.insert(schema.invites).values({
    id: inviteId,
    tokenHash: hash,
    rawToken: rawToken,
    scopeRole: role as any,
    desaId,
    kelompokId,
    createdBy: String(payload.userId || payload.email || "admin"),
    status: "open",
    durationLabel: durationLabel || (durationMinutes ? `${durationMinutes} menit` : "Tanpa batas"),
    expiresAt,
  } as any);

  return c.json({
    success: true,
    id: inviteId,
    token: rawToken,
    expiresAt,
    durationLabel: durationLabel || (durationMinutes ? `${durationMinutes} menit` : "Tanpa batas"),
  });
});

app.get("/api/auth/invite/list", async (c) => {
  const { extractToken, verifyToken } = await import("./middleware/auth");
  const token = extractToken(c);
  const payload: any = token ? await verifyToken(token, c.env) : null;
  if (!payload) return c.json({ error: "Unauthorized" }, 401);
  const role = String(payload.role ?? "").toLowerCase();
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(role)) {
    return c.json({ error: "Unauthorized" }, 403);
  }

  const rows: any[] = await (c.env.DB as any).prepare(`
    SELECT i.id, i.raw_token, i.scope_role, i.desa_id, i.kelompok_id, i.status, i.duration_label, i.expires_at, i.consumed_at, i.created_at,
           d.nama as desa_nama, k.nama as kelompok_nama
    FROM invites i
    LEFT JOIN desa d ON i.desa_id = d.id
    LEFT JOIN kelompok k ON i.kelompok_id = k.id
    WHERE i.created_by = ? OR (i.scope_role = ? AND (i.desa_id = ? OR i.desa_id IS NULL))
    ORDER BY i.created_at DESC
    LIMIT 30
  `).bind(
    String(payload.userId || payload.email || ""),
    role,
    payload.desaId || null
  ).all().then((r: any) => r.results || []);

  return c.json(rows);
});

app.post("/api/auth/invite/revoke", async (c) => {
  const { extractToken, verifyToken } = await import("./middleware/auth");
  const token = extractToken(c);
  const payload: any = token ? await verifyToken(token, c.env) : null;
  if (!payload) return c.json({ error: "Unauthorized" }, 401);
  const role = String(payload.role ?? "").toLowerCase();
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(role)) {
    return c.json({ error: "Unauthorized" }, 403);
  }

  const { id } = await c.req.json().catch(() => ({} as any));
  if (!id) return c.json({ error: "id wajib" }, 400);

  await (c.env.DB as any).prepare("UPDATE invites SET status = 'revoked' WHERE id = ?").bind(String(id)).run();
  return c.json({ success: true });
});

app.get("/api/auth/invite/resolve", async (c) => {
  const token = c.req.query("token") || "";
  if (!token) return c.json({ error: "Token wajib disertakan" }, 400);
  const hash = await sha256(token);

  const found: any = await (c.env.DB as any).prepare("SELECT * FROM invites WHERE token_hash = ?").bind(hash).first();
  if (!found) return c.json({ error: "Link pendaftaran tidak valid atau tidak ditemukan" }, 404);
  if (found.status === "revoked") return c.json({ error: "Link pendaftaran ini telah dicabut oleh admin" }, 410);
  if (found.expires_at && new Date(found.expires_at).getTime() < Date.now()) {
    return c.json({ error: "Link pendaftaran telah kadaluarsa" }, 410);
  }

  let desaNama: string | null = null;
  let kelompokNama: string | null = null;
  if (found.desa_id) {
    const dRow: any = await (c.env.DB as any).prepare("SELECT nama FROM desa WHERE id = ?").bind(found.desa_id).first();
    desaNama = dRow?.nama || null;
  }
  if (found.kelompok_id) {
    const kRow: any = await (c.env.DB as any).prepare("SELECT nama FROM kelompok WHERE id = ?").bind(found.kelompok_id).first();
    kelompokNama = kRow?.nama || null;
  }

  return c.json({
    ok: true,
    scopeRole: found.scope_role,
    desaId: found.desa_id,
    kelompokId: found.kelompok_id,
    desaNama,
    kelompokNama,
    expiresAt: found.expires_at,
    durationLabel: found.duration_label,
  });
});

app.post("/api/auth/invite/register", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const {
    token, nama, email, password, jenisKelamin, kategoriUsia, kategori, kategoriMudaMudi, asalDaerah,
    tempatLahir, tanggalLahir, noTelp, noTelpOrtu, namaOrtu, namaAyah, namaIbu, domisiliAnak, isOrtuSama, domisiliOrtu,
    alamat, pendidikan, kelas, namaSekolah, jurusan, semester, pekerjaan, jabatan, persetujuanBiodata,
    hobi, hobiDetail, avatarId, foto, faceEmbedding, faceImageBase64, desaId: overrideDesaId, kelompokId: overrideKelompokId
  } = body;

  if (!token) return c.json({ error: "Token registrasi wajib" }, 400);
  const hash = await sha256(String(token));
  const invite: any = await (c.env.DB as any).prepare("SELECT * FROM invites WHERE token_hash = ?").bind(hash).first();
  if (!invite) return c.json({ error: "Link registrasi tidak valid" }, 404);
  if (invite.status === "revoked") return c.json({ error: "Link registrasi ini telah dicabut oleh admin" }, 410);
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: "Link registrasi telah kadaluarsa" }, 410);
  }

  if (!nama || !nama.trim()) return c.json({ error: "Nama lengkap wajib diisi" }, 400);
  if (!jenisKelamin || (jenisKelamin !== "L" && jenisKelamin !== "P")) return c.json({ error: "Jenis kelamin wajib dipilih (L/P)" }, 400);
  if (!tempatLahir || !tempatLahir.trim()) return c.json({ error: "Tempat lahir wajib diisi" }, 400);
  if (!tanggalLahir) return c.json({ error: "Tanggal lahir wajib diisi" }, 400);
  if (!noTelp || !noTelp.trim()) return c.json({ error: "Nomor WhatsApp / HP wajib diisi" }, 400);
  if (!persetujuanBiodata) return c.json({ error: "Persetujuan penggunaan biodata wajib dicentang" }, 400);
  if (!password || String(password).length < 8) return c.json({ error: "Kata sandi minimal 8 karakter" }, 400);
  if (!email || !email.trim()) return c.json({ error: "Email Google / akun wajib diisi" }, 400);
  if (!foto || !String(foto).trim()) {
    return c.json({ error: "Foto profil wajah jelas wajib diunggah saat pendaftaran." }, 400);
  }
  const { getFeatureFlags } = await import("./utils/featureFlags");
  const flags = await getFeatureFlags(c.env as any);
  const requireSelfie = Boolean(flags.selfiePresensi);

  const { parseEmbedding, verifyFaceQualityWithKenari } = await import("./services/faceVerification");
  const parsedFaceEmbedding = parseEmbedding(faceEmbedding);
  if (requireSelfie && !parsedFaceEmbedding) {
    return c.json({ error: "Verifikasi wajah pada foto profil belum selesai atau tidak valid. Unggah ulang foto wajah yang jelas." }, 400);
  }
  const hasKenariKey = Boolean(typeof (c.env as any)?.LLM_API_KEY === "string" && (c.env as any).LLM_API_KEY.trim());
  if (typeof faceImageBase64 === "string" && faceImageBase64.trim()) {
    const quality = await verifyFaceQualityWithKenari(c.env as any, faceImageBase64);
    if (!quality.ok) {
      return c.json({ error: quality.reason || "Wajah pada foto profil tidak terlihat jelas.", code: "FACE_QUALITY_FAILED" }, 400);
    }
  } else if (hasKenariKey) {
    return c.json({ error: "Verifikasi foto profil wajah jelas wajib diselesaikan sebelum mendaftar.", code: "FACE_QUALITY_REQUIRED" }, 400);
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) return c.json({ error: "Format email tidak valid" }, 400);

  const dbInst = db(c);
  const { users, generus, desa, kelompok } = schema;
  const { eq, or, and, isNull } = await import("drizzle-orm");

  // Cek duplikasi email (hanya akun aktif / belum soft-delete)
  const existingUser: any = await dbInst.query.users.findFirst({
    where: and(eq(users.email, cleanEmail), isNull(users.deletedAt)),
  });
  if (existingUser) return c.json({ error: "Email sudah digunakan oleh akun lain. Gunakan email lain." }, 409);

  // Cek duplikasi generus aktif (nama + tanggalLahir atau noTelp); abaikan data yang sudah ditolak/soft-delete
  const dupes: any = await dbInst.query.generus.findFirst({
    where: and(
      isNull(generus.deletedAt),
      or(
        and(eq(generus.nama, nama.trim()), eq(generus.tanggalLahir, String(tanggalLahir))),
        eq(generus.noTelp, noTelp.trim())
      )
    ),
  });
  if (dupes) {
    return c.json({ error: `Data anggota dengan nama "${nama}" atau nomor HP "${noTelp}" sudah terdaftar.` }, 409);
  }

  // Tentukan desaId & kelompokId berdasarkan scope invite
  let finalDesaId: number | null = invite.desa_id || null;
  let finalKelompokId: number | null = invite.kelompok_id || null;

  if (invite.scope_role === "admin_daerah") {
    if (overrideDesaId !== undefined) finalDesaId = overrideDesaId ? Number(overrideDesaId) : null;
    if (overrideKelompokId !== undefined) finalKelompokId = overrideKelompokId ? Number(overrideKelompokId) : null;
    if (!finalDesaId) finalKelompokId = null;
  } else if (invite.scope_role === "admin_desa") {
    finalDesaId = invite.desa_id;
    if (overrideKelompokId !== undefined) finalKelompokId = overrideKelompokId ? Number(overrideKelompokId) : null;
  }

  if (!finalDesaId) {
    return c.json({ error: "Desa wajib dipilih saat pendaftaran." }, 400);
  }
  if (!finalKelompokId) {
    return c.json({ error: "Kelompok wajib dipilih saat pendaftaran." }, 400);
  }
  const kelompokMatch: any = await (c.env.DB as any)
    .prepare("SELECT id, desa_id FROM kelompok WHERE id = ?")
    .bind(finalKelompokId)
    .first();
  if (!kelompokMatch || Number(kelompokMatch.desa_id) !== Number(finalDesaId)) {
    return c.json({ error: "Kelompok yang dipilih tidak sesuai dengan Desa." }, 400);
  }

  const generusId = crypto.randomUUID();
  const nomorUnik = `GNR${Math.floor(100000 + Math.random() * 900000)}`;

  let passwordHash: string;
  try {
    const bcrypt: any = await import("bcryptjs");
    passwordHash = bcrypt.hashSync(String(password), 12);
  } catch { passwordHash = String(password); }

  let passwordPlain: string | null = null;
  try {
    const { encryptPasswordSymmetric } = await import("./services/crypto");
    passwordPlain = await encryptPasswordSymmetric(c.env as any, String(password));
  } catch {}

  const resolvedJenjang = kategori === "USMAN" || kategori === "Usia Mandiri" ? "USMAN" : "Generus";
  const cleanAyah = namaAyah ? String(namaAyah).trim() : null;
  const cleanIbu = namaIbu ? String(namaIbu).trim() : null;
  const combinedOrtu = namaOrtu
    ? String(namaOrtu).trim()
    : [cleanAyah, cleanIbu].filter(Boolean).join(" / ") || null;
  const derivedKategoriUsia = kategoriUsia || (
    resolvedJenjang === "Generus"
      ? (pendidikan === "SMP" ? "SMP" : "SMA")
      : (pendidikan === "Sedang menempuh perguruan tinggi" ? "Kuliah" : "Mandiri")
  );

  await dbInst.insert(generus).values({
    id: generusId,
    nomorUnik,
    nama: nama.trim(),
    namaOrtu: combinedOrtu,
    namaAyah: cleanAyah,
    namaIbu: cleanIbu,
    tempatLahir: tempatLahir.trim(),
    tanggalLahir: String(tanggalLahir),
    jenisKelamin: jenisKelamin === "P" ? "P" : "L",
    kategoriUsia: derivedKategoriUsia as any,
    kategori: resolvedJenjang as any,
    kategoriMudaMudi: kategoriMudaMudi || "pribumi",
    asalDaerah: asalDaerah ? asalDaerah.trim() : null,
    domisiliAnak: domisiliAnak ? domisiliAnak.trim() : (alamat ? alamat.trim() : null),
    domisiliOrtu: domisiliOrtu ? domisiliOrtu.trim() : null,
    isDomisiliOrtuSama: isOrtuSama != null ? (isOrtuSama ? 1 : 0) : 1,
    alamat: alamat ? alamat.trim() : (domisiliAnak ? domisiliAnak.trim() : null),
    noTelp: noTelp.trim(),
    noTelpOrtu: noTelpOrtu ? noTelpOrtu.trim() : null,
    pendidikan: pendidikan || (resolvedJenjang === "Generus" ? "SMP" : "SMA"),
    kelas: resolvedJenjang === "Generus" && kelas ? String(kelas).trim() : null,
    namaSekolah: resolvedJenjang === "Generus" && namaSekolah ? String(namaSekolah).trim() : null,
    jurusan: jurusan ? String(jurusan).trim() : null,
    semester: resolvedJenjang === "USMAN" && semester ? String(semester).trim() : null,
    pekerjaan: resolvedJenjang === "USMAN" && pekerjaan ? String(pekerjaan).trim() : null,
    jabatan: resolvedJenjang === "USMAN" && jabatan ? String(jabatan).trim() : null,
    persetujuanBiodata: persetujuanBiodata ? 1 : 0,
    hobi: hobi || null,
    hobiDetail: hobiDetail || null,
    avatarId: avatarId || null,
    foto: foto || null,
    faceEmbedding: parsedFaceEmbedding ? JSON.stringify(parsedFaceEmbedding) : null,
    faceEnrolledAt: parsedFaceEmbedding ? new Date().toISOString() : null,
    desaId: finalDesaId,
    kelompokId: finalKelompokId,
    isGenerus: 1,
    createdBy: invite.created_by,
  } as any);

  const needsApproval = Boolean(flags.registrationApproval);

  const userId = crypto.randomUUID();
  await dbInst.insert(users).values({
    id: userId,
    name: nama.trim(),
    email: cleanEmail,
    passwordHash,
    passwordPlain,
    role: "generus",
    generusId,
    desaId: finalDesaId,
    kelompokId: finalKelompokId,
    approvalStatus: needsApproval ? "pending" : "approved",
  } as any);

  // Catat waktu pendaftaran terakhir (link tetap aktif hingga masa aktif berakhir atau dicabut)
  await (c.env.DB as any).prepare("UPDATE invites SET status = 'open', consumed_at = datetime('now') WHERE id = ?").bind(invite.id).run();

  // Ambil nama desa & kelompok untuk info kartu
  let desaNama = "";
  let kelompokNama = "";
  if (finalDesaId) {
    const dRow: any = await (c.env.DB as any).prepare("SELECT nama FROM desa WHERE id = ?").bind(finalDesaId).first();
    desaNama = dRow?.nama || "";
  }
  if (finalKelompokId) {
    const kRow: any = await (c.env.DB as any).prepare("SELECT nama FROM kelompok WHERE id = ?").bind(finalKelompokId).first();
    kelompokNama = kRow?.nama || "";
  }

  const memberPayload = {
    id: generusId,
    nama: nama.trim(),
    nomorUnik,
    desa: desaNama,
    kelompok: kelompokNama,
    email: cleanEmail,
    password: String(password),
  };

  // Jika approval pendaftaran aktif, jangan buat sesi login dulu sampai disetujui admin wilayah
  if (needsApproval) {
    return c.json({
      success: true,
      pendingApproval: true,
      member: memberPayload,
    });
  }

  // Auto-login session cookie
  const { setSessionCookie } = await import("./middleware/auth");
  const { setCsrfCookie } = await import("./middleware/csrf");
  const bearer = await setSessionCookie(c, {
    userId,
    email: cleanEmail,
    name: nama.trim(),
    role: "generus",
    desaId: finalDesaId,
    kelompokId: finalKelompokId,
    generusId,
  } as any, c.env);
  setCsrfCookie(c);

  return c.json({
    success: true,
    pendingApproval: false,
    token: bearer,
    member: memberPayload,
  });
});

// ── Internal / Test trigger: manual sweep alpha (bisa dipanggil admin atau test script) ──
app.post("/api/_internal/alpha-sweep", async (c) => {
  const { extractToken, verifyToken } = await import("./middleware/auth");
  const token = extractToken(c);
  const payload: any = token ? await verifyToken(token, c.env) : null;
  if (String(payload?.role ?? "").toLowerCase() !== "admin_daerah") return c.json({ error: "Forbidden" }, 403);
  const { runAlphaSweep } = await import("./jobs/alphaSweep");
  const summary = await runAlphaSweep({ DB: c.env.DB });
  return c.json({ success: true, ...summary });
});

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ── SPA Fallback untuk semua route GET non-API (termasuk WebView/SW/client tanpa Sec-Fetch-Mode: navigate) ──
app.get("*", async (c) => {
  const path = c.req.path;
  if (path.startsWith("/api/") || path === "/api") {
    return c.json({ error: "Not Found" }, 404);
  }
  if (c.env.ASSETS) {
    const assetRes = await c.env.ASSETS.fetch(c.req.raw);
    if (assetRes.status !== 404) return assetRes;
    const lastSeg = path.split("/").pop() || "";
    if (lastSeg.includes(".")) return assetRes;
    const indexUrl = new URL("/index.html", c.req.url);
    return c.env.ASSETS.fetch(new Request(indexUrl, { method: "GET", headers: c.req.raw.headers }));
  }
  return c.text("Not Found", 404);
});

// ── Cloudflare Worker scheduled handler (Cron Trigger setiap 15 menit) ──
async function scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
  const { runAlphaSweep } = await import("./jobs/alphaSweep");
  ctx.waitUntil(runAlphaSweep({ DB: env.DB }));
}

export default {
  fetch: app.fetch,
  scheduled,
};
