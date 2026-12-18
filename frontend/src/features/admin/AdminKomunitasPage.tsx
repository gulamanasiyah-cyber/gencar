import { useState, useEffect, useCallback } from "react";
import Select from "../../components/Select";
import {
  Users,
  Plus,
  Pencil,
  Trash2,
  MessageCircle,
  ExternalLink,
  X,
  Compass,
  Lock,
  Unlock,
  Eye,
  EyeOff,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { HOBBY_KEYS, HOBBY_META } from "../member/types";

type AdminGrup = {
  id: string;
  nama: string;
  kategori: string;
  deskripsi: string;
  jadwalRutin: string | null;
  lokasiRutin: string | null;
  picNama: string | null;
  picKontak: string | null;
  waLink: string | null;
  hobiTag: string | null;
  active: number;
  memberCount: number;
};

type AdminAjak = {
  id: string;
  judul: string;
  kategori: string;
  deskripsi: string;
  tanggal: string;
  jam: string | null;
  lokasi: string;
  kuota: number;
  kontakWa: string;
  authorName: string | null;
  status: "open" | "closed";
  pesertaCount: number;
};

const GRUP_KATEGORI = [
  { value: "olahraga", label: "Olahraga" },
  { value: "kajian", label: "Kajian & Ilmu" },
  { value: "kreatif_it", label: "IT & Kreatif" },
  { value: "bisnis", label: "Bisnis & UMKM" },
  { value: "perantauan", label: "Perantauan" },
  { value: "wilayah", label: "Wilayah" },
  { value: "hobi", label: "Hobi & Minat" },
  { value: "lainnya", label: "Lainnya" },
];

const INPUT_STYLE: React.CSSProperties = {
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

const LABEL_STYLE: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  marginBottom: 5,
  color: "var(--ink, #0f172a)",
};

export default function AdminKomunitasPage({ role }: { role?: string }) {
  const canManageGrup = role === "admin_daerah";
  const [subTab, setSubTab] = useState<"grup" | "ajak">("grup");
  const [grups, setGrups] = useState<AdminGrup[]>([]);
  const [ajaks, setAjaks] = useState<AdminAjak[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal Grup
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminGrup | null>(null);
  const [nama, setNama] = useState("");
  const [kategori, setKategori] = useState("olahraga");
  const [deskripsi, setDeskripsi] = useState("");
  const [jadwalRutin, setJadwalRutin] = useState("");
  const [lokasiRutin, setLokasiRutin] = useState("");
  const [picNama, setPicNama] = useState("");
  const [picKontak, setPicKontak] = useState("");
  const [waLink, setWaLink] = useState("");
  const [hobiTag, setHobiTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, aRes] = await Promise.all([
        apiFetch<{ data: AdminGrup[] }>("/api/komunitas/grup?includeInactive=1"),
        apiFetch<{ data: AdminAjak[] }>("/api/komunitas/ajak?includePast=1"),
      ]);
      setGrups(Array.isArray(gRes?.data) ? gRes.data : []);
      setAjaks(Array.isArray(aRes?.data) ? aRes.data : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  function openCreate() {
    setEditing(null);
    setNama("");
    setKategori("olahraga");
    setDeskripsi("");
    setJadwalRutin("");
    setLokasiRutin("");
    setPicNama("");
    setPicKontak("");
    setWaLink("");
    setHobiTag("");
    setErr(null);
    setFormOpen(true);
  }

  function openEdit(g: AdminGrup) {
    setEditing(g);
    setNama(g.nama);
    setKategori(g.kategori);
    setDeskripsi(g.deskripsi);
    setJadwalRutin(g.jadwalRutin || "");
    setLokasiRutin(g.lokasiRutin || "");
    setPicNama(g.picNama || "");
    setPicKontak(g.picKontak || "");
    setWaLink(g.waLink || "");
    setHobiTag(g.hobiTag || "");
    setErr(null);
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (nama.trim().length < 2) { setErr("Nama grup wajib diisi"); return; }
    if (deskripsi.trim().length < 5) { setErr("Deskripsi wajib diisi"); return; }

    setSaving(true);
    try {
      const payload = {
        nama: nama.trim(),
        kategori,
        deskripsi: deskripsi.trim(),
        jadwalRutin: jadwalRutin.trim() || null,
        lokasiRutin: lokasiRutin.trim() || null,
        picNama: picNama.trim() || null,
        picKontak: picKontak.trim() || null,
        waLink: waLink.trim() || null,
        hobiTag: hobiTag || null,
      };
      if (editing) {
        await apiFetch(`/api/komunitas/grup/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await apiFetch("/api/komunitas/grup", { method: "POST", body: JSON.stringify(payload) });
      }
      setFormOpen(false);
      void loadAll();
    } catch (ex: any) {
      setErr(ex?.message || "Gagal menyimpan grup komunitas");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(g: AdminGrup) {
    try {
      await apiFetch(`/api/komunitas/grup/${g.id}`, { method: "PATCH", body: JSON.stringify({ active: g.active ? 0 : 1 }) });
      void loadAll();
    } catch {}
  }

  async function handleDeleteGrup(g: AdminGrup) {
    if (!window.confirm(`Hapus grup komunitas "${g.nama}"?`)) return;
    try {
      await apiFetch(`/api/komunitas/grup/${g.id}`, { method: "DELETE" });
      void loadAll();
    } catch {}
  }

  async function handleToggleAjak(a: AdminAjak) {
    try {
      await apiFetch(`/api/komunitas/ajak/${a.id}`, { method: "PATCH", body: JSON.stringify({ status: a.status === "open" ? "closed" : "open" }) });
      void loadAll();
    } catch {}
  }

  async function handleDeleteAjak(a: AdminAjak) {
    if (!window.confirm(`Hapus ajakan "${a.judul}"?`)) return;
    try {
      await apiFetch(`/api/komunitas/ajak/${a.id}`, { method: "DELETE" });
      void loadAll();
    } catch {}
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="page-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 className="page-title">Komunitas &amp; Grup WA</h1>
          <p className="page-sub">Kelola pintu masuk grup WhatsApp resmi, lingkar minat, dan moderasi papan Ajak Bareng.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ display: "inline-flex", gap: 4, background: "rgba(180,120,80,0.08)", border: "1px solid var(--line)", padding: 4, borderRadius: 12 }}>
            <button
              type="button"
              className={`btn btn-sm ${subTab === "grup" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setSubTab("grup")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8 }}
            >
              <MessageCircle size={14} /> Grup WA ({grups.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${subTab === "ajak" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setSubTab("ajak")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8 }}
            >
              <Compass size={14} /> Ajak Bareng ({ajaks.length})
            </button>
          </div>
          {subTab === "grup" && canManageGrup && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10 }}>
              <Plus size={15} /> Tambah Grup WA
            </button>
          )}
        </div>
      </div>

      {!canManageGrup && subTab === "grup" && (
        <div style={{ padding: "10px 14px", borderRadius: 12, background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412", fontSize: 12.5, fontWeight: 600 }}>
          Pembuatan dan pengelolaan grup komunitas hanya dapat dilakukan oleh Admin Daerah.
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat data komunitas...</div>
      ) : subTab === "grup" ? (
        <div className="card" style={{ display: "grid", gap: 12 }}>
          {grups.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
              Belum ada grup komunitas. Klik <strong>+ Tambah Grup WA</strong> untuk menambahkan pintu masuk grup WhatsApp.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 14 }}>
              {grups.map((g) => (
                <div
                  key={g.id}
                  style={{
                    borderRadius: 14,
                    border: "1px solid var(--line)",
                    padding: 14,
                    background: "#fff",
                    display: "grid",
                    gap: 8,
                    opacity: g.active ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="pill pill-emerald" style={{ fontSize: 11 }}>
                      {GRUP_KATEGORI.find((k) => k.value === g.kategori)?.label || g.kategori}
                    </span>
                    <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Users size={12} /> {g.memberCount} gabung
                    </span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: "var(--ink)" }}>{g.nama}</div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.45 }}>{g.deskripsi}</div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)", display: "grid", gap: 3 }}>
                    {g.jadwalRutin && <div>Jadwal: <strong>{g.jadwalRutin}</strong></div>}
                    {g.picNama && <div>PIC: <strong>{g.picNama}</strong> {g.picKontak ? `(${g.picKontak})` : ""}</div>}
                    {g.hobiTag && <div>Tag Hobi: <strong>{g.hobiTag}</strong></div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, paddingTop: 8, borderTop: "1px solid var(--line)", alignItems: "center" }}>
                    {g.waLink ? (
                      <a
                        href={g.waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-sm"
                        style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, textDecoration: "none", fontSize: 12, color: "#15803d" }}
                      >
                        <ExternalLink size={13} /> Link WA
                      </a>
                    ) : (
                      <span className="muted" style={{ flex: 1, fontSize: 11.5 }}>Belum ada link WA</span>
                    )}
                    {canManageGrup && (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" title="Edit" onClick={() => openEdit(g)} style={{ padding: "6px 8px" }}>
                          <Pencil size={13} />
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" title={g.active ? "Nonaktifkan" : "Aktifkan"} onClick={() => handleToggleActive(g)} style={{ padding: "6px 8px" }}>
                          {g.active ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" title="Hapus" onClick={() => handleDeleteGrup(g)} style={{ padding: "6px 8px", color: "#dc2626" }}>
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card" style={{ display: "grid", gap: 10 }}>
          {ajaks.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Belum ada postingan Ajak Bareng.</div>
          ) : (
            ajaks.map((a) => (
              <div
                key={a.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                  background: "#fff",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 200, flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{a.judul}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    {a.tanggal}{a.jam ? ` · ${a.jam} WIB` : ""} · {a.lokasi} · Oleh {a.authorName || "Warga"} · Peserta {a.pesertaCount}/{a.kuota}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span className={`pill ${a.status === "open" ? "pill-emerald" : "pill-slate"}`} style={{ fontSize: 11 }}>
                    {a.status === "open" ? "Terbuka" : "Ditutup"}
                  </span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleToggleAjak(a)} title={a.status === "open" ? "Tutup" : "Buka"}>
                    {a.status === "open" ? <Lock size={13} /> : <Unlock size={13} />}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDeleteAjak(a)} title="Hapus" style={{ color: "#dc2626" }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Tambah / Edit Grup WA */}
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
              gap: 12,
              boxShadow: "0 20px 40px rgba(0,0,0,0.22)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>
                {editing ? "Edit Grup Komunitas" : "Tambah Grup WA / Lingkar Minat"}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={18} />
              </button>
            </div>

            {err && (
              <div style={{ padding: "8px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12.5 }}>
                {err}
              </div>
            )}

            <div>
              <label style={LABEL_STYLE}>Nama Komunitas / Grup WA *</label>
              <input style={INPUT_STYLE} value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Contoh: Futsal & Olahraga Cengkareng" required />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Kategori *</label>
                <Select
                  value={kategori}
                  onChange={setKategori}
                  ariaLabel="Kategori"
                  searchable={false}
                  options={GRUP_KATEGORI.map((k) => ({ value: k.value, label: k.label }))}
                />
              </div>
              <div>
                <label style={LABEL_STYLE}>Tag Hobi (Rekomendasi Otomatis)</label>
                <Select
                  value={hobiTag}
                  onChange={setHobiTag}
                  ariaLabel="Tag Hobi"
                  searchable
                  searchPlaceholder="Cari hobi..."
                  options={[
                    { value: "", label: "— Tidak ditautkan —" },
                    ...HOBBY_KEYS.map((h) => ({
                      value: h,
                      label: (HOBBY_META as Record<string, { label: string }>)[h]?.label || h,
                    })),
                  ]}
                />
              </div>
            </div>

            <div>
              <label style={LABEL_STYLE}>Link Invite Grup WhatsApp</label>
              <input style={INPUT_STYLE} value={waLink} onChange={(e) => setWaLink(e.target.value)} placeholder="https://chat.whatsapp.com/..." />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Jadwal Rutin (Opsional)</label>
                <input style={INPUT_STYLE} value={jadwalRutin} onChange={(e) => setJadwalRutin(e.target.value)} placeholder="Sabtu, 08.00 WIB" />
              </div>
              <div>
                <label style={LABEL_STYLE}>Lokasi Rutin (Opsional)</label>
                <input style={INPUT_STYLE} value={lokasiRutin} onChange={(e) => setLokasiRutin(e.target.value)} placeholder="GOR Cengkareng / Online" />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Nama PIC / Koordinator</label>
                <input style={INPUT_STYLE} value={picNama} onChange={(e) => setPicNama(e.target.value)} placeholder="Mas Rizky" />
              </div>
              <div>
                <label style={LABEL_STYLE}>No WA PIC</label>
                <input style={INPUT_STYLE} value={picKontak} onChange={(e) => setPicKontak(e.target.value)} placeholder="0812xxxx" />
              </div>
            </div>

            <div>
              <label style={LABEL_STYLE}>Deskripsi Singkat *</label>
              <textarea rows={3} style={{ ...INPUT_STYLE, resize: "vertical" }} value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Jelaskan aktivitas grup & siapa saja yang bisa bergabung..." required />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)} style={{ borderRadius: 10 }}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ borderRadius: 10 }}>
                {saving ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan Grup"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
