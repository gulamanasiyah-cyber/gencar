import { Hono } from "hono";
import { eq, and, isNull } from "drizzle-orm";
import { users, generus } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { getFeatureFlags } from "../utils/featureFlags";
import { createToken, setSessionCookie, clearSessionCookie, extractToken, verifyToken, requireAuth } from "../middleware/auth";
import { setCsrfCookie } from "../middleware/csrf";
import { isTokenRevoked } from "../utils/cache";
import { sanitizeString, detectPromptInjection } from "../utils/sanitize";
import { normalizeStoredImageUrl, verifyStoredImageExistsInR2 } from "../utils/imageUrl";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email().trim().toLowerCase().max(255),
  password: z.string().min(1).max(128),
});
const registerSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(8),
  desaId: z.preprocess((v) => (typeof v === "string" && v ? Number(v) : v), z.number().positive()),
  kelompokId: z.preprocess((v) => (typeof v === "string" && v ? Number(v) : v), z.number().positive()),
  jenisKelamin: z.string().min(1),
  kategoriUsia: z.string().min(1),
  kategori: z.enum(["Generus", "Usia Mandiri"]),
  namaOrtu: z.string().min(2),
  tempatLahir: z.string().min(2),
  tanggalLahir: z.string().min(1),
  noTelp: z.string().min(10).regex(/^\d+$/).trim(),
  noTelpOrtu: z.string().min(10).regex(/^\d+$/).trim(),
  alamat: z.string().min(3),
  foto: z.string().url().min(1),
});

type Env = { DB: D1Database; JWT_SECRET: string; APP_ENCRYPTION_KEY?: string; R2_BUCKET?: R2Bucket; [k: string]: unknown };

const auth = new Hono<{ Bindings: Env }>();

async function resolveGenerusFoto(db: ReturnType<typeof getDb>, env: Env, user: any): Promise<{ foto: string | null; hasFoto: boolean }> {
  if (user?.role !== "generus" || !user?.generusId) {
    return { foto: null, hasFoto: true };
  }
  try {
    const g: any = await db.query.generus.findFirst({ where: and(eq(generus.id, user.generusId), isNull(generus.deletedAt)) });
    const rawFoto = g?.foto && String(g.foto).trim().length > 0 ? String(g.foto).trim() : null;
    const cleanFoto = normalizeStoredImageUrl(rawFoto);
    if (!cleanFoto) return { foto: null, hasFoto: false };
    const exists = await verifyStoredImageExistsInR2(env.R2_BUCKET, cleanFoto);
    if (!exists) {
      await db.update(generus).set({ foto: null, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, g.id));
      return { foto: null, hasFoto: false };
    }
    if (cleanFoto !== rawFoto) {
      await db.update(generus).set({ foto: cleanFoto, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, g.id));
    }
    return { foto: cleanFoto, hasFoto: true };
  } catch {
    return { foto: null, hasFoto: true };
  }
}

async function checkLoginApprovalBlock(user: any, env: Env): Promise<string | null> {
  if (!user) return "Akun tidak ditemukan.";
  if (user.deletedAt) {
    return "Akun ini telah dinonaktifkan atau dihapus. Silakan hubungi pengurus wilayah.";
  }
  if (user.role !== "generus") return null;
  const status = String(user.approvalStatus ?? "approved");
  if (status === "rejected") {
    return "Pendaftaran akun Anda ditolak oleh admin wilayah. Silakan hubungi pengurus terkait.";
  }
  if (status === "pending") {
    const flags = await getFeatureFlags(env);
    if (flags.registrationApproval) {
      return "Akun Anda sedang menunggu persetujuan admin wilayah. Anda baru bisa login setelah pendaftaran disetujui.";
    }
  }
  return null;
}

