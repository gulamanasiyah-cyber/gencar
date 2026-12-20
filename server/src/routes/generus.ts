import { Hono } from "hono";
import { eq, and, or, like, sql, not, isNull, isNotNull, notInArray } from "drizzle-orm";
import { generus, desa, kelompok, users, settings, absensi, kegiatan } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth } from "../middleware/auth";
import { decryptPasswordSymmetric, encryptPasswordSymmetric } from "../services/crypto";
import { parseJsonStringArray, serializeStringArray } from "../../../shared/dapukan";
import { normalizeStoredImageUrl } from "../utils/imageUrl";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();

function generateNomorUnik() { return `GNR${Math.floor(100000 + Math.random() * 900000)}`; }

function buildWhereClause(session: any, search?: string, _ignoreRoleRestriction?: boolean, statusNikah?: string, desaId?: string, kelompokId?: string, jenisKelamin?: string, _status?: string, kategoriUsia?: string, _notInMandiri?: boolean, isGenerus?: boolean, pendidikan?: string, _mandiriDesaId?: string, _mandiriDaerahId?: string, _mandiriKelompokId?: string, isPnkb?: boolean, dapukan?: string) {
  const conditions: any[] = [isNull(generus.deletedAt)];
  if (isPnkb) conditions.push(or(like(generus.nomorUnik, 'PNKB-%'), like(generus.nomorUnik, 'PNB-%')));
  else if (isGenerus) {
    conditions.push(eq(generus.isGenerus, 1));
    conditions.push(and(not(like(generus.nomorUnik, 'PNKB-%')), not(like(generus.nomorUnik, 'PNB-%'))));
  }
  if (session?.role === "admin_desa") {
    conditions.push(session.desaId ? eq(generus.desaId, session.desaId) : sql`1 = 0`);
  } else if (session?.role === "admin_kelompok") {
    conditions.push(session.kelompokId ? eq(generus.kelompokId, session.kelompokId) : sql`1 = 0`);
  }
  if (desaId && desaId !== "all" && !isNaN(Number(desaId))) conditions.push(eq(generus.desaId, Number(desaId)));
  if (kelompokId && kelompokId !== "all" && !isNaN(Number(kelompokId))) conditions.push(eq(generus.kelompokId, Number(kelompokId)));
  if (statusNikah && statusNikah !== "all") conditions.push(eq(generus.statusNikah, statusNikah as any));
  if (kategoriUsia && kategoriUsia !== "all") conditions.push(eq(generus.kategoriUsia, kategoriUsia as any));
  if (pendidikan && pendidikan !== "all") {
    if (/^[SD][1-4]$/i.test(pendidikan)) {
      const char = pendidikan[0].toUpperCase(); const num = pendidikan[1];
      conditions.push(or(like(generus.pendidikan, `${char}${num}%`), like(generus.pendidikan, `${char}-${num}%`), like(generus.pendidikan, `${char} ${num}%`), like(generus.pendidikan, `${char}.${num}%`)));
    } else conditions.push(like(generus.pendidikan, `${pendidikan}%`));
  }
  if (search) {
    const t = search.trim();
    if (/^GNR\d+$/i.test(t)) conditions.push(eq(generus.nomorUnik, t.toUpperCase()));
    else conditions.push(or(like(generus.nama, `%${t}%`), like(generus.nomorUnik, `%${t}%`), like(desa.nama, `%${t}%`), like(kelompok.nama, `%${t}%`), like(generus.alamat, `%${t}%`)));
  }
  if (jenisKelamin && (jenisKelamin === "L" || jenisKelamin === "P")) conditions.push(eq(generus.jenisKelamin, jenisKelamin as any));
  if (dapukan && dapukan !== "all") {
    const dTrim = dapukan.trim();
    if (dTrim) conditions.push(like(generus.dapukan, `%${dTrim}%`));
  }
  // Exclude admin accounts — they are not real anggota
  conditions.push(sql`${generus.id} NOT IN (SELECT generus_id FROM users WHERE generus_id IS NOT NULL AND role IN ('admin_daerah', 'admin_desa', 'admin_kelompok'))`);
  return (conditions.length > 0 ? and(...conditions) : undefined) as any;
}

r.use("/*", requireAuth());

