import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  QrCode,
  ClipboardList,
  UserPlus,
  Search,
  Trash2,
  RefreshCw,
  Volume2,
  VolumeX,
  CalendarDays,
  MapPin,
  Clock,
  Loader2,
  Keyboard,
} from "lucide-react";
import PageHeader from "../../components/admin/PageHeader";
import Select from "../../components/Select";
import { apiFetch, unwrapList } from "../../lib/api";

type KegiatanItem = {
  id: string;
  judul: string;
  tanggal: string;
  tanggalSelesai?: string | null;
  jamMulai?: string | null;
  jamSelesai?: string | null;
  jam?: string | null;
  lokasi?: string | null;
  desaNama?: string | null;
  kelompokNama?: string | null;
};

type AbsensiRow = {
  id: string;
  kegiatanId: string;
  generusId: string;
  generusNama: string;
  generusNomorUnik?: string | null;
  generusKategori?: string | null;
  generusJenisKelamin?: string | null;
  keterangan: "hadir" | "izin" | "alpha";
  catatan?: string | null;
  buktiFoto?: string | null;
  timestamp: string;
  desaNama?: string | null;
  kelompokNama?: string | null;
};

type PesertaItem = {
  id: string;
  nama: string;
  desaNama: string | null;
  kelompokNama: string | null;
  status: string;
};

type PesertaResponse = {
  total: number;
  hadir: number;
  izin: number;
  alpha: number;
  belum: number;
  peserta: PesertaItem[];
};

type SearchMember = {
  id: string;
  nama: string;
  nomorUnik?: string | null;
  jenisKelamin?: string | null;
  kategori?: string | null;
  desaNama?: string | null;
  kelompokNama?: string | null;
};

type ScanFeedback = {
  type: "success" | "duplicate" | "error";
  title: string;
  detail: string;
  time: string;
};

function todayWib(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function playBeep(kind: "success" | "duplicate" | "error", muted: boolean) {
  if (muted) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1175, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } else if (kind === "duplicate") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    }
    setTimeout(() => void ctx.close().catch(() => {}), 350);
  } catch {
    // abaikan jika audio diblokir browser
  }
}

