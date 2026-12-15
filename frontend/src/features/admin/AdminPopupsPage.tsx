import { useEffect, useState } from "react";
import {
  Plus,
  Eye,
  Pencil,
  Trash2,
  RotateCcw,
  Shield,
  Users,
  CheckCircle2,
  Clock,
  X,
  Upload,
  ExternalLink,
  ToggleLeft,
  ToggleRight,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "../../lib/api";

interface ModalPopupItem {
  id: string;
  title: string;
  content: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  targetAudience: "admin" | "member";
  isActive: number;
  startAt?: string | null;
  endAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  viewCount: number;
  targetTotal: number;
}

interface ViewsDetail {
  popup: ModalPopupItem;
  totalTarget: number;
  seenCount: number;
  unseenCount: number;
  seenUsers: { userId: string; name: string; email: string; role: string; viewedAt: string }[];
  unseenUsers: { userId: string; name: string; email: string; role: string }[];
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function roleLabel(role: string): string {
  if (role === "admin_daerah") return "Admin Daerah";
  if (role === "admin_desa") return "Admin Desa";
  if (role === "admin_kelompok") return "Admin Kelompok";
  return "Member";
}

export default function AdminPopupsPage() {
  const [tab, setTab] = useState<"admin" | "member">("member");
  const [items, setItems] = useState<ModalPopupItem[]>([]);
  const [totals, setTotals] = useState<{ adminUsers: number; memberUsers: number }>({
    adminUsers: 0,
    memberUsers: 0,
  });
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ModalPopupItem | null>(null);
  const [formAudience, setFormAudience] = useState<"admin" | "member">("member");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Viewer tracking modal state
  const [viewsModal, setViewsModal] = useState<ViewsDetail | null>(null);
  const [viewsTab, setViewsTab] = useState<"seen" | "unseen">("seen");
  const [loadingViews, setLoadingViews] = useState(false);
  const [syncingJson, setSyncingJson] = useState(false);

  async function handleSyncJson() {
    setSyncingJson(true);
    try {
      const res = await apiFetch<{ ok: boolean; inserted?: number }>("/api/popups/sync-releases", {
        method: "POST",
      });
      await loadList();
      if (res.inserted && res.inserted > 0) {
        alert(`${res.inserted} popup rilis baru berhasil disinkronkan dari JSON.`);
      } else {
        alert("Semua popup dari releasePopups.json sudah tersinkron di database.");
      }
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Gagal menyinkronkan popup dari JSON.");
    } finally {
      setSyncingJson(false);
    }
  }

  async function loadList() {
    setLoading(true);
    setErr(null);
    try {
      const res = await apiFetch<{
        items: ModalPopupItem[];
        totals?: { adminUsers: number; memberUsers: number };
      }>("/api/popups");
      setItems(Array.isArray(res.items) ? res.items : []);
      if (res.totals) setTotals(res.totals);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Gagal memuat daftar popup.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadList();
  }, []);

  const adminPopups = items.filter((p) => p.targetAudience === "admin");
  const memberPopups = items.filter((p) => p.targetAudience === "member");
  const visiblePopups = tab === "admin" ? adminPopups : memberPopups;

  function openCreate(defaultAudience: "admin" | "member") {
    setEditing(null);
    setFormAudience(defaultAudience);
    setTitle("");
    setContent("");
    setImageUrl("");
    setCtaLabel("");
    setCtaUrl("");
    setStartAt("");
    setEndAt("");
    setIsActive(true);
    setFormErr(null);
    setEditorOpen(true);
  }

  function openEdit(item: ModalPopupItem) {
    setEditing(item);
    setFormAudience(item.targetAudience);
    setTitle(item.title);
    setContent(item.content);
    setImageUrl(item.imageUrl || "");
    setCtaLabel(item.ctaLabel || "");
    setCtaUrl(item.ctaUrl || "");
    setStartAt(item.startAt ? item.startAt.slice(0, 16) : "");
    setEndAt(item.endAt ? item.endAt.slice(0, 16) : "");
    setIsActive(item.isActive === 1);
    setFormErr(null);
    setEditorOpen(true);
  }

  async function handleImageUpload(file: File | null) {
    if (!file) return;
    setUploadingImg(true);
    setFormErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{ url?: string; key?: string }>("/api/upload", {
        method: "POST",
        body: fd,
      });
      const url = res.url || (res.key ? `/api/images/${res.key}` : "");
      if (!url) throw new Error("Upload berhasil tapi URL gambar tidak ditemukan.");
      setImageUrl(url);
    } catch (e: unknown) {
      setFormErr(e instanceof Error ? e.message : "Gagal mengunggah gambar.");
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setFormErr("Judul dan isi pesan wajib diisi.");
      return;
    }
    setSaving(true);
    setFormErr(null);
    try {
      const payload = {
        title: title.trim(),
        content: content.trim(),
        targetAudience: formAudience,
        imageUrl: imageUrl.trim() || null,
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
        startAt: startAt ? startAt : null,
        endAt: endAt ? endAt : null,
        isActive,
      };
      if (editing) {
        await apiFetch(`/api/popups/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/popups", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setEditorOpen(false);
      setTab(formAudience);
      await loadList();
    } catch (e: unknown) {
      setFormErr(e instanceof Error ? e.message : "Gagal menyimpan popup.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: ModalPopupItem) {
    try {
      await apiFetch(`/api/popups/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ isActive: item.isActive === 1 ? false : true }),
      });
      await loadList();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Gagal mengubah status popup.");
    }
  }

  async function handleResetViews(item: ModalPopupItem) {
    if (!confirm(`Reset catatan pembaca untuk "${item.title}"? Popup akan muncul ulang ke semua ${item.targetAudience === "admin" ? "Admin" : "Member"}.`)) {
      return;
    }
    try {
      await apiFetch(`/api/popups/${item.id}/reset-views`, { method: "POST" });
      await loadList();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Gagal mereset pembaca.");
    }
  }

  async function handleDelete(item: ModalPopupItem) {
    if (!confirm(`Hapus popup "${item.title}" beserta seluruh riwayat pembacanya?`)) {
      return;
    }
    try {
      await apiFetch(`/api/popups/${item.id}`, { method: "DELETE" });
      await loadList();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Gagal menghapus popup.");
    }
  }

  async function openViews(item: ModalPopupItem) {
    setLoadingViews(true);
    setViewsTab("seen");
    try {
      const data = await apiFetch<ViewsDetail>(`/api/popups/${item.id}/views`);
      setViewsModal(data);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Gagal memuat data pembaca.");
    } finally {
      setLoadingViews(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* Header */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>Modal Popup</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            Kelola pengumuman popup secara terpisah untuk portal Admin dan portal Member, lengkap dengan catatan siapa yang sudah melihat.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleSyncJson()}
            disabled={syncingJson}
            title="Sinkronkan daftar pembaruan dari shared/releasePopups.json"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}
          >
            <RefreshCw size={15} />
            <span>{syncingJson ? "Menyinkronkan..." : "Sinkronkan JSON"}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreate(tab)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800 }}
          >
            <Plus size={16} />
            <span>Buat Popup {tab === "admin" ? "Admin" : "Member"}</span>
          </button>
        </div>
      </div>

      {/* Tabs terpisah Admin vs Member */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 10,
          background: "var(--surface-soft, #f8fafc)",
          padding: 6,
          borderRadius: 14,
          border: "1px solid var(--line, #e2e8f0)",
        }}
      >
        <button
          type="button"
          onClick={() => setTab("member")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 10,
            border: "none",
            cursor: "pointer",
            fontWeight: 800,
            fontSize: 13,
            background: tab === "member" ? "#ffffff" : "transparent",
            color: tab === "member" ? "#047857" : "var(--ink-soft, #64748b)",
            boxShadow: tab === "member" ? "0 2px 8px rgba(15, 23, 42, 0.08)" : "none",
          }}
        >
          <Users size={16} />
          <span>Popup Member</span>
          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 999,
              background: tab === "member" ? "#ecfdf5" : "#e2e8f0",
              color: tab === "member" ? "#047857" : "#475569",
            }}
          >
            {memberPopups.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("admin")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "10px 14px",
            borderRadius: 10,
            border: "none",
            cursor: "pointer",
            fontWeight: 800,
            fontSize: 13,
            background: tab === "admin" ? "#ffffff" : "transparent",
            color: tab === "admin" ? "#1d4ed8" : "var(--ink-soft, #64748b)",
            boxShadow: tab === "admin" ? "0 2px 8px rgba(15, 23, 42, 0.08)" : "none",
          }}
        >
          <Shield size={16} />
          <span>Popup Admin</span>
          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 999,
              background: tab === "admin" ? "#eff6ff" : "#e2e8f0",
              color: tab === "admin" ? "#1d4ed8" : "#475569",
            }}
          >
            {adminPopups.length}
          </span>
        </button>
      </div>

      {/* Info ringkas target */}
      <div className="muted" style={{ fontSize: 12 }}>
        {tab === "member"
          ? `Popup di tab ini hanya muncul di halaman Member (total ${totals.memberUsers} akun member aktif).`
          : `Popup di tab ini hanya muncul di halaman Admin (total ${totals.adminUsers} akun admin aktif).`}
      </div>

      {err && (
        <div style={{ padding: 12, borderRadius: 12, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
          {err}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: 28, textAlign: "center" }}>
          <span className="muted">Memuat daftar modal popup...</span>
        </div>
      ) : visiblePopups.length === 0 ? (
        <div className="card" style={{ padding: 36, textAlign: "center", display: "grid", gap: 10, placeItems: "center" }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>
            Belum ada Popup {tab === "admin" ? "Admin" : "Member"}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, maxWidth: 420 }}>
            Buat popup baru agar muncul otomatis saat {tab === "admin" ? "admin" : "member"} membuka aplikasi, dan pantau siapa saja yang sudah membacanya.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreate(tab)}
            style={{ marginTop: 6, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Plus size={15} />
            <span>Buat Popup Pertama</span>
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {visiblePopups.map((item) => {
            const pct = item.targetTotal > 0 ? Math.min(100, Math.round((item.viewCount / item.targetTotal) * 100)) : 0;
            return (
              <div
                key={item.id}
                className="card"
                style={{
                  padding: 18,
                  display: "grid",
                  gap: 12,
                  opacity: item.isActive ? 1 : 0.72,
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ display: "flex", gap: 14, flex: "1 1 260px", minWidth: 0 }}>
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        style={{
                          width: 76,
                          height: 76,
                          objectFit: "cover",
                          borderRadius: 12,
                          border: "1px solid var(--line, #e2e8f0)",
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <div style={{ minWidth: 0, display: "grid", gap: 6 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: item.isActive ? "#dcfce7" : "#f1f5f9",
                            color: item.isActive ? "#166534" : "#64748b",
                          }}
                        >
                          {item.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                        {item.ctaLabel && item.ctaUrl && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <ExternalLink size={11} /> {item.ctaLabel}
                          </span>
                        )}
                      </div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>{item.title}</h3>
                      <p
                        className="muted"
                        style={{
                          margin: 0,
                          fontSize: 13,
                          lineHeight: 1.5,
                          whiteSpace: "pre-wrap",
                          display: "-webkit-box",
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {item.content}
                      </p>
                      {(item.startAt || item.endAt) && (
                        <div className="muted" style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
                          <Clock size={12} />
                          <span>
                            Jadwal: {item.startAt ? formatDateTime(item.startAt) : "Sekarang"} s/d{" "}
                            {item.endAt ? formatDateTime(item.endAt) : "Seterusnya"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Progress pembaca */}
                  <div
                    style={{
                      minWidth: 180,
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: "var(--surface-soft, #f8fafc)",
                      border: "1px solid var(--line, #e2e8f0)",
                      display: "grid",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                      <span className="muted" style={{ fontWeight: 700 }}>Sudah Melihat</span>
                      <span style={{ fontWeight: 900 }}>
                        {item.viewCount} / {item.targetTotal} ({pct}%)
                      </span>
                    </div>
                    <div style={{ height: 6, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: tab === "admin" ? "#2563eb" : "#059669",
                          borderRadius: 999,
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openViews(item)}
                      disabled={loadingViews}
                      style={{
                        padding: "6px 10px",
                        fontSize: 12,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                      }}
                    >
                      <Eye size={13} />
                      <span>Lihat Daftar Pembaca</span>
                    </button>
                  </div>
                </div>

                {/* Action bar */}
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingTop: 10,
                    borderTop: "1px solid var(--line, #e2e8f0)",
                  }}
                >
                  <span className="muted" style={{ fontSize: 11 }}>
                    Dibuat: {formatDateTime(item.createdAt)}
                  </span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleToggleActive(item)}
                      style={{ padding: "6px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      {item.isActive ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                      <span>{item.isActive ? "Nonaktifkan" : "Aktifkan"}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => openEdit(item)}
                      style={{ padding: "6px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <Pencil size={13} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleResetViews(item)}
                      title="Hapus catatan pembaca agar popup tampil ulang ke semua target"
                      style={{ padding: "6px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <RotateCcw size={13} />
                      <span>Tampilkan Ulang</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleDelete(item)}
                      style={{
                        padding: "6px 10px",
                        fontSize: 12,
                        color: "#dc2626",
                        borderColor: "#fecaca",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Buat / Edit Popup */}
      {editorOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1300, display: "grid", placeItems: "center", padding: 16 }}
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="modal"
            style={{ maxWidth: 540, width: "100%", maxHeight: "90vh", overflowY: "auto", padding: 22, borderRadius: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
                {editing ? "Edit Modal Popup" : "Buat Modal Popup Baru"}
              </h3>
              <button type="button" className="btn btn-secondary" onClick={() => setEditorOpen(false)} style={{ padding: 6 }}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: "grid", gap: 14 }}>
              <div>
                <label className="label">Target Halaman</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setFormAudience("member")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: `2px solid ${formAudience === "member" ? "#059669" : "var(--line, #e2e8f0)"}`,
                      background: formAudience === "member" ? "#ecfdf5" : "transparent",
                      color: formAudience === "member" ? "#047857" : "inherit",
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <Users size={15} /> Halaman Member
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormAudience("admin")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: `2px solid ${formAudience === "admin" ? "#2563eb" : "var(--line, #e2e8f0)"}`,
                      background: formAudience === "admin" ? "#eff6ff" : "transparent",
                      color: formAudience === "admin" ? "#1d4ed8" : "inherit",
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <Shield size={15} /> Halaman Admin
                  </button>
                </div>
              </div>

              <div>
                <label className="label">Judul Popup *</label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pembaruan Jadwal Sambung Daerah"
                  maxLength={160}
                  required
                />
              </div>

              <div>
                <label className="label">Isi Pesan *</label>
                <textarea
                  className="input"
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tulis informasi penting yang akan muncul saat pengguna membuka halaman..."
                  maxLength={4000}
                  required
                />
              </div>

              <div>
                <label className="label">Gambar Banner (Opsional)</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <label
                    className="btn btn-secondary"
                    style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12 }}
                  >
                    <Upload size={14} />
                    <span>{uploadingImg ? "Mengunggah..." : "Upload Gambar"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      disabled={uploadingImg}
                      onChange={(e) => void handleImageUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setImageUrl("")}
                      style={{ fontSize: 12, color: "#dc2626" }}
                    >
                      Hapus Gambar
                    </button>
                  )}
                </div>
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt="Preview banner"
                    style={{
                      marginTop: 8,
                      width: "100%",
                      maxHeight: 160,
                      objectFit: "cover",
                      borderRadius: 12,
                      border: "1px solid var(--line, #e2e8f0)",
                    }}
                  />
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="label">Label Tombol CTA (Opsional)</label>
                  <input
                    className="input"
                    value={ctaLabel}
                    onChange={(e) => setCtaLabel(e.target.value)}
                    placeholder="Contoh: Lihat Detail"
                    maxLength={60}
                  />
                </div>
                <div>
                  <label className="label">URL Tombol CTA (Opsional)</label>
                  <input
                    className="input"
                    value={ctaUrl}
                    onChange={(e) => setCtaUrl(e.target.value)}
                    placeholder="https://... atau /..."
                    maxLength={500}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label className="label">Mulai Tayang (Opsional)</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Selesai Tayang (Opsional)</label>
                  <input
                    type="datetime-local"
                    className="input"
                    value={endAt}
                    onChange={(e) => setEndAt(e.target.value)}
                  />
                </div>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Aktifkan popup sekarang</span>
              </label>

              {formErr && (
                <div style={{ padding: 10, borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12 }}>
                  {formErr}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditorOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving || uploadingImg} style={{ fontWeight: 800 }}>
                  {saving ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Terbitkan Popup"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Daftar Pembaca (Sudah Lihat vs Belum Lihat) */}
      {viewsModal && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1350, display: "grid", placeItems: "center", padding: 16 }}
          onClick={() => setViewsModal(null)}
        >
          <div
            className="modal"
            style={{ maxWidth: 560, width: "100%", maxHeight: "86vh", display: "grid", gridTemplateRows: "auto auto 1fr", gap: 12, padding: 20, borderRadius: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>Status Pembaca Popup</h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  {viewsModal.popup.title} ({viewsModal.seenCount} dari {viewsModal.totalTarget} sudah melihat)
                </p>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setViewsModal(null)} style={{ padding: 6 }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className={viewsTab === "seen" ? "btn btn-primary" : "btn btn-secondary"}
                onClick={() => setViewsTab("seen")}
                style={{ fontSize: 12, fontWeight: 800 }}
              >
                <CheckCircle2 size={14} style={{ marginRight: 5 }} />
                Sudah Lihat ({viewsModal.seenCount})
              </button>
              <button
                type="button"
                className={viewsTab === "unseen" ? "btn btn-primary" : "btn btn-secondary"}
                onClick={() => setViewsTab("unseen")}
                style={{ fontSize: 12, fontWeight: 800 }}
              >
                <Clock size={14} style={{ marginRight: 5 }} />
                Belum Lihat ({viewsModal.unseenCount})
              </button>
            </div>

            <div style={{ overflowY: "auto", display: "grid", gap: 8, alignContent: "start", paddingRight: 4 }}>
              {viewsTab === "seen" ? (
                viewsModal.seenUsers.length === 0 ? (
                  <div className="muted" style={{ textAlign: "center", padding: 24, fontSize: 13 }}>
                    Belum ada pengguna yang melihat popup ini.
                  </div>
                ) : (
                  viewsModal.seenUsers.map((u) => (
                    <div
                      key={u.userId}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 12,
                        border: "1px solid var(--line, #e2e8f0)",
                        background: "var(--surface-soft, #f8fafc)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: 13 }}>{u.name}</div>
                        <div className="muted" style={{ fontSize: 11 }}>
                          {u.email} · {roleLabel(u.role)}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: "#047857", fontWeight: 700, flexShrink: 0 }}>
                        {formatDateTime(u.viewedAt)}
                      </span>
                    </div>
                  ))
                )
              ) : viewsModal.unseenUsers.length === 0 ? (
                <div className="muted" style={{ textAlign: "center", padding: 24, fontSize: 13 }}>
                  Semua target pengguna sudah melihat popup ini!
                </div>
              ) : (
                viewsModal.unseenUsers.map((u) => (
                  <div
                    key={u.userId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: "1px solid var(--line, #e2e8f0)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{u.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {u.email} · {roleLabel(u.role)}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, flexShrink: 0 }}>
                      Belum dilihat
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