function parseKelasNumber(rawKelas?: string | null, rawPendidikan?: string | null): number | null {
  const k = String(rawKelas ?? "").trim().toLowerCase();
  if (!k) return null;
  const numMatch = k.match(/\b(1[0-2]|[7-9])\b/);
  if (numMatch) return Number(numMatch[1]);
  if (/\bxii\b/.test(k)) return 12;
  if (/\bxi\b/.test(k)) return 11;
  if (/\bx\b/.test(k)) return 10;
  if (/\bix\b/.test(k)) return 9;
  if (/\bviii\b/.test(k)) return 8;
  if (/\bvii\b/.test(k)) return 7;
  // Handle "1 SMP" / "2 SMA" style
  const pend = String(rawPendidikan ?? "").toLowerCase();
  const shortMatch = k.match(/\b([1-3])\b/);
  if (shortMatch) {
    const n = Number(shortMatch[1]);
    if (k.includes("smp") || pend.includes("smp")) return 6 + n;
    if (k.includes("sma") || k.includes("smk") || k.includes("ma") || pend.includes("sma")) return 9 + n;
  }
  return null;
}

function computePromotion(row: {
  kelas?: string | null;
  pendidikan?: string | null;
  kategori?: string | null;
  kategoriUsia?: string | null;
}, luluskanKelas12: boolean) {
  // Skip yang sudah USMAN
  if (row.kategori === "USMAN" || row.kategori === "Usia Mandiri") return null;
  const grade = parseKelasNumber(row.kelas, row.pendidikan);
  if (!grade || grade < 7 || grade > 12) return null;

  if (grade === 7) {
    return {
      groupKey: "7->8",
      fromLabel: "SMP · Kelas 7",
      toLabel: "SMP · Kelas 8",
      nextKelas: "Kelas 8",
      nextPendidikan: "SMP",
      nextKategori: "Generus",
      nextKategoriUsia: "SMP",
    };
  }
  if (grade === 8) {
    return {
      groupKey: "8->9",
      fromLabel: "SMP · Kelas 8",
      toLabel: "SMP · Kelas 9",
      nextKelas: "Kelas 9",
      nextPendidikan: "SMP",
      nextKategori: "Generus",
      nextKategoriUsia: "SMP",
    };
  }
  if (grade === 9) {
    return {
      groupKey: "9->10",
      fromLabel: "SMP · Kelas 9",
      toLabel: "SMA · Kelas 10",
      nextKelas: "Kelas 10",
      nextPendidikan: "SMA",
      nextKategori: "Generus",
      nextKategoriUsia: "SMA",
    };
  }
  if (grade === 10) {
    return {
      groupKey: "10->11",
      fromLabel: "SMA · Kelas 10",
      toLabel: "SMA · Kelas 11",
      nextKelas: "Kelas 11",
      nextPendidikan: "SMA",
      nextKategori: "Generus",
      nextKategoriUsia: "SMA",
    };
  }
  if (grade === 11) {
    return {
      groupKey: "11->12",
      fromLabel: "SMA · Kelas 11",
      toLabel: "SMA · Kelas 12",
      nextKelas: "Kelas 12",
      nextPendidikan: "SMA",
      nextKategori: "Generus",
      nextKategoriUsia: "SMA",
    };
  }
  if (grade === 12 && luluskanKelas12) {
    return {
      groupKey: "12->USMAN",
      fromLabel: "SMA · Kelas 12",
      toLabel: "USMAN (Lulus SMA)",
      nextKelas: null,
      nextPendidikan: "SMA",
      nextKategori: "USMAN",
      nextKategoriUsia: "Mandiri",
    };
  }
  return null;
}

r.get("/naik-kelas/preview", async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Hanya admin yang dapat mengakses kenaikan kelas" }, 403);
  }
  const luluskanKelas12 = c.req.query("luluskanKelas12") !== "0" && c.req.query("luluskanKelas12") !== "false";
  const db = getDb(c.env);

  const conds: any[] = [
    eq(generus.isGenerus, 1),
    isNotNull(generus.kelas),
    sql`${generus.id} NOT IN (SELECT generus_id FROM users WHERE generus_id IS NOT NULL AND role IN ('admin_daerah', 'admin_desa', 'admin_kelompok'))`,
  ];
  if (session.role === "admin_desa") conds.push(session.desaId ? eq(generus.desaId, session.desaId) : sql`1 = 0`);
  if (session.role === "admin_kelompok") conds.push(session.kelompokId ? eq(generus.kelompokId, session.kelompokId) : sql`1 = 0`);

  const rows = await db
    .select({
      id: generus.id,
      nama: generus.nama,
      nomorUnik: generus.nomorUnik,
      kelas: generus.kelas,
      pendidikan: generus.pendidikan,
      kategori: generus.kategori,
      kategoriUsia: generus.kategoriUsia,
      desaNama: desa.nama,
      kelompokNama: kelompok.nama,
    })
    .from(generus)
    .leftJoin(desa, eq(generus.desaId, desa.id))
    .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
    .where(and(...conds));

  const candidates: any[] = [];
  const summary: Record<string, number> = {};

  for (const row of rows) {
    const promo = computePromotion(row, luluskanKelas12);
    if (!promo) continue;
    summary[promo.groupKey] = (summary[promo.groupKey] || 0) + 1;
    candidates.push({
      id: row.id,
      nama: row.nama,
      nomorUnik: row.nomorUnik,
      desaNama: row.desaNama || "—",
      kelompokNama: row.kelompokNama || "—",
      currentKelas: row.kelas,
      currentPendidikan: row.pendidikan,
      ...promo,
    });
  }

  candidates.sort((a, b) => a.groupKey.localeCompare(b.groupKey) || a.nama.localeCompare(b.nama));
  return c.json({ candidates, total: candidates.length, summary });
});

