import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Briefcase,
  Plus,
  Search,
  Share2,
  Trash2,
  Flag,
  RotateCcw,
  EyeOff,
  Building,
  MapPin,
  Phone,
  X,
  Check,
  AlertCircle,
  Clock,
  Pencil,
  ExternalLink,
  MessageCircle,
  Mail,
  Copy,
  UserCheck,
  ArrowUpDown,
  ShieldAlert,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { Lowongan } from "../../../../shared/schema";
import { getTodayJakartaStr, lowonganCreateSchema, type LowonganTipe } from "../../../../shared/validation";

export interface LowonganItem extends Lowongan {
  authorName?: string | null;
  isAuthorAdmin?: boolean;
  isOwner?: boolean;
  isOwnHidden?: boolean;
}

const TIPE_OPTIONS: { value: LowonganTipe; label: string; pillClass: string }[] = [
  { value: "full_time", label: "Full Time", pillClass: "pill-primary" },
  { value: "part_time", label: "Part Time", pillClass: "pill-emerald" },
  { value: "freelance", label: "Freelance", pillClass: "pill-amber" },
  { value: "sampingan", label: "Kerja Sampingan", pillClass: "pill-slate" },
];

type ViewTab = "all" | "mine" | "moderation";
type SortMode = "newest" | "expiring";

