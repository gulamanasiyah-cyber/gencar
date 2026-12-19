import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crop,
  Download,
  Eye,
  Flag,
  Loader2,
  Play,
  RefreshCw,
  ScanFace,
  Search,
  Square,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  auditExistingPhotoUrl,
  extractSingleFace,
  formatMB,
  getFaceModelLoadState,
  loadFaceApi,
  subscribeFaceModelProgress,
  type FaceModelLoadState,
} from "../../lib/faceApi";
import { PhotoCropModal } from "../../components/PhotoCropModal";

type FaceReview = {
  status: "ok" | "needs_reupload";
  mustReupload: boolean;
  reason: string | null;
  reasonCodes: string[];
  wajahJelas: number | null;
  jarakIdeal: number | null;
  pencahayaanTajam: number | null;
  menghadapDepan: number | null;
  bukanLayar: number | null;
  checkedAt: string | null;
  resolvedAt: string | null;
};

type AuditPhotoItem = {
  id: string;
  nama: string;
  nomorUnik: string;
  desaNama: string;
  kelompokNama: string;
  foto: string;
  hasFaceEmbedding: boolean;
  faceEnrolledAt: string | null;
  review: FaceReview | null;
};

type AuditSummary = {
  totalWithPhoto: number;
  hasVector: number;
  missingVector: number;
  needsReupload: number;
};

type FilterKey = "all" | "missing_vector" | "needs_reupload" | "has_vector";

const REASON_CODE_LABELS: Record<string, string> = {
  too_far: "Terlalu Jauh",
  too_dark: "Terlalu Gelap / Blur",
  accessory_or_occluded: "Aksesoris / Tertutup",
  no_face: "Wajah Tidak Terlihat",
  multiple_faces: "Lebih Dari 1 Wajah",
  cropped: "Wajah Terpotong",
  tilted: "Wajah Miring",
  not_real_face: "Bukan Foto Asli",
  aurat_terbuka: "Aurat Terbuka / Tidak Sopan",
  file_missing: "File Rusak / Hilang",
  manual_flag: "Ditandai Admin",
};