r.post("/naik-kelas/apply", async (c) => {
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Hanya admin yang dapat menjalankan kenaikan kelas" }, 403);
  }
  const body: any = await c.req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.map((x: any) => String(x)).filter(Boolean) : [];
  const luluskanKelas12 = body.luluskanKelas12 !== false;

  if (ids.length === 0) return c.json({ error: "Pilih minimal 1 anggota untuk dinaikkan" }, 400);

  const db = getDb(c.env);
  const conds: any[] = [
    eq(generus.isGenerus, 1),
    isNotNull(generus.kelas),
  ];
  if (session.role === "admin_desa") conds.push(session.desaId ? eq(generus.desaId, session.desaId) : sql`1 = 0`);
  if (session.role === "admin_kelompok") conds.push(session.kelompokId ? eq(generus.kelompokId, session.kelompokId) : sql`1 = 0`);

  const rows = await db
    .select({
      id: generus.id,
      kelas: generus.kelas,
      pendidikan: generus.pendidikan,
      kategori: generus.kategori,
      kategoriUsia: generus.kategoriUsia,
    })
    .from(generus)
    .where(and(...conds));

  const idSet = new Set(ids);
  let updatedCount = 0;

  for (const row of rows) {
    if (!idSet.has(row.id)) continue;
    const promo = computePromotion(row, luluskanKelas12);
    if (!promo) continue;
    await db
      .update(generus)
      .set({
        kelas: promo.nextKelas,
        pendidikan: promo.nextPendidikan,
        kategori: promo.nextKategori,
        kategoriUsia: promo.nextKategoriUsia as any,
        updatedAt: sql`(datetime('now'))`,
      } as any)
      .where(eq(generus.id, row.id));
    updatedCount++;
  }

  return c.json({ ok: true, updatedCount });
});