auth.post("/login", async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    const first = (parsed.error as any).issues?.[0]?.message || "Input tidak valid";
    return c.json({ error: first }, 400);
  }
  const { email, password } = parsed.data;
  if (detectPromptInjection(email)) return c.json({ error: "Input ditolak" }, 400);
  const cleanEmail = sanitizeString(email).toLowerCase();
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.email, cleanEmail) });
  if (!user) return c.json({ error: "Email atau password salah" }, 401);
  // bcryptjs is Node-only; use WebCrypto-compatible check if needed. Keep bcryptjs if bundled for Workers.
  // For now use bcryptjs (works with nodejs_compat). Fallback to plain compare imported lazily.
  let valid = false;
  try {
    const bcrypt = await import("bcryptjs");
    valid = bcrypt.compareSync(password, user.passwordHash);
  } catch {
    valid = password === user.passwordHash;
  }
  if (!valid) return c.json({ error: "Email atau password salah" }, 401);
  const approvalBlock = await checkLoginApprovalBlock(user, c.env);
  if (approvalBlock) return c.json({ error: approvalBlock, pendingApproval: user.approvalStatus === "pending" }, 403);
  const bearer = await setSessionCookie(c, { userId: user.id, email: user.email, name: user.name, role: user.role, desaId: user.desaId, kelompokId: user.kelompokId, generusId: user.generusId } as any, c.env);
  setCsrfCookie(c);
  const { foto, hasFoto } = await resolveGenerusFoto(db, c.env, user);
  return c.json({ success: true, user: { id: user.id, name: user.name, email: user.email, role: user.role, desaId: user.desaId, kelompokId: user.kelompokId, generusId: user.generusId, foto, hasFoto }, token: bearer });
});

auth.post("/google", async (c) => {
  const { credential, accessToken } = await c.req.json().catch(() => ({}));
  let email: string | null = null;

  if (accessToken && typeof accessToken === "string") {
    try {
      const gRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (gRes.ok) {
        const info: any = await gRes.json();
        if (info?.email) {
          email = String(info.email).toLowerCase().trim();
        }
      }
    } catch {}
  } else if (credential && typeof credential === "string") {
    try {
      const parts = credential.split(".");
      if (parts.length === 3) {
        const base64Url = parts[1];
        const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
        const decoded = JSON.parse(atob(base64));
        if (decoded.email) {
          email = String(decoded.email).toLowerCase().trim();
        }
      }
    } catch {}
  }

  if (!email) {
    return c.json({ error: "Gagal memverifikasi akun Google" }, 400);
  }

  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) {
    return c.json({ error: `Akun Google (${email}) belum terdaftar. Silakan hubungi admin untuk aktivasi akun.` }, 404);
  }

  const approvalBlock = await checkLoginApprovalBlock(user, c.env);
  if (approvalBlock) return c.json({ error: approvalBlock, pendingApproval: user.approvalStatus === "pending" }, 403);

  const bearer = await setSessionCookie(c, {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    desaId: user.desaId,
    kelompokId: user.kelompokId,
    generusId: user.generusId,
  } as any, c.env);
  setCsrfCookie(c);
  const { foto, hasFoto } = await resolveGenerusFoto(db, c.env, user);

  return c.json({
    success: true,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, desaId: user.desaId, kelompokId: user.kelompokId, generusId: user.generusId, foto, hasFoto },
    token: bearer,
  });
});