export default function AdminFaceAuditPage() {
  const [items, setItems] = useState<AuditPhotoItem[]>([]);
  const [summary, setSummary] = useState<AuditSummary>({
    totalWithPhoto: 0,
    hasVector: 0,
    missingVector: 0,
    needsReupload: 0,
  });
  const [filter, setFilter] = useState<FilterKey>("all");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modelState, setModelState] = useState<FaceModelLoadState>(() => getFaceModelLoadState());
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0, ok: 0, flagged: 0, currentNama: "" });
  const [busyId, setBusyId] = useState<string | null>(null);
  const stopRef = useRef(false);

  // Modal tandai manual wajib upload ulang
  const [flagTarget, setFlagTarget] = useState<AuditPhotoItem | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [flagSaving, setFlagSaving] = useState(false);

  // Modal view foto & bantu crop oleh admin
  const [viewTarget, setViewTarget] = useState<AuditPhotoItem | null>(null);
  const [cropTarget, setCropTarget] = useState<{ item: AuditPhotoItem; file: File } | null>(null);
  const [cropLoading, setCropLoading] = useState(false);
  const [cropStage, setCropStage] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  useEffect(() => {
    return subscribeFaceModelProgress(setModelState);
  }, []);

  // Tutup view modal dengan tombol Escape saat tidak sedang memproses/crop
  useEffect(() => {
    if (!viewTarget || cropTarget || cropLoading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setViewTarget(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewTarget, cropTarget, cropLoading]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("filter", filter);
      if (q.trim()) params.set("q", q.trim());
      const res = await apiFetch<{ summary: AuditSummary; items: AuditPhotoItem[] }>(
        `/api/face-audit/photos?${params.toString()}`
      );
      setSummary(res.summary);
      setItems(res.items || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal memuat data audit foto wajah.");
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchData();
    }, 180);
    return () => clearTimeout(t);
  }, [fetchData]);

  async function processSingleItem(item: AuditPhotoItem): Promise<"ok" | "flagged"> {
    const clientAudit = await auditExistingPhotoUrl(item.foto);
    if (!clientAudit.ok) {
      await apiFetch(`/api/face-audit/process/${item.id}`, {
        method: "POST",
        body: JSON.stringify({
          clientRejected: true,
          reason: clientAudit.reason,
          reasonCodes: clientAudit.reasonCodes,
        }),
      });
      return "flagged";
    }

    const res = await apiFetch<{ ok: boolean; status: string }>(`/api/face-audit/process/${item.id}`, {
      method: "POST",
      body: JSON.stringify({
        faceEmbedding: clientAudit.embedding,
        imageBase64: clientAudit.imageBase64,
      }),
    });
    return res.ok ? "ok" : "flagged";
  }

  async function handleRunSingle(item: AuditPhotoItem) {
    if (batchRunning || busyId) return;
    setBusyId(item.id);
    setError(null);
    try {
      await loadFaceApi(undefined, { bypassFeatureGate: true });
      await processSingleItem(item);
      await fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal memproses foto.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunBatchMissing() {
    if (batchRunning) return;
    setError(null);
    stopRef.current = false;
    setBatchRunning(true);
    try {
      await loadFaceApi(undefined, { bypassFeatureGate: true });
      // Ambil semua yang belum punya vektor & belum ditandai wajib upload ulang
      const fresh = await apiFetch<{ summary: AuditSummary; items: AuditPhotoItem[] }>(
        "/api/face-audit/photos?filter=missing_vector"
      );
      const targets = fresh.items || [];
      if (targets.length === 0) {
        setBatchProgress({ done: 0, total: 0, ok: 0, flagged: 0, currentNama: "" });
        setBatchRunning(false);
        return;
      }

      let done = 0;
      let ok = 0;
      let flagged = 0;
      setBatchProgress({ done: 0, total: targets.length, ok: 0, flagged: 0, currentNama: targets[0].nama });

      for (const item of targets) {
        if (stopRef.current) break;
        setBatchProgress({ done, total: targets.length, ok, flagged, currentNama: item.nama });
        try {
          const outcome = await processSingleItem(item);
          if (outcome === "ok") ok++;
          else flagged++;
        } catch {
          flagged++;
        }
        done++;
        setBatchProgress({ done, total: targets.length, ok, flagged, currentNama: item.nama });
      }
      await fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal menjalankan audit massal.");
    } finally {
      setBatchRunning(false);
    }
  }

  async function handleSaveManualFlag() {
    if (!flagTarget) return;
    setFlagSaving(true);
    try {
      await apiFetch(`/api/face-audit/flag/${flagTarget.id}`, {
        method: "POST",
        body: JSON.stringify({
          mustReupload: true,
          reason: flagReason.trim() || "Foto profil belum memenuhi syarat (terlalu jauh, gelap, atau tertutup aksesoris).",
          reasonCodes: ["manual_flag"],
        }),
      });
      setFlagTarget(null);
      setFlagReason("");
      await fetchData();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan tanda upload ulang.");
    } finally {
      setFlagSaving(false);
    }
  }

  async function handleClearFlag(item: AuditPhotoItem) {
    if (busyId || batchRunning) return;
    setBusyId(item.id);
    try {
      await apiFetch(`/api/face-audit/flag/${item.id}`, {
        method: "POST",
        body: JSON.stringify({ mustReupload: false }),
      });
      await fetchData();
      if (viewTarget?.id === item.id) {
        setViewTarget((prev) =>
          prev
            ? {
                ...prev,
                review: prev.review
                  ? { ...prev.review, status: "ok", mustReupload: false, reason: null, reasonCodes: [] }
                  : null,
              }
            : null
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Gagal menghapus tanda.");
    } finally {
      setBusyId(null);
    }
  }

  function openViewModal(item: AuditPhotoItem) {
    setModalError(null);
    setModalSuccess(null);
    setViewTarget(item);
  }

  async function handleOpenCrop(item: AuditPhotoItem) {
    if (cropLoading || batchRunning) return;
    setModalError(null);
    setModalSuccess(null);
    setCropLoading(true);
    setCropStage("Mengambil foto asli untuk di-crop...");
    try {
      const resp = await fetch(item.foto, { credentials: "include", cache: "no-store" });
      if (!resp.ok) {
        throw new Error(`Foto tidak bisa dimuat (${resp.status}). Mungkin file rusak atau hilang.`);
      }
      const blob = await resp.blob();
      if (!blob.size) {
        throw new Error("File foto kosong atau rusak.");
      }
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const safeName = (item.nama || "profil").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "profil";
      const file = new File([blob], `${safeName}.${ext}`, { type: blob.type || "image/jpeg" });
      setCropTarget({ item, file });
    } catch (e: unknown) {
      setModalError(e instanceof Error ? e.message : "Gagal memuat foto untuk di-crop.");
    } finally {
      setCropLoading(false);
      setCropStage("");
    }
  }

  async function handleConfirmCrop(croppedFile: File) {
    if (!cropTarget) return;
    const targetItem = cropTarget.item;
    setCropTarget(null);
    setCropLoading(true);
    setModalError(null);
    setModalSuccess(null);

    try {
      setCropStage("Mengekstrak vektor wajah 128-d dari hasil crop...");
      const extracted = await extractSingleFace(croppedFile, (st) => setCropStage(st), {
        bypassFeatureGate: true,
      });

      setCropStage("Mengunggah foto hasil crop ke server...");
      const presign = await apiFetch<{ key: string; uploadUrl: string; contentType: string; viewUrl: string }>(
        "/api/upload/presign",
        {
          method: "POST",
          body: JSON.stringify({
            filename: croppedFile.name || "admin-crop.jpg",
            contentType: croppedFile.type || "image/jpeg",
          }),
        }
      );

      const putRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": croppedFile.type || "image/jpeg" },
        body: croppedFile,
      });
      if (!putRes.ok) {
        throw new Error("Gagal mengunggah foto hasil crop ke penyimpanan.");
      }

      setCropStage("Menyimpan foto & vektor wajah ke database...");
      const saved = await apiFetch<{ ok: boolean; foto: string; enrolledAt: string }>(
        `/api/face-audit/replace-photo/${targetItem.id}`,
        {
          method: "POST",
          body: JSON.stringify({
            fotoUrl: presign.viewUrl,
            faceEmbedding: extracted.embedding,
          }),
        }
      );

      setViewTarget((prev) =>
        prev && prev.id === targetItem.id
          ? {
              ...prev,
              foto: saved.foto,
              hasFaceEmbedding: true,
              faceEnrolledAt: saved.enrolledAt,
              review: {
                status: "ok",
                mustReupload: false,
                reason: null,
                reasonCodes: [],
                wajahJelas: null,
                jarakIdeal: null,
                pencahayaanTajam: null,
                menghadapDepan: null,
                bukanLayar: null,
                checkedAt: saved.enrolledAt,
                resolvedAt: saved.enrolledAt,
              },
            }
          : prev
      );
      setModalSuccess("Foto berhasil di-crop, disimpan, dan vektor wajah 128-d aktif.");
      await fetchData();
    } catch (e: unknown) {
      setModalError(
        e instanceof Error
          ? e.message
          : "Gagal memproses hasil crop. Coba zoom lebih dekat ke wajah."
      );
    } finally {
      setCropLoading(false);
      setCropStage("");
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ScanFace size={22} /> Audit Foto &amp; Vektor Wajah
          </h1>
          <p className="page-sub" style={{ marginTop: 4 }}>
            Cek kelayakan foto profil (jarak, pencahayaan, aksesoris pengganggu), buat vektor wajah 128-d otomatis, atau tandai wajib upload ulang beserta alasannya.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void fetchData()}
            disabled={loading || batchRunning}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Muat Ulang
          </button>
          {batchRunning ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                stopRef.current = true;
              }}
              style={{
                background: "#dc2626",
                color: "#fff",
                border: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontWeight: 700,
              }}
            >
              <Square size={13} /> Hentikan Proses
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleRunBatchMissing()}
              disabled={loading || summary.missingVector === 0}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}
            >
              <Play size={14} /> Cek &amp; Buat Vektor ({summary.missingVector})
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>Total Punya Foto</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>{summary.totalWithPhoto}</div>
        </div>
        <div className="card" style={{ padding: 14, borderLeft: "4px solid #16a34a" }}>
          <div className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>Sudah Ada Vektor</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4, color: "#15803d" }}>{summary.hasVector}</div>
        </div>
        <div className="card" style={{ padding: 14, borderLeft: "4px solid #0284c7" }}>
          <div className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>Belum Ada Vektor</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4, color: "#0369a1" }}>{summary.missingVector}</div>
        </div>
        <div className="card" style={{ padding: 14, borderLeft: "4px solid #d97706" }}>
          <div className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>Harus Upload Ulang</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4, color: "#b45309" }}>{summary.needsReupload}</div>
        </div>
      </div>

      {/* Model Download Progress (jika sedang mengunduh) */}
      {modelState.status === "loading" && (
        <div className="card" style={{ padding: 12, display: "grid", gap: 6, background: "#f0fdfa", border: "1px solid #99f6e4" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, color: "#0f766e" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Download size={14} /> {modelState.label}
            </span>
            <span>
              {modelState.percent}% · {formatMB(modelState.loadedBytes)}/{formatMB(modelState.totalBytes)}
            </span>
          </div>
          <div style={{ height: 7, borderRadius: 999, background: "#ccfbf1", overflow: "hidden" }}>
            <div style={{ width: `${Math.max(5, modelState.percent)}%`, height: "100%", background: "#0f766e", transition: "width 0.18s" }} />
          </div>
        </div>
      )}

      {/* Batch Progress */}
      {batchRunning && batchProgress.total > 0 && (
        <div className="card" style={{ padding: 14, display: "grid", gap: 8, background: "#eff6ff", border: "1px solid #bfdbfe" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, fontWeight: 800, color: "#1d4ed8" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Loader2 size={15} className="animate-spin" /> Memeriksa: {batchProgress.currentNama}
            </span>
            <span>
              {batchProgress.done} / {batchProgress.total} (Lolos: {batchProgress.ok} · Upload Ulang: {batchProgress.flagged})
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: "#dbeafe", overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.round((batchProgress.done / Math.max(batchProgress.total, 1)) * 100)}%`,
                height: "100%",
                background: "#2563eb",
                transition: "width 0.2s",
              }}
            />
          </div>
        </div>
      )}

      {error && (
        <div style={{ padding: "10px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12.5, display: "flex", gap: 8, alignItems: "center" }}>
          <AlertTriangle size={15} /> <span>{error}</span>
        </div>
      )}

      {/* Filter Tabs + Search */}
      <div className="card" style={{ padding: 14, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(
              [
                { key: "all", label: `Semua (${summary.totalWithPhoto})` },
                { key: "missing_vector", label: `Belum Dicek / Vektor (${summary.missingVector})` },
                { key: "needs_reupload", label: `Harus Upload Ulang (${summary.needsReupload})` },
                { key: "has_vector", label: `Sudah Ada Vektor (${summary.hasVector})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={filter === tab.key ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                onClick={() => setFilter(tab.key)}
                style={{ fontWeight: 700, fontSize: 12 }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", minWidth: 220 }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input
              type="text"
              className="input"
              placeholder="Cari nama / wilayah / alasan..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ paddingLeft: 32, height: 34, fontSize: 12.5, width: "100%" }}
            />
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: "10px 8px" }}>Foto &amp; Nama</th>
                <th style={{ textAlign: "left", padding: "10px 8px" }}>Wilayah</th>
                <th style={{ textAlign: "left", padding: "10px 8px" }}>Status Vektor</th>
                <th style={{ textAlign: "left", padding: "10px 8px" }}>Status Upload Ulang &amp; Alasan</th>
                <th style={{ textAlign: "right", padding: "10px 8px" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                    <Loader2 size={18} className="animate-spin" style={{ display: "inline", marginRight: 6 }} />
                    Memuat data foto profil...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                    Tidak ada data foto pada filter ini.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isBusy = busyId === item.id;
                  const mustReupload = Boolean(item.review?.mustReupload);
                  return (
                    <tr key={item.id} style={{ borderTop: "1px solid var(--line, #e2e8f0)" }}>
                      <td style={{ padding: "10px 8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <img
                            src={item.foto}
                            alt={item.nama}
                            style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover", border: "1px solid #cbd5e1", flexShrink: 0, background: "#f1f5f9" }}
                          />
                          <div>
                            <div style={{ fontWeight: 800 }}>{item.nama}</div>
                            <div className="muted" style={{ fontSize: 11 }}>{item.nomorUnik || "—"}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "10px 8px", color: "var(--muted)", fontSize: 12 }}>
                        <div>{item.desaNama || "—"}</div>
                        <div style={{ fontSize: 11 }}>{item.kelompokNama || ""}</div>
                      </td>
                      <td style={{ padding: "10px 8px" }}>
                        {item.hasFaceEmbedding ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#15803d", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "3px 8px", borderRadius: 999 }}>
                            <CheckCircle2 size={13} /> Ada Vektor
                          </span>
                        ) : (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#475569", background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "3px 8px", borderRadius: 999 }}>
                            <XCircle size={13} /> Belum Ada
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "10px 8px", maxWidth: 340 }}>
                        {mustReupload ? (
                          <div style={{ display: "grid", gap: 4 }}>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                              <span style={{ fontSize: 11, fontWeight: 800, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", padding: "2px 7px", borderRadius: 999 }}>
                                Wajib Upload Ulang
                              </span>
                              {(item.review?.reasonCodes || []).map((code) => (
                                <span
                                  key={code}
                                  style={{ fontSize: 10.5, fontWeight: 700, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", padding: "2px 6px", borderRadius: 999 }}
                                >
                                  {REASON_CODE_LABELS[code] || code}
                                </span>
                              ))}
                            </div>
                            <div style={{ fontSize: 11.5, color: "#7f1d1d", lineHeight: 1.45 }}>
                              {item.review?.reason || "Foto perlu diunggah ulang."}
                            </div>
                          </div>
                        ) : item.review?.status === "ok" ? (
                          <span style={{ fontSize: 11.5, color: "#15803d", fontWeight: 600 }}>Lolos audit kualitas</span>
                        ) : (
                          <span className="muted" style={{ fontSize: 11.5 }}>Belum diaudit</span>
                        )}
                      </td>
                      <td style={{ padding: "10px 8px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={isBusy || batchRunning}
                            onClick={() => openViewModal(item)}
                            title="Lihat foto besar & bantu crop"
                            style={{ fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            <Eye size={12} /> Lihat / Crop
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isBusy || batchRunning}
                            onClick={() => void handleRunSingle(item)}
                            style={{ fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            {isBusy ? <Loader2 size={12} className="animate-spin" /> : <ScanFace size={12} />}
                            {item.hasFaceEmbedding ? "Cek Ulang" : "Cek & Buat Vektor"}
                          </button>
                          {mustReupload ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={isBusy || batchRunning}
                              onClick={() => void handleClearFlag(item)}
                              style={{ fontSize: 11.5 }}
                            >
                              Hapus Tanda
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={isBusy || batchRunning}
                              onClick={() => {
                                setFlagTarget(item);
                                setFlagReason("");
                              }}
                              style={{ fontSize: 11.5, color: "#b45309", display: "inline-flex", alignItems: "center", gap: 4 }}
                            >
                              <Flag size={12} /> Tandai
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tandai Wajib Upload Ulang Manual */}
      {flagTarget && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1800, display: "grid", placeItems: "center", padding: 16, background: "rgba(15, 23, 42, 0.6)" }}
          onClick={() => !flagSaving && setFlagTarget(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420, width: "100%", padding: 20, borderRadius: 16, display: "grid", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Tandai Wajib Upload Ulang</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <img src={flagTarget.foto} alt={flagTarget.nama} style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} />
              <div>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>{flagTarget.nama}</div>
                <div className="muted" style={{ fontSize: 11.5 }}>{flagTarget.desaNama} {flagTarget.kelompokNama ? `· ${flagTarget.kelompokNama}` : ""}</div>
              </div>
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Alasan Upload Ulang</label>
              <textarea
                className="input"
                rows={3}
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="Contoh: Wajah terlalu jauh / terlalu gelap / memakai kacamata hitam atau masker"
                style={{ width: "100%", fontSize: 12.5, padding: 10 }}
              />
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFlagTarget(null)} disabled={flagSaving}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleSaveManualFlag()}
                disabled={flagSaving}
                style={{ background: "#b45309", borderColor: "#b45309", fontWeight: 700 }}
              >
                {flagSaving ? "Menyimpan..." : "Simpan Tanda"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal View Foto Besar + Bantu Crop */}
      {viewTarget && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1750, display: "grid", placeItems: "center", padding: 16, background: "rgba(15, 23, 42, 0.7)" }}
          onClick={() => !cropLoading && setViewTarget(null)}
        >
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 460,
              width: "100%",
              padding: 0,
              borderRadius: 18,
              overflow: "hidden",
              display: "grid",
              maxHeight: "92vh",
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 10,
                padding: "14px 16px 12px",
                borderBottom: "1px solid var(--line, #e2e8f0)",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15.5, fontWeight: 800, lineHeight: 1.25 }}>{viewTarget.nama}</div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                  {[viewTarget.nomorUnik, viewTarget.desaNama, viewTarget.kelompokNama].filter(Boolean).join(" · ") || "—"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewTarget(null)}
                disabled={cropLoading}
                aria-label="Tutup"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: "50%",
                  border: "none",
                  background: "#f1f5f9",
                  color: "#475569",
                  display: "grid",
                  placeItems: "center",
                  cursor: cropLoading ? "not-allowed" : "pointer",
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: 16, display: "grid", gap: 12, overflowY: "auto" }}>
              {/* Preview Foto Besar */}
              <div
                style={{
                  width: "100%",
                  aspectRatio: "1 / 1",
                  maxHeight: 340,
                  borderRadius: 14,
                  overflow: "hidden",
                  background: "#0f172a",
                  border: "1px solid #cbd5e1",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <img
                  src={viewTarget.foto}
                  alt={viewTarget.nama}
                  style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                />
              </div>

              {/* Status Vektor & Audit */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                {viewTarget.hasFaceEmbedding ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#15803d", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "3px 9px", borderRadius: 999 }}>
                    <CheckCircle2 size={13} /> Ada Vektor 128-d
                  </span>
                ) : (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, color: "#475569", background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "3px 9px", borderRadius: 999 }}>
                    <XCircle size={13} /> Belum Ada Vektor
                  </span>
                )}

                {viewTarget.review?.mustReupload ? (
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", padding: "3px 9px", borderRadius: 999 }}>
                    Wajib Upload Ulang
                  </span>
                ) : viewTarget.review?.status === "ok" ? (
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "#15803d", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "3px 9px", borderRadius: 999 }}>
                    Lolos Audit
                  </span>
                ) : null}

                {(viewTarget.review?.reasonCodes || []).map((code) => (
                  <span
                    key={code}
                    style={{ fontSize: 10.5, fontWeight: 700, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", padding: "2px 7px", borderRadius: 999 }}
                  >
                    {REASON_CODE_LABELS[code] || code}
                  </span>
                ))}
              </div>

              {viewTarget.review?.mustReupload && viewTarget.review.reason && (
                <div style={{ padding: "8px 10px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#7f1d1d", fontSize: 12, lineHeight: 1.45 }}>
                  {viewTarget.review.reason}
                </div>
              )}

              {/* Skor Kenari (jika ada) */}
              {viewTarget.review &&
                (viewTarget.review.wajahJelas !== null ||
                  viewTarget.review.jarakIdeal !== null ||
                  viewTarget.review.pencahayaanTajam !== null) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 11, color: "#475569" }}>
                    {viewTarget.review.wajahJelas !== null && (
                      <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "3px 8px" }}>
                        Wajah Jelas: <b>{viewTarget.review.wajahJelas}</b>
                      </span>
                    )}
                    {viewTarget.review.jarakIdeal !== null && (
                      <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "3px 8px" }}>
                        Jarak: <b>{viewTarget.review.jarakIdeal}</b>
                      </span>
                    )}
                    {viewTarget.review.pencahayaanTajam !== null && (
                      <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "3px 8px" }}>
                        Cahaya: <b>{viewTarget.review.pencahayaanTajam}</b>
                      </span>
                    )}
                    {viewTarget.review.menghadapDepan !== null && (
                      <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "3px 8px" }}>
                        Depan: <b>{viewTarget.review.menghadapDepan}</b>
                      </span>
                    )}
                  </div>
                )}

              {/* Status Proses Crop */}
              {cropLoading && (
                <div style={{ padding: "10px 12px", borderRadius: 10, background: "#f0fdfa", border: "1px solid #99f6e4", color: "#0f766e", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
                  <Loader2 size={15} className="animate-spin" style={{ flexShrink: 0 }} />
                  <span>{cropStage || "Memproses foto..."}</span>
                </div>
              )}

              {modalError && (
                <div style={{ padding: "10px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12, display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{modalError}</span>
                </div>
              )}

              {modalSuccess && (
                <div style={{ padding: "10px 12px", borderRadius: 10, background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#15803d", fontSize: 12, fontWeight: 700, display: "flex", gap: 8, alignItems: "center" }}>
                  <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                  <span>{modalSuccess}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                padding: "12px 16px",
                borderTop: "1px solid var(--line, #e2e8f0)",
                background: "#f8fafc",
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {viewTarget.review?.mustReupload ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={cropLoading || busyId === viewTarget.id || batchRunning}
                    onClick={() => void handleClearFlag(viewTarget)}
                    style={{ fontSize: 12 }}
                  >
                    Hapus Tanda
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={cropLoading || busyId === viewTarget.id || batchRunning}
                    onClick={() => {
                      setFlagTarget(viewTarget);
                      setFlagReason("");
                    }}
                    style={{ fontSize: 12, color: "#b45309", display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    <Flag size={13} /> Tandai Upload Ulang
                  </button>
                )}
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setViewTarget(null)}
                  disabled={cropLoading}
                >
                  Tutup
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={cropLoading || batchRunning}
                  onClick={() => void handleOpenCrop(viewTarget)}
                  style={{ fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Crop size={14} /> Bantu Crop Foto
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Cropper Modal */}
      {cropTarget && (
        <PhotoCropModal
          file={cropTarget.file}
          title={`Bantu Crop — ${cropTarget.item.nama}`}
          subtitle="Zoom & posisikan wajah di tengah lingkaran agar vektor wajah 128-d bisa dibuat otomatis."
          onCancel={() => setCropTarget(null)}
          onConfirm={(croppedFile) => void handleConfirmCrop(croppedFile)}
        />
      )}
    </div>
  );
}
