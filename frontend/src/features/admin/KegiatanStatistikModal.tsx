import { useEffect, useState } from "react";
import {
  X,
  BarChart3,
  Clock,
  Users,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Download,
  MapPin,
  CalendarDays,
  FileText,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { apiFetch } from "../../lib/api";

export interface KegiatanStatData {
  kegiatan: {
    id: string;
    judul: string;
    tanggal: string;
    tanggalSelesai?: string | null;
    jamMulai?: string | null;
    jamSelesai?: string | null;
    lokasi?: string | null;
    kategoriAcara?: string | null;
  };
  summary: {
    totalTarget: number;
    totalTercatat: number;
    belumAbsen: number;
    hadir: number;
    izin: number;
    alpha: number;
    hadirRate: number;
    partisipasiRate: number;
  };
  keterlambatan: {
    tepatWaktu: number;
    telatCount: number;
    persenTepatWaktu: number;
    rataRataTelatMenit: number;
    maxTelatMenit: number;
    distribusiKedatangan: { name: string; value: number }[];
    daftarTelat: { nama: string; desa: string; kelompok: string; jamAbsen: string; telatMenit: number }[];
  };
  metode: { name: string; value: number }[];
  byDesa: { name: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  byKelompok: { name: string; desa?: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  byGender: { name: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  byJenjang: { name: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  byMudaMudi: { name: string; hadir: number; izin: number; alpha: number; total: number; rate: number }[];
  daftarIzin: { nama: string; desa: string; kelompok: string; catatan: string; izinSumber: string | null }[];
  daftarAlpha: { nama: string; desa: string; kelompok: string }[];
}

function RateBar({ rate }: { rate: number }) {
  const color = rate >= 80 ? "#16a34a" : rate >= 55 ? "#f59e0b" : "#ef4444";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 96 }}>
      <div style={{ flex: 1, height: 7, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, Math.max(0, rate))}%`, height: "100%", background: color, borderRadius: 999 }} />
      </div>
      <span style={{ fontSize: 11, fontWeight: 800, color, minWidth: 32, textAlign: "right" }}>{rate}%</span>
    </div>
  );
}

export default function KegiatanStatistikModal({
  kegiatanId,
  kegiatanJudul,
  onClose,
}: {
  kegiatanId: string;
  kegiatanJudul?: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<KegiatanStatData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"ringkasan" | "wilayah" | "ketepatan">("ringkasan");
  const [copiedWa, setCopiedWa] = useState(false);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setErr(null);
    apiFetch<KegiatanStatData>(`/api/kegiatan/${kegiatanId}/statistik`)
      .then((res) => {
        if (!cancel) setData(res);
      })
      .catch((e: any) => {
        if (!cancel) setErr(e?.message || "Gagal memuat statistik kegiatan");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [kegiatanId]);

  const handleCopyWa = async () => {
    if (!data) return;
    const { kegiatan: k, summary: s, keterlambatan: kt, byDesa } = data;
    const topDesa = byDesa.slice(0, 6).map((d) => `• ${d.name}: ${d.hadir}/${d.total} hadir (${d.rate}%)`).join("\n");
    const text = [
      `📊 *REKAP KEHADIRAN KEGIATAN*`,
      `*${k.judul}*`,
      `📅 ${k.tanggal}${k.jamMulai ? ` · ${k.jamMulai} WIB` : ""}`,
      k.lokasi ? `📍 ${k.lokasi}` : "",
      "",
      `✅ Hadir: *${s.hadir}* (${s.hadirRate}%)`,
      `📝 Izin: *${s.izin}*`,
      `❌ Alpha: *${s.alpha}*`,
      `👥 Tercatat: ${s.totalTercatat} / Target: ${s.totalTarget}`,
      `⏱️ Tepat Waktu: ${kt.persenTepatWaktu}% (Telat: ${kt.telatCount} org${kt.rataRataTelatMenit ? `, rata-rata ${kt.rataRataTelatMenit} mnt` : ""})`,
      topDesa ? `\n*Per Desa:*\n${topDesa}` : "",
      `\n_Rekap otomatis dari Gencar_`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: string[][] = [
      ["Rekap Kehadiran Kegiatan", data.kegiatan.judul],
      ["Tanggal", data.kegiatan.tanggal],
      ["Lokasi", data.kegiatan.lokasi || "-"],
      [],
      ["Ringkasan", "Jumlah"],
      ["Target Sasaran", String(data.summary.totalTarget)],
      ["Total Tercatat", String(data.summary.totalTercatat)],
      ["Hadir", String(data.summary.hadir)],
      ["Izin", String(data.summary.izin)],
      ["Alpha", String(data.summary.alpha)],
      ["Tingkat Kehadiran (%)", `${data.summary.hadirRate}%`],
      ["Tepat Waktu (%)", `${data.keterlambatan.persenTepatWaktu}%`],
      [],
      ["Kelompok", "Desa", "Hadir", "Izin", "Alpha", "Total", "Rate (%)"],
      ...data.byKelompok.map((k) => [k.name, k.desa || "-", String(k.hadir), String(k.izin), String(k.alpha), String(k.total), `${k.rate}%`]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `statistik-${data.kegiatan.tanggal}-${data.kegiatan.judul.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pieData = data
    ? [
        { name: "Hadir", value: data.summary.hadir, color: "#16a34a" },
        { name: "Izin", value: data.summary.izin, color: "#f59e0b" },
        { name: "Alpha", value: data.summary.alpha, color: "#ef4444" },
      ].filter((x) => x.value > 0)
    : [];

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.55)",
        backdropFilter: "blur(4px)",
        display: "grid",
        placeItems: "center",
        zIndex: 1100,
        padding: 16,
      }}
    >
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          borderRadius: 18,
          width: "100%",
          maxWidth: 880,
          maxHeight: "92vh",
          overflowY: "auto",
          padding: 20,
          display: "grid",
          gap: 16,
          boxShadow: "0 24px 48px rgba(15,23,42,0.22)",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: "linear-gradient(135deg, #d03804, #f59e0b)", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0 }}>
              <BarChart3 size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "var(--ink)", lineHeight: 1.25 }}>
                Statistik Kehadiran: {data?.kegiatan.judul || kegiatanJudul || "Kegiatan"}
              </h2>
              {data && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <CalendarDays size={13} /> {data.kegiatan.tanggal}{data.kegiatan.jamMulai ? ` · ${data.kegiatan.jamMulai} WIB` : ""}
                  </span>
                  {data.kegiatan.lokasi && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <MapPin size={13} /> {data.kegiatan.lokasi}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {data && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyWa} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                  {copiedWa ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                  <span>{copiedWa ? "Tersalin!" : "Salin Rekap WA"}</span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleExportCsv} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                  <Download size={14} />
                  <span>CSV</span>
                </button>
              </>
            )}
            <button type="button" onClick={onClose} aria-label="Tutup" style={{ background: "transparent", border: "none", cursor: "pointer", padding: 6 }}>
              <X size={20} color="var(--muted)" />
            </button>
          </div>
        </div>

        {loading && <div style={{ padding: "40px 0", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat statistik kehadiran kegiatan…</div>}
        {err && !loading && <div style={{ padding: "24px", textAlign: "center", color: "#dc2626", fontSize: 13 }}>{err}</div>}

        {data && !loading && (
          <>
            {/* KPI Strip */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))", gap: 10 }}>
              <div style={{ padding: "12px 14px", borderRadius: 12, background: "#f0fdf4", border: "1px solid #bbf7d0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#15803d" }}>Hadir Rate</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#166534" }}>{data.summary.hadirRate}%</div>
                <div style={{ fontSize: 10.5, color: "#15803d" }}>{data.summary.hadir} dari {data.summary.totalTercatat} tercatat</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 12, background: "#fffbeb", border: "1px solid #fde68a" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#b45309" }}>Izin</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#92400e" }}>{data.summary.izin}</div>
                <div style={{ fontSize: 10.5, color: "#b45309" }}>Pengajuan / tercatat</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 12, background: "#fef2f2", border: "1px solid #fecaca" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#b91c1c" }}>Alpha</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#991b1b" }}>{data.summary.alpha}</div>
                <div style={{ fontSize: 10.5, color: "#b91c1c" }}>Tanpa keterangan</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 12, background: "#f8fafc", border: "1px solid var(--line)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Target Sasaran</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "var(--ink)" }}>{data.summary.totalTarget}</div>
                <div style={{ fontSize: 10.5, color: "var(--muted)" }}>Belum absen: {data.summary.belumAbsen}</div>
              </div>
              <div style={{ padding: "12px 14px", borderRadius: 12, background: "#eff6ff", border: "1px solid #bfdbfe" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#1d4ed8" }}>Tepat Waktu</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#1e40af" }}>{data.keterlambatan.persenTepatWaktu}%</div>
                <div style={{ fontSize: 10.5, color: "#1d4ed8" }}>Telat: {data.keterlambatan.telatCount} org{data.keterlambatan.rataRataTelatMenit ? ` (~${data.keterlambatan.rataRataTelatMenit}m)` : ""}</div>
              </div>
            </div>

            {/* Tabs */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
              <button type="button" className={`chip ${tab === "ringkasan" ? "active" : ""}`} onClick={() => setTab("ringkasan")}>
                Ringkasan &amp; Demografi
              </button>
              <button type="button" className={`chip ${tab === "wilayah" ? "active" : ""}`} onClick={() => setTab("wilayah")}>
                Per Desa &amp; Kelompok ({data.byKelompok.length})
              </button>
              <button type="button" className={`chip ${tab === "ketepatan" ? "active" : ""}`} onClick={() => setTab("ketepatan")}>
                Keterlambatan ({data.keterlambatan.telatCount}) &amp; Izin ({data.daftarIzin.length})
              </button>
            </div>

            {/* TAB 1: RINGKASAN */}
            {tab === "ringkasan" && (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                  <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--line)", background: "#fff" }}>
                    <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>Komposisi Kehadiran</div>
                    <div style={{ height: 200 }}>
                      {pieData.length ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={42} outerRadius={68} paddingAngle={2}>
                              {pieData.map((entry, idx) => (
                                <Cell key={idx} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada data absensi</div>
                      )}
                    </div>
                  </div>

                  <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--line)", background: "#fff" }}>
                    <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>Distribusi Waktu Kedatangan</div>
                    <div style={{ height: 200 }}>
                      {data.keterlambatan.distribusiKedatangan.some((d) => d.value > 0) ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.keterlambatan.distribusiKedatangan}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-12} dy={8} height={42} />
                            <YAxis tick={{ fontSize: 11 }} width={28} allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                              {data.keterlambatan.distribusiKedatangan.map((_, i) => (
                                <Cell key={i} fill={i <= 1 ? "#16a34a" : i === 2 ? "#f59e0b" : "#ef4444"} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div style={{ height: "100%", display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 12 }}>Belum ada timestamp kedatangan</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Demografi Kehadiran Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                  {[
                    { title: "Berdasarkan Jenjang", rows: data.byJenjang },
                    { title: "Berdasarkan Jenis Kelamin", rows: data.byGender },
                    { title: "Pribumi vs Perantauan", rows: data.byMudaMudi },
                  ].map((sec) => (
                    <div key={sec.title} style={{ padding: 12, borderRadius: 12, border: "1px solid var(--line)", background: "#f8fafc", display: "grid", gap: 8 }}>
                      <div style={{ fontWeight: 800, fontSize: 12, color: "var(--ink)" }}>{sec.title}</div>
                      {sec.rows.length === 0 ? (
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>Belum ada data</div>
                      ) : (
                        sec.rows.map((r) => (
                          <div key={r.name} style={{ display: "grid", gap: 3 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                              <span style={{ fontWeight: 700 }}>{r.name}</span>
                              <span style={{ color: "var(--muted)" }}>{r.hadir}H · {r.izin}I · {r.alpha}A</span>
                            </div>
                            <RateBar rate={r.rate} />
                          </div>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: WILAYAH */}
            {tab === "wilayah" && (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden" }}>
                  <div style={{ padding: "10px 14px", background: "#f8fafc", borderBottom: "1px solid var(--line)", fontWeight: 800, fontSize: 12.5 }}>
                    Kehadiran per Desa ({data.byDesa.length})
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                          <th style={{ padding: "8px 12px" }}>Desa</th>
                          <th style={{ padding: "8px 10px" }}>Hadir</th>
                          <th style={{ padding: "8px 10px" }}>Izin</th>
                          <th style={{ padding: "8px 10px" }}>Alpha</th>
                          <th style={{ padding: "8px 10px" }}>Total</th>
                          <th style={{ padding: "8px 12px" }}>Tingkat Hadir</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byDesa.map((d) => (
                          <tr key={d.name} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "8px 12px", fontWeight: 700 }}>{d.name}</td>
                            <td style={{ padding: "8px 10px", color: "#15803d", fontWeight: 700 }}>{d.hadir}</td>
                            <td style={{ padding: "8px 10px", color: "#b45309" }}>{d.izin}</td>
                            <td style={{ padding: "8px 10px", color: "#dc2626" }}>{d.alpha}</td>
                            <td style={{ padding: "8px 10px", fontWeight: 700 }}>{d.total}</td>
                            <td style={{ padding: "8px 12px" }}><RateBar rate={d.rate} /></td>
                          </tr>
                        ))}
                        {data.byDesa.length === 0 && (
                          <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Belum ada data</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden" }}>
                  <div style={{ padding: "10px 14px", background: "#f8fafc", borderBottom: "1px solid var(--line)", fontWeight: 800, fontSize: 12.5 }}>
                    Kehadiran per Kelompok ({data.byKelompok.length})
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                          <th style={{ padding: "8px 12px" }}>Kelompok</th>
                          <th style={{ padding: "8px 10px" }}>Desa</th>
                          <th style={{ padding: "8px 10px" }}>Hadir</th>
                          <th style={{ padding: "8px 10px" }}>Izin</th>
                          <th style={{ padding: "8px 10px" }}>Alpha</th>
                          <th style={{ padding: "8px 12px" }}>Tingkat Hadir</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.byKelompok.map((k, idx) => (
                          <tr key={`${k.name}-${idx}`} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "8px 12px", fontWeight: 700 }}>{k.name}</td>
                            <td style={{ padding: "8px 10px", color: "var(--muted)" }}>{k.desa || "—"}</td>
                            <td style={{ padding: "8px 10px", color: "#15803d", fontWeight: 700 }}>{k.hadir}</td>
                            <td style={{ padding: "8px 10px", color: "#b45309" }}>{k.izin}</td>
                            <td style={{ padding: "8px 10px", color: "#dc2626" }}>{k.alpha}</td>
                            <td style={{ padding: "8px 12px" }}><RateBar rate={k.rate} /></td>
                          </tr>
                        ))}
                        {data.byKelompok.length === 0 && (
                          <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Belum ada data</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: KETERLAMBATAN & IZIN */}
            {tab === "ketepatan" && (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden" }}>
                  <div style={{ padding: "10px 14px", background: "#fff7ed", borderBottom: "1px solid #fed7aa", fontWeight: 800, fontSize: 12.5, color: "#9a3412", display: "flex", alignItems: "center", gap: 6 }}>
                    <Clock size={14} /> Data Keterlambatan ({data.keterlambatan.daftarTelat.length} orang)
                  </div>
                  {data.keterlambatan.daftarTelat.length === 0 ? (
                    <div style={{ padding: 16, fontSize: 12, color: "#15803d", display: "flex", alignItems: "center", gap: 6 }}>
                      <CheckCircle2 size={15} /> Semua peserta hadir tepat waktu (atau jam mulai belum diatur).
                    </div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ textAlign: "left", borderBottom: "1px solid var(--line)", color: "var(--muted)", fontSize: 11 }}>
                            <th style={{ padding: "8px 12px" }}>Nama</th>
                            <th style={{ padding: "8px 10px" }}>Kelompok / Desa</th>
                            <th style={{ padding: "8px 10px" }}>Jam Absen</th>
                            <th style={{ padding: "8px 12px" }}>Terlambat</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.keterlambatan.daftarTelat.map((t, i) => (
                            <tr key={i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "8px 12px", fontWeight: 700 }}>{t.nama}</td>
                              <td style={{ padding: "8px 10px", color: "var(--muted)" }}>{t.kelompok} · {t.desa}</td>
                              <td style={{ padding: "8px 10px" }}>{t.jamAbsen} WIB</td>
                              <td style={{ padding: "8px 12px", color: "#dc2626", fontWeight: 800 }}>+{t.telatMenit} menit</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
                  <div style={{ borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px", background: "#fffbeb", borderBottom: "1px solid #fde68a", fontWeight: 800, fontSize: 12.5, color: "#92400e", display: "flex", alignItems: "center", gap: 6 }}>
                      <FileText size={14} /> Daftar Izin ({data.daftarIzin.length})
                    </div>
                    <div style={{ padding: 10, display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                      {data.daftarIzin.length === 0 ? (
                        <div style={{ fontSize: 12, color: "var(--muted)", padding: 6 }}>Tidak ada anggota izin.</div>
                      ) : (
                        data.daftarIzin.map((iz, i) => (
                          <div key={i} style={{ padding: "8px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid #f1f5f9", fontSize: 12 }}>
                            <div style={{ fontWeight: 700 }}>{iz.nama} <span style={{ fontWeight: 500, color: "var(--muted)", fontSize: 11 }}>({iz.kelompok})</span></div>
                            <div style={{ fontSize: 11, color: "#92400e", marginTop: 2 }}>Alasan: {iz.catatan}</div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div style={{ borderRadius: 12, border: "1px solid var(--line)", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px", background: "#fef2f2", borderBottom: "1px solid #fecaca", fontWeight: 800, fontSize: 12.5, color: "#991b1b", display: "flex", alignItems: "center", gap: 6 }}>
                      <AlertTriangle size={14} /> Daftar Alpha ({data.daftarAlpha.length})
                    </div>
                    <div style={{ padding: 10, display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                      {data.daftarAlpha.length === 0 ? (
                        <div style={{ fontSize: 12, color: "#15803d", padding: 6, display: "flex", alignItems: "center", gap: 6 }}>
                          <Users size={14} /> Tidak ada alpha tercatat.
                        </div>
                      ) : (
                        data.daftarAlpha.map((al, i) => (
                          <div key={i} style={{ padding: "7px 10px", borderRadius: 8, background: "#fef2f2", fontSize: 12, display: "flex", justifyContent: "space-between", gap: 8 }}>
                            <span style={{ fontWeight: 700, color: "#991b1b" }}>{al.nama}</span>
                            <span style={{ fontSize: 11, color: "#b91c1c" }}>{al.kelompok} · {al.desa}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
