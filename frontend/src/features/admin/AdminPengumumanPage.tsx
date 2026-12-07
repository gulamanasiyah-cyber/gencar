import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Megaphone,
  Plus,
  Pin,
  Trash2,
  Pencil,
  Copy,
  Check,
  Vote,
  Eye,
  X,
  Clock,
  AlertCircle,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { Select } from "../../components/Select";
import type { PengumumanItem } from "../member/MemberPengumumanSection";

type AdminRole = "admin_daerah" | "admin_desa" | "admin_kelompok";

export default function AdminPengumumanPage({ role }: { role: AdminRole }) {
  const [items, setItems] = useState<PengumumanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<"all" | "pengumuman" | "polling" | "pinned">("all");
  const [desaOpts, setDesaOpts] = useState<{ id: number; nama: string }[]>([]);
  const [kelompokOpts, setKelompokOpts] = useState<{ id: number; nama: string; desaId: number }[]>([]);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PengumumanItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [tipe, setTipe] = useState<"pengumuman" | "polling">("pengumuman");
  const [judul, setJudul] = useState("");
  const [isi, setIsi] = useState("");
  const [kategori, setKategori] = useState<"info" | "penting" | "kegiatan">("info");
  const [pinned, setPinned] = useState(false);
  const [desaId, setDesaId] = useState<string>("all");
  const [kelompokId, setKelompokId] = useState<string>("all");
  const [expiresAt, setExpiresAt] = useState("");
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast((p) => (p?.text === text ? null : p)), 3500);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ data?: PengumumanItem[] }>("/api/pengumuman?includeExpired=1&limit=50");
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch (e: any) {
      showToast(e?.message || "Gagal memuat pengumuman", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
    apiFetch<{ desa?: { id: number; nama: string }[]; kelompok?: { id: number; nama: string; desaId: number }[] }>("/api/statistik/options")
      .then((res) => {
        setDesaOpts(res?.desa || []);
        setKelompokOpts(res?.kelompok || []);
      })
      .catch(() => {});
  }, [load]);

  const filteredKelompok = useMemo(() => {
    if (desaId === "all") return kelompokOpts;
    return kelompokOpts.filter((k) => String(k.desaId) === desaId);
  }, [kelompokOpts, desaId]);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (filterTab === "pengumuman") return it.tipe === "pengumuman";
      if (filterTab === "polling") return it.tipe === "polling";
      if (filterTab === "pinned") return it.pinned;
      return true;
    });
  }, [items, filterTab]);

  const openCreate = (initialTipe: "pengumuman" | "polling" = "pengumuman") => {
    setEditing(null);
    setTipe(initialTipe);
    setJudul("");
    setIsi("");
    setKategori("info");
    setPinned(false);
    setDesaId("all");
    setKelompokId("all");
    setExpiresAt("");
    setPollAllowMultiple(false);
    setPollOptions(["", ""]);
    setShowModal(true);
  };

  const openEdit = (item: PengumumanItem) => {
    setEditing(item);
    setTipe(item.tipe);
    setJudul(item.judul);
    setIsi(item.isi);
    setKategori(item.kategori);
    setPinned(item.pinned);
    setDesaId(item.desaId ? String(item.desaId) : "all");
    setKelompokId(item.kelompokId ? String(item.kelompokId) : "all");
    setExpiresAt(item.expiresAt ? new Date(Date.parse(item.expiresAt) + 7 * 3600000).toISOString().slice(0, 10) : "");
    setPollAllowMultiple(item.pollAllowMultiple);
    setPollOptions(item.pollOptions.length >= 2 ? item.pollOptions.map((o) => o.label) : ["", ""]);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (judul.trim().length < 3) return showToast("Judul minimal 3 karakter", "error");
    if (isi.trim().length < 5) return showToast("Isi minimal 5 karakter", "error");
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (tipe === "polling" && cleanOpts.length < 2) {
      return showToast("Polling minimal punya 2 pilihan jawaban", "error");
    }

    setSaving(true);
    try {
      const payload: any = {
        tipe,
        judul: judul.trim(),
        isi: isi.trim(),
        kategori,
        pinned,
        expiresAt: expiresAt || null,
      };
      if (tipe === "polling") {
        payload.pollAllowMultiple = pollAllowMultiple;
        payload.pollOptions = editing
          ? cleanOpts.map((label, idx) => ({ id: editing.pollOptions[idx]?.id || `opt_${idx + 1}`, label }))
          : cleanOpts;
      }
      if (!editing && role === "admin_daerah") {
        if (desaId !== "all") payload.desaId = Number(desaId);
        if (kelompokId !== "all") payload.kelompokId = Number(kelompokId);
      }

      if (editing) {
        await apiFetch(`/api/pengumuman/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        showToast("Berhasil diperbarui!");
      } else {
        await apiFetch("/api/pengumuman", { method: "POST", body: JSON.stringify(payload) });
        showToast(tipe === "polling" ? "Polling berhasil dipublikasikan!" : "Pengumuman berhasil dipublikasikan!");
      }
      setShowModal(false);
      void load();
    } catch (err: any) {
      showToast(err?.message || "Gagal menyimpan", "error");
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (item: PengumumanItem) => {
    try {
      await apiFetch(`/api/pengumuman/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ pinned: !item.pinned }),
      });
      void load();
      showToast(!item.pinned ? "Disematkan di atas Beranda." : "Sematan dilepas.");
    } catch (e: any) {
      showToast(e?.message || "Gagal mengubah pin", "error");
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      await apiFetch(`/api/pengumuman/${deletingId}`, { method: "DELETE" });
      setItems((prev) => prev.filter((x) => x.id !== deletingId));
      showToast("Berhasil dihapus.");
    } catch (e: any) {
      showToast(e?.message || "Gagal menghapus", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyWa = async (item: PengumumanItem) => {
    const lines = [
      item.tipe === "polling" ? `🗳️ *POLLING: ${item.judul}*` : `📢 *PENGUMUMAN: ${item.judul}*`,
      `📍 Sasaran: ${item.scopeLabel}`,
      "",
      item.isi,
    ];
    if (item.tipe === "polling" && item.pollResults.length > 0) {
      lines.push("", `*Hasil Sementara (${item.totalVoters} pemilih):*`);
      item.pollResults.forEach((o) => lines.push(`• ${o.label}: ${o.votes} suara (${o.percent}%)`));
    }
    lines.push("", "_Dibagikan dari Aplikasi Gencar_");
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedId(item.id);
      showToast("Teks disalin ke clipboard untuk WA!");
      setTimeout(() => setCopiedId(null), 2500);
    } catch {}
  };

  const totalPengumuman = items.filter((i) => i.tipe === "pengumuman").length;
  const totalPolling = items.filter((i) => i.tipe === "polling").length;
  const totalVotersAll = items.reduce((a, b) => a + b.totalVoters, 0);
  const totalReadsAll = items.reduce((a, b) => a + b.readCount, 0);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Header */}
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1>Papan Pengumuman &amp; Polling</h1>
          <div className="page-header-sub">
            Publikasikan info resmi dan polling interaktif yang tampil langsung di Beranda Member.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openCreate("polling")} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Vote size={15} /> Buat Polling
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreate("pengumuman")} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Plus size={15} /> Buat Pengumuman
          </button>
        </div>
      </div>

      {toast && (
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: toast.type === "success" ? "#ecfdf5" : "#fef2f2",
            color: toast.type === "success" ? "#065f46" : "#991b1b",
            border: `1px solid ${toast.type === "success" ? "#a7f3d0" : "#fecaca"}`,
          }}
        >
          {toast.type === "success" ? <Check size={15} /> : <AlertCircle size={15} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Pengumuman</div>
          <div style={{ fontSize: 22, fontWeight: 900, marginTop: 2 }}>{totalPengumuman}</div>
        </div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Polling</div>
          <div style={{ fontSize: 22, fontWeight: 900, marginTop: 2 }}>{totalPolling}</div>
        </div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Total Partisipasi Vote</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "var(--primary)", marginTop: 2 }}>{totalVotersAll}</div>
        </div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)" }}>Total Dibaca</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: "#15803d", marginTop: 2 }}>{totalReadsAll}</div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {[
          { k: "all", label: `Semua (${items.length})` },
          { k: "pengumuman", label: `Pengumuman (${totalPengumuman})` },
          { k: "polling", label: `Polling (${totalPolling})` },
          { k: "pinned", label: `Disematkan (${items.filter((i) => i.pinned).length})` },
        ].map((t) => (
          <button key={t.k} type="button" className={`chip ${filterTab === t.k ? "active" : ""}`} onClick={() => setFilterTab(t.k as any)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div style={{ display: "grid", gap: 12 }}>
        {loading && <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat pengumuman &amp; polling…</div>}

        {!loading && filteredItems.length === 0 && (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
            <Megaphone size={28} style={{ opacity: 0.4, marginBottom: 8 }} />
            <div style={{ fontWeight: 800, color: "var(--ink)", fontSize: 14 }}>Belum ada pengumuman atau polling</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>Buat pengumuman resmi atau polling pertama untuk tampil di Beranda Member.</div>
          </div>
        )}

        {!loading &&
          filteredItems.map((item) => (
            <div
              key={item.id}
              className="card"
              style={{
                padding: 16,
                display: "grid",
                gap: 10,
                borderColor: item.pinned ? "#fdba74" : undefined,
                background: item.pinned ? "#fffaf5" : "#fff",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {item.pinned && <span className="pill pill-amber" style={{ fontSize: 10 }}><Pin size={10} /> Disematkan</span>}
                    <span className={`pill ${item.tipe === "polling" ? "pill-primary" : item.kategori === "penting" ? "pill-red" : "pill-emerald"}`} style={{ fontSize: 10 }}>
                      {item.tipe === "polling" ? "Polling" : item.kategori === "penting" ? "Penting" : item.kategori === "kegiatan" ? "Kegiatan" : "Info"}
                    </span>
                    <span className="pill pill-slate" style={{ fontSize: 10 }}>{item.scopeLabel}</span>
                    {item.isClosed && <span className="pill pill-red" style={{ fontSize: 10 }}>Ditutup</span>}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>{item.judul}</div>
                </div>

                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopyWa(item)} style={{ fontSize: 11, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {copiedId === item.id ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                    <span>Salin WA</span>
                  </button>
                  {item.canEdit && (
                    <>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void togglePin(item)} style={{ fontSize: 11, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Pin size={13} /> {item.pinned ? "Lepas Pin" : "Pin"}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(item)} style={{ fontSize: 11, padding: "4px 8px", color: "#2563eb", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Pencil size={13} /> Edit
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeletingId(item.id)} style={{ fontSize: 11, padding: "4px 8px", color: "#dc2626", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Trash2 size={13} /> Hapus
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ fontSize: 13, color: "var(--text)", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{item.isi}</div>

              {item.tipe === "polling" && (
                <div style={{ display: "grid", gap: 6, padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid var(--line)" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--ink)", display: "flex", justifyContent: "space-between" }}>
                    <span>Hasil Voting ({item.totalVoters} pemilih)</span>
                    {item.pollAllowMultiple && <span style={{ color: "var(--muted)", fontWeight: 600 }}>Multi-pilihan</span>}
                  </div>
                  {item.pollResults.map((opt) => (
                    <div key={opt.id} style={{ display: "grid", gap: 3 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                        <span style={{ fontWeight: 700 }}>{opt.label}</span>
                        <span style={{ fontWeight: 800, color: "var(--primary)" }}>{opt.votes} suara ({opt.percent}%)</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                        <div style={{ width: `${opt.percent}%`, height: "100%", background: "var(--primary)", borderRadius: 999 }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 11, color: "var(--muted)", borderTop: "1px solid #f1f5f9", paddingTop: 8, flexWrap: "wrap" }}>
                <span>Oleh {item.authorName} · <Eye size={12} style={{ verticalAlign: "-2px" }} /> {item.readCount} orang membaca</span>
                {item.expiresAt && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Clock size={12} /> Batas: {new Date(Date.parse(item.expiresAt) + 7 * 3600000).toISOString().slice(0, 10)}
                  </span>
                )}
              </div>
            </div>
          ))}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => !saving && setShowModal(false)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.5)", backdropFilter: "blur(4px)", display: "grid", placeItems: "center", zIndex: 1100, padding: 16 }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, maxWidth: 520, width: "100%", maxHeight: "90vh", overflowY: "auto", padding: 20, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                {editing ? `Edit ${editing.tipe === "polling" ? "Polling" : "Pengumuman"}` : "Buat Pengumuman / Polling"}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} style={{ background: "transparent", border: "none", cursor: "pointer" }}>
                <X size={18} color="var(--muted)" />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: "grid", gap: 12 }}>
              {!editing && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button type="button" className={`chip ${tipe === "pengumuman" ? "active" : ""}`} onClick={() => setTipe("pengumuman")} style={{ justifyContent: "center", padding: "8px" }}>
                    <Megaphone size={14} style={{ marginRight: 5 }} /> Pengumuman
                  </button>
                  <button type="button" className={`chip ${tipe === "polling" ? "active" : ""}`} onClick={() => setTipe("polling")} style={{ justifyContent: "center", padding: "8px" }}>
                    <Vote size={14} style={{ marginRight: 5 }} /> Polling
                  </button>
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Judul *</label>
                <input
                  type="text"
                  required
                  value={judul}
                  onChange={(e) => setJudul(e.target.value)}
                  placeholder={tipe === "polling" ? "Contoh: Pilih Tanggal Keakraban Bulan Ini" : "Contoh: Perubahan Jam Sambung Daerah"}
                  style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  {tipe === "polling" ? "Keterangan / Pertanyaan Polling *" : "Isi Pengumuman *"}
                </label>
                <textarea
                  rows={4}
                  required
                  value={isi}
                  onChange={(e) => setIsi(e.target.value)}
                  placeholder="Tulis informasi lengkap di sini..."
                  style={{ width: "100%", padding: "8px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)", resize: "vertical" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Kategori</label>
                  <Select
                    value={kategori}
                    onChange={(v) => setKategori(v as any)}
                    ariaLabel="Kategori"
                    options={[
                      { value: "info", label: "Info Umum" },
                      { value: "penting", label: "Penting" },
                      { value: "kegiatan", label: "Kegiatan" },
                    ]}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                    {tipe === "polling" ? "Batas Voting (opsional)" : "Tayang Sampai (opsional)"}
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    style={{ width: "100%", padding: "7px 10px", fontSize: 13, borderRadius: 8, border: "1px solid var(--line)" }}
                  />
                </div>
              </div>

              {!editing && role === "admin_daerah" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Target Desa</label>
                    <Select
                      value={desaId}
                      onChange={(v) => { setDesaId(v); setKelompokId("all"); }}
                      ariaLabel="Target Desa"
                      options={[{ value: "all", label: "Seluruh Daerah" }, ...desaOpts.map((d) => ({ value: String(d.id), label: d.nama }))]}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Target Kelompok</label>
                    <Select
                      value={kelompokId}
                      onChange={(v) => setKelompokId(v)}
                      ariaLabel="Target Kelompok"
                      options={[{ value: "all", label: "Semua Kelompok" }, ...filteredKelompok.map((k) => ({ value: String(k.id), label: k.nama }))]}
                    />
                  </div>
                </div>
              )}

              {tipe === "polling" && (
                <div style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label style={{ fontSize: 12, fontWeight: 800 }}>Pilihan Jawaban (2–6 opsi) *</label>
                    {pollOptions.length < 6 && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPollOptions([...pollOptions, ""])} style={{ fontSize: 11, padding: "2px 8px" }}>
                        + Tambah Opsi
                      </button>
                    )}
                  </div>
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} style={{ display: "flex", gap: 6 }}>
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...pollOptions];
                          next[idx] = e.target.value;
                          setPollOptions(next);
                        }}
                        placeholder={`Opsi ${idx + 1}`}
                        style={{ flex: 1, padding: "7px 10px", fontSize: 12.5, borderRadius: 8, border: "1px solid var(--line)" }}
                      />
                      {pollOptions.length > 2 && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))} style={{ color: "#dc2626", padding: "4px 8px" }}>
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                    <input type="checkbox" checked={pollAllowMultiple} onChange={(e) => setPollAllowMultiple(e.target.checked)} />
                    Izinkan anggota memilih lebih dari 1 opsi
                  </label>
                </div>
              )}

              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                Sematkan (Pin) di paling atas Beranda Member
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)} disabled={saving}>Batal</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Publikasikan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deletingId && (
        <div className="modal-backdrop" onClick={() => setDeletingId(null)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", display: "grid", placeItems: "center", zIndex: 1100, padding: 16 }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, maxWidth: 360, width: "100%", padding: 18, display: "grid", gap: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Hapus Pengumuman / Polling?</h4>
            <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>Data pengumuman beserta seluruh suara polling akan ikut terhapus.</p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeletingId(null)}>Batal</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDelete} style={{ background: "#dc2626", borderColor: "#dc2626" }}>Hapus</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
