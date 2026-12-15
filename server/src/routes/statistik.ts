import { Hono } from "hono";
import { eq, and, or, sql, isNull } from "drizzle-orm";
import { generus, kegiatan, absensi, desa, kelompok, kegiatanPeserta, lowongan } from "../../../shared/schema";
import { getDb } from "../utils/db";
import { requireAuth } from "../middleware/auth";
import { normalizePekerjaan } from "../../../shared/pekerjaan";

type Env = { DB: D1Database; JWT_SECRET: string; [k: string]: unknown };
const r = new Hono<{ Bindings: Env }>();
r.use("/*", requireAuth());

function toInt(v: string | null | undefined) {
  if (!v || v === "all" || v === "") return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function undanganKegiatanExists(desaId: number | null, kelompokId: number | null) {
  const targets: any[] = [];
  if (desaId != null) {
    targets.push(sql`${kegiatanPeserta.desaId} = ${desaId}`);
    targets.push(sql`${kegiatanPeserta.kelompokId} IN (SELECT ${kelompok.id} FROM ${kelompok} WHERE ${kelompok.desaId} = ${desaId})`);
  }
  if (kelompokId != null) targets.push(sql`${kegiatanPeserta.kelompokId} = ${kelompokId}`);
  if (targets.length === 0) return null;
  return sql`EXISTS (SELECT 1 FROM ${kegiatanPeserta} WHERE ${kegiatanPeserta.kegiatanId} = ${kegiatan.id} AND ${kegiatanPeserta.status} = 'approved' AND (${sql.join(targets, sql` OR `)}))`;
}

function normalizePekerjaanList(rows: { pekerjaan: string | null }[]): { name: string; value: number }[] {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const bucket = normalizePekerjaan(row.pekerjaan);
    if (!bucket) continue;
    counts[bucket] = (counts[bucket] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

function calcLateMin(tanggal: string | null | undefined, jamMulai: string | null | undefined, ts: string | null | undefined): number | null {
  if (!tanggal || !jamMulai || !ts) return null;
  const iso = ts.includes("T") ? ts : ts.replace(" ", "T") + "Z";
  const absMs = Date.parse(iso);
  if (isNaN(absMs)) return null;
  const m = jamMulai.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hh = String(Number(m[1])).padStart(2, "0");
  const mm = String(Number(m[2])).padStart(2, "0");
  const startMs = Date.parse(`${tanggal}T${hh}:${mm}:00+07:00`);
  if (isNaN(startMs)) return null;
  return Math.round((absMs - startMs) / 60000);
}

r.get("/", async (c) => {
  const session = c.get("user" as any) as any;
  const from = c.req.query("from") || "";
  const to = c.req.query("to") || "";
  const kategoriAcara = c.req.query("kategoriAcara") || "all";
  const qDesaId = toInt(c.req.query("desaId"));
  const qKelompokId = toInt(c.req.query("kelompokId"));
  const kategoriMudaMudi = c.req.query("kategoriMudaMudi") || "all";
  const jenisKelamin = c.req.query("jenisKelamin") || "all";
  const kategoriUsia = c.req.query("kategoriUsia") || "all";
  const jenjang = c.req.query("jenjang") || "all";

  const roleDesaId = session.role === "admin_desa" && session.desaId ? session.desaId : null;
  const roleKelompokId = session.role === "admin_kelompok" && session.kelompokId ? session.kelompokId : null;
  const effectiveDesaId = roleDesaId ?? qDesaId;
  const effectiveKelompokId = roleKelompokId ?? qKelompokId;

  const jenjangCond =
    jenjang === "USMAN"
      ? or(eq(generus.kategori, "USMAN"), eq(generus.kategori, "Usia Mandiri"))
      : jenjang === "Generus"
      ? eq(generus.kategori, "Generus")
      : null;

  const generusConds: any[] = [isNull(generus.deletedAt)];
  generusConds.push(eq(generus.isGenerus, 1));
  generusConds.push(sql`${generus.id} NOT IN (SELECT generus_id FROM users WHERE generus_id IS NOT NULL AND role IN ('admin_daerah', 'admin_desa', 'admin_kelompok'))`);
  if (effectiveDesaId != null) generusConds.push(eq(generus.desaId, effectiveDesaId));
  if (effectiveKelompokId != null) generusConds.push(eq(generus.kelompokId, effectiveKelompokId));
  if (kategoriMudaMudi !== "all") generusConds.push(eq(generus.kategoriMudaMudi, kategoriMudaMudi as any));
  if (jenisKelamin === "L" || jenisKelamin === "P") generusConds.push(eq(generus.jenisKelamin, jenisKelamin as any));
  if (kategoriUsia !== "all") generusConds.push(eq(generus.kategoriUsia, kategoriUsia as any));
  if (jenjangCond) generusConds.push(jenjangCond);
  const generusWhere = and(...generusConds);

  const kegiatanConds: any[] = [isNull(kegiatan.deletedAt)];
  if (kategoriAcara !== "all") kegiatanConds.push(eq(kegiatan.kategoriAcara, kategoriAcara as any));
  const ownerWilayah: any[] = [];
  if (effectiveDesaId != null) ownerWilayah.push(eq(kegiatan.desaId, effectiveDesaId));
  if (effectiveKelompokId != null) ownerWilayah.push(eq(kegiatan.kelompokId, effectiveKelompokId));
  if (ownerWilayah.length > 0) {
    const invited = undanganKegiatanExists(effectiveDesaId, effectiveKelompokId);
    kegiatanConds.push(invited ? or(and(...ownerWilayah), invited) : and(...ownerWilayah));
  }
  if (from) kegiatanConds.push(sql`${kegiatan.tanggal} >= ${from}`);
  if (to) kegiatanConds.push(sql`${kegiatan.tanggal} <= ${to}`);
  const kegiatanWhere = kegiatanConds.length ? and(...kegiatanConds) : undefined;
  const db = getDb(c.env);

  const absensiBaseConds: any[] = [isNull(kegiatan.deletedAt), isNull(generus.deletedAt)];
  if (from) absensiBaseConds.push(sql`${kegiatan.tanggal} >= ${from}`);
  if (to) absensiBaseConds.push(sql`${kegiatan.tanggal} <= ${to}`);
  if (kategoriAcara !== "all") absensiBaseConds.push(eq(kegiatan.kategoriAcara, kategoriAcara as any));
  const absOwnerWilayah: any[] = [];
  if (effectiveDesaId != null) absOwnerWilayah.push(eq(kegiatan.desaId, effectiveDesaId));
  if (effectiveKelompokId != null) absOwnerWilayah.push(eq(kegiatan.kelompokId, effectiveKelompokId));
  if (absOwnerWilayah.length > 0) {
    const invited = undanganKegiatanExists(effectiveDesaId, effectiveKelompokId);
    const daerahOpen = and(isNull(kegiatan.desaId), isNull(kegiatan.kelompokId));
    const opts: any[] = [and(...absOwnerWilayah), daerahOpen];
    if (invited) opts.push(invited);
    absensiBaseConds.push(or(...opts));
  }
  if (kategoriMudaMudi !== "all") absensiBaseConds.push(eq(generus.kategoriMudaMudi, kategoriMudaMudi as any));
  if (jenisKelamin === "L" || jenisKelamin === "P") absensiBaseConds.push(eq(generus.jenisKelamin, jenisKelamin as any));
  if (kategoriUsia !== "all") absensiBaseConds.push(eq(generus.kategoriUsia, kategoriUsia as any));
  if (jenjangCond) absensiBaseConds.push(jenjangCond);
  const absensiWhere = absensiBaseConds.length ? and(...absensiBaseConds) : undefined;

  const [
    memberRows,
    kegiatanRows,
    absDetailRows,
    lokerRows,
  ] = await Promise.all([
    db
      .select({
        id: generus.id,
        jenisKelamin: generus.jenisKelamin,
        kategori: generus.kategori,
        kategoriUsia: generus.kategoriUsia,
        kategoriMudaMudi: generus.kategoriMudaMudi,
        pendidikan: generus.pendidikan,
        kelas: generus.kelas,
        jurusan: generus.jurusan,
        pekerjaan: generus.pekerjaan,
        foto: generus.foto,
        namaAyah: generus.namaAyah,
        namaIbu: generus.namaIbu,
        noTelp: generus.noTelp,
        persetujuanBiodata: generus.persetujuanBiodata,
        desaNama: desa.nama,
        kelompokNama: kelompok.nama,
      })
      .from(generus)
      .leftJoin(desa, eq(generus.desaId, desa.id))
      .leftJoin(kelompok, eq(generus.kelompokId, kelompok.id))
      .where(generusWhere),
    db
      .select({
        id: kegiatan.id,
        judul: kegiatan.judul,
        tanggal: kegiatan.tanggal,
        jamMulai: kegiatan.jamMulai,
        jam: kegiatan.jam,
        lokasi: kegiatan.lokasi,
        kategoriAcara: kegiatan.kategoriAcara,
      })
      .from(kegiatan)
      .where(kegiatanWhere),
    db
      .select({
        kegiatanId: absensi.kegiatanId,
        generusId: absensi.generusId,
        keterangan: absensi.keterangan,
        timestamp: absensi.timestamp,
        kegJudul: kegiatan.judul,
        kegTanggal: kegiatan.tanggal,
        kegJamMulai: kegiatan.jamMulai,
        kegJam: kegiatan.jam,
        kegLokasi: kegiatan.lokasi,
        kegKategori: kegiatan.kategoriAcara,
        genNama: generus.nama,
        genGender: generus.jenisKelamin,
        genUsia: generus.kategoriUsia,
        genMudaMudi: generus.kategoriMudaMudi,
        desaNama: desa.nama,
        kelompokNama: kelompok.nama,
      })
      .from(absensi)
      .innerJoin(generus, eq(absensi.generusId, generus.id))
      .innerJoin(kegiatan, eq(absensi.kegiatanId, kegiatan.id))
      .leftJoin(desa, eq(sql`COALESCE(${absensi.desaId}, ${generus.desaId})`, desa.id))
      .leftJoin(kelompok, eq(sql`COALESCE(${absensi.kelompokId}, ${generus.kelompokId})`, kelompok.id))
      .where(absensiWhere),
    db
      .select({ id: lowongan.id, hidden: lowongan.hidden, expiresAt: lowongan.expiresAt })
      .from(lowongan)
      .catch(() => []),
  ]);

  const countMap = (arr: (string | null | undefined)[], fallback = "Belum diisi") => {
    const m = new Map<string, number>();
    for (const v of arr) {
      const k = (v ?? "").trim() || fallback;
      m.set(k, (m.get(k) || 0) + 1);
    }
    return Array.from(m.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  };

  // Member stats
  const totalGenerus = memberRows.length;
  let generusCount = 0;
  let usmanCount = 0;
  let denganFoto = 0;
  let denganOrtu = 0;
  let denganWa = 0;
  let denganPersetujuan = 0;

  for (const m of memberRows) {
    if (m.kategori === "USMAN" || m.kategori === "Usia Mandiri") usmanCount += 1;
    else generusCount += 1;
    if (m.foto && m.foto.trim()) denganFoto += 1;
    if ((m.namaAyah && m.namaAyah.trim()) || (m.namaIbu && m.namaIbu.trim())) denganOrtu += 1;
    if (m.noTelp && m.noTelp.trim()) denganWa += 1;
    if (m.persetujuanBiodata === 1) denganPersetujuan += 1;
  }

  const byGender = countMap(memberRows.map((m) => m.jenisKelamin), "L");
  const byJenjang = [
    { name: "Generus", value: generusCount },
    { name: "USMAN", value: usmanCount },
  ].filter((x) => x.value > 0);
  const byUsia = countMap(memberRows.map((m) => m.kategoriUsia), "Belum diisi");
  const byMudaMudi = countMap(memberRows.map((m) => m.kategoriMudaMudi || "pribumi"), "pribumi");
  const byDesa = countMap(memberRows.map((m) => m.desaNama), "Tanpa Desa");
  const byKelompok = countMap(memberRows.map((m) => m.kelompokNama), "Tanpa Kelompok");
  const byPendidikan = countMap(memberRows.map((m) => m.pendidikan), "Belum diisi").slice(0, 10);
  const byKelas = countMap(memberRows.filter((m) => m.kelas && m.kelas.trim()).map((m) => m.kelas), "").sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const byJurusan = countMap(memberRows.filter((m) => m.jurusan && m.jurusan.trim()).map((m) => m.jurusan), "").slice(0, 10);
  const byPekerjaan = normalizePekerjaanList(memberRows);

  const persenLengkap = totalGenerus > 0
    ? Math.round(((denganFoto + denganOrtu + denganWa + denganPersetujuan) / (totalGenerus * 4)) * 100)
    : 0;

  // Kegiatan stats
  const totalKegiatan = kegiatanRows.length;
  const kegiatanByKategori = countMap(kegiatanRows.map((k) => k.kategoriAcara || "lainnya"), "lainnya");
  const monthlyMap = new Map<string, number>();
  for (const k of kegiatanRows) {
    const ym = (k.tanggal || "").slice(0, 7);
    if (ym) monthlyMap.set(ym, (monthlyMap.get(ym) || 0) + 1);
  }
  const kegiatanMonthly = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, value]) => ({ name, value }));

  // Absensi & Lateness & Rankings
  const totalAbsensi = absDetailRows.length;
  let hadir = 0, izin = 0, alpha = 0;
  let tepatWaktu = 0, telatCount = 0, sumTelat = 0;
  const distribusiTelatMap: Record<string, number> = {
    "Tepat Waktu": 0,
    "Telat 6–15 mnt": 0,
    "Telat 16–30 mnt": 0,
    "Telat > 30 mnt": 0,
  };

  type RankAcc = { hadir: number; izin: number; alpha: number; total: number; desa?: string; extra?: any };
  const tsMap = new Map<string, { date: string; hadir: number; izin: number; alpha: number; total: number }>();
  const desaRankMap = new Map<string, RankAcc>();
  const kelRankMap = new Map<string, RankAcc>();
  const kegRankMap = new Map<string, RankAcc>();
  const memberRankMap = new Map<string, RankAcc>();
  const absGenderMap = new Map<string, number>();
  const absKatAcaraMap = new Map<string, RankAcc>();

  const bumpRank = (map: Map<string, RankAcc>, key: string, status: string, desaLabel?: string, extra?: any) => {
    const cur = map.get(key) || { hadir: 0, izin: 0, alpha: 0, total: 0, desa: desaLabel, extra };
    cur.total += 1;
    if (status === "hadir") cur.hadir += 1;
    else if (status === "izin") cur.izin += 1;
    else if (status === "alpha") cur.alpha += 1;
    map.set(key, cur);
  };

  for (const row of absDetailRows) {
    const st = row.keterangan || "hadir";
    const dName = row.desaNama || "Tanpa Desa";
    const kName = row.kelompokNama || "Tanpa Kelompok";
    const katName = row.kegKategori || "lainnya";

    if (st === "hadir") hadir += 1;
    else if (st === "izin") izin += 1;
    else if (st === "alpha") alpha += 1;

    const dt = row.kegTanggal || "";
    if (dt) {
      const cur = tsMap.get(dt) || { date: dt, hadir: 0, izin: 0, alpha: 0, total: 0 };
      cur.total += 1;
      if (st === "hadir") cur.hadir += 1;
      else if (st === "izin") cur.izin += 1;
      else if (st === "alpha") cur.alpha += 1;
      tsMap.set(dt, cur);
    }

    bumpRank(desaRankMap, dName, st);
    bumpRank(kelRankMap, `${kName}__${dName}`, st, dName);
    bumpRank(kegRankMap, row.kegiatanId, st, undefined, {
      id: row.kegiatanId,
      judul: row.kegJudul,
      tanggal: row.kegTanggal,
      lokasi: row.kegLokasi,
      kategoriAcara: row.kegKategori,
    });
    bumpRank(memberRankMap, row.generusId, st, dName, {
      id: row.generusId,
      nama: row.genNama,
      desa: dName,
      kelompok: kName,
    });
    bumpRank(absKatAcaraMap, katName, st);

    const gKey = row.genGender || "L";
    absGenderMap.set(gKey, (absGenderMap.get(gKey) || 0) + 1);

    if (st === "hadir") {
      const late = calcLateMin(row.kegTanggal, row.kegJamMulai || row.kegJam, row.timestamp);
      if (late != null) {
        if (late <= 5) {
          tepatWaktu += 1;
          distribusiTelatMap["Tepat Waktu"] += 1;
        } else {
          telatCount += 1;
          sumTelat += late;
          if (late <= 15) distribusiTelatMap["Telat 6–15 mnt"] += 1;
          else if (late <= 30) distribusiTelatMap["Telat 16–30 mnt"] += 1;
          else distribusiTelatMap["Telat > 30 mnt"] += 1;
        }
      }
    }
  }

  const hadirRate = totalAbsensi > 0 ? Math.round((hadir / totalAbsensi) * 100) : 0;
  const evalArrival = tepatWaktu + telatCount;
  const persenTepatWaktu = evalArrival > 0 ? Math.round((tepatWaktu / evalArrival) * 100) : 100;
  const rataRataTelatMenit = telatCount > 0 ? Math.round(sumTelat / telatCount) : 0;

  const rankingDesa = Array.from(desaRankMap.entries())
    .map(([name, v]) => ({ name, hadir: v.hadir, izin: v.izin, alpha: v.alpha, total: v.total, rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0 }))
    .sort((a, b) => b.rate - a.rate || b.hadir - a.hadir);

  const rankingKelompok = Array.from(kelRankMap.entries())
    .map(([k, v]) => ({ name: k.split("__")[0], desa: v.desa || "Tanpa Desa", hadir: v.hadir, izin: v.izin, alpha: v.alpha, total: v.total, rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0 }))
    .sort((a, b) => b.rate - a.rate || b.hadir - a.hadir);

  const perKegiatan = Array.from(kegRankMap.values())
    .map((v) => ({
      ...v.extra,
      hadir: v.hadir,
      izin: v.izin,
      alpha: v.alpha,
      total: v.total,
      rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
    }))
    .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")))
    .slice(0, 15);

  const memberRanked = Array.from(memberRankMap.values()).map((v) => ({
    ...v.extra,
    hadir: v.hadir,
    izin: v.izin,
    alpha: v.alpha,
    total: v.total,
    rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
  }));

  const topRajin = [...memberRanked]
    .filter((m) => m.hadir > 0)
    .sort((a, b) => b.hadir - a.hadir || b.rate - a.rate)
    .slice(0, 10);

  const perluPerhatian = [...memberRanked]
    .filter((m) => m.alpha > 0)
    .sort((a, b) => b.alpha - a.alpha || a.rate - b.rate)
    .slice(0, 10);

  const byKategoriAcara = Array.from(absKatAcaraMap.entries()).map(([name, v]) => ({
    name,
    hadir: v.hadir,
    izin: v.izin,
    alpha: v.alpha,
    value: v.total,
    rate: v.total > 0 ? Math.round((v.hadir / v.total) * 100) : 0,
  }));

  const nowMs = Date.now();
  const lokerAktif = (lokerRows as any[]).filter((l) => l.hidden === 0 && Date.parse(l.expiresAt) >= nowMs).length;

  return c.json({
    summary: {
      totalGenerus,
      generusCount,
      usmanCount,
      totalKegiatan,
      totalAbsensi,
      hadir,
      izin,
      alpha,
      hadirRate,
      persenTepatWaktu,
      rataRataTelatMenit,
      lokerAktif,
    },
    member: {
      byGender,
      byJenjang,
      byUsia,
      byMudaMudi,
      byDesa,
      byKelompok,
      byDaerah: [{ name: "Cengkareng", value: totalGenerus }],
      byPendidikan,
      byKelas,
      byJurusan,
      byPekerjaan,
      kelengkapanBiodata: {
        total: totalGenerus,
        denganFoto,
        denganOrtu,
        denganWa,
        denganPersetujuan,
        persenLengkap,
      },
    },
    kegiatan: {
      total: totalKegiatan,
      byKategori: kegiatanByKategori,
      monthly: kegiatanMonthly,
    },
    absensi: {
      total: totalAbsensi,
      byKeterangan: [
        { name: "hadir", value: hadir },
        { name: "izin", value: izin },
        { name: "alpha", value: alpha },
      ].filter((x) => x.value > 0),
      byGender: Array.from(absGenderMap.entries()).map(([name, value]) => ({ name, value })),
      byKategoriAcara,
      byDesa: rankingDesa.map((d) => ({ name: d.name, value: d.total })),
      timeSeries: Array.from(tsMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      keterlambatan: {
        tepatWaktu,
        telatCount,
        persenTepatWaktu,
        rataRataTelatMenit,
        distribusiTelat: Object.entries(distribusiTelatMap).map(([name, value]) => ({ name, value })),
      },
      rankingDesa,
      rankingKelompok,
      perKegiatan,
      topRajin,
      perluPerhatian,
    },
    filtersApplied: {
      from: from || null,
      to: to || null,
      kategoriAcara,
      desaId: effectiveDesaId,
      kelompokId: effectiveKelompokId,
      kategoriMudaMudi,
      jenisKelamin,
      jenjang,
    },
  });
});

r.get("/options", async (c) => {
  const db = getDb(c.env);
  const [desaRows, kelompokRows] = await Promise.all([db.select().from(desa), db.select().from(kelompok)]);
  return c.json({ desa: desaRows, kelompok: kelompokRows, daerah: [] });
});

export default r;
