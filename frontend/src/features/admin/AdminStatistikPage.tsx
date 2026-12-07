import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  Users,
  Clock,
  Award,
  AlertTriangle,
  Copy,
  Check,
  Download,
  RotateCcw,
  Briefcase,
  CheckCircle2,
  Eye,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { apiFetch } from "../../lib/api";
import { Select } from "../../components/Select";
import KegiatanStatistikModal from "./KegiatanStatistikModal";

type AdminRole = "admin_daerah" | "admin_desa" | "admin_kelompok";
type StatTab = "overview" | "wilayah" | "demografi" | "keaktifan";
type TimePreset = "all" | "30d" | "90d" | "year" | "custom";

interface StatPayload {
  summary: {
    totalGenerus: number;
    generusCount: number;
    usmanCount: number;
    totalKegiatan: number;
    totalAbsensi: number;
    hadir: number;
    izin: number;
    alpha: number;
    hadirRate: number;
    persenTepatWaktu: number;
    rataRataTelatMenit: number;
    lokerAktif: number;
  };
  member: {
    byGender: { name: string; value: number }[];
    byJenjang: { name: string; value: number }[];
    byUsia: { name: string; value: number }[];
    byMudaMudi: { name: string; value: number }[];
    byDesa: { name: string; value: number }[];
    byKelompok: { name: string; value: number }[];
    byPendidikan: { name: string; value: number }[];
    byKelas: { name: string; value: number }[];
    byJurusan: { name: string; value: number }[];
    byPekerjaan: { name: string; value: number }[];
    kelengkapanBiodata: {
      total: number;
      denganFoto: number;
      denganOrtu: number;
      denganWa: number;
      denganPersetujuan: number;
      persenLengkap: number;
    };
  };
  kegiatan: {
    total: number;
    byKategori: { name: string; value: number }[];
    monthly: { name: string; value: number }[];
  };
  absensi: {
    total: number;
    byKeterangan: { name: string; value: number }[];
    byGender: { name: string; value: number }[];
    byKategoriAcara: { name: string; hadir: number; izin: number; alpha: number; value: number; rate: number }[];
    byDesa: { name: string; value: number }[];
    timeSeries: { date: string; hadir: number; izin: number; alpha: number; total: number }[];
    keterlambatan: {
      tepatWaktu: number;
      telatCount: number;
      persenTepatWaktu: number;
      rataRataTelatMenit: number;
      distribusiTelat: { name: string; value: number }[];
    };
    rankingDesa: { name: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
    rankingKelompok: { name: string; desa: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
    perKegiatan: { id: string; judul: string; tanggal: string; lokasi?: string | null; kategoriAcara?: string | null; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
    topRajin: { id: string; nama: string; desa: string; kelompok: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
    perluPerhatian: { id: string; nama: string; desa: string; kelompok: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  };
}

function getDateRangeFromPreset(preset: TimePreset, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const today = now.toISOString().slice(0, 10);
  if (preset === "30d") {
    const d = new Date(now.getTime() - 30 * 86400000);
    return { from: d.toISOString().slice(0, 10), to: today };
  }
  if (preset === "90d") {
    const d = new Date(now.getTime() - 90 * 86400000);
    return { from: d.toISOString().slice(0, 10), to: today };
  }
  if (preset === "year") {
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  if (preset === "custom") {
    return { from: customFrom, to: customTo };
  }
  return { from: "", to: "" };
}

function labelKategoriAcara(k?: string | null): string {
  if (k === "sambung_rutin") return "Sambung Rutin";
  if (k === "keakraban") return "Keakraban";
  if (k === "pemantapan") return "Pemantapan";
  return "Lainnya";
}

function RateProgress({ rate }: { rate: number }) {
  const color = rate >= 80 ? "#16a34a" : rate >= 55 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 96 }}>
      <div style={{ flex: 1, height: 7, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, Math.max(0, rate))}%`, height: "100%", background: color, borderRadius: 999 }} />
      </div>
      <span style={{ fontSize: 11.5, fontWeight: 800, color, minWidth: 34, textAlign: "right" }}>{rate}%</span>
    </div>
  );
}

function MiniKpi({
  icon,
  label,
  value,
  sub,
  tone = "slate",
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  tone?: "emerald" | "amber" | "red" | "blue" | "slate" | "purple";
}) {
  const tones: Record<string, { bg: string; border: string; iconBg: string; iconColor: string }> = {
    emerald: { bg: "#f0fdf4", border: "#bbf7d0", iconBg: "#dcfce7", iconColor: "#15803d" },
    amber: { bg: "#fffbeb", border: "#fde68a", iconBg: "#fef3c7", iconColor: "#b45309" },
    red: { bg: "#fef2f2", border: "#fecaca", iconBg: "#fee2e2", iconColor: "#dc2626" },
    blue: { bg: "#eff6ff", border: "#bfdbfe", iconBg: "#dbeafe", iconColor: "#1d4ed8" },
    purple: { bg: "#f5f3ff", border: "#ddd6fe", iconBg: "#ede9fe", iconColor: "#6d28d9" },
    slate: { bg: "#fff", border: "var(--line)", iconBg: "#f1f5f9", iconColor: "#334155" },
  };
  const t = tones[tone];
  return (
    <div style={{ padding: "14px", borderRadius: 14, background: t.bg, border: `1px solid ${t.border}`, display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: t.iconBg, color: t.iconColor, display: "grid", placeItems: "center", flexShrink: 0 }}>
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>{label}</div>
        <div style={{ fontSize: 21, fontWeight: 900, color: "var(--ink)", lineHeight: 1.15, marginTop: 2 }}>{value}</div>
        {sub && <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function AdminStatistikPage({ role }: { role: AdminRole }) {
  const [tab, setTab] = useState<StatTab>("overview");
  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [desaId, setDesaId] = useState("all");
  const [kelompokId, setKelompokId] = useState("all");
  const [kategoriAcara, setKategoriAcara] = useState("all");
  const [jenjang, setJenjang] = useState("all");
  const [kategoriMudaMudi, setKategoriMudaMudi] = useState("all");
  const [jenisKelamin, setJenisKelamin] = useState("all");

  const [desaOpts, setDesaOpts] = useState<{ id: number; nama: string }[]>([]);
  const [kelompokOpts, setKelompokOpts] = useState<{ id: number; nama: string; desaId: number }[]>([]);
  const [s, setS] = useState<StatPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [inspectKegiatan, setInspectKegiatan] = useState<{ id: string; judul: string } | null>(null);

  useEffect(() => {
    apiFetch<{ desa?: { id: number; nama: string }[]; kelompok?: { id: number; nama: string; desaId: number }[] }>("/api/statistik/options")
      .then((res) => {
        setDesaOpts(res?.desa || []);
        setKelompokOpts(res?.kelompok || []);
      })
      .catch(() => {});
  }, []);

  const filteredKelompokOpts = useMemo(() => {
    if (desaId === "all") return kelompokOpts;
    return kelompokOpts.filter((k) => String(k.desaId) === desaId);
  }, [kelompokOpts, desaId]);

  useEffect(() => {
    let cancel = false;
    const { from, to } = getDateRangeFromPreset(timePreset, customFrom, customTo);
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (desaId !== "all") params.set("desaId", desaId);
    if (kelompokId !== "all") params.set("kelompokId", kelompokId);
    if (kategoriAcara !== "all") params.set("kategoriAcara", kategoriAcara);
    if (jenjang !== "all") params.set("jenjang", jenjang);
    if (kategoriMudaMudi !== "all") params.set("kategoriMudaMudi", kategoriMudaMudi);
    if (jenisKelamin !== "all") params.set("jenisKelamin", jenisKelamin);

    setLoading(true);
    setErr(null);
    apiFetch<StatPayload>(`/api/statistik?${params.toString()}`)
      .then((res) => {
        if (!cancel) setS(res);
      })
      .catch((e: any) => {
        if (!cancel) setErr(e?.message || "Gagal memuat statistik");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [timePreset, customFrom, customTo, desaId, kelompokId, kategoriAcara, jenjang, kategoriMudaMudi, jenisKelamin]);

  const resetFilters = () => {
    setTimePreset("all");
    setCustomFrom("");
    setCustomTo("");
    setDesaId("all");
    setKelompokId("all");
    setKategoriAcara("all");
    setJenjang("all");
    setKategoriMudaMudi("all");
    setJenisKelamin("all");
  };

  const hasActiveFilter =
    timePreset !== "all" ||
    desaId !== "all" ||
    kelompokId !== "all" ||
    kategoriAcara !== "all" ||
    jenjang !== "all" ||
    kategoriMudaMudi !== "all" ||
    jenisKelamin !== "all";

  const handleCopySummaryWa = async () => {
    if (!s) return;
    const topDesa = s.absensi.rankingDesa.slice(0, 5).map((d, i) => `${i + 1}. ${d.name}: ${d.rate}% (${d.hadir}/${d.total})`).join("\n");
    const text = [
      `📊 *LAPORAN STATISTIK GENCAR*`,
      `👥 Total Anggota: *${s.summary.totalGenerus}* (Generus: ${s.summary.generusCount} · USMAN: ${s.summary.usmanCount})`,
      `📅 Total Kegiatan: *${s.summary.totalKegiatan}*`,
      `✅ Hadir Rate: *${s.summary.hadirRate}%* (Hadir ${s.summary.hadir} · Izin ${s.summary.izin} · Alpha ${s.summary.alpha})`,
      `⏱️ Tepat Waktu: *${s.summary.persenTepatWaktu}%*${s.summary.rataRataTelatMenit ? ` (Rata-rata telat ${s.summary.rataRataTelatMenit} mnt)` : ""}`,
      `💼 Loker Aktif: *${s.summary.lokerAktif}*`,
      topDesa ? `\n*Top Kehadiran per Desa:*\n${topDesa}` : "",
      `\n_Diekspor dari Dashboard Statistik Gencar_`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {}
  };

  const handleExportCsv = () => {
    if (!s) return;
    const rows: string[][] = [
      ["Laporan Statistik Gencar"],
      [],
      ["Metrik", "Nilai"],
      ["Total Anggota", String(s.summary.totalGenerus)],
      ["Generus", String(s.summary.generusCount)],
      ["USMAN", String(s.summary.usmanCount)],
      ["Total Kegiatan", String(s.summary.totalKegiatan)],
      ["Total Absensi", String(s.summary.totalAbsensi)],
      ["Hadir", String(s.summary.hadir)],
      ["Izin", String(s.summary.izin)],
      ["Alpha", String(s.summary.alpha)],
      ["Hadir Rate (%)", `${s.summary.hadirRate}%`],
      ["Tepat Waktu (%)", `${s.summary.persenTepatWaktu}%`],
      [],
      ["Ranking Desa", "Hadir", "Izin", "Alpha", "Total", "Rate (%)"],
      ...s.absensi.rankingDesa.map((d) => [d.name, String(d.hadir), String(d.izin), String(d.alpha), String(d.total), `${d.rate}%`]),
      [],
      ["Ranking Kelompok", "Desa", "Hadir", "Izin", "Alpha", "Total", "Rate (%)"],
      ...s.absensi.rankingKelompok.map((k) => [k.name, k.desa, String(k.hadir), String(k.izin), String(k.alpha), String(k.total), `${k.rate}%`]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `statistik-gencar-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const byMudaMudiChart = useMemo(() => {
    if (!s?.member?.byMudaMudi) return [];
    let pribumi = 0;
    let perantauan = 0;
    for (const r of s.member.byMudaMudi) {
      if (String(r.name).toLowerCase() === "perantauan") perantauan += r.value;
      else pribumi += r.value;
    }
    return [
      { label: "Pribumi", value: pribumi, color: "#8b5cf6" },
      { label: "Perantauan", value: perantauan, color: "#06b6d4" },
    ].filter((x) => x.value > 0);
  }, [s?.member?.byMudaMudi]);

  return (
    <div className="statistik-page" style={{ minWidth: 0, display: "grid", gap: 16 }}>
      {/* Header */}
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1>Statistik &amp; Analitik</h1>
          <div className="page-header-sub">
            Pantau kehadiran, data keterlambatan, performa wilayah, dan demografi Generus/USMAN secara real-time.
          </div>
        </div>
        {s && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopySummaryWa} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {copiedWa ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
              <span>{copiedWa ? "Tersalin!" : "Salin Ringkasan WA"}</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div id="tour-statistik-filter" className="card statistik-filters" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <span className="muted" style={{ fontWeight: 800, fontSize: 11, letterSpacing: "0.04em" }}>FILTER</span>

          <Select
            value={timePreset}
            onChange={(v) => setTimePreset(v as TimePreset)}
            ariaLabel="Periode waktu"
            options={[
              { value: "all", label: "Semua Waktu" },
              { value: "30d", label: "30 Hari Terakhir" },
              { value: "90d", label: "3 Bulan Terakhir" },
              { value: "year", label: "Tahun Ini" },
              { value: "custom", label: "Pilih Tanggal…" },
            ]}
          />

          {role === "admin_daerah" && (
            <Select
              value={desaId}
              onChange={(v) => { setDesaId(v); setKelompokId("all"); }}
              ariaLabel="Filter Desa"
              options={[{ value: "all", label: "Semua Desa" }, ...desaOpts.map((d) => ({ value: String(d.id), label: d.nama }))]}
            />
          )}

          {role !== "admin_kelompok" && (
            <Select
              value={kelompokId}
              onChange={(v) => setKelompokId(v)}
              ariaLabel="Filter Kelompok"
              options={[{ value: "all", label: "Semua Kelompok" }, ...filteredKelompokOpts.map((k) => ({ value: String(k.id), label: k.nama }))]}
            />
          )}

          <Select
            value={kategoriAcara}
            onChange={(v) => setKategoriAcara(v)}
            ariaLabel="Jenis kegiatan"
            options={[
              { value: "all", label: "Semua Kegiatan" },
              { value: "sambung_rutin", label: "Sambung Rutin" },
              { value: "keakraban", label: "Keakraban" },
              { value: "pemantapan", label: "Pemantapan" },
              { value: "lainnya", label: "Lainnya" },
            ]}
          />

          <Select
            value={jenjang}
            onChange={(v) => setJenjang(v)}
            ariaLabel="Jenjang"
            options={[
              { value: "all", label: "Semua Jenjang" },
              { value: "Generus", label: "Generus" },
              { value: "USMAN", label: "USMAN" },
            ]}
          />

          <Select
            value={kategoriMudaMudi}
            onChange={(v) => setKategoriMudaMudi(v)}
            ariaLabel="Kategori"
            options={[
              { value: "all", label: "Semua Kategori" },
              { value: "pribumi", label: "Pribumi" },
              { value: "perantauan", label: "Perantauan" },
            ]}
          />

          <Select
            value={jenisKelamin}
            onChange={(v) => setJenisKelamin(v)}
            ariaLabel="Jenis Kelamin"
            options={[
              { value: "all", label: "Semua JK" },
              { value: "L", label: "Laki-laki" },
              { value: "P", label: "Perempuan" },
            ]}
          />

          {hasActiveFilter && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11 }}>
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>

        {timePreset === "custom" && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
            <span className="muted">Dari:</span>
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid var(--line)", fontSize: 12 }} />
            <span className="muted">Sampai:</span>
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid var(--line)", fontSize: 12 }} />
          </div>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[
          { key: "overview", label: "Overview & Kehadiran" },
          { key: "wilayah", label: "Performa Wilayah & Kegiatan" },
          { key: "demografi", label: "Demografi & Biodata" },
          { key: "keaktifan", label: "Keaktifan Anggota" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`chip ${tab === t.key ? "active" : ""}`}
            onClick={() => setTab(t.key as StatTab)}
            style={{ padding: "7px 14px", fontWeight: 700 }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !s && (
        <div className="card" style={{ textAlign: "center", padding: 48, color: "var(--muted)" }}>Memuat data statistik…</div>
      )}
      {err && !s && (
        <div className="card" style={{ textAlign: "center", padding: 40, color: "#dc2626" }}>Gagal memuat: {err}</div>
      )}

      {s && (
        <>
          {/* ════════════════ TAB 1: OVERVIEW & KEHADIRAN ════════════════ */}
          {tab === "overview" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div id="tour-statistik-kpi" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
                <MiniKpi icon={<CheckCircle2 size={18} />} label="Tingkat Kehadiran" value={`${s.summary.hadirRate}%`} sub={`${s.summary.hadir} hadir · ${s.summary.izin} izin · ${s.summary.alpha} alpha`} tone="emerald" />
                <MiniKpi icon={<Clock size={18} />} label="Ketepatan Waktu" value={`${s.summary.persenTepatWaktu}%`} sub={s.summary.rataRataTelatMenit ? `Rata-rata telat ${s.summary.rataRataTelatMenit} menit` : "Belum ada catatan telat"} tone="blue" />
                <MiniKpi icon={<CalendarDays size={18} />} label="Total Kegiatan" value={s.summary.totalKegiatan} sub={s.summary.totalKegiatan > 0 ? `Rata-rata ${(s.summary.totalAbsensi / s.summary.totalKegiatan).toFixed(1)} catatan/acara` : "—"} tone="amber" />
                <MiniKpi icon={<Users size={18} />} label="Total Anggota" value={s.summary.totalGenerus} sub={`Generus ${s.summary.generusCount} · USMAN ${s.summary.usmanCount}`} tone="purple" />
                <MiniKpi icon={<BarChart3 size={18} />} label="Total Absensi" value={s.summary.totalAbsensi} sub="Seluruh record terfilter" tone="slate" />
                <MiniKpi icon={<Briefcase size={18} />} label="Loker Aktif" value={s.summary.lokerAktif} sub="Lowongan tayang se-Daerah" tone="slate" />
              </div>

              <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>Tren Kehadiran</div>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Hadir / Izin / Alpha per tanggal kegiatan</div>
                  <div style={{ height: 240 }}>
                    {s.absensi.timeSeries.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={s.absensi.timeSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} width={32} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Area type="monotone" dataKey="hadir" name="Hadir" stroke="#16a34a" fill="#16a34a" fillOpacity={0.16} strokeWidth={2} />
                          <Area type="monotone" dataKey="izin" name="Izin" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.14} strokeWidth={2} />
                          <Area type="monotone" dataKey="alpha" name="Alpha" stroke="#ef4444" fill="#ef4444" fillOpacity={0.12} strokeWidth={2} />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada data absensi</div>
                    )}
                  </div>
                </div>

                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>Komposisi Kehadiran</div>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Proporsi Hadir, Izin, dan Alpha</div>
                  <div style={{ height: 240 }}>
                    {s.absensi.byKeterangan.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={s.absensi.byKeterangan.map((r) => ({
                              name: r.name === "hadir" ? "Hadir" : r.name === "izin" ? "Izin" : "Alpha",
                              value: r.value,
                              color: r.name === "hadir" ? "#16a34a" : r.name === "izin" ? "#f59e0b" : "#ef4444",
                            }))}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={50}
                            outerRadius={78}
                            paddingAngle={2}
                          >
                            {s.absensi.byKeterangan.map((e, i) => (
                              <Cell key={i} fill={e.name === "hadir" ? "#16a34a" : e.name === "izin" ? "#f59e0b" : "#ef4444"} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada data</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>Data Keterlambatan Global</div>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
                    Tepat waktu {s.absensi.keterlambatan.tepatWaktu} · Telat {s.absensi.keterlambatan.telatCount} (rata-rata {s.absensi.keterlambatan.rataRataTelatMenit} mnt)
                  </div>
                  <div style={{ height: 220 }}>
                    {s.absensi.keterlambatan.distribusiTelat.some((d) => d.value > 0) ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={s.absensi.keterlambatan.distribusiTelat}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="value" name="Jumlah" radius={[8, 8, 0, 0]}>
                            {s.absensi.keterlambatan.distribusiTelat.map((_, i) => (
                              <Cell key={i} fill={i === 0 ? "#16a34a" : i === 1 ? "#f59e0b" : "#ef4444"} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada data keterlambatan</div>
                    )}
                  </div>
                </div>

                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>Frekuensi Kegiatan per Bulan</div>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Jumlah acara yang diselenggarakan setiap bulan</div>
                  <div style={{ height: 220 }}>
                    {s.kegiatan.monthly.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={s.kegiatan.monthly}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="value" name="Kegiatan" fill="#4f46e5" radius={[8, 8, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada data kegiatan</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════ TAB 2: PERFORMA WILAYAH & KEGIATAN ════════════════ */}
          {tab === "wilayah" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>Rekap Kehadiran Per Kegiatan Terbaru</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>Klik tombol statistik pada baris kegiatan untuk melihat analisis lengkap per acara.</div>
                  </div>
                  <span className="pill pill-slate">{s.absensi.perKegiatan.length} kegiatan</span>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ textAlign: "left", background: "#f8fafc", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                        <th style={{ padding: "10px 14px" }}>Kegiatan</th>
                        <th style={{ padding: "10px 10px" }}>Tanggal</th>
                        <th style={{ padding: "10px 10px" }}>Kategori</th>
                        <th style={{ padding: "10px 10px" }}>Hadir</th>
                        <th style={{ padding: "10px 10px" }}>Izin</th>
                        <th style={{ padding: "10px 10px" }}>Alpha</th>
                        <th style={{ padding: "10px 14px" }}>Tingkat Hadir</th>
                        <th style={{ padding: "10px 14px", textAlign: "right" }}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.absensi.perKegiatan.map((k) => (
                        <tr key={k.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "10px 14px", fontWeight: 700 }}>{k.judul}</td>
                          <td style={{ padding: "10px 10px", color: "var(--muted)", whiteSpace: "nowrap" }}>{k.tanggal}</td>
                          <td style={{ padding: "10px 10px" }}><span className="pill pill-slate" style={{ fontSize: 10 }}>{labelKategoriAcara(k.kategoriAcara)}</span></td>
                          <td style={{ padding: "10px 10px", color: "#15803d", fontWeight: 700 }}>{k.hadir}</td>
                          <td style={{ padding: "10px 10px", color: "#b45309" }}>{k.izin}</td>
                          <td style={{ padding: "10px 10px", color: "#dc2626" }}>{k.alpha}</td>
                          <td style={{ padding: "10px 14px" }}><RateProgress rate={k.rate} /></td>
                          <td style={{ padding: "10px 14px", textAlign: "right" }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setInspectKegiatan({ id: k.id, judul: k.judul })}
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11 }}
                            >
                              <Eye size={13} /> Statistik
                            </button>
                          </td>
                        </tr>
                      ))}
                      {s.absensi.perKegiatan.length === 0 && (
                        <tr><td colSpan={8} style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>Belum ada data absensi kegiatan pada filter ini.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
                <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", fontWeight: 800, fontSize: 14 }}>
                    Ranking Kehadiran per Desa ({s.absensi.rankingDesa.length})
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ textAlign: "left", background: "#f8fafc", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                          <th style={{ padding: "8px 12px" }}>#</th>
                          <th style={{ padding: "8px 10px" }}>Desa</th>
                          <th style={{ padding: "8px 8px" }}>H</th>
                          <th style={{ padding: "8px 8px" }}>I</th>
                          <th style={{ padding: "8px 8px" }}>A</th>
                          <th style={{ padding: "8px 12px" }}>Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.absensi.rankingDesa.map((d, i) => (
                          <tr key={d.name} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "8px 12px", fontWeight: 800, color: "var(--muted)" }}>{i + 1}</td>
                            <td style={{ padding: "8px 10px", fontWeight: 700 }}>{d.name}</td>
                            <td style={{ padding: "8px 8px", color: "#15803d", fontWeight: 700 }}>{d.hadir}</td>
                            <td style={{ padding: "8px 8px", color: "#b45309" }}>{d.izin}</td>
                            <td style={{ padding: "8px 8px", color: "#dc2626" }}>{d.alpha}</td>
                            <td style={{ padding: "8px 12px" }}><RateProgress rate={d.rate} /></td>
                          </tr>
                        ))}
                        {s.absensi.rankingDesa.length === 0 && (
                          <tr><td colSpan={6} style={{ padding: 18, textAlign: "center", color: "var(--muted)" }}>Belum ada data</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)", fontWeight: 800, fontSize: 14 }}>
                    Ranking Kehadiran per Kelompok ({s.absensi.rankingKelompok.length})
                  </div>
                  <div style={{ overflowX: "auto", maxHeight: 360 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ textAlign: "left", background: "#f8fafc", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                          <th style={{ padding: "8px 12px" }}>Kelompok</th>
                          <th style={{ padding: "8px 8px" }}>Desa</th>
                          <th style={{ padding: "8px 8px" }}>H/I/A</th>
                          <th style={{ padding: "8px 12px" }}>Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.absensi.rankingKelompok.map((k, i) => (
                          <tr key={`${k.name}-${i}`} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "8px 12px", fontWeight: 700 }}>{k.name}</td>
                            <td style={{ padding: "8px 8px", color: "var(--muted)" }}>{k.desa}</td>
                            <td style={{ padding: "8px 8px", whiteSpace: "nowrap" }}>
                              <span style={{ color: "#15803d", fontWeight: 700 }}>{k.hadir}</span>/
                              <span style={{ color: "#b45309" }}>{k.izin}</span>/
                              <span style={{ color: "#dc2626" }}>{k.alpha}</span>
                            </td>
                            <td style={{ padding: "8px 12px" }}><RateProgress rate={k.rate} /></td>
                          </tr>
                        ))}
                        {s.absensi.rankingKelompok.length === 0 && (
                          <tr><td colSpan={4} style={{ padding: 18, textAlign: "center", color: "var(--muted)" }}>Belum ada data</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════════════════ TAB 3: DEMOGRAFI & BIODATA ════════════════ */}
          {tab === "demografi" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                <MiniKpi icon={<Users size={18} />} label="Total Anggota" value={s.summary.totalGenerus} sub={`${s.member.byDesa.length} desa · ${s.member.byKelompok.length} kelompok`} tone="slate" />
                <MiniKpi icon={<Users size={18} />} label="Generus" value={s.summary.generusCount} sub={s.summary.totalGenerus > 0 ? `${Math.round((s.summary.generusCount / s.summary.totalGenerus) * 100)}% dari total` : "—"} tone="blue" />
                <MiniKpi icon={<Users size={18} />} label="USMAN" value={s.summary.usmanCount} sub={s.summary.totalGenerus > 0 ? `${Math.round((s.summary.usmanCount / s.summary.totalGenerus) * 100)}% dari total` : "—"} tone="purple" />
                <MiniKpi icon={<CheckCircle2 size={18} />} label="Kelengkapan Biodata" value={`${s.member.kelengkapanBiodata.persenLengkap}%`} sub={`Foto ${s.member.kelengkapanBiodata.denganFoto} · WA ${s.member.kelengkapanBiodata.denganWa}`} tone="emerald" />
              </div>

              <div className="statistik-grid-3" style={{ display: "grid", gap: 16 }}>
                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>Generus vs USMAN</div>
                  <div style={{ height: 190 }}>
                    {s.member.byJenjang.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={s.member.byJenjang} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={38} outerRadius={64}>
                            {s.member.byJenjang.map((r, i) => (
                              <Cell key={i} fill={r.name === "USMAN" ? "#7c3aed" : "#0ea5e9"} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data</div>}
                  </div>
                </div>

                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>Jenis Kelamin</div>
                  <div style={{ height: 190 }}>
                    {s.member.byGender.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={s.member.byGender.map((r) => ({ label: r.name === "L" ? "Laki-laki" : "Perempuan", value: r.value, raw: r.name }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} width={30} />
                          <Tooltip />
                          <Bar dataKey="value" name="Anggota" radius={[8, 8, 0, 0]}>
                            {s.member.byGender.map((r, i) => <Cell key={i} fill={r.name === "L" ? "#3b82f6" : "#ec4899"} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data</div>}
                  </div>
                </div>

                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>Pribumi vs Perantauan</div>
                  <div style={{ height: 190 }}>
                    {byMudaMudiChart.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={byMudaMudiChart} dataKey="value" nameKey="label" cx="50%" cy="50%" innerRadius={38} outerRadius={64}>
                            {byMudaMudiChart.map((r, i) => <Cell key={i} fill={r.color} />)}
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data</div>}
                  </div>
                </div>
              </div>

              <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>Sebaran Anggota per Desa</div>
                  <div style={{ height: 220 }}>
                    {s.member.byDesa.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={s.member.byDesa} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="value" name="Anggota" fill="#06b6d4" radius={[0, 8, 8, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data</div>}
                  </div>
                </div>

                <div className="card" style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>Sebaran Pendidikan</div>
                  <div style={{ height: 220 }}>
                    {s.member.byPendidikan.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={s.member.byPendidikan}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-14} dy={10} height={44} />
                          <YAxis tick={{ fontSize: 11 }} width={30} />
                          <Tooltip />
                          <Bar dataKey="value" name="Anggota" fill="#f59e0b" radius={[8, 8, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data</div>}
                  </div>
                </div>
              </div>

              {(s.member.byKelas.length > 0 || s.member.byJurusan.length > 0) && (
                <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
                  <div className="card" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, marginBottom: 8 }}>Sebaran Kelas (Generus SMP/SMA)</div>
                    <div style={{ height: 200 }}>
                      {s.member.byKelas.length ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={s.member.byKelas}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} width={30} allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="value" name="Generus" fill="#10b981" radius={[8, 8, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data kelas</div>}
                    </div>
                  </div>

                  <div className="card" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, marginBottom: 8 }}>Top Jurusan (SMA / Kuliah / Sarjana)</div>
                    <div style={{ height: 200 }}>
                      {s.member.byJurusan.length ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={s.member.byJurusan} layout="vertical">
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                            <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="value" name="Anggota" fill="#6366f1" radius={[0, 8, 8, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      ) : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data jurusan</div>}
                    </div>
                  </div>
                </div>
              )}

              {/* Sebaran Pekerjaan Bubble */}
              <div className="card" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>Komposisi Pekerjaan (USMAN)</div>
                <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Top 8 pekerjaan terbanyak (dinormalisasi otomatis)</div>
                {s.member.byPekerjaan.length ? (() => {
                  const top8 = s.member.byPekerjaan.slice(0, 8);
                  const lainnyaVal = s.member.byPekerjaan.slice(8).reduce((a, r) => a + r.value, 0);
                  const display = lainnyaVal > 0 ? [...top8, { name: "Lainnya", value: lainnyaVal }] : top8;
                  const maxVal = Math.max(...display.map((d) => d.value));
                  const colors = ["#16a34a", "#0ea5e9", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#6366f1", "#84cc16", "#94a3b8"];
                  return (
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 14, padding: "14px 0" }}>
                      {display.map((d, i) => {
                        const r = Math.max(26, Math.min(60, Math.sqrt(d.value / maxVal) * 60));
                        return (
                          <div key={i} title={`${d.name}: ${d.value} anggota`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                            <div style={{ width: r * 2, height: r * 2, borderRadius: "50%", background: colors[i % colors.length], opacity: 0.88, display: "grid", placeItems: "center", boxShadow: `0 2px 10px ${colors[i % colors.length]}33` }}>
                              <span style={{ fontSize: 13, fontWeight: 800, color: "#fff" }}>{d.value}</span>
                            </div>
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--text-secondary)", maxWidth: r * 2 + 16, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })() : (
                  <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada data pekerjaan</div>
                )}
              </div>
            </div>
          )}

          {/* ════════════════ TAB 4: KEAKTIFAN ANGGOTA ════════════════ */}
          {tab === "keaktifan" && (
            <div className="statistik-grid-2" style={{ display: "grid", gap: 16 }}>
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "14px 16px", background: "#f0fdf4", borderBottom: "1px solid #bbf7d0", display: "flex", alignItems: "center", gap: 8 }}>
                  <Award size={18} color="#15803d" />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, color: "#166534" }}>Top 10 Anggota Paling Rajin</div>
                    <div style={{ fontSize: 11, color: "#15803d" }}>Berdasarkan jumlah kehadiran tertinggi pada filter aktif</div>
                  </div>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ textAlign: "left", background: "#f8fafc", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                        <th style={{ padding: "8px 12px" }}>#</th>
                        <th style={{ padding: "8px 10px" }}>Nama</th>
                        <th style={{ padding: "8px 8px" }}>Kelompok</th>
                        <th style={{ padding: "8px 8px" }}>Hadir</th>
                        <th style={{ padding: "8px 12px" }}>Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.absensi.topRajin.map((m, i) => (
                        <tr key={m.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 800, color: i < 3 ? "#15803d" : "var(--muted)" }}>{i + 1}</td>
                          <td style={{ padding: "8px 10px", fontWeight: 700 }}>{m.nama}</td>
                          <td style={{ padding: "8px 8px", color: "var(--muted)" }}>{m.kelompok}</td>
                          <td style={{ padding: "8px 8px", color: "#15803d", fontWeight: 800 }}>{m.hadir}/{m.total}</td>
                          <td style={{ padding: "8px 12px" }}><RateProgress rate={m.rate} /></td>
                        </tr>
                      ))}
                      {s.absensi.topRajin.length === 0 && (
                        <tr><td colSpan={5} style={{ padding: 20, textAlign: "center", color: "var(--muted)" }}>Belum ada data kehadiran</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "14px 16px", background: "#fef2f2", borderBottom: "1px solid #fecaca", display: "flex", alignItems: "center", gap: 8 }}>
                  <AlertTriangle size={18} color="#dc2626" />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, color: "#991b1b" }}>Perlu Perhatian (Alpha Terbanyak)</div>
                    <div style={{ fontSize: 11, color: "#b91c1c" }}>Daftar anggota untuk ditindaklanjuti / dibina pengurus</div>
                  </div>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ textAlign: "left", background: "#f8fafc", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                        <th style={{ padding: "8px 12px" }}>Nama</th>
                        <th style={{ padding: "8px 8px" }}>Kelompok / Desa</th>
                        <th style={{ padding: "8px 8px" }}>Alpha</th>
                        <th style={{ padding: "8px 12px" }}>Hadir Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.absensi.perluPerhatian.map((m) => (
                        <tr key={m.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 700 }}>{m.nama}</td>
                          <td style={{ padding: "8px 8px", color: "var(--muted)" }}>{m.kelompok} · {m.desa}</td>
                          <td style={{ padding: "8px 8px", color: "#dc2626", fontWeight: 800 }}>{m.alpha}x</td>
                          <td style={{ padding: "8px 12px" }}><RateProgress rate={m.rate} /></td>
                        </tr>
                      ))}
                      {s.absensi.perluPerhatian.length === 0 && (
                        <tr><td colSpan={4} style={{ padding: 20, textAlign: "center", color: "#15803d" }}>Tidak ada alpha pada filter ini!</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {inspectKegiatan && (
        <KegiatanStatistikModal
          kegiatanId={inspectKegiatan.id}
          kegiatanJudul={inspectKegiatan.judul}
          onClose={() => setInspectKegiatan(null)}
        />
      )}
    </div>
  );
}
