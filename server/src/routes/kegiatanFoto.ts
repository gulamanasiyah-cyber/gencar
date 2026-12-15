import { Hono } from "hono";
import { and, desc, eq, isNull } from "drizzle-orm";
import { kegiatan, kegiatanFoto, users } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth, type JWTPayload } from "../middleware/auth";

type Env = {
  DB: D1Database;
  JWT_SECRET: string;
  R2_BUCKET?: R2Bucket;
  [k: string]: unknown;
};

const r = new Hono<{ Bindings: Env }>();

const MAX_URL_LENGTH = 1000;
const MAX_DATA_URL_LENGTH = 2 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 300;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function isAdminRole(role?: string | null): boolean {
  return role === "admin_daerah" || role === "admin_desa" || role === "admin_kelompok";
}

function hasKegiatanScope(
  session: JWTPayload,
  keg: { desaId: number | null; kelompokId: number | null }
): boolean {
  if (session.role === "admin_daerah") return true;
  if (session.role === "admin_desa") {
    return Boolean(session.desaId && keg.desaId === session.desaId);
  }
  if (session.role === "admin_kelompok") {
    return Boolean(session.kelompokId && keg.kelompokId === session.kelompokId);
  }
  return false;
}

function normalizeAndValidateUrl(rawUrl: unknown): { url?: string; error?: string } {
  if (typeof rawUrl !== "string") {
    return { error: "URL foto wajib diisi" };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { error: "URL foto tidak boleh kosong" };
  }

  const isInternalImage = trimmed.startsWith("/api/images/");
  const isHttps = trimmed.startsWith("https://");
  const isDataImage = trimmed.startsWith("data:image/");

  if (!isInternalImage && !isHttps && !isDataImage) {
    return { error: "URL foto harus diawali /api/images/, https://, atau data:image/" };
  }

  if (isDataImage) {
    if (trimmed.length > MAX_DATA_URL_LENGTH) {
      return { error: "Ukuran data gambar terlalu besar" };
    }
    return { url: trimmed };
  }

  // Strip temporary signed query params on internal /api/images/ URLs so stored gallery URLs do not expire
  const cleanUrl = isInternalImage ? trimmed.split("?")[0] : trimmed;
  if (cleanUrl.length > MAX_URL_LENGTH) {
    return { error: `URL foto maksimal ${MAX_URL_LENGTH} karakter` };
  }
  return { url: cleanUrl };
}

function normalizeCaption(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_CAPTION_LENGTH);
}

// GET /:id/foto — daftar foto dokumentasi kegiatan
r.get("/:id/foto", requireAuth(), async (c) => {
  const kegiatanId = c.req.param("id");
  const db = getDb(c.env);

  const keg = await db.query.kegiatan.findFirst({
    where: and(eq(kegiatan.id, kegiatanId), isNull(kegiatan.deletedAt)),
  });
  if (!keg) {
    return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  }

  const items = await db
    .select({
      id: kegiatanFoto.id,
      kegiatanId: kegiatanFoto.kegiatanId,
      url: kegiatanFoto.url,
      caption: kegiatanFoto.caption,
      uploadedBy: kegiatanFoto.uploadedBy,
      uploaderName: users.name,
      createdAt: kegiatanFoto.createdAt,
    })
    .from(kegiatanFoto)
    .leftJoin(users, eq(kegiatanFoto.uploadedBy, users.id))
    .where(eq(kegiatanFoto.kegiatanId, kegiatanId))
    .orderBy(desc(kegiatanFoto.createdAt));

  return c.json({ items });
});

