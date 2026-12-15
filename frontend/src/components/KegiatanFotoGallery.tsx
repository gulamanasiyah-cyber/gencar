import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { apiFetch } from "../lib/api";

export interface KegiatanFotoItem {
  id: string;
  kegiatanId: string;
  url: string;
  caption: string | null;
  uploadedBy: string | null;
  uploaderName?: string | null;
  createdAt: string | null;
}

export interface KegiatanFotoGalleryProps {
  kegiatanId: string;
  kegiatanJudul?: string;
  canUpload?: boolean;
  compact?: boolean;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const COMPRESS_THRESHOLD_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const MAX_DIMENSION = 1600;

function formatTanggalWaktu(iso?: string | null): string {
  if (!iso) return "";
  try {
    const normalized = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z";
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

async function compressImageFile(file: File): Promise<File> {
  if (file.size <= COMPRESS_THRESHOLD_BYTES) return file;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(file);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(file);
      img.onload = () => {
        const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(file);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) return resolve(file);
            const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.82
        );
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

async function fileToCompressedDataUrl(file: File, maxDim = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ""));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result || ""));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

async function uploadToStorage(file: File): Promise<string> {
  const prepared = await compressImageFile(file);
  const formData = new FormData();
  formData.append("file", prepared);

  try {
    const res = await apiFetch<{ url?: string; key?: string }>("/api/upload", {
      method: "POST",
      body: formData,
    });
    if (res?.url && (res.url.startsWith("/api/images/") || res.url.startsWith("https://"))) {
      return res.url;
    }
  } catch {
    // Fallback ke data URL jika storage R2 tidak aktif di environment lokal
  }

  return await fileToCompressedDataUrl(prepared);
}