function getDaysRemaining(expiresAt: string): { text: string; isUrgent: boolean; isToday: boolean; diffMs: number } {
  try {
    const expTime = Date.parse(expiresAt);
    if (isNaN(expTime)) return { text: "—", isUrgent: false, isToday: false, diffMs: Number.MAX_SAFE_INTEGER };
    const diffMs = expTime - Date.now();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) {
      return { text: "Berakhir hari ini", isUrgent: true, isToday: true, diffMs };
    }
    if (diffDays <= 3) {
      return { text: `Sisa ${diffDays} hari`, isUrgent: true, isToday: false, diffMs };
    }
    return { text: `Sisa ${diffDays} hari`, isUrgent: false, isToday: false, diffMs };
  } catch {
    return { text: "—", isUrgent: false, isToday: false, diffMs: Number.MAX_SAFE_INTEGER };
  }
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "";
  const normalized = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z";
  const ts = Date.parse(normalized);
  if (isNaN(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

function expiresAtToWibDateStr(expiresAt: string, fallback: string): string {
  const ts = Date.parse(expiresAt);
  if (isNaN(ts)) return fallback;
  const wib = new Date(ts + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

type KontakAction =
  | { kind: "wa"; href: string; label: string }
  | { kind: "email"; href: string; label: string }
  | { kind: "link"; href: string; label: string }
  | { kind: "text"; href: null; label: string };

function parseKontakAction(kontak: string, judul: string): KontakAction {
  const raw = kontak.trim();
  const emailMatch = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) {
    const subj = encodeURIComponent(`Info Lowongan: ${judul}`);
    return { kind: "email", href: `mailto:${emailMatch[0]}?subject=${subj}`, label: "Kirim Email" };
  }
  const urlMatch = raw.match(/(https?:\/\/[^\s]+|(?:bit\.ly|forms\.gle|linktr\.ee|s\.id)\/[^\s]+)/i);
  if (urlMatch) {
    const url = urlMatch[0].startsWith("http") ? urlMatch[0] : `https://${urlMatch[0]}`;
    return { kind: "link", href: url, label: "Buka Tautan" };
  }
  const digits = raw.replace(/[^\d+]/g, "");
  const cleanDigits = digits.replace(/^\+/, "");
  if (/^(08|628|8)\d{7,12}$/.test(cleanDigits)) {
    const waNum = cleanDigits.startsWith("0")
      ? `62${cleanDigits.slice(1)}`
      : cleanDigits.startsWith("8")
      ? `62${cleanDigits}`
      : cleanDigits;
    const text = encodeURIComponent(`Assalamu'alaikum, saya tertarik dengan info lowongan "${judul}" yang dibagikan di Gencar. Apakah masih tersedia?`);
    return { kind: "wa", href: `https://wa.me/${waNum}?text=${text}`, label: "Hubungi WA" };
  }
  return { kind: "text", href: null, label: "Salin Kontak" };
}

function notifyLowonganRefresh() {
  try {
    window.dispatchEvent(new CustomEvent("lowongan:refresh"));
  } catch {
    // ignore
  }
}

export default function MemberLowonganPanel({ mode = "member" }: { mode?: "member" | "admin" }) {
  const { user } = useAuth();
  const isAdmin = ["admin_daerah", "admin_desa", "admin_kelompok"].includes(user?.role ?? "");

  const [items, setItems] = useState<LowonganItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filter, Tabs, Sort & Search
  const [viewTab, setViewTab] = useState<ViewTab>("all");
  const [selectedTipe, setSelectedTipe] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("newest");

  // Modals & Feedback
  const [showPostModal, setShowPostModal] = useState(false);
  const [editingItem, setEditingItem] = useState<LowonganItem | null>(null);
  const [detailItem, setDetailItem] = useState<LowonganItem | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [takedownId, setTakedownId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);

  const defaultDateStr = useMemo(() => {
    const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000 + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }, []);

  const minDateStr = useMemo(() => getTodayJakartaStr(), []);
  const maxDateStr = useMemo(() => {
    const d = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000 + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }, []);

  const [formData, setFormData] = useState({
    judul: "",
    pemberi: "",
    tipe: "part_time" as LowonganTipe,
    lokasi: "",
    kontak: "",
    expiresAt: defaultDateStr,
    deskripsi: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMsg({ text, type });
    setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const loadLowongan = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const queryParams = new URLSearchParams();
      if (isAdmin) {
        queryParams.set("includeHidden", "1");
      }
      queryParams.set("limit", "50");

      const res = await apiFetch<{ data: LowonganItem[] }>(`/api/lowongan?${queryParams.toString()}`);
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal memuat lowongan");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadLowongan();
  }, [loadLowongan]);

  // Counters
  const activeCount = useMemo(() => items.filter((i) => i.hidden === 0).length, [items]);
  const myItemsCount = useMemo(() => items.filter((i) => i.isOwner).length, [items]);
  const myActiveCount = useMemo(() => items.filter((i) => i.isOwner && i.hidden === 0).length, [items]);
  const hiddenCount = useMemo(() => items.filter((i) => i.hidden === 1).length, [items]);
  const reportedActiveCount = useMemo(
    () => items.filter((i) => i.hidden === 0 && (i.reportCount || 0) > 0).length,
    [items]
  );

  // Client-side filtering + sorting
  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (viewTab === "all" && item.hidden === 1 && !(item.isOwner && !isAdmin)) {
        return false;
      }
      if (viewTab === "mine" && !item.isOwner) return false;
      if (viewTab === "moderation" && item.hidden !== 1 && (item.reportCount || 0) === 0) return false;

      if (selectedTipe !== "all" && item.tipe !== selectedTipe) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inJudul = item.judul.toLowerCase().includes(q);
        const inPemberi = item.pemberi.toLowerCase().includes(q);
        const inLokasi = item.lokasi.toLowerCase().includes(q);
        const inDeskripsi = item.deskripsi.toLowerCase().includes(q);
        const inAuthor = (item.authorName || "").toLowerCase().includes(q);
        if (!inJudul && !inPemberi && !inLokasi && !inDeskripsi && !inAuthor) return false;
      }
      return true;
    });

    if (sortMode === "expiring") {
      return [...list].sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
    }
    return list;
  }, [items, viewTab, selectedTipe, searchQuery, sortMode, isAdmin]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormData({
      judul: "",
      pemberi: "",
      tipe: "part_time",
      lokasi: "",
      kontak: "",
      expiresAt: defaultDateStr,
      deskripsi: "",
    });
    setFormErrors({});
    setShowPostModal(true);
  };

  const openEditModal = (item: LowonganItem) => {
    setEditingItem(item);
    setFormData({
      judul: item.judul,
      pemberi: item.pemberi,
      tipe: item.tipe as LowonganTipe,
      lokasi: item.lokasi,
      kontak: item.kontak,
      expiresAt: expiresAtToWibDateStr(item.expiresAt, defaultDateStr),
      deskripsi: item.deskripsi,
    });
    setFormErrors({});
    setDetailItem(null);
    setShowPostModal(true);
  };

  const handleShare = async (item: LowonganItem) => {
    const tipeObj = TIPE_OPTIONS.find((t) => t.value === item.tipe);
    const tipeLabel = tipeObj ? tipeObj.label : item.tipe;
    const shareText = `💼 *${item.judul}* (${tipeLabel})\n🏢 ${item.pemberi}\n📍 ${item.lokasi}\n📞 Kontak: ${item.kontak}\n\n${item.deskripsi}\n\n_Dibagikan dari Komunitas Muda-Mudi Cengkareng (Gencar)_`;

    if (navigator.share) {
      try {
        await navigator.share({ title: item.judul, text: shareText });
        showToast("Lowongan berhasil dibagikan!");
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(item.id);
      showToast("Teks lowongan disalin ke clipboard!");
      setTimeout(() => setCopiedId(null), 3000);
    } catch {
      showToast("Gagal menyalin teks", "error");
    }
  };

  const handleCopyContact = async (item: LowonganItem) => {
    try {
      await navigator.clipboard.writeText(item.kontak);
      setCopiedContactId(item.id);
      showToast("Kontak disalin ke clipboard!");
      setTimeout(() => setCopiedContactId(null), 2500);
    } catch {
      showToast("Gagal menyalin kontak", "error");
    }
  };

  const handlePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const parsed = lowonganCreateSchema.safeParse(formData);
    if (!parsed.success) {
      const errMap: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const path = issue.path[0];
        if (path && typeof path === "string") errMap[path] = issue.message;
      });
      setFormErrors(errMap);
      return;
    }

    setSubmitting(true);
    try {
      if (editingItem) {
        const res = await apiFetch<{ success: boolean; data: LowonganItem }>(`/api/lowongan/${editingItem.id}`, {
          method: "PATCH",
          body: JSON.stringify(formData),
        });
        if (res?.data) {
          setItems((prev) => prev.map((it) => (it.id === editingItem.id ? res.data : it)));
          setShowPostModal(false);
          setEditingItem(null);
          notifyLowonganRefresh();
          showToast("Info lowongan berhasil diperbarui!");
        }
      } else {
        const res = await apiFetch<{ success: boolean; pendingApproval?: boolean; data: LowonganItem }>("/api/lowongan", {
          method: "POST",
          body: JSON.stringify(formData),
        });
        if (res?.data) {
          setItems((prev) => [res.data, ...prev]);
          setShowPostModal(false);
          notifyLowonganRefresh();
          showToast(
            res?.pendingApproval
              ? "Lowongan berhasil dikirim! Menunggu persetujuan Admin Daerah sebelum tayang."
              : "Lowongan berhasil diposting dan langsung tayang!"
          );
        }
      }
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan lowongan", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReport = async () => {
    if (!reportingId) return;
    try {
      const res = await apiFetch<{ success: boolean; autoHidden: boolean }>("/api/lowongan/" + reportingId + "/report", {
        method: "POST",
      });
      if (res?.autoHidden) {
        if (!isAdmin) {
          setItems((prev) => prev.filter((i) => i.id !== reportingId));
        } else {
          loadLowongan();
        }
        notifyLowonganRefresh();
        showToast("Laporan diterima. Postingan telah disembunyikan otomatis.");
      } else {
        if (isAdmin) loadLowongan();
        notifyLowonganRefresh();
        showToast("Laporan berhasil dikirim ke pengurus.");
      }
    } catch (err: any) {
      showToast(err?.message || "Gagal mengirim laporan", "error");
    } finally {
      setReportingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingId) return;
    try {
      await apiFetch(`/api/lowongan/${deletingId}`, { method: "DELETE" });
      setItems((prev) => prev.filter((i) => i.id !== deletingId));
      if (detailItem?.id === deletingId) setDetailItem(null);
      notifyLowonganRefresh();
      showToast("Lowongan berhasil dihapus.");
    } catch (err: any) {
      showToast(err?.message || "Gagal menghapus lowongan", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmTakedown = async () => {
    if (!takedownId) return;
    try {
      await apiFetch(`/api/lowongan/${takedownId}/takedown`, { method: "POST" });
      setItems((prev) =>
        prev.map((i) => (i.id === takedownId ? { ...i, hidden: 1, hiddenReason: "admin" } : i))
      );
      if (detailItem?.id === takedownId) {
        setDetailItem((prev) => (prev ? { ...prev, hidden: 1, hiddenReason: "admin" } : null));
      }
      notifyLowonganRefresh();
      showToast("Postingan berhasil diturunkan.");
    } catch (err: any) {
      showToast(err?.message || "Gagal menurunkan postingan", "error");
    } finally {
      setTakedownId(null);
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await apiFetch(`/api/lowongan/${id}/restore`, { method: "POST" });
      setItems((prev) =>
        prev.map((i) => (i.id === id ? { ...i, hidden: 0, hiddenReason: null, reportCount: 0 } : i))
      );
      if (detailItem?.id === id) {
        setDetailItem((prev) => (prev ? { ...prev, hidden: 0, hiddenReason: null, reportCount: 0 } : null));
      }
      notifyLowonganRefresh();
      showToast("Postingan berhasil dipulihkan.");
    } catch (err: any) {
      showToast(err?.message || "Gagal memulihkan postingan", "error");
    }
  };

  return (
    <div id="tour-member-lowongan" className="card" style={{ display: "grid", gap: 14 }}>
      {/* Toast alert */}
      {toastMsg && (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: toastMsg.type === "success" ? "#ecfdf5" : "#fef2f2",
            color: toastMsg.type === "success" ? "#065f46" : "#991b1b",
            border: `1px solid ${toastMsg.type === "success" ? "#a7f3d0" : "#fecaca"}`,
          }}
        >
          {toastMsg.type === "success" ? <Check size={16} /> : <AlertCircle size={16} />}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Admin KPI Strip */}
      {mode === "admin" && isAdmin && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: "1px solid var(--line)", background: "#f8fafc" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Loker Aktif</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--ink)", marginTop: 2 }}>{activeCount}</div>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: "1px solid #fecaca", background: hiddenCount > 0 ? "#fef2f2" : "#f8fafc" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: hiddenCount > 0 ? "#b91c1c" : "var(--muted)" }}>Disembunyikan</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: hiddenCount > 0 ? "#dc2626" : "var(--ink)", marginTop: 2 }}>{hiddenCount}</div>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: "1px solid #fed7aa", background: reportedActiveCount > 0 ? "#fff7ed" : "#f8fafc" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: reportedActiveCount > 0 ? "#c2410c" : "var(--muted)" }}>Ada Laporan Aktif</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: reportedActiveCount > 0 ? "#ea580c" : "var(--ink)", marginTop: 2 }}>{reportedActiveCount}</div>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              background: "linear-gradient(135deg, #4f46e5, #06b6d4)",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              boxShadow: "0 3px 12px rgba(79, 70, 229, 0.25)",
            }}
          >
            <Briefcase size={18} color="#fff" />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--ink)", lineHeight: 1.15 }}>
              {mode === "admin" ? "Kelola & Moderasi Loker" : "Pekerjaan & Opportunity"}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>
              {activeCount} lowongan aktif se-Daerah
              {!isAdmin && ` · Kuota Anda ${myActiveCount}/5`}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={openCreateModal}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px" }}
        >
          <Plus size={15} />
          <span>Posting Loker</span>
        </button>
      </div>

      {/* View Tabs */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
        <button
          type="button"
          className={`chip ${viewTab === "all" ? "active" : ""}`}
          onClick={() => setViewTab("all")}
        >
          Semua Aktif ({activeCount})
        </button>
        <button
          type="button"
          className={`chip ${viewTab === "mine" ? "active" : ""}`}
          onClick={() => setViewTab("mine")}
        >
          Postingan Saya ({myItemsCount})
        </button>
        {isAdmin && (
          <button
            type="button"
            className={`chip ${viewTab === "moderation" ? "active" : ""}`}
            onClick={() => setViewTab("moderation")}
            style={
              viewTab !== "moderation" && hiddenCount + reportedActiveCount > 0
                ? { borderColor: "#fca5a5", color: "#dc2626", background: "#fef2f2" }
                : undefined
            }
          >
            <ShieldAlert size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
            Moderasi ({hiddenCount + reportedActiveCount})
          </button>
        )}
      </div>

      {/* Filter Chips, Search Bar & Sort */}
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 2 }}>
          <button
            type="button"
            className={`chip ${selectedTipe === "all" ? "active" : ""}`}
            onClick={() => setSelectedTipe("all")}
          >
            Semua Tipe
          </button>
          {TIPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`chip ${selectedTipe === opt.value ? "active" : ""}`}
              onClick={() => setSelectedTipe(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1 1 200px", minWidth: 0 }}>
            <Search
              size={15}
              color="var(--muted)"
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
            />
            <input
              type="text"
              placeholder="Cari judul, perusahaan, lokasi, pengirim..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "7px 28px 7px 32px",
                fontSize: 12,
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "#f8fafc",
                color: "var(--ink)",
                outline: "none",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian"
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  padding: 2,
                }}
              >
                <X size={14} color="var(--muted)" />
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setSortMode((s) => (s === "newest" ? "expiring" : "newest"))}
            style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, borderRadius: 999, padding: "6px 10px" }}
            title="Urutkan daftar lowongan"
          >
            <ArrowUpDown size={13} />
            <span>{sortMode === "newest" ? "Terbaru" : "Segera Berakhir"}</span>
          </button>
        </div>
      </div>

      {/* List Container */}
      <div style={{ display: "grid", gap: 10 }}>
        {loading && (
          <div style={{ textAlign: "center", padding: "24px 0", color: "var(--muted)", fontSize: 12 }}>
            Memuat daftar lowongan...
          </div>
        )}

        {errorMsg && !loading && (
          <div style={{ textAlign: "center", padding: "16px 0", color: "#ef4444", fontSize: 12 }}>
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={loadLowongan} style={{ marginTop: 6 }}>
              Coba Lagi
            </button>
          </div>
        )}

        {!loading && !errorMsg && filteredItems.length === 0 && (
          <div className="lp-empty-card" style={{ padding: "24px 16px", textAlign: "center" }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "#f1f5f9", display: "grid", placeItems: "center", margin: "0 auto 8px" }}>
              <Briefcase size={22} color="#94a3b8" />
            </div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "var(--ink)" }}>
              {viewTab === "moderation"
                ? "Tidak ada loker yang perlu dimoderasi"
                : viewTab === "mine"
                ? "Anda belum memposting lowongan"
                : "Belum ada lowongan sesuai filter"}
            </div>
            <div style={{ fontSize: 11, color: "var(--muted)", maxWidth: 280, margin: "2px auto 12px" }}>
              {viewTab === "moderation"
                ? "Semua postingan lowongan saat ini aman dan aktif."
                : "Punya info pekerjaan atau kerja sampingan untuk sesama anggota? Bagikan di sini!"}
            </div>
            {viewTab !== "moderation" && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCreateModal}
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Plus size={14} />
                <span>Posting Lowongan</span>
              </button>
            )}
          </div>
        )}

        {!loading &&
          !errorMsg &&
          filteredItems.map((item) => {
            const tipeObj = TIPE_OPTIONS.find((t) => t.value === item.tipe);
            const remaining = getDaysRemaining(item.expiresAt);
            const isHidden = item.hidden === 1;
            const kontakAction = parseKontakAction(item.kontak, item.judul);
            const isLongDesc = item.deskripsi.length > 180;
            const previewDesc = isLongDesc ? `${item.deskripsi.slice(0, 180).trim()}…` : item.deskripsi;
            const postedAgo = formatRelativeTime(item.createdAt);

            return (
              <div
                key={item.id}
                style={{
                  padding: "14px",
                  borderRadius: 14,
                  border: isHidden ? "1px dashed #f87171" : "1px solid var(--line)",
                  background: isHidden ? "#fef2f2" : "#fff",
                  opacity: isHidden ? 0.85 : 1,
                  display: "grid",
                  gap: 10,
                }}
              >
                {/* Header row of card */}
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0, flex: "1 1 200px" }}>
                    <button
                      type="button"
                      onClick={() => setDetailItem(item)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        textAlign: "left",
                        fontSize: 15,
                        fontWeight: 800,
                        color: "var(--ink)",
                        lineHeight: 1.3,
                        cursor: "pointer",
                      }}
                    >
                      {item.judul}
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--muted)", marginTop: 3, flexWrap: "wrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600, color: "var(--ink)" }}>
                        <Building size={12} /> {item.pemberi}
                      </span>
                      <span>•</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <MapPin size={12} /> {item.lokasi}
                      </span>
                      {postedAgo && (
                        <>
                          <span>•</span>
                          <span>{postedAgo}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Pills */}
                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <span className={`pill ${tipeObj?.pillClass || "pill-slate"}`} style={{ fontSize: 10 }}>
                      {tipeObj?.label || item.tipe}
                    </span>
                    {item.isAuthorAdmin && (
                      <span className="pill pill-emerald" style={{ fontSize: 10 }}>
                        Info Pengurus
                      </span>
                    )}
                    {isHidden && isAdmin && (
                      <span className="pill pill-red" style={{ fontSize: 10 }}>
                        {item.hiddenReason === "auto_report"
                          ? `Auto-hide · ${item.reportCount ?? 0} laporan`
                          : "Diturunkan pengurus"}
                      </span>
                    )}
                    {!isHidden && isAdmin && (item.reportCount ?? 0) > 0 && (
                      <span className="pill pill-amber" style={{ fontSize: 10 }}>
                        {item.reportCount} laporan
                      </span>
                    )}
                    {isHidden && !isAdmin && item.isOwnHidden && (
                      <span className="pill pill-amber" style={{ fontSize: 10 }}>
                        Tersembunyi
                      </span>
                    )}
                  </div>
                </div>

                {/* Deskripsi */}
                <div style={{ fontSize: 12.5, color: "var(--ink)", lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {previewDesc}
                  {isLongDesc && (
                    <button
                      type="button"
                      onClick={() => setDetailItem(item)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--primary)",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                        marginLeft: 6,
                        padding: 0,
                      }}
                    >
                      Lihat selengkapnya
                    </button>
                  )}
                </div>

                {/* Meta row: Author & Expiry */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 11, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--primary)", fontWeight: 700 }}>
                      <Phone size={12} />
                      <span>{item.kontak}</span>
                    </span>
                    {item.authorName && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "var(--muted)" }}>
                        <UserCheck size={11} /> {item.authorName}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 4, color: remaining.isUrgent ? "#dc2626" : "var(--muted)", fontWeight: remaining.isUrgent ? 800 : 600 }}>
                    <Clock size={12} />
                    <span>{remaining.text}</span>
                  </div>
                </div>

                {/* Actions Footer */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
                  {/* Primary Contact CTA */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {kontakAction.href ? (
                      <a
                        href={kontakAction.href}
                        target={kontakAction.kind === "email" ? undefined : "_blank"}
                        rel={kontakAction.kind === "email" ? undefined : "noopener noreferrer"}
                        className="btn btn-primary btn-sm"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          padding: "5px 10px",
                          textDecoration: "none",
                          background: kontakAction.kind === "wa" ? "#16a34a" : undefined,
                          borderColor: kontakAction.kind === "wa" ? "#16a34a" : undefined,
                        }}
                      >
                        {kontakAction.kind === "wa" ? (
                          <MessageCircle size={13} />
                        ) : kontakAction.kind === "email" ? (
                          <Mail size={13} />
                        ) : (
                          <ExternalLink size={13} />
                        )}
                        <span>{kontakAction.label}</span>
                      </a>
                    ) : null}

                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleCopyContact(item)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px" }}
                      title="Salin kontak"
                    >
                      {copiedContactId === item.id ? <Check size={13} color="#059669" /> : <Copy size={13} />}
                      <span>{copiedContactId === item.id ? "Disalin" : "Salin Kontak"}</span>
                    </button>
                  </div>

                  {/* Secondary Actions */}
                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setDetailItem(item)}
                      style={{ fontSize: 11, padding: "4px 8px" }}
                    >
                      Detail
                    </button>

                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleShare(item)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px" }}
                    >
                      {copiedId === item.id ? <Check size={13} color="#059669" /> : <Share2 size={13} />}
                      <span>{copiedId === item.id ? "Tersalin" : "Bagikan"}</span>
                    </button>

                    {(item.isOwner || isAdmin) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditModal(item)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px", color: "#2563eb" }}
                      >
                        <Pencil size={13} />
                        <span>Edit</span>
                      </button>
                    )}

                    {!item.isOwner && !isAdmin && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setReportingId(item.id)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px", color: "#64748b" }}
                      >
                        <Flag size={13} />
                        <span>Laporkan</span>
                      </button>
                    )}

                    {isAdmin && (
                      <>
                        {isHidden ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleRestore(item.id)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px", color: "#059669" }}
                          >
                            <RotateCcw size={13} />
                            <span>{(item.hiddenReason as string | null) === "pending_approval" ? "Setujui" : "Pulihkan"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setTakedownId(item.id)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px", color: "#ea580c" }}
                          >
                            <EyeOff size={13} />
                            <span>Turunkan</span>
                          </button>
                        )}
                      </>
                    )}

                    {(item.isOwner || isAdmin) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setDeletingId(item.id)}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, padding: "4px 8px", color: "#ef4444" }}
                      >
                        <Trash2 size={13} />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {/* ── MODAL: Detail Lowongan ── */}
      {detailItem && (() => {
        const tipeObj = TIPE_OPTIONS.find((t) => t.value === detailItem.tipe);
        const remaining = getDaysRemaining(detailItem.expiresAt);
        const kontakAction = parseKontakAction(detailItem.kontak, detailItem.judul);
        return (
          <div
            className="modal-backdrop"
            onClick={() => setDetailItem(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.5)",
              display: "grid",
              placeItems: "center",
              zIndex: 1000,
              padding: 16,
              backdropFilter: "blur(4px)",
            }}
          >
            <div
              className="modal"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "#fff",
                borderRadius: 16,
                maxWidth: 520,
                width: "100%",
                maxHeight: "90vh",
                overflowY: "auto",
                padding: 20,
                display: "grid",
                gap: 14,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className={`pill ${tipeObj?.pillClass || "pill-slate"}`} style={{ fontSize: 10 }}>
                      {tipeObj?.label || detailItem.tipe}
                    </span>
                    {detailItem.isAuthorAdmin && (
                      <span className="pill pill-emerald" style={{ fontSize: 10 }}>Info Pengurus</span>
                    )}
                    <span className={`pill ${remaining.isUrgent ? "pill-red" : "pill-slate"}`} style={{ fontSize: 10 }}>
                      {remaining.text}
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "var(--ink)", lineHeight: 1.25 }}>
                    {detailItem.judul}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} color="var(--muted)" />
                </button>
              </div>

              <div style={{ display: "grid", gap: 6, padding: "10px 12px", borderRadius: 12, background: "#f8fafc", border: "1px solid var(--line)", fontSize: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Building size={14} color="var(--muted)" />
                  <strong>{detailItem.pemberi}</strong>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)" }}>
                  <MapPin size={14} />
                  <span>{detailItem.lokasi}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--primary)", fontWeight: 700 }}>
                  <Phone size={14} />
                  <span>{detailItem.kontak}</span>
                </div>
                {detailItem.authorName && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 11 }}>
                    <UserCheck size={13} />
                    <span>Diposting oleh {detailItem.authorName}{formatRelativeTime(detailItem.createdAt) ? ` · ${formatRelativeTime(detailItem.createdAt)}` : ""}</span>
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: "var(--ink)", marginBottom: 6 }}>Deskripsi & Persyaratan</div>
                <div style={{ fontSize: 13, color: "var(--ink)", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {detailItem.deskripsi}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {kontakAction.href && (
                    <a
                      href={kontakAction.href}
                      target={kontakAction.kind === "email" ? undefined : "_blank"}
                      rel={kontakAction.kind === "email" ? undefined : "noopener noreferrer"}
                      className="btn btn-primary btn-sm"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        textDecoration: "none",
                        background: kontakAction.kind === "wa" ? "#16a34a" : undefined,
                        borderColor: kontakAction.kind === "wa" ? "#16a34a" : undefined,
                      }}
                    >
                      {kontakAction.kind === "wa" ? <MessageCircle size={14} /> : kontakAction.kind === "email" ? <Mail size={14} /> : <ExternalLink size={14} />}
                      <span>{kontakAction.label}</span>
                    </a>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopyContact(detailItem)} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Copy size={13} />
                    <span>Salin Kontak</span>
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleShare(detailItem)} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Share2 size={13} />
                    <span>Bagikan</span>
                  </button>
                </div>

                {(detailItem.isOwner || isAdmin) && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditModal(detailItem)} style={{ color: "#2563eb", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Pencil size={13} />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL: Posting / Edit Lowongan ── */}
      {showPostModal && (
        <div
          className="modal-backdrop"
          onClick={() => !submitting && setShowPostModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "grid",
            placeItems: "center",
            zIndex: 1000,
            padding: 16,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 16,
              maxWidth: 480,
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "20px",
              display: "grid",
              gap: 14,
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: "#eef2ff", display: "grid", placeItems: "center" }}>
                  <Briefcase size={16} color="#4f46e5" />
                </div>
                <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, color: "var(--ink)" }}>
                  {editingItem ? "Edit Info Lowongan" : "Posting Info Lowongan"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                disabled={submitting}
                style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4 }}
              >
                <X size={18} color="var(--muted)" />
              </button>
            </div>

            <form onSubmit={handlePostSubmit} style={{ display: "grid", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                  Judul Pekerjaan / Opportunity *
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Barista Kafe Sore, Desain Flyer Freelance"
                  value={formData.judul}
                  onChange={(e) => setFormData({ ...formData, judul: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: formErrors.judul ? "1px solid #ef4444" : "1px solid var(--line)",
                    outline: "none",
                  }}
                />
                {formErrors.judul && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.judul}</div>}
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                  Nama Pemberi / Perusahaan / Usaha *
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Kedai Kopi Nusantara / Usaha Mas Budi"
                  value={formData.pemberi}
                  onChange={(e) => setFormData({ ...formData, pemberi: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: formErrors.pemberi ? "1px solid #ef4444" : "1px solid var(--line)",
                    outline: "none",
                  }}
                />
                {formErrors.pemberi && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.pemberi}</div>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                    Tipe Pekerjaan *
                  </label>
                  <select
                    value={formData.tipe}
                    onChange={(e) => setFormData({ ...formData, tipe: e.target.value as LowonganTipe })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: 13,
                      borderRadius: 8,
                      border: formErrors.tipe ? "1px solid #ef4444" : "1px solid var(--line)",
                      background: "#fff",
                      outline: "none",
                    }}
                  >
                    {TIPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                    Lokasi *
                  </label>
                  <input
                    type="text"
                    placeholder="Cengkareng / Remote"
                    value={formData.lokasi}
                    onChange={(e) => setFormData({ ...formData, lokasi: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      fontSize: 13,
                      borderRadius: 8,
                      border: formErrors.lokasi ? "1px solid #ef4444" : "1px solid var(--line)",
                      outline: "none",
                    }}
                  />
                  {formErrors.lokasi && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.lokasi}</div>}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                  Kontak (WhatsApp / Email / Link Lamaran) *
                </label>
                <input
                  type="text"
                  placeholder="081234567890 atau email@contoh.com"
                  value={formData.kontak}
                  onChange={(e) => setFormData({ ...formData, kontak: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: formErrors.kontak ? "1px solid #ef4444" : "1px solid var(--line)",
                    outline: "none",
                  }}
                />
                <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>
                  Nomor WA, email, atau tautan akan otomatis menjadi tombol hubungi langsung.
                </div>
                {formErrors.kontak && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.kontak}</div>}
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                  Tanggal Berakhir Lowongan *
                </label>
                <input
                  type="date"
                  min={minDateStr}
                  max={maxDateStr}
                  value={formData.expiresAt}
                  onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: formErrors.expiresAt ? "1px solid #ef4444" : "1px solid var(--line)",
                    outline: "none",
                  }}
                />
                {formErrors.expiresAt && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.expiresAt}</div>}
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4, color: "var(--ink)" }}>
                  Deskripsi & Persyaratan *
                </label>
                <textarea
                  rows={4}
                  placeholder="Jelaskan detail pekerjaan, jam kerja, kisaran gaji/upah, syarat, dan cara melamar..."
                  value={formData.deskripsi}
                  onChange={(e) => setFormData({ ...formData, deskripsi: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    fontSize: 13,
                    borderRadius: 8,
                    border: formErrors.deskripsi ? "1px solid #ef4444" : "1px solid var(--line)",
                    outline: "none",
                    resize: "vertical",
                  }}
                />
                {formErrors.deskripsi && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 2 }}>{formErrors.deskripsi}</div>}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPostModal(false)} disabled={submitting}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                  {submitting ? "Menyimpan..." : editingItem ? "Simpan Perubahan" : "Posting Sekarang"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: Konfirmasi Laporkan ── */}
      {reportingId && (
        <div className="modal-backdrop" onClick={() => setReportingId(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 1000, padding: 16 }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, maxWidth: 360, width: "100%", padding: 18, display: "grid", gap: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Laporkan Postingan Ini?</h4>
            <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
              Laporkan jika info lowongan ini tidak valid, spam, atau melanggar norma. Jika menerima 3 laporan, postingan akan otomatis disembunyikan untuk ditinjau pengurus.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReportingId(null)}>Batal</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleConfirmReport} style={{ background: "#dc2626", borderColor: "#dc2626" }}>Laporkan</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Konfirmasi Hapus ── */}
      {deletingId && (
        <div className="modal-backdrop" onClick={() => setDeletingId(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 1000, padding: 16 }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, maxWidth: 360, width: "100%", padding: 18, display: "grid", gap: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Hapus Lowongan Ini?</h4>
            <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
              Postingan yang dihapus tidak dapat dikembalikan lagi.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeletingId(null)}>Batal</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleConfirmDelete} style={{ background: "#dc2626", borderColor: "#dc2626" }}>Hapus</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Konfirmasi Takedown (Admin) ── */}
      {takedownId && (
        <div className="modal-backdrop" onClick={() => setTakedownId(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 1000, padding: 16 }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, maxWidth: 360, width: "100%", padding: 18, display: "grid", gap: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Turunkan Postingan Ini?</h4>
            <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
              Postingan akan disembunyikan dari seluruh anggota, namun pengurus masih bisa memulihkannya nanti.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTakedownId(null)}>Batal</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleConfirmTakedown} style={{ background: "#ea580c", borderColor: "#ea580c" }}>Turunkan</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
