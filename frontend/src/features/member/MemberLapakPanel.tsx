import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import Select from "../../components/Select";
import {
  Store,
  Search,
  Plus,
  MapPin,
  Tag,
  MessageCircle,
  Copy,
  Check,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  X,
  Upload,
  Loader2,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { uploadImageDirect } from "../../lib/storage";

export type LapakKategori = "kuliner" | "jasa" | "desain_foto" | "les_privat" | "fashion" | "lainnya";

export type LapakItem = {
  id: string;
  namaUsaha: string;
  kategori: LapakKategori;
  deskripsi: string;
  hargaMulai: string | null;
  lokasi: string;
  kontak: string;
  foto: string | null;
  authorId: string | null;
  authorName: string | null;
  authorRole: string | null;
  hidden: number;
  createdAt: string | null;
  updatedAt: string | null;
  isOwner: boolean;
};

const KATEGORI_LIST: { value: LapakKategori; label: string; bg: string; fg: string }[] = [
  { value: "kuliner", label: "Kuliner", bg: "#fef3c7", fg: "#b45309" },
  { value: "jasa", label: "Jasa & Servis", bg: "#dbeafe", fg: "#1d4ed8" },
  { value: "desain_foto", label: "Desain & Foto", bg: "#f3e8ff", fg: "#7e22ce" },
  { value: "les_privat", label: "Les Privat", bg: "#dcfce7", fg: "#15803d" },
  { value: "fashion", label: "Fashion", bg: "#fce7f3", fg: "#be185d" },
  { value: "lainnya", label: "Lainnya", bg: "#f1f5f9", fg: "#475569" },
];

const FIELD_INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  padding: "9px 12px",
  fontSize: 13,
  borderRadius: 10,
  border: "1px solid var(--line, #e2e8f0)",
  background: "#fff",
  color: "var(--ink, #0f172a)",
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

const FIELD_LABEL_STYLE: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  marginBottom: 5,
  color: "var(--ink, #0f172a)",
};

function getKategoriMeta(k: string) {
  return KATEGORI_LIST.find((x) => x.value === k) ?? KATEGORI_LIST[KATEGORI_LIST.length - 1];
}

function buildContactAction(kontak: string, namaUsaha: string): { type: "wa" | "url" | "ig" | "copy"; href?: string; label: string } {
  const raw = kontak.trim();
  if (/^https?:\/\//i.test(raw)) {
    return { type: "url", href: raw, label: "Buka Link" };
  }
  if (/^@[a-zA-Z0-9._]{2,}$/.test(raw)) {
    return { type: "ig", href: `https://instagram.com/${raw.slice(1)}`, label: "Buka IG" };
  }
  const digits = raw.replace(/[^\d+]/g, "");
  const cleanDigits = digits.startsWith("+") ? digits.slice(1) : digits;
  if (/^(08|628|8)\d{7,13}$/.test(cleanDigits)) {
    const waNum = cleanDigits.startsWith("0") ? `62${cleanDigits.slice(1)}` : cleanDigits.startsWith("8") ? `62${cleanDigits}` : cleanDigits;
    const text = encodeURIComponent(`Halo, saya tertarik dengan ${namaUsaha} yang saya lihat di Lapak Warga Gencar.`);
    return { type: "wa", href: `https://wa.me/${waNum}?text=${text}`, label: "Chat WA" };
  }
  return { type: "copy", label: "Salin Kontak" };
}