// POST /:id/foto — unggah / simpan foto kegiatan (JSON { url, caption } atau multipart/form-data)
r.post("/:id/foto", requireAuth(), async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session?.role)) {
    return c.json({ error: "Hanya admin yang dapat mengunggah foto kegiatan" }, 403);
  }

  const kegiatanId = c.req.param("id");
  const db = getDb(c.env);

  const keg = await db.query.kegiatan.findFirst({
    where: and(eq(kegiatan.id, kegiatanId), isNull(kegiatan.deletedAt)),
  });
  if (!keg) {
    return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  }
  if (!hasKegiatanScope(session, keg)) {
    return c.json({ error: "Anda tidak memiliki akses untuk mengelola foto kegiatan ini" }, 403);
  }

  const contentType = c.req.header("content-type") || "";
  let finalUrl = "";
  let caption: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const body: any = await c.req.parseBody().catch(() => ({}));
    const file = body.file as File | undefined;
    caption = normalizeCaption(body.caption);

    if (file && typeof (file as any).arrayBuffer === "function") {
      const mime = String((file as any).type || "");
      if (!mime.startsWith("image/")) {
        return c.json({ error: "File harus berupa gambar (JPG, PNG, WebP)" }, 400);
      }
      const size = Number((file as any).size || 0);
      if (size > MAX_UPLOAD_BYTES) {
        return c.json({ error: "Ukuran foto maksimal 5 MB" }, 400);
      }
      if (!c.env.R2_BUCKET) {
        return c.json({ error: "Penyimpanan R2 tidak tersedia" }, 503);
      }
      const rawName = String((file as any).name || "foto.jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
      const key = `kegiatan-${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${rawName}`;
      await c.env.R2_BUCKET.put(`uploads/${key}`, await (file as any).arrayBuffer(), {
        httpMetadata: { contentType: mime || "image/jpeg" },
      });
      finalUrl = `/api/images/${key}`;
    } else if (typeof body.url === "string") {
      const validated = normalizeAndValidateUrl(body.url);
      if (validated.error || !validated.url) {
        return c.json({ error: validated.error || "URL foto tidak valid" }, 400);
      }
      finalUrl = validated.url;
    } else {
      return c.json({ error: "File gambar atau URL foto wajib disertakan" }, 400);
    }
  } else {
    const body: any = await c.req.json().catch(() => ({}));
    const validated = normalizeAndValidateUrl(body?.url);
    if (validated.error || !validated.url) {
      return c.json({ error: validated.error || "URL foto tidak valid" }, 400);
    }
    finalUrl = validated.url;
    caption = normalizeCaption(body?.caption);
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await db.insert(kegiatanFoto).values({
    id,
    kegiatanId,
    url: finalUrl,
    caption,
    uploadedBy: session.userId,
    createdAt,
  });

  const item = {
    id,
    kegiatanId,
    url: finalUrl,
    caption,
    uploadedBy: session.userId,
    uploaderName: session.name || null,
    createdAt,
  };

  return c.json({ item }, 201);
});

// DELETE /:id/foto/:fotoId — hapus foto kegiatan
r.delete("/:id/foto/:fotoId", requireAuth(), async (c) => {
  const session = c.get("user" as any) as JWTPayload;
  if (!isAdminRole(session?.role)) {
    return c.json({ error: "Hanya admin yang dapat menghapus foto kegiatan" }, 403);
  }

  const kegiatanId = c.req.param("id");
  const fotoId = c.req.param("fotoId");
  const db = getDb(c.env);

  const keg = await db.query.kegiatan.findFirst({
    where: and(eq(kegiatan.id, kegiatanId), isNull(kegiatan.deletedAt)),
  });
  if (!keg) {
    return c.json({ error: "Kegiatan tidak ditemukan" }, 404);
  }
  if (!hasKegiatanScope(session, keg)) {
    return c.json({ error: "Anda tidak memiliki akses untuk menghapus foto kegiatan ini" }, 403);
  }

  const existing = await db.query.kegiatanFoto.findFirst({
    where: and(eq(kegiatanFoto.id, fotoId), eq(kegiatanFoto.kegiatanId, kegiatanId)),
  });
  if (!existing) {
    return c.json({ error: "Foto tidak ditemukan" }, 404);
  }

  await db
    .delete(kegiatanFoto)
    .where(and(eq(kegiatanFoto.id, fotoId), eq(kegiatanFoto.kegiatanId, kegiatanId)));

  // Best-effort R2 cleanup if URL maps to /api/images/<key>
  if (c.env.R2_BUCKET && existing.url.startsWith("/api/images/")) {
    const key = existing.url.slice("/api/images/".length).split("?")[0];
    if (key && !key.includes("..")) {
      try {
        await c.env.R2_BUCKET.delete(`uploads/${key}`);
      } catch {
        // Ignore R2 cleanup errors so DB deletion remains authoritative
      }
    }
  }

  return c.json({ ok: true });
});

export default r;