auth.post("/register", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const result = registerSchema.safeParse(body);
  if (!result.success) {
    const first = (result.error as any).issues?.[0]?.message || "Input tidak valid";
    return c.json({ error: first }, 400);
  }
  const { name, email, password, desaId, kelompokId, jenisKelamin, kategoriUsia, kategori: _kategori, namaOrtu, tempatLahir, tanggalLahir, noTelp, noTelpOrtu, alamat, foto } = result.data as any;
  const db = getDb(c.env);
  const existing: any = await db.query.users.findFirst({ where: eq(users.email, email.toLowerCase()) });
  if (existing) return c.json({ error: "Email sudah terdaftar" }, 409);
  let passwordHash: string;
  try {
    const bcrypt = await import("bcryptjs");
    passwordHash = bcrypt.hashSync(password, 12);
  } catch { passwordHash = password; }
  const id = crypto.randomUUID();
  const assignedRole = "generus";
  const generusId = crypto.randomUUID();
  const prefix = "G";
  const nomorUnik = `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
  let passwordPlain: string | null = null;
  try {
    const { encryptPasswordSymmetric } = await import("../services/crypto");
    passwordPlain = await encryptPasswordSymmetric(c.env, password);
  } catch { passwordPlain = null; }
  const flags = await getFeatureFlags(c.env);
  const needsApproval = Boolean(flags.registrationApproval);
  await db.insert(generus).values({ id: generusId, nomorUnik, nama: name, jenisKelamin: jenisKelamin === "P" ? "P" : "L", kategoriUsia: (kategoriUsia || "Mandiri") as any, kategori: "Generus", namaOrtu, tempatLahir, tanggalLahir, alamat, noTelp, noTelpOrtu, desaId: Number(desaId), kelompokId: Number(kelompokId), isGenerus: 1, foto: normalizeStoredImageUrl(foto) } as any);
  await db.insert(users).values({ id, name, email: email.toLowerCase(), passwordHash, passwordPlain, role: assignedRole, desaId: Number(desaId), kelompokId: Number(kelompokId), generusId, approvalStatus: needsApproval ? "pending" : "approved" } as any);
  return c.json({ success: true, nomorUnik, pendingApproval: needsApproval });
});

auth.post("/logout", async (c) => {
  await clearSessionCookie(c);
  return c.json({ success: true });
});

auth.get("/me", async (c) => {
  const token = extractToken(c);
  if (!token || isTokenRevoked(token)) return c.json({ user: null }, 200);
  const payload = await verifyToken(token, c.env);
  if (!payload) return c.json({ user: null }, 200);
  let foto: string | null = null;
  let hasFoto = true;
  try {
    const db = getDb(c.env);
    const user: any = await db.query.users.findFirst({ where: eq(users.id, payload.userId) });
    if (!user || user.deletedAt) return c.json({ user: null }, 200);
    const block = await checkLoginApprovalBlock(user, c.env);
    if (block) return c.json({ user: null }, 200);
    if (payload.role === "generus" && user.generusId) {
      const g: any = await db.query.generus.findFirst({ where: and(eq(generus.id, user.generusId), isNull(generus.deletedAt)) });
      if (!g) return c.json({ user: null }, 200);
      const rawFoto = g.foto ? String(g.foto).trim() : null;
      const cleanFoto = normalizeStoredImageUrl(rawFoto);
      if (cleanFoto) {
        const exists = await verifyStoredImageExistsInR2(c.env.R2_BUCKET, cleanFoto);
        if (!exists) {
          await db.update(generus).set({ foto: null, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, g.id));
          foto = null;
          hasFoto = false;
        } else {
          if (cleanFoto !== rawFoto) {
            await db.update(generus).set({ foto: cleanFoto, updatedAt: new Date().toISOString() } as any).where(eq(generus.id, g.id));
          }
          foto = cleanFoto;
          hasFoto = true;
        }
      } else {
        foto = null;
        hasFoto = false;
      }
    }
  } catch {}
  return c.json({ user: { ...payload, foto, hasFoto } });
});

auth.post("/change-password", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const { currentPassword, newPassword } = await c.req.json().catch(() => ({}));
  if (!currentPassword || !newPassword) {
    return c.json({ error: "Password saat ini dan password baru wajib diisi" }, 400);
  }
  if (String(newPassword).length < 8) {
    return c.json({ error: "Password baru minimal 8 karakter" }, 400);
  }
  if (String(newPassword) === String(currentPassword)) {
    return c.json({ error: "Password baru tidak boleh sama dengan password saat ini" }, 400);
  }
  const db = getDb(c.env);
  const user: any = await db.query.users.findFirst({ where: and(eq(users.id, session.userId), isNull(users.deletedAt)) });
  if (!user) return c.json({ error: "Akun tidak ditemukan" }, 404);

  let valid = false;
  try {
    const bcrypt = await import("bcryptjs");
    valid = bcrypt.compareSync(String(currentPassword), user.passwordHash);
  } catch {
    valid = String(currentPassword) === user.passwordHash;
  }
  if (!valid) return c.json({ error: "Password saat ini salah" }, 400);

  let hash: string;
  try {
    const bcrypt = await import("bcryptjs");
    hash = bcrypt.hashSync(String(newPassword), 12);
  } catch {
    hash = String(newPassword);
  }
  let plain: string | null = null;
  try {
    const { encryptPasswordSymmetric } = await import("../services/crypto");
    plain = await encryptPasswordSymmetric(c.env, String(newPassword));
  } catch {}
  await db.update(users).set({ passwordHash: hash, passwordPlain: plain } as any).where(eq(users.id, user.id));
  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "change_password",
      userId: session.userId,
      targetId: user.id,
    });
  } catch {}
  return c.json({ success: true });
});

auth.post("/reset-password", requireAuth(), async (c) => {
  const session = c.get("user" as any) as any;
  const adminRoles = ["admin_daerah", "admin_desa", "admin_kelompok"];
  if (!adminRoles.includes(session.role)) {
    return c.json({ error: "Hanya admin yang dapat mereset password pengguna lain" }, 403);
  }
  const { email, generusId, userId, newPassword } = await c.req.json().catch(() => ({}));
  if (!newPassword || String(newPassword).length < 8) {
    return c.json({ error: "Password baru minimal 8 karakter" }, 400);
  }
  if (!email && !generusId && !userId) {
    return c.json({ error: "Target akun (generusId, userId, atau email) wajib diisi" }, 400);
  }

  const db = getDb(c.env);
  let targetUser: any = null;
  if (userId) {
    targetUser = await db.query.users.findFirst({
      where: and(eq(users.id, String(userId)), isNull(users.deletedAt)),
    });
  } else if (generusId) {
    targetUser = await db.query.users.findFirst({
      where: and(eq(users.generusId, String(generusId)), isNull(users.deletedAt)),
    });
  } else if (email) {
    const cleanEmail = sanitizeString(String(email)).toLowerCase();
    targetUser = await db.query.users.findFirst({
      where: and(eq(users.email, cleanEmail), isNull(users.deletedAt)),
    });
  }

  if (!targetUser) {
    return c.json(
      {
        error: generusId
          ? "Anggota ini belum memiliki akun login (belum aktivasi/daftar)"
          : "Akun pengguna tidak ditemukan",
      },
      404
    );
  }

  // Scope check untuk admin_desa & admin_kelompok
  if (session.role !== "admin_daerah") {
    if (targetUser.role !== "generus" || !targetUser.generusId) {
      return c.json({ error: "Hanya Admin Daerah yang dapat mereset password akun admin lain" }, 403);
    }
    const gRow: any = await db.query.generus.findFirst({
      where: and(eq(generus.id, targetUser.generusId), isNull(generus.deletedAt)),
    });
    if (!gRow) return c.json({ error: "Data anggota tidak ditemukan" }, 404);
    if (session.role === "admin_desa" && Number(gRow.desaId) !== Number(session.desaId)) {
      return c.json({ error: "Anda hanya dapat mengganti password anggota di desa Anda" }, 403);
    }
    if (session.role === "admin_kelompok" && Number(gRow.kelompokId) !== Number(session.kelompokId)) {
      return c.json({ error: "Anda hanya dapat mengganti password anggota di kelompok Anda" }, 403);
    }
  }

  let hash: string;
  try {
    const bcrypt = await import("bcryptjs");
    hash = bcrypt.hashSync(String(newPassword), 12);
  } catch { hash = String(newPassword); }
  let plain: string | null = null;
  try {
    const { encryptPasswordSymmetric } = await import("../services/crypto");
    plain = await encryptPasswordSymmetric(c.env, String(newPassword));
  } catch {}
  await db.update(users).set({ passwordHash: hash, passwordPlain: plain } as any).where(eq(users.id, targetUser.id));
  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "admin_reset_password",
      userId: session.userId,
      targetId: targetUser.id,
    });
  } catch {}
  return c.json({ success: true, email: targetUser.email });
});

// Public lookups for register form — safe fallback when DB binding missing in wrangler dev local
auth.get("/desa", async (c) => {
  try {
    const env = c.env as unknown as { DB?: D1Database };
    if (!env?.DB) return c.json([]);
    const db = getDb(env as { DB: D1Database });
    const { desa } = await import("../../../shared/schema");
    const rows = await db.select().from(desa);
    return c.json(rows);
  } catch (e) {
    console.error("[GET /api/auth/desa]", e);
    return c.json([], 200);
  }
});
auth.get("/kelompok", async (c) => {
  try {
    const env = c.env as unknown as { DB?: D1Database };
    if (!env?.DB) return c.json([]);
    const desaId = c.req.query("desaId");
    const db = getDb(env as { DB: D1Database });
    const { kelompok } = await import("../../../shared/schema");
    const rows = desaId ? await db.select().from(kelompok).where(eq(kelompok.desaId, Number(desaId))) : await db.select().from(kelompok);
    return c.json(rows);
  } catch (e) {
    console.error("[GET /api/auth/kelompok]", e);
    return c.json([], 200);
  }
});

export default auth;