export default function MemberLapakPanel({ mode = "member" }: { mode?: "member" | "admin" }) {
  const isAdmin = mode === "admin";
  const [items, setItems] = useState<LapakItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const [q, setQ] = useState("");
  const [kategori, setKategori] = useState<string>("semua");
  const [mineOnly, setMineOnly] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(isAdmin);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<LapakItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LapakItem | null>(null);

  // Form states
  const [namaUsaha, setNamaUsaha] = useState("");
  const [formKategori, setFormKategori] = useState<LapakKategori>("kuliner");
  const [hargaMulai, setHargaMulai] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [kontak, setKontak] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (kategori !== "semua") params.set("kategori", kategori);
      if (mineOnly) params.set("mine", "1");
      if (isAdmin && includeHidden) params.set("includeHidden", "1");
      const res = await apiFetch<{ data: LapakItem[] }>(`/api/lapak?${params.toString()}`);
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch (e: any) {
      setErr(e?.message || "Gagal memuat daftar lapak");
    } finally {
      setLoading(false);
    }
  }, [q, kategori, mineOnly, isAdmin, includeHidden]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 180);
    return () => clearTimeout(t);
  }, [load]);

  const activeCount = useMemo(() => items.filter((i) => i.hidden === 0).length, [items]);
  const hiddenCount = useMemo(() => items.filter((i) => i.hidden === 1).length, [items]);

  function openCreate() {
    setEditingItem(null);
    setNamaUsaha("");
    setFormKategori("kuliner");
    setHargaMulai("");
    setLokasi("");
    setKontak("");
    setDeskripsi("");
    setFoto(null);
    setFormErr(null);
    setFormOpen(true);
  }

  function openEdit(item: LapakItem) {
    setEditingItem(item);
    setNamaUsaha(item.namaUsaha);
    setFormKategori(item.kategori);
    setHargaMulai(item.hargaMulai || "");
    setLokasi(item.lokasi);
    setKontak(item.kontak);
    setDeskripsi(item.deskripsi);
    setFoto(item.foto || null);
    setFormErr(null);
    setDetailItem(null);
    setFormOpen(true);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFormErr("Ukuran foto maksimal 5 MB");
      return;
    }
    setUploadingFoto(true);
    setFormErr(null);
    try {
      const uploaded = await uploadImageDirect(file);
      setFoto(uploaded.viewUrl);
    } catch (ex: any) {
      setFormErr(ex?.message || "Gagal mengunggah foto");
    } finally {
      setUploadingFoto(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    if (namaUsaha.trim().length < 2) { setFormErr("Nama usaha/jasa wajib diisi"); return; }
    if (lokasi.trim().length < 2) { setFormErr("Lokasi/area layanan wajib diisi"); return; }
    if (kontak.trim().length < 5) { setFormErr("Kontak WA/HP/IG wajib diisi"); return; }
    if (deskripsi.trim().length < 5) { setFormErr("Deskripsi singkat wajib diisi"); return; }

    setSaving(true);
    try {
      const payload = {
        namaUsaha: namaUsaha.trim(),
        kategori: formKategori,
        hargaMulai: hargaMulai.trim() || null,
        lokasi: lokasi.trim(),
        kontak: kontak.trim(),
        deskripsi: deskripsi.trim(),
        foto: foto || null,
      };
      if (editingItem) {
        await apiFetch(`/api/lapak/${editingItem.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        showToast("Lapak berhasil diperbarui.");
      } else {
        const res = await apiFetch<{ id: string; ok: boolean; pendingApproval?: boolean }>("/api/lapak", { method: "POST", body: JSON.stringify(payload) });
        showToast(res?.pendingApproval ? "Lapak dikirim! Menunggu persetujuan Admin Daerah sebelum tayang." : "Lapak baru berhasil ditayangkan!");
      }
      setFormOpen(false);
      void load();
    } catch (ex: any) {
      setFormErr(ex?.message || "Gagal menyimpan lapak");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: LapakItem) {
    if (!window.confirm(`Hapus lapak "${item.namaUsaha}"?`)) return;
    try {
      await apiFetch(`/api/lapak/${item.id}`, { method: "DELETE" });
      if (detailItem?.id === item.id) setDetailItem(null);
      showToast("Lapak berhasil dihapus.");
      void load();
    } catch (ex: any) {
      showToast(ex?.message || "Gagal menghapus lapak", "error");
    }
  }

  async function handleToggleHide(item: LapakItem) {
    try {
      await apiFetch(`/api/lapak/${item.id}/toggle-hide`, { method: "POST" });
      showToast(item.hidden ? "Lapak disetujui & ditayangkan!" : "Lapak disembunyikan.");
      void load();
    } catch (ex: any) {
      showToast(ex?.message || "Gagal mengubah status tampil", "error");
    }
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    showToast("Kontak disalin ke clipboard.");
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  return (
    <div className="card" style={{ display: "grid", gap: 14 }}>
      {/* Toast */}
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
          {toastMsg.type === "success" ? <Check size={15} /> : <AlertCircle size={15} />}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Admin KPI Strip */}
      {isAdmin && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: "1px solid var(--line)", background: "rgba(180,120,80,0.04)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Lapak Tayang</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "#059669", marginTop: 2 }}>{activeCount}</div>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: `1px solid ${hiddenCount > 0 ? "#fecaca" : "var(--line)"}`, background: hiddenCount > 0 ? "#fef2f2" : "rgba(180,120,80,0.04)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: hiddenCount > 0 ? "#b91c1c" : "var(--muted)" }}>Disembunyikan</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: hiddenCount > 0 ? "#dc2626" : "var(--ink)", marginTop: 2 }}>{hiddenCount}</div>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: 12, border: "1px solid var(--line)", background: "rgba(180,120,80,0.04)" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Total Terdaftar</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--ink)", marginTop: 2 }}>{items.length}</div>
          </div>
        </div>
      )}

      {/* Header row (matches MemberLowonganPanel) */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 11,
              background: "linear-gradient(135deg, #047857, #0d9488)",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              boxShadow: "0 3px 10px rgba(4, 120, 87, 0.22)",
            }}
          >
            <Store size={18} color="#fff" />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: "var(--ink)", lineHeight: 1.2 }}>
              {isAdmin ? "Kelola & Moderasi Lapak Warga" : "Direktori Usaha & Jasa Warga"}
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)" }}>
              {activeCount} lapak aktif se-Daerah
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={openCreate}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10 }}
        >
          <Plus size={15} /> Pasang Lapak
        </button>
      </div>

      {/* Search + Filters */}
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ position: "relative" }}>
          <Search
            size={15}
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari kuliner, servis, les privat, lokasi..."
            style={{
              ...FIELD_INPUT_STYLE,
              height: 40,
              paddingLeft: 36,
              paddingRight: q ? 32 : 12,
            }}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="Hapus pencarian"
              style={{
                position: "absolute",
                right: 8,
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                color: "var(--muted)",
                cursor: "pointer",
                padding: 4,
                display: "grid",
                placeItems: "center",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            onClick={() => setKategori("semua")}
            style={{
              cursor: "pointer",
              borderRadius: 999,
              padding: "5px 12px",
              fontSize: 12,
              fontWeight: 700,
              border: kategori === "semua" ? "1px solid #047857" : "1px solid var(--line, #e2e8f0)",
              background: kategori === "semua" ? "#ecfdf5" : "#fff",
              color: kategori === "semua" ? "#047857" : "var(--muted)",
            }}
          >
            Semua
          </button>
          {KATEGORI_LIST.map((k) => {
            const active = kategori === k.value;
            return (
              <button
                key={k.value}
                type="button"
                onClick={() => setKategori(k.value)}
                style={{
                  cursor: "pointer",
                  borderRadius: 999,
                  padding: "5px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  border: active ? `1px solid ${k.fg}` : "1px solid var(--line, #e2e8f0)",
                  background: active ? k.bg : "#fff",
                  color: active ? k.fg : "var(--muted)",
                }}
              >
                {k.label}
              </button>
            );
          })}

          <div style={{ display: "flex", gap: 6, marginLeft: "auto", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setMineOnly((v) => !v)}
              style={{
                cursor: "pointer",
                borderRadius: 999,
                padding: "5px 12px",
                fontSize: 12,
                fontWeight: 700,
                border: mineOnly ? "1px solid #d97706" : "1px solid var(--line, #e2e8f0)",
                background: mineOnly ? "#fef3c7" : "#fff",
                color: mineOnly ? "#b45309" : "var(--muted)",
              }}
            >
              Lapak Saya
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIncludeHidden((v) => !v)}
                style={{
                  cursor: "pointer",
                  borderRadius: 999,
                  padding: "5px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  border: includeHidden ? "1px solid #dc2626" : "1px solid var(--line, #e2e8f0)",
                  background: includeHidden ? "#fef2f2" : "#fff",
                  color: includeHidden ? "#b91c1c" : "var(--muted)",
                }}
              >
                {includeHidden ? "Termasuk Disembunyikan" : "Hanya Tayang"}
              </button>
            )}
          </div>
        </div>
      </div>

      {err && (
        <div style={{ padding: "10px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
          {err}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
          Memuat direktori lapak warga...
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: 32, textAlign: "center", display: "grid", gap: 10, justifyItems: "center", borderRadius: 14, border: "1px dashed var(--line, #e2e8f0)" }}>
          <Store size={32} style={{ color: "var(--muted)", opacity: 0.6 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Belum ada lapak usaha atau jasa</div>
          <div className="muted" style={{ fontSize: 13, maxWidth: 360 }}>
            Punya usaha kuliner, jasa desain, servis, atau les privat? Pasang lapakmu agar sesama warga Cengkareng bisa saling dukung!
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={14} /> Pasang Lapak Pertama
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {items.map((item) => {
            const kat = getKategoriMeta(item.kategori);
            const cta = buildContactAction(item.kontak, item.namaUsaha);
            const canManage = item.isOwner || isAdmin;
            return (
              <div
                key={item.id}
                style={{
                  borderRadius: 16,
                  border: "1px solid var(--line, #e2e8f0)",
                  background: "#fff",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  opacity: item.hidden ? 0.68 : 1,
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
                }}
              >
                {/* Photo / Header visual */}
                <div
                  onClick={() => setDetailItem(item)}
                  style={{
                    height: 142,
                    background: item.foto ? "#0f172a" : `linear-gradient(135deg, ${kat.bg} 0%, #ffffff 100%)`,
                    position: "relative",
                    cursor: "pointer",
                    display: "grid",
                    placeItems: "center",
                    overflow: "hidden",
                    borderBottom: "1px solid var(--line, #e2e8f0)",
                  }}
                >
                  {item.foto ? (
                    <img
                      src={item.foto}
                      alt={item.namaUsaha}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <div style={{ display: "grid", placeItems: "center", gap: 6, color: kat.fg, opacity: 0.78 }}>
                      <Store size={28} />
                      <span style={{ fontSize: 11, fontWeight: 700 }}>{kat.label}</span>
                    </div>
                  )}
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      background: kat.bg,
                      color: kat.fg,
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: 999,
                      boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
                    }}
                  >
                    {kat.label}
                  </span>
                  {item.hidden === 1 && (
                    <span
                      style={{
                        position: "absolute",
                        top: 10,
                        right: 10,
                        background: "#fee2e2",
                        color: "#991b1b",
                        fontSize: 11,
                        fontWeight: 800,
                        padding: "3px 9px",
                        borderRadius: 999,
                      }}
                    >
                      {isAdmin ? "Menunggu Approval" : "Menunggu Approval Admin Daerah"}
                    </span>
                  )}
                </div>

                {/* Body */}
                <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 7, flex: 1 }}>
                  <h3
                    onClick={() => setDetailItem(item)}
                    style={{ margin: 0, fontSize: 14.5, fontWeight: 800, cursor: "pointer", lineHeight: 1.3, color: "var(--ink)" }}
                  >
                    {item.namaUsaha}
                  </h3>

                  {item.hargaMulai && (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 800, color: "#059669" }}>
                      <Tag size={12} /> {item.hargaMulai}
                    </div>
                  )}

                  <p
                    style={{
                      margin: 0,
                      fontSize: 12.5,
                      color: "var(--muted)",
                      lineHeight: 1.45,
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {item.deskripsi}
                  </p>

                  <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--muted)", marginTop: "auto", paddingTop: 4 }}>
                    <MapPin size={12} style={{ flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.lokasi}</span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    Oleh: <strong>{item.authorName || "Warga Gencar"}</strong>
                  </div>

                  {/* Action Footer */}
                  <div style={{ display: "flex", gap: 6, marginTop: 8, paddingTop: 10, borderTop: "1px solid var(--line, #e2e8f0)", alignItems: "center" }}>
                    {cta.href ? (
                      <a
                        href={cta.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, textDecoration: "none", fontSize: 12, borderRadius: 9 }}
                      >
                        {cta.type === "wa" ? <MessageCircle size={13} /> : <ExternalLink size={13} />}
                        {cta.label}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleCopy(item.id, item.kontak)}
                        style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, fontSize: 12, borderRadius: 9 }}
                      >
                        {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                        {copiedId === item.id ? "Tersalin!" : "Salin Kontak"}
                      </button>
                    )}

                    {cta.href && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="Salin Kontak"
                        onClick={() => handleCopy(item.id, item.kontak)}
                        style={{ padding: "6px 8px", borderRadius: 9 }}
                      >
                        {copiedId === item.id ? <Check size={13} color="#059669" /> : <Copy size={13} />}
                      </button>
                    )}

                    {canManage && (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" title="Edit" onClick={() => openEdit(item)} style={{ padding: "6px 8px", borderRadius: 9 }}>
                          <Pencil size={13} />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title={item.hidden ? "Tampilkan kembali" : "Sembunyikan"}
                            onClick={() => handleToggleHide(item)}
                            style={{ padding: "6px 8px", borderRadius: 9 }}
                          >
                            {item.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                          </button>
                        )}
                        <button type="button" className="btn btn-ghost btn-sm" title="Hapus" onClick={() => handleDelete(item)} style={{ padding: "6px 8px", borderRadius: 9, color: "#dc2626" }}>
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {detailItem && (
        <div
          onClick={() => setDetailItem(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(4px)",
            zIndex: 999,
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(500px, 100%)",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#fff",
              borderRadius: 18,
              overflow: "hidden",
              boxShadow: "0 20px 40px rgba(0,0,0,0.22)",
            }}
          >
            {detailItem.foto && (
              <img
                src={detailItem.foto}
                alt={detailItem.namaUsaha}
                style={{ width: "100%", maxHeight: 240, objectFit: "cover", display: "block" }}
              />
            )}
            <div style={{ padding: 20, display: "grid", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div>
                  <span
                    style={{
                      display: "inline-block",
                      background: getKategoriMeta(detailItem.kategori).bg,
                      color: getKategoriMeta(detailItem.kategori).fg,
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: 999,
                      marginBottom: 6,
                    }}
                  >
                    {getKategoriMeta(detailItem.kategori).label}
                  </span>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "var(--ink)" }}>{detailItem.namaUsaha}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4, color: "var(--muted)" }}
                >
                  <X size={18} />
                </button>
              </div>

              {detailItem.hargaMulai && (
                <div style={{ fontSize: 14, fontWeight: 800, color: "#059669", display: "flex", alignItems: "center", gap: 6 }}>
                  <Tag size={14} /> {detailItem.hargaMulai}
                </div>
              )}

              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--ink)" }}>{detailItem.deskripsi}</p>

              <div style={{ display: "grid", gap: 6, fontSize: 13, background: "rgba(180,120,80,0.06)", padding: 12, borderRadius: 12, border: "1px solid var(--line, #e2e8f0)" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <MapPin size={14} color="var(--muted)" /> <span>{detailItem.lokasi}</span>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <MessageCircle size={14} color="var(--muted)" /> <span>Kontak: <strong>{detailItem.kontak}</strong></span>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  Diposting oleh <strong>{detailItem.authorName || "Warga Gencar"}</strong>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                {(() => {
                  const cta = buildContactAction(detailItem.kontak, detailItem.namaUsaha);
                  return cta.href ? (
                    <a
                      href={cta.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary"
                      style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, textDecoration: "none", borderRadius: 10 }}
                    >
                      {cta.type === "wa" ? <MessageCircle size={15} /> : <ExternalLink size={15} />}
                      {cta.label}
                    </a>
                  ) : null;
                })()}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleCopy(detailItem.id, detailItem.kontak)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 10 }}
                >
                  {copiedId === detailItem.id ? <Check size={15} color="#059669" /> : <Copy size={15} />}
                  {copiedId === detailItem.id ? "Tersalin!" : "Salin Kontak"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {formOpen && (
        <div
          onClick={() => !saving && setFormOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(4px)",
            zIndex: 1000,
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            style={{
              width: "min(500px, 100%)",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#fff",
              borderRadius: 18,
              padding: 20,
              display: "grid",
              gap: 13,
              boxShadow: "0 20px 40px rgba(0,0,0,0.22)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 32, height: 32, borderRadius: 9, background: "#ecfdf5", display: "grid", placeItems: "center" }}>
                  <Store size={16} color="#047857" />
                </div>
                <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: "var(--ink)" }}>
                  {editingItem ? "Edit Lapak Usaha / Jasa" : "Pasang Lapak Warga"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                disabled={saving}
                style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4, color: "var(--muted)" }}
              >
                <X size={18} />
              </button>
            </div>

            {formErr && (
              <div style={{ padding: "8px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12.5 }}>
                {formErr}
              </div>
            )}

            <div>
              <label style={FIELD_LABEL_STYLE}>Nama Usaha / Jasa *</label>
              <input
                type="text"
                style={FIELD_INPUT_STYLE}
                value={namaUsaha}
                onChange={(e) => setNamaUsaha(e.target.value)}
                placeholder="Contoh: Dimsum Rumahan Cengkareng / Jasa Servis AC"
                required
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={FIELD_LABEL_STYLE}>Kategori *</label>
                <Select
                  value={formKategori}
                  onChange={(v) => setFormKategori(v as LapakKategori)}
                  ariaLabel="Kategori lapak"
                  searchable={KATEGORI_LIST.length >= 8}
                  options={KATEGORI_LIST.map((k) => ({ value: k.value, label: k.label }))}
                />
              </div>
              <div>
                <label style={FIELD_LABEL_STYLE}>Kisaran Harga (Opsional)</label>
                <input
                  type="text"
                  style={FIELD_INPUT_STYLE}
                  value={hargaMulai}
                  onChange={(e) => setHargaMulai(e.target.value)}
                  placeholder="Contoh: Mulai Rp 15.000"
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={FIELD_LABEL_STYLE}>Lokasi / Area Layanan *</label>
                <input
                  type="text"
                  style={FIELD_INPUT_STYLE}
                  value={lokasi}
                  onChange={(e) => setLokasi(e.target.value)}
                  placeholder="Contoh: Cengkareng Barat / Online"
                  required
                />
              </div>
              <div>
                <label style={FIELD_LABEL_STYLE}>Kontak WA / HP / IG *</label>
                <input
                  type="text"
                  style={FIELD_INPUT_STYLE}
                  value={kontak}
                  onChange={(e) => setKontak(e.target.value)}
                  placeholder="0812xxxx atau @instagram"
                  required
                />
              </div>
            </div>

            <div>
              <label style={FIELD_LABEL_STYLE}>Deskripsi Produk / Jasa *</label>
              <textarea
                rows={4}
                style={{ ...FIELD_INPUT_STYLE, resize: "vertical" }}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Jelaskan menu, layanan, jam operasional, atau cara pemesanan..."
                required
              />
            </div>

            <div>
              <label style={FIELD_LABEL_STYLE}>Foto Produk / Usaha (Opsional, maks 5 MB)</label>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleFileChange} style={{ display: "none" }} />
              {foto ? (
                <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", border: "1px solid var(--line, #e2e8f0)" }}>
                  <img src={foto} alt="Preview" style={{ width: "100%", maxHeight: 160, objectFit: "cover", display: "block" }} />
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setFoto(null)}
                    style={{ position: "absolute", top: 8, right: 8 }}
                  >
                    Hapus Foto
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={uploadingFoto}
                  onClick={() => fileRef.current?.click()}
                  style={{
                    width: "100%",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    borderRadius: 10,
                    border: "1px dashed var(--line, #cbd5e1)",
                    padding: "10px 14px",
                  }}
                >
                  {uploadingFoto ? <Loader2 size={15} className="spin" /> : <Upload size={15} />}
                  {uploadingFoto ? "Mengunggah foto..." : "Pilih Foto dari Perangkat"}
                </button>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} style={{ borderRadius: 10 }}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving || uploadingFoto} style={{ borderRadius: 10 }}>
                {saving ? "Menyimpan..." : editingItem ? "Simpan Perubahan" : "Tayangkan Lapak"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