r.get("/", async (c) => {
  const session = c.get("user" as any) as any;
  const url = new URL(c.req.url);
  const search = (url.searchParams.get("search") || url.searchParams.get("q") || "").trim();
  const statusNikah = url.searchParams.get("statusNikah") || "all";
  const desaId = url.searchParams.get("desaId") || "";
  const kelompokId = url.searchParams.get("kelompokId") || "";
  const page = Number(url.searchParams.get("page") || "1");
  const limit = Number(url.searchParams.get("limit") || "10");
  const all = url.searchParams.get("all") === "true";
  const _mandiriOnly = url.searchParams.get("mandiriOnly") === "true";
  const _notInMandiri = url.searchParams.get("notInMandiri") === "true";
  const isGenerusPage = url.searchParams.get("isGenerus") === "true";
  const isPnkb = url.searchParams.get("isPnkb") === "true";
  let filterIsGenerus = false;
  let _kegiatanId = url.searchParams.get("kegiatanId") || "";
  const db = getDb(c.env);
  if (!_kegiatanId) {
    const activeSetting: any = await db.select().from(settings).where(eq(settings.key, "mandiri_active_kegiatan_id")).limit(1);
    _kegiatanId = activeSetting[0]?.value || "";
  }
  if (!all || isGenerusPage) filterIsGenerus = true;
  const jenisKelamin = url.searchParams.get("jenisKelamin") || "all";
  const status = url.searchParams.get("status") || "all";
  const kategoriUsia = url.searchParams.get("kategoriUsia") || "all";
  const pendidikan = url.searchParams.get("pendidikan") || "all";
  const dapukan = (url.searchParams.get("dapukan") || "").trim();
  const sortBy = url.searchParams.get("sortBy") || "nama";
  const order = url.searchParams.get("order") || "asc";
  const offset = (page - 1) * limit;
  const finalWhere = buildWhereClause(session, search, all, statusNikah, desaId, kelompokId, jenisKelamin, status, kategoriUsia, _notInMandiri, filterIsGenerus, pendidikan, undefined, undefined, undefined, isPnkb, dapukan);
  const whereClause: any = finalWhere;
  const canSeePrivateData = ["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role);
  const commonSelect: any = {
    id: generus.id, nomorUnik: generus.nomorUnik, nama: generus.nama,
    email: canSeePrivateData ? users.email : sql`NULL`, passwordPlain: session.role === "admin_daerah" ? users.passwordPlain : sql`NULL`, role: users.role,
    desaId: generus.desaId, kelompokId: generus.kelompokId, desaNama: desa.nama, kelompokNama: kelompok.nama, foto: generus.foto, avatarId: generus.avatarId, instagram: generus.instagram,
    tanggalLahir: generus.tanggalLahir, tempatLahir: generus.tempatLahir, kategoriUsia: generus.kategoriUsia, kategori: generus.kategori, jenisKelamin: generus.jenisKelamin,
    kategoriMudaMudi: generus.kategoriMudaMudi, asalDaerah: generus.asalDaerah, domisiliAnak: generus.domisiliAnak, domisiliOrtu: generus.domisiliOrtu, isDomisiliOrtuSama: generus.isDomisiliOrtuSama, hobi: generus.hobi, hobiDetail: generus.hobiDetail,
    noTelp: canSeePrivateData ? generus.noTelp : sql`NULL`, namaOrtu: canSeePrivateData ? generus.namaOrtu : sql`NULL`, namaAyah: canSeePrivateData ? generus.namaAyah : sql`NULL`, namaIbu: canSeePrivateData ? generus.namaIbu : sql`NULL`, alamat: generus.alamat, pendidikan: generus.pendidikan, kelas: generus.kelas, namaSekolah: generus.namaSekolah, jurusan: generus.jurusan, semester: generus.semester, pekerjaan: generus.pekerjaan, jabatan: generus.jabatan, persetujuanBiodata: generus.persetujuanBiodata, statusNikah: generus.statusNikah, suku: generus.suku, makananMinumanFavorit: generus.makananMinumanFavorit, kriteriaPasangan: generus.kriteriaPasangan, dapukan: generus.dapukan, createdAt: generus.createdAt,
  };
  const orderByClause: any[] = [];
  orderByClause.push(order === "desc" ? sql`${generus.nama} DESC` : sql`${generus.nama} ASC`);

  const isExport = all === true;
  if (isExport) {
    let query: any = db.select(commonSelect).from(generus).leftJoin(users, eq(generus.id, users.generusId)).leftJoin(desa, eq(generus.desaId, desa.id)).leftJoin(kelompok, eq(generus.kelompokId, kelompok.id));
    let data: any[] = await query.where(finalWhere).orderBy(...orderByClause);
    if (session.role === "admin_daerah") data = await Promise.all(data.map(async (item: any) => ({ ...item, passwordPlain: await decryptPasswordSymmetric(c.env, item.passwordPlain as string), dapukanList: parseJsonStringArray(item.dapukan) })));
    else data = data.map((item: any) => ({ ...item, dapukanList: parseJsonStringArray(item.dapukan) }));
    return c.json({ data, total: data.length, page: 1, limit: data.length, meta: { total: data.length, page: 1, limit: data.length } } as unknown as any, 200, { "Cache-Control": "no-store" } as any);
  }

  let dataQuery: any = db.select(commonSelect).from(generus).leftJoin(desa, eq(generus.desaId, desa.id)).leftJoin(kelompok, eq(generus.kelompokId, kelompok.id)).leftJoin(users, eq(generus.id, users.generusId));
  let countQuery: any = db.select({ count: sql<number>`count(*)` }).from(generus).leftJoin(users, eq(generus.id, users.generusId));
  if (search) { countQuery = countQuery.leftJoin(desa, eq(generus.desaId, desa.id)).leftJoin(kelompok, eq(generus.kelompokId, kelompok.id)); }

  const [dataRaw, countResult] = await Promise.all([dataQuery.where(whereClause).orderBy(...orderByClause).limit(limit).offset(offset), countQuery.where(whereClause)]);
  let data: any[] = dataRaw;
  if (session.role === "admin_daerah") data = await Promise.all(data.map(async (item: any) => ({ ...item, passwordPlain: await decryptPasswordSymmetric(c.env, item.passwordPlain as string), dapukanList: parseJsonStringArray(item.dapukan) })));
  else data = data.map((item: any) => ({ ...item, dapukanList: parseJsonStringArray(item.dapukan) }));
  return c.json({ data, total: Number(countResult[0]?.count || 0), page, limit, meta: { total: Number(countResult[0]?.count || 0), page, limit } } as unknown as any, 200, { "Cache-Control": "no-store" } as any);
});

r.post("/", async (c) => {
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const { mapJenisKelaminToDb } = await import("../../../shared/validation");
  const rawJK = body.jenisKelamin ? mapJenisKelaminToDb(String(body.jenisKelamin)) : null;
  const jenisKelamin = rawJK ?? body.jenisKelamin;
  const { nama, tempatLahir, tanggalLahir, kategoriUsia, kategori, kategoriMudaMudi, asalDaerah, domisiliAnak, domisiliOrtu, isDomisiliOrtuSama, alamat, noTelp, noTelpOrtu, namaOrtu, namaAyah, namaIbu, pendidikan, kelas, namaSekolah, jurusan, semester, pekerjaan, jabatan, persetujuanBiodata, statusNikah, desaId, kelompokId, hobi, hobiDetail, avatarId, makananMinumanFavorit, suku, foto, dapukan } = body;
  if (!nama || !jenisKelamin || !desaId) return c.json({ error: "Nama dan Wilayah wajib diisi" }, 400);
  const db = getDb(c.env);
  const duplicateConditions: any[] = [];
  if (nama && tanggalLahir) duplicateConditions.push(and(eq(generus.nama, nama), eq(generus.tanggalLahir, tanggalLahir)));
  if (noTelp) duplicateConditions.push(eq(generus.noTelp, noTelp));
  const duplicate: any = duplicateConditions.length > 0
    ? await db.query.generus.findFirst({ where: and(isNull(generus.deletedAt), or(...duplicateConditions)) })
    : null;
  if (duplicate) return c.json({ error: `Data dengan Nama "${nama}" atau Nomor HP "${noTelp}" sudah terdaftar.` }, 400);
  if (session.role === "admin_kelompok" && session.kelompokId && session.kelompokId !== Number(kelompokId)) return c.json({ error: "Tidak diizinkan" }, 403);
  if (session.role === "admin_desa" && session.desaId && !session.kelompokId && session.desaId !== Number(desaId)) return c.json({ error: "Tidak diizinkan" }, 403);
  let nomorUnik = generateNomorUnik();
  let existing: any = await db.query.generus.findFirst({ where: eq(generus.nomorUnik, nomorUnik) });
  while (existing) { nomorUnik = generateNomorUnik(); existing = await db.query.generus.findFirst({ where: eq(generus.nomorUnik, nomorUnik) }); }
  const id = crypto.randomUUID();
  const resolvedJenjang = kategori === "USMAN" || kategori === "Usia Mandiri" ? "USMAN" : "Generus";
  const cleanAyah = namaAyah ? String(namaAyah).trim() : null;
  const cleanIbu = namaIbu ? String(namaIbu).trim() : null;
  const combinedOrtu = namaOrtu ? String(namaOrtu).trim() : [cleanAyah, cleanIbu].filter(Boolean).join(" / ") || null;
  const derivedKategoriUsia = kategoriUsia || (
    resolvedJenjang === "Generus"
      ? (pendidikan === "SMP" ? "SMP" : "SMA")
      : (pendidikan === "Sedang menempuh perguruan tinggi" ? "Kuliah" : "Mandiri")
  );
  await db.insert(generus).values({
    id, nomorUnik, nama, tempatLahir, tanggalLahir, jenisKelamin,
    kategoriUsia: derivedKategoriUsia,
    kategori: resolvedJenjang,
    kategoriMudaMudi: kategoriMudaMudi || null,
    asalDaerah: asalDaerah || null,
    domisiliAnak: domisiliAnak || null,
    domisiliOrtu: domisiliOrtu || null,
    isDomisiliOrtuSama: isDomisiliOrtuSama != null ? Number(isDomisiliOrtuSama) : 1,
    alamat: alamat || domisiliAnak || null,
    noTelp, noTelpOrtu,
    namaOrtu: combinedOrtu,
    namaAyah: cleanAyah,
    namaIbu: cleanIbu,
    pendidikan,
    kelas: resolvedJenjang === "Generus" && kelas ? String(kelas).trim() : null,
    namaSekolah: resolvedJenjang === "Generus" && namaSekolah ? String(namaSekolah).trim() : null,
    jurusan: jurusan ? String(jurusan).trim() : null,
    semester: resolvedJenjang === "USMAN" && semester ? String(semester).trim() : null,
    pekerjaan: resolvedJenjang === "USMAN" && pekerjaan ? String(pekerjaan).trim() : null,
    jabatan: resolvedJenjang === "USMAN" && jabatan ? String(jabatan).trim() : null,
    persetujuanBiodata: persetujuanBiodata ? 1 : 0,
    statusNikah: statusNikah || "Belum Menikah",
    desaId: desaId ? Number(desaId) : null,
    kelompokId: kelompokId ? Number(kelompokId) : null,
    hobi: hobi ?? null, hobiDetail: hobiDetail ?? null, avatarId: avatarId ?? null,
    makananMinumanFavorit, suku, foto: normalizeStoredImageUrl(foto),
    dapukan: serializeStringArray(dapukan),
    createdBy: session.userId, isGenerus: 1,
  } as any);
  let finalEmail = body.email ? String(body.email).toLowerCase() : `${nomorUnik.toLowerCase()}@gencar.com`;
  const finalPassword = body.password || nomorUnik;
  const existingEmail: any = await db.query.users.findFirst({ where: eq(users.email, finalEmail) });
  if (existingEmail) finalEmail = `${crypto.randomUUID().slice(0, 4)}_${finalEmail}`;
  let passwordHash: string;
  try { const bcrypt = await import("bcryptjs"); passwordHash = bcrypt.hashSync(finalPassword, 10); } catch { passwordHash = finalPassword; }
  let passwordPlain: string | null = null;
  try { passwordPlain = await encryptPasswordSymmetric(c.env, finalPassword); } catch {}
  await db.insert(users).values({ id: crypto.randomUUID(), name: nama, email: finalEmail, passwordHash, passwordPlain, role: "generus", generusId: id, desaId: desaId ? Number(desaId) : null, kelompokId: kelompokId ? Number(kelompokId) : null } as any);
  return c.json({ success: true, id, nomorUnik });
});

// PATCH /:id, DELETE /:id, import, filters etc — delegated
r.get("/filters", async (c) => {
  const db = getDb(c.env);
  const desaRows = await db.select().from(desa);
  const kelompokRows = await db.select().from(kelompok);
  return c.json({ desa: desaRows, kelompok: kelompokRows });
});

r.get("/:id", async (c) => {
  const id = c.req.param("id");
  const session = c.get("user" as any) as any;
  const db = getDb(c.env);
  const row: any = await db.query.generus.findFirst({ where: eq(generus.id, id) });
  if (!row) return c.json({ error: "Tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && session.desaId && row.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && session.kelompokId && row.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);

  // Ambil data statistik kehadiran & absensi untuk perhitungan gamifikasi & streak
  const absensiRows = await db
    .select({
      id: absensi.id,
      kegiatanId: absensi.kegiatanId,
      timestamp: absensi.timestamp,
      keterangan: absensi.keterangan,
      tanggal: kegiatan.tanggal,
      jam: sql<string>`COALESCE(${kegiatan.jamMulai}, ${kegiatan.jam})`,
      jamMulai: kegiatan.jamMulai,
      jamSelesai: kegiatan.jamSelesai,
      judul: kegiatan.judul,
      kategoriAcara: kegiatan.kategoriAcara,
      desaId: kegiatan.desaId,
      kelompokId: kegiatan.kelompokId,
    })
    .from(absensi)
    .innerJoin(kegiatan, eq(absensi.kegiatanId, kegiatan.id))
    .where(eq(absensi.generusId, id))
    .orderBy(sql`${kegiatan.tanggal} DESC, COALESCE(${kegiatan.jamMulai}, ${kegiatan.jam}) DESC`);

  const mappedAbsensiRows = absensiRows.map((a) => ({
    ...a,
    tingkat: a.kelompokId ? "kelompok" : a.desaId ? "desa" : "daerah",
  }));

  const hadirList = absensiRows.filter((a) => a.keterangan === "hadir");
  const izinList = absensiRows.filter((a) => a.keterangan === "izin");
  const alphaList = absensiRows.filter((a) => a.keterangan === "alpha");
  const totalAbsen = absensiRows.length;
  const hadirCount = hadirList.length;
  const rate = totalAbsen > 0 ? Math.round((hadirCount / totalAbsen) * 100) : 0;

  // Hitung streak beruntun dari riwayat terakhir
  let currentStreak = 0;
  for (const a of absensiRows) {
    if (a.keterangan === "hadir") {
      currentStreak++;
    } else {
      break;
    }
  }

  // Ringkasan trophy tercapai sederhana berbasis kehadiran & streak
  const trophiesUnlocked = [];
  if (hadirCount >= 1) trophiesUnlocked.push("pertama_kali");
  if (hadirCount >= 5) trophiesUnlocked.push("hadir_5");
  if (hadirCount >= 10) trophiesUnlocked.push("hadir_10");
  if (hadirCount >= 25) trophiesUnlocked.push("hadir_25");
  if (hadirCount >= 50) trophiesUnlocked.push("hadir_50");
  if (hadirCount >= 100) trophiesUnlocked.push("hadir_100");
  if (currentStreak >= 5) trophiesUnlocked.push("streak_5");
  if (currentStreak >= 10) trophiesUnlocked.push("streak_10");
  if (currentStreak >= 20) trophiesUnlocked.push("streak_20");
  if (currentStreak >= 40) trophiesUnlocked.push("streak_40");

  // Perhitungan keterlambatan: bandingkan jam kegiatan dengan timestamp absensi (WIB)
  const riwayatTelat: { id: string; judul?: string; tanggal: string; jamKegiatan: string; jamAbsen: string; menit: number; bulan?: number; tahun?: number }[] = [];
  for (const a of absensiRows) {
    const rawJamTarget = a.jamMulai || a.jam;
    if (a.keterangan === "hadir" && rawJamTarget && a.timestamp && a.tanggal) {
      try {
        const [targetH = 0, targetM = 0] = String(rawJamTarget).split(":").map(Number);
        const targetWibDate = new Date(`${a.tanggal}T${String(targetH).padStart(2, "0")}:${String(targetM).padStart(2, "0")}:00+07:00`);

        let absenDate: Date;
        if (a.timestamp.includes(" ") && !a.timestamp.includes("T")) {
          const [dPart, tPart = "00:00:00"] = a.timestamp.split(" ");
          absenDate = new Date(`${dPart}T${tPart}+07:00`);
        } else {
          absenDate = new Date(a.timestamp);
        }

        const diff = Math.floor((absenDate.getTime() - targetWibDate.getTime()) / (60 * 1000));
        const wibTime = new Date(absenDate.getTime() + 7 * 60 * 60 * 1000);
        const absenH = wibTime.getUTCHours();
        const absenM = wibTime.getUTCMinutes();
        const jamAbsenStr = `${String(absenH).padStart(2, "0")}:${String(absenM).padStart(2, "0")}`;

        if (diff > 0) {
          const tgl = String(a.tanggal || "");
          riwayatTelat.push({
            id: a.id,
            tanggal: a.tanggal,
            judul: a.judul ?? "",
            jamKegiatan: rawJamTarget,
            jamAbsen: jamAbsenStr,
            menit: diff,
            bulan: tgl.length >= 7 ? Number(tgl.slice(5, 7)) - 1 : undefined,
            tahun: tgl.length >= 4 ? Number(tgl.slice(0, 4)) : undefined,
          });
        }
      } catch {}
    }
  }

  const telatCount = riwayatTelat.length;
  const totalMenitTelat = riwayatTelat.reduce((acc, t) => acc + t.menit, 0);
  const avgTelatMenit = telatCount > 0 ? Math.round(totalMenitTelat / telatCount) : 0;
  if (hadirCount > 0 && riwayatTelat.length === 0) trophiesUnlocked.push("zero_telat");

  // Tren per bulan: agregasi status absensi berdasar tanggal kegiatan, urut naik
  const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const monthMap = new Map<string, { label: string; hadir: number; izin: number; alpha: number; telat: number }>();
  for (const a of absensiRows) {
    const ym = String(a.tanggal || "").slice(0, 7);
    if (ym.length !== 7) continue;
    if (!monthMap.has(ym)) {
      const m = Number(ym.slice(5, 7));
      monthMap.set(ym, { label: MONTH_LABELS[m - 1] ?? ym, hadir: 0, izin: 0, alpha: 0, telat: 0 });
    }
    const bucket = monthMap.get(ym)!;
    if (a.keterangan === "hadir") bucket.hadir++;
    else if (a.keterangan === "izin") bucket.izin++;
    else if (a.keterangan === "alpha") bucket.alpha++;
  }
  for (const t of riwayatTelat) {
    const bucket = monthMap.get(String(t.tanggal || "").slice(0, 7));
    if (bucket) bucket.telat++;
  }
  const tren = Array.from(monthMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);

  return c.json({
    ...row,
    dapukanList: parseJsonStringArray(row.dapukan),
    stats: {
      total: totalAbsen,
      hadir: hadirCount,
      izin: izinList.length,
      alpha: alphaList.length,
      rate,
      streak: currentStreak,
      trophiesCount: trophiesUnlocked.length,
      trophies: trophiesUnlocked,
      telatCount,
      avgTelatMenit,
      riwayatTelat,
      tren,
      riwayat: mappedAbsensiRows.slice(0, 10),
    },
  });
});

async function handleUpdateGenerus(c: any) {
  const id = c.req.param("id");
  const session = c.get("user" as any) as any;
  const body: any = await c.req.json().catch(() => ({}));
  const db = getDb(c.env);
  const existing: any = await db.query.generus.findFirst({ where: eq(generus.id, id) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && session.desaId && existing.desaId !== session.desaId) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && session.kelompokId && existing.kelompokId !== session.kelompokId) return c.json({ error: "Forbidden" }, 403);
  const patchData: any = { ...body };
  delete patchData.dapukanList;
  if (body.foto !== undefined) {
    const cleanFoto = normalizeStoredImageUrl(body.foto);
    patchData.foto = cleanFoto;
    if (!cleanFoto && body.faceEmbedding === undefined) {
      patchData.faceEmbedding = null;
      patchData.faceEnrolledAt = null;
    }
  }
  if (body.dapukan !== undefined) {
    patchData.dapukan = serializeStringArray(body.dapukan);
  }
  if (body.namaAyah !== undefined || body.namaIbu !== undefined) {
    const ayah = body.namaAyah !== undefined ? String(body.namaAyah || "").trim() : (existing.namaAyah || "");
    const ibu = body.namaIbu !== undefined ? String(body.namaIbu || "").trim() : (existing.namaIbu || "");
    patchData.namaAyah = ayah || null;
    patchData.namaIbu = ibu || null;
    if (body.namaOrtu === undefined) {
      patchData.namaOrtu = [ayah, ibu].filter(Boolean).join(" / ") || null;
    }
  }
  await db.update(generus).set({ ...patchData, updatedAt: sql`(datetime('now'))` } as any).where(eq(generus.id, id));
  return c.json({ success: true });
}

r.patch("/:id", handleUpdateGenerus);
r.put("/:id", handleUpdateGenerus);

r.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const session = c.get("user" as any) as any;
  if (!["admin_daerah", "admin_desa", "admin_kelompok"].includes(session.role)) {
    return c.json({ error: "Hanya admin yang dapat menghapus peserta" }, 403);
  }
  const db = getDb(c.env);
  const existing: any = await db.query.generus.findFirst({ where: and(eq(generus.id, id), isNull(generus.deletedAt)) });
  if (!existing) return c.json({ error: "Tidak ditemukan" }, 404);
  if (session.role === "admin_desa" && (!session.desaId || existing.desaId !== session.desaId)) return c.json({ error: "Forbidden" }, 403);
  if (session.role === "admin_kelompok" && (!session.kelompokId || existing.kelompokId !== session.kelompokId)) return c.json({ error: "Forbidden" }, 403);
  const nowIso = new Date().toISOString();
  await db.update(generus).set({ deletedAt: nowIso, updatedAt: nowIso } as any).where(eq(generus.id, id));
  // Soft-delete akun user terkait & bebaskan email agar bisa daftar ulang jika diperlukan
  const linkedUsers = await db.select().from(users).where(and(eq(users.generusId, id), isNull(users.deletedAt)));
  const archivedEmails: string[] = [];
  for (const u of linkedUsers) {
    const archivedEmail = `deleted_${Date.now()}_${u.email}`;
    archivedEmails.push(u.email);
    await db.update(users).set({ deletedAt: nowIso, email: archivedEmail } as any).where(eq(users.id, u.id));
  }
  try {
    const { logAuditActivity } = await import("../utils/audit");
    await logAuditActivity(c.env as any, {
      action: "generus_soft_delete",
      userId: session.userId,
      targetId: id,
      details: { nama: existing.nama, nomorUnik: existing.nomorUnik, archivedEmails },
    });
  } catch {}
  return c.json({ success: true, softDeleted: true });
});

export default r;
