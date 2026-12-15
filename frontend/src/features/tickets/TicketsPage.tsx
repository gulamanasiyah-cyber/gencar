import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Plus,
  Save,
  Search,
  Ticket as TicketIcon,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../lib/auth";

export type TicketType = "bug" | "feature";
export type TicketPriority = "low" | "medium" | "high";
export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";

export type TicketItem = {
  id: string;
  userId: string;
  generusId: string | null;
  type: TicketType;
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  screenshotUrl: string | null;
  adminNote: string | null;
  resolvedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  reporterName?: string | null;
  reporterEmail?: string | null;
  reporterRole?: string | null;
};

export type TicketStats = {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  closed: number;
};

type TicketsResponse = {
  items: TicketItem[];
  stats: TicketStats;
};

const ADMIN_ROLES = new Set(["admin_daerah", "admin_desa", "admin_kelompok"]);

const STATUS_META: Record<TicketStatus, { label: string; pillClass: string; style?: React.CSSProperties }> = {
  open: { label: "Open", pillClass: "pill-amber" },
  in_progress: {
    label: "Diproses",
    pillClass: "pill-slate",
    style: { background: "#dbeafe", color: "#1d4ed8", borderColor: "#bfdbfe" },
  },
  resolved: { label: "Selesai", pillClass: "pill-emerald" },
  closed: { label: "Ditutup", pillClass: "pill-slate" },
};

const PRIORITY_META: Record<TicketPriority, { label: string; pillClass: string }> = {
  low: { label: "Rendah", pillClass: "pill-slate" },
  medium: { label: "Sedang", pillClass: "pill-amber" },
  high: { label: "Tinggi", pillClass: "pill-red" },
};

function resolveImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/") || trimmed.startsWith("data:")) {
    return trimmed;
  }
  return `/api/images/${trimmed}`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRole(role: string | null | undefined): string {
  switch (role) {
    case "admin_daerah":
      return "Admin Daerah";
    case "admin_desa":
      return "Admin Desa";
    case "admin_kelompok":
      return "Admin Kelompok";
    case "generus":
      return "Generus";
    default:
      return role || "Pengguna";
  }
}