export default function AdminAbsensiPage({
  initialKegiatanId,
}: {
  role?: string;
  initialKegiatanId?: string | null;
}) {
  const [kegiatanList, setKegiatanList] = useState<KegiatanItem[]>([]);
  const [loadingKeg, setLoadingKeg] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(initialKegiatanId || "");
  const [kegTimeFilter, setKegTimeFilter] = useState<"semua" | "hari_ini" | "mendatang" | "selesai">("semua");
  const [kegDesaFilter, setKegDesaFilter] = useState<string>("semua");
  const [kegQuery, setKegQuery] = useState<string>("");
  const [tab, setTab] = useState<"scan" | "manual" | "rekap">("scan");

  // Data absensi + peserta wajib untuk kegiatan terpilih
  const [rows, setRows] = useState<AbsensiRow[]>([]);
  const [pesertaData, setPesertaData] = useState<PesertaResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  // Scanner QR state
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<"hadir" | "izin">("hadir");
  const [muted, setMuted] = useState(false);
  const [cameraErr, setCameraErr] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<ScanFeedback | null>(null);
  const [recentScans, setRecentScans] = useState<ScanFeedback[]>([]);
  const [manualCode, setManualCode] = useState("");
  const [submittingCode, setSubmittingCode] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const busyCodeRef = useRef<boolean>(false);
  const selectedIdRef = useRef<string>(selectedId);
  const scanStatusRef = useRef<"hadir" | "izin">(scanStatus);
  const mutedRef = useRef<boolean>(muted);

  selectedIdRef.current = selectedId;
  scanStatusRef.current = scanStatus;
  mutedRef.current = muted;

  // Manual search & roll-call state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchMember[]>([]);
  const [searching, setSearching] = useState(false);
  const [manualCatatan, setManualCatatan] = useState("");
  const [pesertaFilter, setPesertaFilter] = useState<"semua" | "belum" | "hadir" | "izin" | "alpha">("semua");
  const [pesertaQuery, setPesertaQuery] = useState("");
  const [busyGenerusId, setBusyGenerusId] = useState<string | null>(null);
  const [manualToast, setManualToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Rekap state
  const [rekapQuery, setRekapQuery] = useState("");
  const [rekapFilter, setRekapFilter] = useState<"semua" | "hadir" | "izin" | "alpha">("semua");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const today = useMemo(() => todayWib(), []);

  const kegCounts = useMemo(() => {
    let hariIni = 0;
    let mendatang = 0;
    let selesai = 0;
    for (const k of kegiatanList) {
      const endTgl = k.tanggalSelesai || k.tanggal;
      if (k.tanggal <= today && endTgl >= today) hariIni++;
      else if (k.tanggal > today) mendatang++;
      else selesai++;
    }
    return { semua: kegiatanList.length, hariIni, mendatang, selesai };
  }, [kegiatanList, today]);

  const kegDesaOptions = useMemo(() => {
    const names = Array.from(
      new Set(kegiatanList.map((k) => k.desaNama).filter((n): n is string => Boolean(n && n.trim()))),
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "semua", label: "Semua Desa" },
      ...names.map((n) => ({ value: n, label: n })),
    ];
  }, [kegiatanList]);

  const filteredKegiatanList = useMemo(() => {
    const q = kegQuery.trim().toLowerCase();
    return kegiatanList.filter((k) => {
      const endTgl = k.tanggalSelesai || k.tanggal;
      if (kegTimeFilter === "hari_ini" && !(k.tanggal <= today && endTgl >= today)) return false;
      if (kegTimeFilter === "mendatang" && !(k.tanggal > today)) return false;
      if (kegTimeFilter === "selesai" && !(endTgl < today)) return false;
      if (kegDesaFilter !== "semua" && k.desaNama !== kegDesaFilter) return false;
      if (q) {
        const hay = `${k.judul} ${k.tanggal} ${k.lokasi || ""} ${k.desaNama || ""} ${k.kelompokNama || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [kegiatanList, kegTimeFilter, kegDesaFilter, kegQuery, today]);

  const kegiatanSelectOptions = useMemo(
    () =>
      filteredKegiatanList.map((k) => {
        const endTgl = k.tanggalSelesai || k.tanggal;
        const tag = k.tanggal <= today && endTgl >= today ? "[Hari Ini] " : k.tanggal > today ? "[Mendatang] " : "";
        return {
          value: k.id,
          label: `${tag}${k.judul} (${k.tanggal})`,
          keywords: `${k.judul} ${k.tanggal} ${k.lokasi || ""} ${k.desaNama || ""} ${k.kelompokNama || ""}`,
        };
      }),
    [filteredKegiatanList, today],
  );

  // Sync selectedId jika filter menyaring keluar kegiatan yang sedang dipilih
  useEffect(() => {
    if (loadingKeg) return;
    if (filteredKegiatanList.length === 0) return;
    if (!filteredKegiatanList.some((k) => k.id === selectedId)) {
      setSelectedId(filteredKegiatanList[0]!.id);
    }
  }, [filteredKegiatanList, selectedId, loadingKeg]);

  // 1. Load daftar kegiatan
  useEffect(() => {
    let cancel = false;
    setLoadingKeg(true);
    apiFetch<unknown>("/api/kegiatan")
      .then((raw) => {
        if (cancel) return;
        const list = unwrapList<KegiatanItem>(raw).data;
        // Urutkan: aktif hari ini -> mendatang terdekat -> terbaru yang sudah lewat
        const sorted = [...list].sort((a, b) => {
          const aEnd = a.tanggalSelesai || a.tanggal;
          const bEnd = b.tanggalSelesai || b.tanggal;
          const aToday = a.tanggal <= today && aEnd >= today ? 0 : a.tanggal > today ? 1 : 2;
          const bToday = b.tanggal <= today && bEnd >= today ? 0 : b.tanggal > today ? 1 : 2;
          if (aToday !== bToday) return aToday - bToday;
          if (aToday === 1) return a.tanggal.localeCompare(b.tanggal);
          return b.tanggal.localeCompare(a.tanggal);
        });
        setKegiatanList(sorted);
        setSelectedId((prev) => {
          if (initialKegiatanId && sorted.some((k) => k.id === initialKegiatanId)) return initialKegiatanId;
          if (prev && sorted.some((k) => k.id === prev)) return prev;
          return sorted[0]?.id || "";
        });
      })
      .catch(() => {
        if (!cancel) setKegiatanList([]);
      })
      .finally(() => {
        if (!cancel) setLoadingKeg(false);
      });
    return () => {
      cancel = true;
    };
  }, [initialKegiatanId, today]);

  // Sync jika initialKegiatanId berubah dari luar
  useEffect(() => {
    if (initialKegiatanId) setSelectedId(initialKegiatanId);
  }, [initialKegiatanId]);

  // 2. Load absensi & peserta wajib untuk kegiatan terpilih
  const refreshAttendance = useCallback(async (kegId: string) => {
    if (!kegId) {
      setRows([]);
      setPesertaData(null);
      return;
    }
    setLoadingData(true);
    try {
      const [absRes, pesRes] = await Promise.all([
        apiFetch<unknown>(`/api/absensi?kegiatanId=${encodeURIComponent(kegId)}`).catch(() => []),
        apiFetch<PesertaResponse>(`/api/kegiatan/${encodeURIComponent(kegId)}/peserta`).catch(() => null),
      ]);
      setRows(Array.isArray(absRes) ? (absRes as AbsensiRow[]) : []);
      setPesertaData(pesRes && Array.isArray(pesRes.peserta) ? pesRes : null);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    setLastFeedback(null);
    setRecentScans([]);
    setManualToast(null);
    void refreshAttendance(selectedId);
  }, [selectedId, refreshAttendance]);

  // 3. Stop scanner helper
  const stopScanner = useCallback(async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (s) {
      try {
        await s.stop();
        s.clear();
      } catch {
        // abaikan
      }
    }
    try {
      const videos = document.querySelectorAll<HTMLVideoElement>("#admin-qr-reader video");
      videos.forEach((v) => {
        const stream = v.srcObject as MediaStream | null;
        stream?.getTracks().forEach((t) => t.stop());
        v.srcObject = null;
      });
    } catch {
      // abaikan
    }
    setScanning(false);
  }, []);

  // Matikan kamera saat pindah tab atau keluar halaman
  useEffect(() => {
    if (tab !== "scan" && scanning) {
      void stopScanner();
    }
  }, [tab, scanning, stopScanner]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) void stopScanner();
    };
    const onLeave = () => void stopScanner();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
      void stopScanner();
    };
  }, [stopScanner]);

  // 4. Submit hasil scan QR muda mudi (atau input kode manual)
  const submitScannedCode = useCallback(
    async (rawCode: string, fromCamera: boolean) => {
      const code = rawCode.trim();
      const kegId = selectedIdRef.current;
      if (!code || !kegId) return;

      if (fromCamera) {
        const now = Date.now();
        const prev = cooldownMapRef.current.get(code) ?? 0;
        if (now - prev < 2600 || busyCodeRef.current) return;
        cooldownMapRef.current.set(code, now);
      }

      busyCodeRef.current = true;
      if (!fromCamera) setSubmittingCode(true);
      const timeLabel = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });

      try {
        const res = await apiFetch<{
          success?: boolean;
          id: string;
          generusId: string;
          generusNama: string;
          generusNomorUnik?: string | null;
          kelompokNama?: string | null;
          desaNama?: string | null;
          keterangan: "hadir" | "izin" | "alpha";
        }>("/api/absensi", {
          method: "POST",
          body: JSON.stringify({
            kegiatanId: kegId,
            generusId: code,
            keterangan: scanStatusRef.current,
          }),
        });

        playBeep("success", mutedRef.current);
        const lokasiTxt = res.kelompokNama || res.desaNama || "";
        const fb: ScanFeedback = {
          type: "success",
          title: `${res.generusNama} — ${res.keterangan.toUpperCase()}`,
          detail: [res.generusNomorUnik, lokasiTxt].filter(Boolean).join(" · ") || "Absensi tercatat",
          time: timeLabel,
        };
        setLastFeedback(fb);
        setRecentScans((prev) => [fb, ...prev].slice(0, 15));
        if (!fromCamera) setManualCode("");
        void refreshAttendance(kegId);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Gagal mencatat absensi";
        const isDuplicate = msg.toLowerCase().includes("sudah tercatat") || msg.toLowerCase().includes("sudah diabsen");
        playBeep(isDuplicate ? "duplicate" : "error", mutedRef.current);
        const fb: ScanFeedback = {
          type: isDuplicate ? "duplicate" : "error",
          title: isDuplicate ? "Sudah Tercatat" : "Gagal Scan",
          detail: msg,
          time: timeLabel,
        };
        setLastFeedback(fb);
        setRecentScans((prev) => [fb, ...prev].slice(0, 15));
      } finally {
        busyCodeRef.current = false;
        if (!fromCamera) setSubmittingCode(false);
      }
    },
    [refreshAttendance]
  );

  const startScanner = async () => {
    if (!selectedId) {
      setCameraErr("Pilih kegiatan terlebih dahulu sebelum membuka kamera.");
      return;
    }
    if (scannerRef.current) return;
    setCameraErr(null);
    try {
      const s = new Html5Qrcode("admin-qr-reader", { verbose: false });
      scannerRef.current = s;
      await s.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (decodedText) => {
          void submitScannedCode(decodedText, true);
        },
        () => {}
      );
      setScanning(true);
    } catch {
      scannerRef.current = null;
      setScanning(false);
      setCameraErr("Gagal membuka kamera belakang. Pastikan izin kamera diberikan dan tidak dipakai aplikasi lain.");
    }
  };

  // 5. Debounced search anggota untuk absensi manual
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancel = false;
    setSearching(true);
    const t = setTimeout(() => {
      apiFetch<SearchMember[]>(`/api/absensi/search?q=${encodeURIComponent(q)}`)
        .then((res) => {
          if (!cancel) setSearchResults(Array.isArray(res) ? res : []);
        })
        .catch(() => {
          if (!cancel) setSearchResults([]);
        })
        .finally(() => {
          if (!cancel) setSearching(false);
        });
    }, 260);
    return () => {
      cancel = true;
      clearTimeout(t);
    };
  }, [searchQuery]);

  // 6. Catat / ubah status absensi manual
  const recordManual = async (
    generusId: string,
    nama: string,
    keterangan: "hadir" | "izin" | "alpha",
    catatan?: string
  ) => {
    if (!selectedId) return;
    setBusyGenerusId(generusId);
    setManualToast(null);
    try {
      const res = await apiFetch<{ updated?: boolean; generusNama?: string }>("/api/absensi", {
        method: "POST",
        body: JSON.stringify({
          kegiatanId: selectedId,
          generusId,
          keterangan,
          catatan: catatan?.trim() || undefined,
          allowUpdate: true,
        }),
      });
      setManualToast({
        ok: true,
        text: `${res.generusNama || nama} ${res.updated ? "diperbarui menjadi" : "dicatat"} ${keterangan.toUpperCase()}.`,
      });
      await refreshAttendance(selectedId);
    } catch (err: unknown) {
      setManualToast({
        ok: false,
        text: err instanceof Error ? err.message : "Gagal menyimpan absensi manual.",
      });
    } finally {
      setBusyGenerusId(null);
    }
  };

  // 7. Hapus catatan absensi
  const deleteAbsensi = async (absensiId: string, nama: string) => {
    setDeletingId(absensiId);
    try {
      await apiFetch(`/api/absensi?id=${encodeURIComponent(absensiId)}`, { method: "DELETE" });
      setManualToast({ ok: true, text: `Catatan absensi ${nama} dihapus.` });
      await refreshAttendance(selectedId);
    } catch (err: unknown) {
      setManualToast({
        ok: false,
        text: err instanceof Error ? err.message : "Gagal menghapus catatan absensi.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const selectedKegiatan = useMemo(
    () => kegiatanList.find((k) => k.id === selectedId) ?? null,
    [kegiatanList, selectedId]
  );

  const absensiByGenerus = useMemo(() => {
    const map = new Map<string, AbsensiRow>();
    for (const r of rows) map.set(r.generusId, r);
    return map;
  }, [rows]);

  const counts = useMemo(() => {
    let hadir = 0;
    let izin = 0;
    let alpha = 0;
    for (const r of rows) {
      if (r.keterangan === "hadir") hadir++;
      else if (r.keterangan === "izin") izin++;
      else if (r.keterangan === "alpha") alpha++;
    }
    return { hadir, izin, alpha, total: rows.length };
  }, [rows]);

  const filteredPeserta = useMemo(() => {
    if (!pesertaData) return [];
    const q = pesertaQuery.trim().toLowerCase();
    return pesertaData.peserta.filter((p) => {
      if (pesertaFilter !== "semua" && p.status !== pesertaFilter) return false;
      if (q) {
        const hay = `${p.nama} ${p.kelompokNama || ""} ${p.desaNama || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pesertaData, pesertaFilter, pesertaQuery]);

  const filteredRekap = useMemo(() => {
    const q = rekapQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (rekapFilter !== "semua" && r.keterangan !== rekapFilter) return false;
      if (q) {
        const hay = `${r.generusNama} ${r.generusNomorUnik || ""} ${r.kelompokNama || ""} ${r.desaNama || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, rekapFilter, rekapQuery]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PageHeader
        title="Absensi Kegiatan"
        sub="Scan QR Kartu Anggota Muda Mudi secara langsung atau catat kehadiran secara manual."
        action={
          selectedId ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void refreshAttendance(selectedId)}
              disabled={loadingData}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <RefreshCw size={14} className={loadingData ? "animate-spin" : ""} /> Muat Ulang
            </button>
          ) : null
        }
      />

      {/* Card Pilih Kegiatan */}
      <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <label htmlFor="absensi-kegiatan-select" style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>
              Pilih Kegiatan ({filteredKegiatanList.length}/{kegiatanList.length})
            </label>
            {!loadingKeg && kegiatanList.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["semua", `Semua (${kegCounts.semua})`],
                    ["hari_ini", `Hari Ini (${kegCounts.hariIni})`],
                    ["mendatang", `Mendatang (${kegCounts.mendatang})`],
                    ["selesai", `Selesai (${kegCounts.selesai})`],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip ${kegTimeFilter === key ? "active" : ""}`}
                    onClick={() => setKegTimeFilter(key)}
                    style={{ fontSize: 12, padding: "5px 10px" }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!loadingKeg && kegiatanList.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <div className="search" style={{ flex: "1 1 220px", padding: "8px 12px" }}>
                <Search size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
                <input
                  type="text"
                  value={kegQuery}
                  onChange={(e) => setKegQuery(e.target.value)}
                  placeholder="Cari nama kegiatan, tanggal, atau lokasi…"
                  aria-label="Cari kegiatan"
                  style={{ width: "100%", border: "none", background: "transparent", outline: "none", fontSize: 13 }}
                />
              </div>
              {kegDesaOptions.length > 2 && (
                <Select
                  value={kegDesaFilter}
                  onChange={setKegDesaFilter}
                  options={kegDesaOptions}
                  ariaLabel="Filter desa kegiatan"
                  searchable={kegDesaOptions.length >= 6}
                  searchPlaceholder="Cari desa…"
                  className="min-w-[160px]"
                />
              )}
              {(kegTimeFilter !== "semua" || kegDesaFilter !== "semua" || kegQuery.trim() !== "") && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setKegTimeFilter("semua");
                    setKegDesaFilter("semua");
                    setKegQuery("");
                  }}
                >
                  Reset Filter
                </button>
              )}
            </div>
          )}

          {loadingKeg ? (
            <div className="muted" style={{ fontSize: 13 }}>Memuat daftar kegiatan…</div>
          ) : kegiatanList.length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>Belum ada kegiatan yang tersedia.</div>
          ) : filteredKegiatanList.length === 0 ? (
            <div className="muted" style={{ fontSize: 13 }}>
              Tidak ada kegiatan yang cocok dengan filter saat ini.
            </div>
          ) : (
            <Select
              id="absensi-kegiatan-select"
              value={selectedId}
              onChange={setSelectedId}
              options={kegiatanSelectOptions}
              ariaLabel="Pilih Kegiatan"
              searchable
              searchPlaceholder="Cari kegiatan, tanggal, lokasi…"
              emptyText="Kegiatan tidak ditemukan"
            />
          )}
        </div>

        {selectedKegiatan && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "var(--muted)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <CalendarDays size={13} /> {selectedKegiatan.tanggal}
                {selectedKegiatan.tanggalSelesai && selectedKegiatan.tanggalSelesai !== selectedKegiatan.tanggal
                  ? ` s.d. ${selectedKegiatan.tanggalSelesai}`
                  : ""}
              </span>
              {(selectedKegiatan.jamMulai || selectedKegiatan.jam) && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Clock size={13} /> {selectedKegiatan.jamMulai || selectedKegiatan.jam}
                  {selectedKegiatan.jamSelesai ? ` – ${selectedKegiatan.jamSelesai}` : ""}
                </span>
              )}
              {selectedKegiatan.lokasi && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <MapPin size={13} /> {selectedKegiatan.lokasi}
                </span>
              )}
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <span className="pill pill-emerald">Hadir: {counts.hadir}</span>
              <span className="pill pill-amber">Izin: {counts.izin}</span>
              <span className="pill pill-slate">Alpha: {counts.alpha}</span>
              {pesertaData && pesertaData.total > 0 && (
                <span className="pill pill-slate">Belum: {pesertaData.belum}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mode Tabs */}
      {selectedKegiatan && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`chip ${tab === "scan" ? "active" : ""}`}
              onClick={() => setTab("scan")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontWeight: 700 }}
            >
              <QrCode size={15} /> Scan QR Muda Mudi
            </button>
            <button
              type="button"
              className={`chip ${tab === "manual" ? "active" : ""}`}
              onClick={() => setTab("manual")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontWeight: 700 }}
            >
              <UserPlus size={15} /> Absensi Manual
            </button>
            <button
              type="button"
              className={`chip ${tab === "rekap" ? "active" : ""}`}
              onClick={() => setTab("rekap")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", fontWeight: 700 }}
            >
              <ClipboardList size={15} /> Rekap Tercatat ({counts.total})
            </button>
          </div>

          {/* ═══════════════ TAB 1: SCAN QR MUDA MUDI ═══════════════ */}
          {tab === "scan" && (
            <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" }}>
              {/* Kamera Scanner Card */}
              <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>Scanner QR Kartu Anggota</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Arahkan kamera ke QR di Kartu Anggota Digital muda mudi.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setMuted((m) => !m)}
                    title={muted ? "Aktifkan suara beep" : "Bisukan suara beep"}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    {muted ? "Senyap" : "Suara"}
                  </button>
                </div>

                {/* Status scan (default Hadir) */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>Catat sebagai:</span>
                  <button
                    type="button"
                    className={`chip ${scanStatus === "hadir" ? "active" : ""}`}
                    onClick={() => setScanStatus("hadir")}
                  >
                    Hadir
                  </button>
                  <button
                    type="button"
                    className={`chip ${scanStatus === "izin" ? "active" : ""}`}
                    onClick={() => setScanStatus("izin")}
                  >
                    Izin
                  </button>
                </div>

                {/* Viewport Kamera */}
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    minHeight: 260,
                    borderRadius: 14,
                    overflow: "hidden",
                    background: "#0f172a",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <div id="admin-qr-reader" style={{ width: "100%" }} />
                  {!scanning && (
                    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: 20, textAlign: "center", color: "#cbd5e1" }}>
                      <Camera size={34} />
                      <div style={{ fontSize: 13, fontWeight: 600 }}>Kamera belum aktif</div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void startScanner()}
                        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                      >
                        <Camera size={15} /> Mulai Scan QR
                      </button>
                    </div>
                  )}
                </div>

                {scanning && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void stopScanner()}
                    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, color: "#dc2626" }}
                  >
                    <CameraOff size={15} /> Hentikan Kamera
                  </button>
                )}

                {cameraErr && (
                  <div style={{ fontSize: 12, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "8px 10px" }}>
                    {cameraErr}
                  </div>
                )}

                {/* Input Nomor Unik Fallback */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (manualCode.trim()) void submitScannedCode(manualCode, false);
                  }}
                  style={{ display: "flex", gap: 8, paddingTop: 6, borderTop: "1px dashed var(--line, #e2e8f0)" }}
                >
                  <div style={{ position: "relative", flex: 1 }}>
                    <Keyboard size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="Atau ketik Nomor Unik anggota…"
                      style={{
                        width: "100%",
                        padding: "8px 10px 8px 32px",
                        borderRadius: 10,
                        border: "1px solid var(--line, #cbd5e1)",
                        fontSize: 13,
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={submittingCode || !manualCode.trim()}
                  >
                    {submittingCode ? <Loader2 size={14} className="animate-spin" /> : "Catat"}
                  </button>
                </form>
              </div>

              {/* Feedback & Riwayat Scan Sesi Ini */}
              <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>Status Scan</div>

                {lastFeedback ? (
                  <div
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      background:
                        lastFeedback.type === "success"
                          ? "#ecfdf5"
                          : lastFeedback.type === "duplicate"
                            ? "#fffbeb"
                            : "#fef2f2",
                      border: `1px solid ${
                        lastFeedback.type === "success"
                          ? "#a7f3d0"
                          : lastFeedback.type === "duplicate"
                            ? "#fde68a"
                            : "#fecaca"
                      }`,
                      color:
                        lastFeedback.type === "success"
                          ? "#065f46"
                          : lastFeedback.type === "duplicate"
                            ? "#92400e"
                            : "#991b1b",
                    }}
                  >
                    {lastFeedback.type === "success" ? (
                      <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : lastFeedback.type === "duplicate" ? (
                      <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <XCircle size={20} style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{lastFeedback.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2 }}>{lastFeedback.detail}</div>
                      <div style={{ fontSize: 11, opacity: 0.75, marginTop: 4 }}>Pukul {lastFeedback.time}</div>
                    </div>
                  </div>
                ) : (
                  <div className="lp-empty-card" style={{ padding: 20 }}>
                    Belum ada scan di sesi ini. Mulai kamera lalu arahkan ke QR Kartu Anggota.
                  </div>
                )}

                {recentScans.length > 0 && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>
                      Riwayat Scan Sesi Ini ({recentScans.length})
                    </div>
                    <div style={{ display: "grid", gap: 6, maxHeight: 280, overflowY: "auto" }}>
                      {recentScans.map((item, idx) => (
                        <div
                          key={`${item.time}-${idx}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "8px 10px",
                            borderRadius: 10,
                            background: "var(--surface-sunken, #f8fafc)",
                            border: "1px solid var(--line, #e2e8f0)",
                            fontSize: 12,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, color: "var(--ink)" }}>{item.title}</div>
                            <div className="muted" style={{ fontSize: 11 }}>{item.detail}</div>
                          </div>
                          <span className="muted" style={{ fontSize: 11, whiteSpace: "nowrap" }}>{item.time}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════ TAB 2: ABSENSI MANUAL ═══════════════ */}
          {tab === "manual" && (
            <div style={{ display: "grid", gap: 14 }}>
              {manualToast && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: 600,
                    background: manualToast.ok ? "#ecfdf5" : "#fef2f2",
                    border: `1px solid ${manualToast.ok ? "#a7f3d0" : "#fecaca"}`,
                    color: manualToast.ok ? "#065f46" : "#991b1b",
                  }}
                >
                  {manualToast.text}
                </div>
              )}

              {/* Cari & Tambah Anggota Manual */}
              <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>Cari &amp; Catat Anggota Manual</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Ketik nama atau nomor unik anggota untuk mencatat Hadir, Izin, atau Alpha secara langsung.
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                  <div style={{ position: "relative" }}>
                    <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama atau nomor unik (min. 2 huruf)…"
                      style={{
                        width: "100%",
                        padding: "9px 10px 9px 32px",
                        borderRadius: 10,
                        border: "1px solid var(--line, #cbd5e1)",
                        fontSize: 13,
                      }}
                    />
                  </div>
                  <input
                    type="text"
                    value={manualCatatan}
                    onChange={(e) => setManualCatatan(e.target.value)}
                    placeholder="Catatan opsional (mis. Izin sakit / kerja)…"
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--line, #cbd5e1)",
                      fontSize: 13,
                    }}
                  />
                </div>

                {searching && <div className="muted" style={{ fontSize: 12 }}>Mencari anggota…</div>}
                {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <div className="muted" style={{ fontSize: 12 }}>Tidak ada anggota yang cocok dengan &ldquo;{searchQuery.trim()}&rdquo;.</div>
                )}
                {searchResults.length > 0 && (
                  <div style={{ display: "grid", gap: 8 }}>
                    {searchResults.map((m) => {
                      const existing = absensiByGenerus.get(m.id);
                      const isBusy = busyGenerusId === m.id;
                      return (
                        <div
                          key={m.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            flexWrap: "wrap",
                            padding: "10px 12px",
                            borderRadius: 12,
                            background: "var(--surface-sunken, #f8fafc)",
                            border: "1px solid var(--line, #e2e8f0)",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>{m.nama}</span>
                              {existing && (
                                <span
                                  className={`pill ${existing.keterangan === "hadir" ? "pill-emerald" : existing.keterangan === "izin" ? "pill-amber" : "pill-slate"}`}
                                  style={{ fontSize: 10, padding: "2px 8px" }}
                                >
                                  {existing.keterangan}
                                </span>
                              )}
                            </div>
                            <div className="muted" style={{ fontSize: 11.5 }}>
                              {[m.nomorUnik, m.kelompokNama, m.desaNama].filter(Boolean).join(" · ") || "—"}
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className={`btn btn-sm ${existing?.keterangan === "hadir" ? "btn-primary" : "btn-ghost"}`}
                              disabled={isBusy}
                              onClick={() => void recordManual(m.id, m.nama, "hadir", manualCatatan)}
                              style={{ fontSize: 12, padding: "5px 10px" }}
                            >
                              Hadir
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${existing?.keterangan === "izin" ? "btn-primary" : "btn-ghost"}`}
                              disabled={isBusy}
                              onClick={() => void recordManual(m.id, m.nama, "izin", manualCatatan)}
                              style={{ fontSize: 12, padding: "5px 10px" }}
                            >
                              Izin
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${existing?.keterangan === "alpha" ? "btn-primary" : "btn-ghost"}`}
                              disabled={isBusy}
                              onClick={() => void recordManual(m.id, m.nama, "alpha", manualCatatan)}
                              style={{ fontSize: 12, padding: "5px 10px" }}
                            >
                              Alpha
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Daftar Peserta Wajib (Quick Roll Call 1-Tap) */}
              {pesertaData && pesertaData.total > 0 && (
                <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 15 }}>
                        Daftar Peserta Wajib ({pesertaData.total})
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Klik status di setiap baris untuk absen cepat satu sentuhan.
                      </div>
                    </div>
                    <div style={{ position: "relative", minWidth: 210 }}>
                      <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                      <input
                        type="text"
                        value={pesertaQuery}
                        onChange={(e) => setPesertaQuery(e.target.value)}
                        placeholder="Filter nama / kelompok…"
                        style={{
                          width: "100%",
                          padding: "7px 10px 7px 30px",
                          borderRadius: 10,
                          border: "1px solid var(--line, #cbd5e1)",
                          fontSize: 12.5,
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(
                      [
                        ["semua", `Semua (${pesertaData.total})`],
                        ["belum", `Belum (${pesertaData.belum})`],
                        ["hadir", `Hadir (${pesertaData.hadir})`],
                        ["izin", `Izin (${pesertaData.izin})`],
                        ["alpha", `Alpha (${pesertaData.alpha})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`chip ${pesertaFilter === key ? "active" : ""}`}
                        onClick={() => setPesertaFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filteredPeserta.length === 0 ? (
                    <div className="lp-empty-card">Tidak ada peserta pada filter ini.</div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table className="admin-table" style={{ fontSize: 13 }}>
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Nama</th>
                            <th>Kelompok</th>
                            <th>Status</th>
                            <th style={{ textAlign: "right" }}>Aksi Cepat</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPeserta.map((p, idx) => {
                            const existing = absensiByGenerus.get(p.id);
                            const isBusy = busyGenerusId === p.id;
                            return (
                              <tr key={p.id}>
                                <td>{idx + 1}</td>
                                <td><strong>{p.nama}</strong></td>
                                <td>{p.kelompokNama ?? p.desaNama ?? "—"}</td>
                                <td>
                                  <span
                                    className={`pill ${
                                      p.status === "hadir"
                                        ? "pill-emerald"
                                        : p.status === "izin"
                                          ? "pill-amber"
                                          : "pill-slate"
                                    }`}
                                    style={{ fontSize: 10, padding: "2px 8px" }}
                                  >
                                    {p.status}
                                  </span>
                                </td>
                                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                  <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                                    <button
                                      type="button"
                                      className={`btn btn-sm ${p.status === "hadir" ? "btn-primary" : "btn-ghost"}`}
                                      disabled={isBusy}
                                      onClick={() => void recordManual(p.id, p.nama, "hadir")}
                                      style={{ fontSize: 11, padding: "4px 8px" }}
                                    >
                                      Hadir
                                    </button>
                                    <button
                                      type="button"
                                      className={`btn btn-sm ${p.status === "izin" ? "btn-primary" : "btn-ghost"}`}
                                      disabled={isBusy}
                                      onClick={() => void recordManual(p.id, p.nama, "izin", manualCatatan)}
                                      style={{ fontSize: 11, padding: "4px 8px" }}
                                    >
                                      Izin
                                    </button>
                                    <button
                                      type="button"
                                      className={`btn btn-sm ${p.status === "alpha" ? "btn-primary" : "btn-ghost"}`}
                                      disabled={isBusy}
                                      onClick={() => void recordManual(p.id, p.nama, "alpha")}
                                      style={{ fontSize: 11, padding: "4px 8px" }}
                                    >
                                      Alpha
                                    </button>
                                    {existing && (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        disabled={deletingId === existing.id}
                                        onClick={() => void deleteAbsensi(existing.id, p.nama)}
                                        title="Hapus catatan absensi"
                                        style={{ color: "#dc2626", padding: "4px 6px" }}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════ TAB 3: REKAP TERCATAT ═══════════════ */}
          {tab === "rekap" && (
            <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      ["semua", `Semua (${counts.total})`],
                      ["hadir", `Hadir (${counts.hadir})`],
                      ["izin", `Izin (${counts.izin})`],
                      ["alpha", `Alpha (${counts.alpha})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`chip ${rekapFilter === key ? "active" : ""}`}
                      onClick={() => setRekapFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div style={{ position: "relative", minWidth: 210 }}>
                  <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                  <input
                    type="text"
                    value={rekapQuery}
                    onChange={(e) => setRekapQuery(e.target.value)}
                    placeholder="Cari nama / nomor unik…"
                    style={{
                      width: "100%",
                      padding: "7px 10px 7px 30px",
                      borderRadius: 10,
                      border: "1px solid var(--line, #cbd5e1)",
                      fontSize: 12.5,
                    }}
                  />
                </div>
              </div>

              {loadingData ? (
                <div className="lp-empty-card">Memuat data absensi…</div>
              ) : filteredRekap.length === 0 ? (
                <div className="lp-empty-card">Belum ada catatan absensi untuk filter ini.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="admin-table" style={{ fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Nama</th>
                        <th>Kelompok</th>
                        <th>Keterangan</th>
                        <th>Waktu</th>
                        <th style={{ textAlign: "right" }}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRekap.map((r, i) => (
                        <tr key={r.id}>
                          <td>{i + 1}</td>
                          <td>
                            <strong>{r.generusNama}</strong>
                            {r.generusNomorUnik ? (
                              <span className="muted" style={{ fontSize: 11 }}> · {r.generusNomorUnik}</span>
                            ) : null}
                          </td>
                          <td>{r.kelompokNama ?? r.desaNama ?? "—"}</td>
                          <td>
                            <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                              <span
                                className={`pill ${
                                  r.keterangan === "hadir"
                                    ? "pill-emerald"
                                    : r.keterangan === "izin"
                                      ? "pill-amber"
                                      : "pill-slate"
                                }`}
                                style={{ fontSize: 10, padding: "2px 8px" }}
                              >
                                {r.keterangan}
                              </span>
                              {r.catatan && <span className="muted" style={{ fontSize: 11, maxWidth: 220 }}>{r.catatan}</span>}
                              {r.buktiFoto && (
                                <a
                                  href={r.buktiFoto.startsWith("http") || r.buktiFoto.startsWith("/") ? r.buktiFoto : `/api/images/${r.buktiFoto}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ fontSize: 11, fontWeight: 700, color: "var(--primary)", textDecoration: "underline" }}
                                >
                                  Lihat Bukti Izin
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="muted" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                            {r.timestamp
                              ? new Date(r.timestamp).toLocaleString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hourCycle: "h23",
                                })
                              : "—"}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={deletingId === r.id}
                              onClick={() => void deleteAbsensi(r.id, r.generusNama)}
                              title="Hapus catatan absensi"
                              style={{ color: "#dc2626", padding: "4px 6px" }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