export function KegiatanFotoGallery({
  kegiatanId,
  kegiatanJudul,
  canUpload = false,
  compact = false,
}: KegiatanFotoGalleryProps) {
  const [items, setItems] = useState<KegiatanFotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<KegiatanFotoItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchPhotos = useCallback(async () => {
    if (!kegiatanId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: KegiatanFotoItem[] }>(
        `/api/kegiatan/${encodeURIComponent(kegiatanId)}/foto`
      );
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Gagal memuat foto kegiatan.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [kegiatanId]);

  useEffect(() => {
    void fetchPhotos();
  }, [fetchPhotos]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + items.length) % items.length));
      } else if (e.key === "ArrowRight") {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % items.length));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, items.length]);

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadError(null);

    const validFiles: File[] = [];
    const rejected: string[] = [];

    for (const f of files) {
      if (!f.type.startsWith("image/")) {
        rejected.push(`${f.name} (bukan gambar)`);
      } else if (f.size > MAX_FILE_BYTES) {
        rejected.push(`${f.name} (> 5 MB)`);
      } else {
        validFiles.push(f);
      }
    }

    if (rejected.length > 0 && validFiles.length === 0) {
      setUploadError(`File ditolak: ${rejected.join(", ")}. Gunakan gambar maksimal 5 MB.`);
      return;
    }

    setUploading(true);
    const created: KegiatanFotoItem[] = [];
    const failedNames: string[] = [];
    const trimmedCaption = caption.trim();

    for (let i = 0; i < validFiles.length; i++) {
      const f = validFiles[i]!;
      setUploadProgress(
        validFiles.length > 1
          ? `Mengunggah ${i + 1} dari ${validFiles.length} foto...`
          : "Mengunggah foto..."
      );
      try {
        const uploadedUrl = await uploadToStorage(f);
        const res = await apiFetch<{ item: KegiatanFotoItem }>(
          `/api/kegiatan/${encodeURIComponent(kegiatanId)}/foto`,
          {
            method: "POST",
            body: JSON.stringify({
              url: uploadedUrl,
              caption: trimmedCaption || undefined,
            }),
          }
        );
        if (res?.item) {
          created.push(res.item);
        }
      } catch {
        failedNames.push(f.name);
      }
    }

    if (created.length > 0) {
      setItems((prev) => [...created.reverse(), ...prev]);
      setCaption("");
    }

    const warnings: string[] = [];
    if (rejected.length > 0) warnings.push(`Ditolak: ${rejected.join(", ")}`);
    if (failedNames.length > 0) warnings.push(`Gagal diunggah: ${failedNames.join(", ")}`);
    if (warnings.length > 0) {
      setUploadError(warnings.join(" • "));
    }

    setUploading(false);
    setUploadProgress(null);
  }

  async function handleDeleteConfirm() {
    if (!confirmDelete || deletingId) return;
    const target = confirmDelete;
    setDeletingId(target.id);
    setUploadError(null);
    try {
      await apiFetch<{ ok: boolean }>(
        `/api/kegiatan/${encodeURIComponent(kegiatanId)}/foto/${encodeURIComponent(target.id)}`,
        { method: "DELETE" }
      );
      setItems((prev) => {
        const next = prev.filter((p) => p.id !== target.id);
        if (lightboxIndex !== null) {
          if (next.length === 0) setLightboxIndex(null);
          else if (lightboxIndex >= next.length) setLightboxIndex(next.length - 1);
        }
        return next;
      });
      setConfirmDelete(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Gagal menghapus foto.";
      setUploadError(msg);
      setConfirmDelete(null);
    } finally {
      setDeletingId(null);
    }
  }

  const activePhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < items.length
      ? items[lightboxIndex]!
      : null;

  return (
    <div style={{ display: "grid", gap: compact ? 10 : 14 }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <Camera size={compact ? 16 : 18} style={{ color: "var(--accent, #16a34a)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: compact ? 13 : 15,
                fontWeight: 700,
                color: "var(--ink, #0f172a)",
                lineHeight: 1.3,
              }}
            >
              Foto Dokumentasi{items.length > 0 ? ` (${items.length})` : ""}
            </div>
            {!compact && kegiatanJudul && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--muted, #64748b)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {kegiatanJudul}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void fetchPhotos()}
          disabled={loading}
          title="Muat ulang galeri"
          style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}
        >
          <RefreshCw size={13} style={loading ? { animation: "spin 1s linear infinite" } : undefined} />
          {!compact && "Muat Ulang"}
        </button>
      </div>

      {/* Upload bar (Admin only) */}
      {canUpload && (
        <div
          style={{
            display: "grid",
            gap: 8,
            padding: compact ? "10px 12px" : "12px 14px",
            borderRadius: 12,
            border: "1px dashed var(--line, #cbd5e1)",
            background: "var(--surface-sunken, #f8fafc)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={(e) => {
              void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Keterangan foto (opsional)..."
              maxLength={300}
              disabled={uploading}
              style={{
                flex: "1 1 180px",
                minWidth: 0,
                padding: "7px 11px",
                borderRadius: 8,
                border: "1px solid var(--line, #cbd5e1)",
                background: "var(--surface, #ffffff)",
                color: "var(--ink, #0f172a)",
                fontSize: 13,
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              {uploading ? (
                <>
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                  {uploadProgress || "Mengunggah..."}
                </>
              ) : (
                <>
                  <Upload size={14} />
                  Unggah Foto
                </>
              )}
            </button>
          </div>
          <div style={{ fontSize: 11, color: "var(--muted, #64748b)" }}>
            Bisa pilih lebih dari satu foto (JPG, PNG, WebP · maks. 5 MB per foto). Foto &gt; 1,5 MB akan dikompresi otomatis.
          </div>
        </div>
      )}

      {/* Upload / delete error banner */}
      {uploadError && (
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 10,
            border: "1px solid #fecaca",
            background: "#fef2f2",
            color: "#991b1b",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            style={{
              border: "none",
              background: "transparent",
              color: "#991b1b",
              cursor: "pointer",
              padding: 2,
              display: "inline-flex",
            }}
            aria-label="Tutup pesan error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Content states */}
      {loading ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: compact
              ? "repeat(auto-fill, minmax(110px, 1fr))"
              : "repeat(auto-fill, minmax(160px, 1fr))",
            gap: compact ? 8 : 12,
          }}
        >
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              style={{
                aspectRatio: "4 / 3",
                borderRadius: 10,
                background: "var(--surface-sunken, #f1f5f9)",
                border: "1px solid var(--line, #e2e8f0)",
                display: "grid",
                placeItems: "center",
                color: "var(--muted, #94a3b8)",
              }}
            >
              <Loader2 size={18} style={{ animation: "spin 1s linear infinite" }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          style={{
            padding: "16px 14px",
            borderRadius: 12,
            border: "1px solid #fecaca",
            background: "#fef2f2",
            color: "#991b1b",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void fetchPhotos()}>
            Coba Lagi
          </button>
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: compact ? "20px 14px" : "28px 16px",
            borderRadius: 12,
            border: "1px solid var(--line, #e2e8f0)",
            background: "var(--surface-sunken, #f8fafc)",
            textAlign: "center",
            color: "var(--muted, #64748b)",
            display: "grid",
            placeItems: "center",
            gap: 6,
          }}
        >
          <ImageIcon size={compact ? 22 : 28} style={{ opacity: 0.55 }} />
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink, #334155)" }}>
            Belum ada foto dokumentasi
          </div>
          <div style={{ fontSize: 12 }}>
            {canUpload
              ? "Unggah foto kegiatan melalui tombol di atas agar tersimpan sebagai dokumentasi."
              : "Foto dokumentasi kegiatan akan tampil di sini setelah diunggah oleh pengurus."}
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: compact
              ? "repeat(auto-fill, minmax(115px, 1fr))"
              : "repeat(auto-fill, minmax(175px, 1fr))",
            gap: compact ? 8 : 12,
          }}
        >
          {items.map((foto, idx) => (
            <div
              key={foto.id}
              style={{
                position: "relative",
                borderRadius: 10,
                overflow: "hidden",
                border: "1px solid var(--line, #e2e8f0)",
                background: "var(--surface, #ffffff)",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <button
                type="button"
                onClick={() => setLightboxIndex(idx)}
                style={{
                  position: "relative",
                  padding: 0,
                  border: "none",
                  background: "#0f172a",
                  cursor: "pointer",
                  aspectRatio: "4 / 3",
                  width: "100%",
                  overflow: "hidden",
                  display: "block",
                }}
                aria-label={foto.caption || `Lihat foto kegiatan ${idx + 1}`}
              >
                <img
                  src={foto.url}
                  alt={foto.caption || kegiatanJudul || "Foto kegiatan"}
                  loading="lazy"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    display: "block",
                  }}
                />
                <span
                  style={{
                    position: "absolute",
                    right: 6,
                    bottom: 6,
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: "rgba(15, 23, 42, 0.62)",
                    color: "#ffffff",
                    display: "grid",
                    placeItems: "center",
                    pointerEvents: "none",
                  }}
                >
                  <ZoomIn size={13} />
                </span>
              </button>

              {canUpload && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDelete(foto);
                  }}
                  disabled={deletingId === foto.id}
                  title="Hapus foto"
                  aria-label="Hapus foto"
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(220, 38, 38, 0.88)",
                    color: "#ffffff",
                    display: "grid",
                    placeItems: "center",
                    cursor: deletingId === foto.id ? "wait" : "pointer",
                  }}
                >
                  {deletingId === foto.id ? (
                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              )}

              {(!compact || foto.caption) && (
                <div
                  style={{
                    padding: compact ? "6px 8px" : "8px 10px",
                    display: "grid",
                    gap: 3,
                  }}
                >
                  {foto.caption && (
                    <div
                      style={{
                        fontSize: compact ? 11 : 12,
                        fontWeight: 600,
                        color: "var(--ink, #0f172a)",
                        lineHeight: 1.35,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {foto.caption}
                    </div>
                  )}
                  {!compact && (
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--muted, #64748b)",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 4,
                        alignItems: "center",
                      }}
                    >
                      {foto.createdAt && <span>{formatTanggalWaktu(foto.createdAt)}</span>}
                      {foto.uploaderName && (
                        <>
                          <span>•</span>
                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {foto.uploaderName}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full-screen Lightbox Modal */}
      {activePhoto && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto kegiatan"
          onClick={() => setLightboxIndex(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            background: "rgba(0, 0, 0, 0.9)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          {/* Top toolbar */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "absolute",
              top: 14,
              left: 16,
              right: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "#ffffff",
              fontSize: 13,
            }}
          >
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                background: "rgba(255, 255, 255, 0.14)",
                fontWeight: 600,
              }}
            >
              {lightboxIndex + 1} / {items.length}
            </span>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {canUpload && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(activePhoto)}
                  style={{
                    border: "none",
                    borderRadius: 8,
                    padding: "6px 10px",
                    background: "rgba(220, 38, 38, 0.85)",
                    color: "#ffffff",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={14} /> Hapus
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Tutup pratinjau"
                style={{
                  border: "none",
                  borderRadius: "50%",
                  width: 36,
                  height: 36,
                  background: "rgba(255, 255, 255, 0.16)",
                  color: "#ffffff",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Prev / Next arrows */}
          {items.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex - 1 + items.length) % items.length);
                }}
                aria-label="Foto sebelumnya"
                style={{
                  position: "absolute",
                  left: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: "none",
                  borderRadius: "50%",
                  width: 42,
                  height: 42,
                  background: "rgba(255, 255, 255, 0.18)",
                  color: "#ffffff",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <ChevronLeft size={24} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((lightboxIndex + 1) % items.length);
                }}
                aria-label="Foto berikutnya"
                style={{
                  position: "absolute",
                  right: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: "none",
                  borderRadius: "50%",
                  width: 42,
                  height: 42,
                  background: "rgba(255, 255, 255, 0.18)",
                  color: "#ffffff",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <ChevronRight size={24} />
              </button>
            </>
          )}

          {/* Main image */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              maxWidth: "92vw",
              maxHeight: "84vh",
            }}
          >
            <img
              src={activePhoto.url}
              alt={activePhoto.caption || kegiatanJudul || "Foto kegiatan"}
              style={{
                maxWidth: "90vw",
                maxHeight: "72vh",
                objectFit: "contain",
                borderRadius: 10,
                boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
              }}
            />
            <div
              style={{
                textAlign: "center",
                color: "#f8fafc",
                maxWidth: 640,
                display: "grid",
                gap: 4,
              }}
            >
              {activePhoto.caption && (
                <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>
                  {activePhoto.caption}
                </div>
              )}
              <div style={{ fontSize: 12, color: "rgba(248, 250, 252, 0.72)" }}>
                {activePhoto.uploaderName ? `Diunggah oleh ${activePhoto.uploaderName}` : "Dokumentasi kegiatan"}
                {activePhoto.createdAt ? ` • ${formatTanggalWaktu(activePhoto.createdAt)}` : ""}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation dialog */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus foto"
          onClick={() => !deletingId && setConfirmDelete(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10010,
            background: "rgba(15, 23, 42, 0.55)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 380,
              borderRadius: 14,
              background: "var(--surface, #ffffff)",
              color: "var(--ink, #0f172a)",
              border: "1px solid var(--line, #e2e8f0)",
              padding: 18,
              display: "grid",
              gap: 14,
              boxShadow: "0 20px 45px rgba(15, 23, 42, 0.25)",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700 }}>Hapus Foto Kegiatan?</div>
            <div style={{ fontSize: 13, color: "var(--muted, #475569)", lineHeight: 1.5 }}>
              Foto ini akan dihapus permanen dari galeri dokumentasi kegiatan.
              {confirmDelete.caption ? ` ("${confirmDelete.caption}")` : ""}
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDelete(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={Boolean(deletingId)}
                onClick={() => void handleDeleteConfirm()}
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                {deletingId ? (
                  <>
                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                    Menghapus...
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    Hapus Foto
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default KegiatanFotoGallery;