export default function TicketsPage({ isAdmin }: { isAdmin?: boolean }) {
  const { user } = useAuth();
  const detectedAdmin = ADMIN_ROLES.has(user?.role ?? "");
  const adminMode = isAdmin ?? detectedAdmin;
  const currentUserId = user?.userId || user?.id || "";
  const isSuperAdmin = user?.role === "admin_daerah";

  const [items, setItems] = useState<TicketItem[]>([]);
  const [stats, setStats] = useState<TicketStats>({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
  });
  const [loading, setLoading] = useState(true);

  // Filters
  const [typeFilter, setTypeFilter] = useState<"all" | TicketType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");
  const [search, setSearch] = useState("");

  // Toast
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [formType, setFormType] = useState<TicketType>("bug");
  const [formPriority, setFormPriority] = useState<TicketPriority>("medium");
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formScreenshotUrl, setFormScreenshotUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Admin inline edit state per ticket
  const [adminDrafts, setAdminDrafts] = useState<Record<string, { status: TicketStatus; adminNote: string }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Delete confirmation & Lightbox
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 3500);
  }, []);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());
      const qs = params.toString();
      const res = await apiFetch<TicketsResponse>(`/api/tickets${qs ? `?${qs}` : ""}`);
      const list = Array.isArray(res?.items) ? res.items : [];
      setItems(list);
      if (res?.stats) setStats(res.stats);
      setAdminDrafts((prev) => {
        const next = { ...prev };
        for (const it of list) {
          next[it.id] = {
            status: it.status,
            adminNote: it.adminNote ?? "",
          };
        }
        return next;
      });
    } catch (e: any) {
      showToast(e?.message || "Gagal memuat daftar tiket", "error");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, search, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTickets();
    }, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadTickets, search]);

  const openCreateModal = () => {
    setFormType("bug");
    setFormPriority("medium");
    setFormTitle("");
    setFormDescription("");
    setFormScreenshotUrl(null);
    setShowCreate(true);
  };

  const handleUploadScreenshot = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      showToast("File harus berupa gambar (PNG, JPG, WebP)", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Ukuran gambar maksimal 5 MB", "error");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{ url?: string; key?: string }>("/api/upload", {
        method: "POST",
        body: fd,
      });
      const uploadedUrl = res?.url || (res?.key ? `/api/images/${res.key}` : null);
      if (!uploadedUrl) throw new Error("Upload gagal: URL tidak diterima");
      setFormScreenshotUrl(uploadedUrl);
      showToast("Screenshot berhasil diunggah");
    } catch (e: any) {
      showToast(e?.message || "Gagal mengunggah screenshot", "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    const description = formDescription.trim();
    if (title.length < 3 || title.length > 150) {
      return showToast("Judul tiket harus 3–150 karakter", "error");
    }
    if (description.length < 5 || description.length > 3000) {
      return showToast("Deskripsi harus 5–3000 karakter", "error");
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/tickets", {
        method: "POST",
        body: JSON.stringify({
          type: formType,
          priority: formPriority,
          title,
          description,
          screenshotUrl: formScreenshotUrl || undefined,
        }),
      });
      setShowCreate(false);
      showToast("Tiket berhasil dikirim! Terima kasih atas masukannya.");
      void loadTickets();
    } catch (e: any) {
      showToast(e?.message || "Gagal membuat tiket", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSave = async (item: TicketItem) => {
    const draft = adminDrafts[item.id];
    if (!draft) return;
    setSavingId(item.id);
    try {
      const res = await apiFetch<{ item: TicketItem }>(`/api/tickets/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({
          status: draft.status,
          adminNote: draft.adminNote.trim() || null,
        }),
      });
      if (res?.item) {
        setItems((prev) => prev.map((x) => (x.id === item.id ? res.item : x)));
      }
      showToast("Perubahan tiket berhasil disimpan");
      void loadTickets();
    } catch (e: any) {
      showToast(e?.message || "Gagal memperbarui tiket", "error");
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/tickets/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((x) => x.id !== id));
      setDeletingId(null);
      showToast("Tiket berhasil dihapus");
      void loadTickets();
    } catch (e: any) {
      showToast(e?.message || "Gagal menghapus tiket", "error");
    }
  };

  const selesaiCount = useMemo(() => stats.resolved + stats.closed, [stats.resolved, stats.closed]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Header */}
      <div
        className="page-head"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: "var(--ink)", display: "flex", alignItems: "center", gap: 8 }}>
            <TicketIcon size={22} color="var(--primary)" />
            <span>{adminMode ? "Manajemen Tiket & Masukan" : "Laporan Bug & Request Fitur"}</span>
          </h1>
          <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            {adminMode
              ? "Pantau, tanggapi, dan kelola laporan kendala maupun usulan fitur dari seluruh pengguna."
              : "Laporkan kendala aplikasi atau ajukan ide fitur baru untuk pengembangan GENCAR."}
          </p>
        </div>

        <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ minHeight: 40, padding: "8px 16px" }}>
          <Plus size={16} />
          <span>Buat Tiket Baru</span>
        </button>
      </div>

      {/* Toast */}
      {toast && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: toast.type === "success" ? "#ecfdf5" : "#fef2f2",
            color: toast.type === "success" ? "#065f46" : "#991b1b",
            border: `1px solid ${toast.type === "success" ? "#a7f3d0" : "#fecaca"}`,
          }}
        >
          {toast.type === "success" ? <Check size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Summary Stat Pills */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span className="pill pill-slate" style={{ padding: "6px 12px", fontSize: 12 }}>
          <TicketIcon size={13} />
          <span>Total: {stats.total}</span>
        </span>
        <span className="pill pill-amber" style={{ padding: "6px 12px", fontSize: 12 }}>
          <AlertCircle size={13} />
          <span>Open: {stats.open}</span>
        </span>
        <span
          className="pill pill-slate"
          style={{
            padding: "6px 12px",
            fontSize: 12,
            background: "#dbeafe",
            color: "#1d4ed8",
            borderColor: "#bfdbfe",
          }}
        >
          <Clock size={13} />
          <span>Diproses: {stats.inProgress}</span>
        </span>
        <span className="pill pill-emerald" style={{ padding: "6px 12px", fontSize: 12 }}>
          <CheckCircle2 size={13} />
          <span>Selesai: {selesaiCount}</span>
        </span>
      </div>

      {/* Filters & Search */}
      <div className="card" style={{ padding: 14, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          {/* Type Filter */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { key: "all", label: "Semua" },
              { key: "bug", label: "Bug" },
              { key: "feature", label: "Request Fitur" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`chip ${typeFilter === tab.key ? "active" : ""}`}
                onClick={() => setTypeFilter(tab.key as "all" | TicketType)}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 340 }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 11,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--muted)",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul, deskripsi, pelapor..."
              style={{
                width: "100%",
                padding: "8px 12px 8px 34px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                background: "#fff",
                fontSize: 13,
                color: "var(--ink)",
                outline: "none",
              }}
            />
          </div>
        </div>

        {/* Status Filter */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginRight: 4 }}>Status:</span>
          {[
            { key: "all", label: "Semua" },
            { key: "open", label: "Open" },
            { key: "in_progress", label: "Diproses" },
            { key: "resolved", label: "Selesai" },
            { key: "closed", label: "Ditutup" },
          ].map((st) => (
            <button
              key={st.key}
              type="button"
              className={`chip ${statusFilter === st.key ? "active" : ""}`}
              onClick={() => setStatusFilter(st.key as "all" | TicketStatus)}
              style={{ padding: "5px 11px", fontSize: 12 }}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ticket List */}
      <div style={{ display: "grid", gap: 12 }}>
        {loading && (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
            <Loader2 size={20} style={{ display: "inline-block", animation: "spin 1s linear infinite", marginBottom: 6 }} />
            <div>Memuat daftar tiket...</div>
          </div>
        )}

        {!loading && items.length === 0 && (
          <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--muted)" }}>
            <TicketIcon size={30} style={{ opacity: 0.4, marginBottom: 8 }} />
            <div style={{ fontWeight: 800, color: "var(--ink)", fontSize: 15 }}>Belum ada tiket</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              {search || typeFilter !== "all" || statusFilter !== "all"
                ? "Tidak ada tiket yang cocok dengan filter pencarian."
                : "Klik tombol \"Buat Tiket Baru\" untuk mengirim laporan bug atau usulan fitur."}
            </div>
          </div>
        )}

        {!loading &&
          items.map((item) => {
            const stMeta = STATUS_META[item.status] || STATUS_META.open;
            const prMeta = PRIORITY_META[item.priority] || PRIORITY_META.medium;
            const imgUrl = resolveImageUrl(item.screenshotUrl);
            const isOwner = item.userId === currentUserId;
            const canDelete = isSuperAdmin || (isOwner && item.status === "open");
            const draft = adminDrafts[item.id] ?? { status: item.status, adminNote: item.adminNote ?? "" };
            const isDirty = draft.status !== item.status || (draft.adminNote.trim() || "") !== (item.adminNote || "");

            return (
              <div key={item.id} className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
                {/* Top Row: Badges & Actions */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className={`pill ${stMeta.pillClass}`} style={stMeta.style}>
                      {stMeta.label}
                    </span>

                    <span
                      className={`pill ${item.type === "bug" ? "pill-red" : "pill-amber"}`}
                      style={
                        item.type === "feature"
                          ? { background: "#f3e8ff", color: "#6b21a8", borderColor: "#e9d5ff" }
                          : undefined
                      }
                    >
                      {item.type === "bug" ? <Bug size={11} /> : <Lightbulb size={11} />}
                      <span>{item.type === "bug" ? "Laporan Bug" : "Request Fitur"}</span>
                    </span>

                    <span className={`pill ${prMeta.pillClass}`}>Prioritas {prMeta.label}</span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600 }}>
                      {formatDate(item.createdAt)}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setDeletingId(item.id)}
                        title="Hapus tiket"
                        style={{
                          minHeight: 30,
                          padding: "4px 8px",
                          fontSize: 12,
                          color: "#dc2626",
                          borderColor: "#fecaca",
                        }}
                      >
                        <Trash2 size={13} />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Title & Reporter */}
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--ink)", lineHeight: 1.3 }}>{item.title}</h3>
                  {adminMode && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 4,
                        fontSize: 12,
                        color: "var(--text-secondary)",
                        flexWrap: "wrap",
                      }}
                    >
                      <UserIcon size={13} />
                      <strong>{item.reporterName || "Pengguna"}</strong>
                      {item.reporterEmail && <span>({item.reporterEmail})</span>}
                      {item.reporterRole && (
                        <span className="pill pill-slate" style={{ padding: "2px 8px", fontSize: 10 }}>
                          {formatRole(item.reporterRole)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Description */}
                <p style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                  {item.description}
                </p>

                {/* Screenshot Thumbnail */}
                {imgUrl && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => setPreviewImg(imgUrl)}
                      style={{
                        border: "1px solid var(--line)",
                        borderRadius: 10,
                        padding: 4,
                        background: "#fff",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                      title="Klik untuk memperbesar screenshot"
                    >
                      <img
                        src={imgUrl}
                        alt="Screenshot lampiran"
                        style={{
                          width: 84,
                          height: 58,
                          objectFit: "cover",
                          borderRadius: 7,
                          display: "block",
                        }}
                      />
                      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", paddingRight: 8 }}>
                        <ImageIcon size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
                        Lihat Screenshot
                      </span>
                    </button>
                  </div>
                )}

                {/* Existing Admin Note Box (visible to everyone when present) */}
                {item.adminNote && !adminMode && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      background: "#fff7ed",
                      border: "1px solid #fed7aa",
                      display: "grid",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: "#9a3412",
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                      }}
                    >
                      <MessageSquareText size={13} />
                      <span>Tanggapan Admin</span>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--ink)", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
                      {item.adminNote}
                    </div>
                  </div>
                )}

                {/* Admin Inline Controls */}
                {adminMode && (
                  <div
                    style={{
                      marginTop: 2,
                      padding: 12,
                      borderRadius: 12,
                      background: "#fffaf5",
                      border: "1px solid var(--line)",
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                        <span>Status Tiket:</span>
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setAdminDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, status: e.target.value as TicketStatus },
                            }))
                          }
                          style={{
                            padding: "6px 10px",
                            borderRadius: 8,
                            border: "1px solid var(--line)",
                            background: "#fff",
                            fontSize: 12,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">Diproses</option>
                          <option value="resolved">Selesai</option>
                          <option value="closed">Ditutup</option>
                        </select>
                      </label>

                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={savingId === item.id || !isDirty}
                        onClick={() => void handleAdminSave(item)}
                        style={{
                          minHeight: 34,
                          padding: "6px 14px",
                          fontSize: 12,
                          opacity: savingId === item.id || !isDirty ? 0.6 : 1,
                        }}
                      >
                        {savingId === item.id ? <Loader2 size={14} /> : <Save size={14} />}
                        <span>{savingId === item.id ? "Menyimpan..." : "Simpan"}</span>
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      value={draft.adminNote}
                      onChange={(e) =>
                        setAdminDrafts((prev) => ({
                          ...prev,
                          [item.id]: { ...draft, adminNote: e.target.value },
                        }))
                      }
                      placeholder="Tulis tanggapan atau catatan penanganan untuk pelapor..."
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        borderRadius: 8,
                        border: "1px solid var(--line)",
                        background: "#fff",
                        fontSize: 13,
                        color: "var(--ink)",
                        resize: "vertical",
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {/* Create Ticket Modal */}
      {showCreate && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(27, 15, 10, 0.55)",
            backdropFilter: "blur(3px)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={() => !submitting && setShowCreate(false)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: 540,
              maxHeight: "90vh",
              overflowY: "auto",
              padding: 20,
              display: "grid",
              gap: 14,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: "var(--ink)" }}>Buat Tiket Baru</h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowCreate(false)}
                disabled={submitting}
                style={{ minHeight: 34, padding: "4px 8px" }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} style={{ display: "grid", gap: 14 }}>
              {/* Type Selector */}
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>Tipe Tiket</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setFormType("bug")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: `2px solid ${formType === "bug" ? "#dc2626" : "var(--line)"}`,
                      background: formType === "bug" ? "#fef2f2" : "#fff",
                      color: formType === "bug" ? "#991b1b" : "var(--text)",
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <Bug size={16} />
                    <span>Laporan Bug</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType("feature")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: `2px solid ${formType === "feature" ? "#7c3aed" : "var(--line)"}`,
                      background: formType === "feature" ? "#f5f3ff" : "#fff",
                      color: formType === "feature" ? "#5b21b6" : "var(--text)",
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <Lightbulb size={16} />
                    <span>Request Fitur</span>
                  </button>
                </div>
              </div>

              {/* Priority */}
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>Prioritas</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {(
                    [
                      { key: "low", label: "Rendah" },
                      { key: "medium", label: "Sedang" },
                      { key: "high", label: "Tinggi" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      className={`chip ${formPriority === p.key ? "active" : ""}`}
                      onClick={() => setFormPriority(p.key)}
                      style={{ flex: 1, padding: "7px 10px", fontSize: 12 }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title */}
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  Judul <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={150}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={
                    formType === "bug"
                      ? "Contoh: Tombol absen QR tidak merespons di Safari"
                      : "Contoh: Tambahkan notifikasi pengingat kegiatan via WA"
                  }
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--line)",
                    fontSize: 13,
                    color: "var(--ink)",
                  }}
                />
              </div>

              {/* Description */}
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  Deskripsi Detail <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={3000}
                  rows={4}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder={
                    formType === "bug"
                      ? "Jelaskan langkah kejadian, halaman yang dibuka, dan pesan error yang muncul..."
                      : "Jelaskan fitur yang diusulkan dan manfaatnya bagi pengguna..."
                  }
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--line)",
                    fontSize: 13,
                    color: "var(--ink)",
                    resize: "vertical",
                  }}
                />
              </div>

              {/* Optional Screenshot Upload */}
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  Screenshot (Opsional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadScreenshot(f);
                  }}
                />
                {!formScreenshotUrl ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      width: "100%",
                      borderStyle: "dashed",
                      minHeight: 42,
                      fontSize: 13,
                    }}
                  >
                    {uploading ? <Loader2 size={15} /> : <Upload size={15} />}
                    <span>{uploading ? "Mengunggah gambar..." : "Pilih & Unggah Screenshot"}</span>
                  </button>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: 8,
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "#fffaf5",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <img
                        src={resolveImageUrl(formScreenshotUrl) || ""}
                        alt="Preview screenshot"
                        style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 6 }}
                      />
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>
                        Screenshot terlampir
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setFormScreenshotUrl(null)}
                      style={{ minHeight: 30, padding: "4px 8px", color: "#dc2626", fontSize: 12 }}
                    >
                      <X size={14} /> Hapus
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={submitting}
                  onClick={() => setShowCreate(false)}
                  style={{ minHeight: 40, padding: "8px 16px" }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || uploading}
                  style={{ minHeight: 40, padding: "8px 18px" }}
                >
                  {submitting ? <Loader2 size={15} /> : <Plus size={15} />}
                  <span>{submitting ? "Mengirim..." : "Kirim Tiket"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingId && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(27, 15, 10, 0.55)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={() => setDeletingId(null)}
        >
          <div
            className="card"
            style={{ width: "100%", maxWidth: 380, padding: 20, display: "grid", gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--ink)" }}>Hapus Tiket?</h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Tiket yang dihapus tidak dapat dikembalikan. Lanjutkan menghapus tiket ini?
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeletingId(null)}
                style={{ minHeight: 36, padding: "6px 14px", fontSize: 13 }}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleDelete(deletingId)}
                style={{ minHeight: 36, padding: "6px 14px", fontSize: 13, background: "#dc2626" }}
              >
                <Trash2 size={14} /> Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Screenshot Lightbox */}
      {previewImg && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1100,
            background: "rgba(0, 0, 0, 0.8)",
            display: "grid",
            placeItems: "center",
            padding: 20,
          }}
          onClick={() => setPreviewImg(null)}
        >
          <div style={{ position: "relative", maxWidth: "92vw", maxHeight: "90vh" }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              style={{
                position: "absolute",
                top: -12,
                right: -12,
                width: 34,
                height: 34,
                borderRadius: "50%",
                border: "none",
                background: "#fff",
                color: "#1b0f0a",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
                boxShadow: "0 2px 10px rgba(0,0,0,0.3)",
              }}
            >
              <X size={18} />
            </button>
            <img
              src={previewImg}
              alt="Preview Screenshot"
              style={{
                maxWidth: "90vw",
                maxHeight: "85vh",
                borderRadius: 12,
                display: "block",
                objectFit: "contain",
                background: "#111",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
