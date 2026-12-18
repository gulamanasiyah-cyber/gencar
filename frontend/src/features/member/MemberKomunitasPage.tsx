import { useState, useEffect, useCallback } from "react";
import Select from "../../components/Select";
import {
  Users,
  MessageCircle,
  Sparkles,
  Calendar,
  MapPin,
  Clock,
  Plus,
  Search,
  Check,
  X,
  UserPlus,
  UserCheck,
  ExternalLink,
  Trash2,
  Lock,
  Unlock,
  Heart,
  ShieldCheck,
  Compass,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import type { MemberIdentity } from "./types";
import { HOBBY_KEYS, HOBBY_META } from "./types";
import { MemberAvatar } from "./avatars";

type GrupItem = {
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
  desaNama: string | null;
  active: number;
  memberCount: number;
  joined: boolean;
  isMatchHobi: boolean;
};

type AjakItem = {
  id: string;
  judul: string;
  kategori: string;
  deskripsi: string;
  tanggal: string;
  jam: string | null;
  lokasi: string;
  kuota: number;
  kontakWa: string;
  authorId: string | null;
  authorName: string | null;
  status: "open" | "closed";
  peserta: { userId: string; name: string }[];
  pesertaCount: number;
  joined: boolean;
  isOwner: boolean;
  isPast: boolean;
};

type KenalanItem = {
  id: string;
  nama: string;
  foto: string | null;
  avatarId: string | null;
  jenisKelamin: "cowok" | "cewek" | null;
  desaNama: string;
  kelompokNama: string;
  kategoriMudaMudi: "pribumi" | "perantauan";
  asalDaerah: string | null;
  pendidikan: string | null;
  pekerjaan: string | null;
  hobbies: string[];
  sharedHobbies: string[];
};

const GRUP_KATEGORI: { value: string; label: string; bg: string; fg: string }[] = [
  { value: "olahraga", label: "Olahraga", bg: "#dcfce7", fg: "#15803d" },
  { value: "kajian", label: "Kajian & Ilmu", bg: "#fef3c7", fg: "#b45309" },
  { value: "kreatif_it", label: "IT & Kreatif", bg: "#e0e7ff", fg: "#3730a3" },
  { value: "bisnis", label: "Bisnis & UMKM", bg: "#ffedd5", fg: "#c2410c" },
  { value: "perantauan", label: "Perantauan", bg: "#fce7f3", fg: "#be185d" },
  { value: "wilayah", label: "Wilayah", bg: "#dbeafe", fg: "#1d4ed8" },
  { value: "hobi", label: "Hobi & Minat", bg: "#f3e8ff", fg: "#7e22ce" },
  { value: "lainnya", label: "Lainnya", bg: "#f1f5f9", fg: "#475569" },
];

const AJAK_KATEGORI: { value: string; label: string; bg: string; fg: string }[] = [
  { value: "olahraga", label: "Olahraga", bg: "#dcfce7", fg: "#15803d" },
  { value: "nebeng", label: "Nebeng / Bareng", bg: "#dbeafe", fg: "#1d4ed8" },
  { value: "belajar", label: "Belajar Bareng", bg: "#e0e7ff", fg: "#3730a3" },
  { value: "nongkrong", label: "Ngopi / Santai", bg: "#fef3c7", fg: "#b45309" },
  { value: "kajian", label: "Kajian", bg: "#fce7f3", fg: "#be185d" },
  { value: "lainnya", label: "Lainnya", bg: "#f1f5f9", fg: "#475569" },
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

function toWaHref(kontak: string, text: string): string | null {
  const raw = kontak.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const digits = raw.replace(/[^\d+]/g, "");
  const clean = digits.startsWith("+") ? digits.slice(1) : digits;
  if (/^(08|628|8)\d{7,13}$/.test(clean)) {
    const waNum = clean.startsWith("0") ? `62${clean.slice(1)}` : clean.startsWith("8") ? `62${clean}` : clean;
    return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
  }
  return null;
}

function formatTanggalId(iso: string) {
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function getHobbyLabel(key: string): string {
  const meta = (HOBBY_META as Record<string, { label: string }>)[key];
  return meta ? meta.label : key.charAt(0).toUpperCase() + key.slice(1);
}

export default function MemberKomunitasPage({ me }: { me: MemberIdentity }) {
  const [tab, setTab] = useState<"grup" | "ajak" | "kenalan">("grup");

  // ── Tab 1: Grup WA ──
  const [grups, setGrups] = useState<GrupItem[]>([]);
  const [loadingGrup, setLoadingGrup] = useState(true);
  const [grupQ, setGrupQ] = useState("");
  const [grupKat, setGrupKat] = useState("semua");

  // ── Tab 2: Ajak Bareng ──
  const [ajaks, setAjaks] = useState<AjakItem[]>([]);
  const [loadingAjak, setLoadingAjak] = useState(true);
  const [ajakQ, setAjakQ] = useState("");
  const [ajakKat, setAjakKat] = useState("semua");
  const [ajakModalOpen, setAjakModalOpen] = useState(false);
  const [aJudul, setAJudul] = useState("");
  const [aKat, setAKat] = useState("olahraga");
  const [aTanggal, setATanggal] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [aJam, setAJam] = useState("08:00");
  const [aLokasi, setALokasi] = useState("");
  const [aKuota, setAKuota] = useState("6");
  const [aKontak, setAKontak] = useState(me.noTelp || "");
  const [aDeskripsi, setADeskripsi] = useState("");
  const [aSaving, setASaving] = useState(false);
  const [aErr, setAErr] = useState<string | null>(null);

  // ── Tab 3: Teman Se-Minat ──
  const [kenalans, setKenalans] = useState<KenalanItem[]>([]);
  const [loadingKenalan, setLoadingKenalan] = useState(false);
  const [kenalanQ, setKenalanQ] = useState("");
  const [kenalanHobi, setKenalanHobi] = useState("semua");
  const [kenalanTipe, setKenalanTipe] = useState("semua");

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  const loadGrup = useCallback(async () => {
    setLoadingGrup(true);
    try {
      const p = new URLSearchParams();
      if (grupQ.trim()) p.set("q", grupQ.trim());
      if (grupKat !== "semua") p.set("kategori", grupKat);
      const res = await apiFetch<{ data: GrupItem[] }>(`/api/komunitas/grup?${p.toString()}`);
      setGrups(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setGrups([]);
    } finally {
      setLoadingGrup(false);
    }
  }, [grupQ, grupKat]);

  const loadAjak = useCallback(async () => {
    setLoadingAjak(true);
    try {
      const p = new URLSearchParams();
      if (ajakQ.trim()) p.set("q", ajakQ.trim());
      if (ajakKat !== "semua") p.set("kategori", ajakKat);
      const res = await apiFetch<{ data: AjakItem[] }>(`/api/komunitas/ajak?${p.toString()}`);
      setAjaks(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setAjaks([]);
    } finally {
      setLoadingAjak(false);
    }
  }, [ajakQ, ajakKat]);

  const loadKenalan = useCallback(async () => {
    setLoadingKenalan(true);
    try {
      const p = new URLSearchParams();
      if (kenalanQ.trim()) p.set("q", kenalanQ.trim());
      if (kenalanHobi !== "semua") p.set("hobi", kenalanHobi);
      if (kenalanTipe !== "semua") p.set("kategoriMudaMudi", kenalanTipe);
      const res = await apiFetch<{ data: KenalanItem[] }>(`/api/komunitas/kenalan?${p.toString()}`);
      setKenalans(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setKenalans([]);
    } finally {
      setLoadingKenalan(false);
    }
  }, [kenalanQ, kenalanHobi, kenalanTipe]);

  useEffect(() => {
    const t = setTimeout(() => { void loadGrup(); }, 150);
    return () => clearTimeout(t);
  }, [loadGrup]);

  useEffect(() => {
    if (tab !== "ajak") return;
    const t = setTimeout(() => { void loadAjak(); }, 150);
    return () => clearTimeout(t);
  }, [tab, loadAjak]);

  useEffect(() => {
    if (tab !== "kenalan") return;
    const t = setTimeout(() => { void loadKenalan(); }, 150);
    return () => clearTimeout(t);
  }, [tab, loadKenalan]);

  async function handleToggleJoinGrup(id: string) {
    try {
      const res = await apiFetch<{ joined: boolean; memberCount: number }>(`/api/komunitas/grup/${id}/toggle-join`, { method: "POST" });
      setGrups((prev) => prev.map((g) => (g.id === id ? { ...g, joined: res.joined, memberCount: res.memberCount } : g)));
      showToast(res.joined ? "Kamu bergabung di komunitas ini!" : "Kamu keluar dari daftar komunitas.");
    } catch (e: any) {
      alert(e?.message || "Gagal memperbarui keanggotaan");
    }
  }

  async function handleCreateAjak(e: React.FormEvent) {
    e.preventDefault();
    setAErr(null);
    if (aJudul.trim().length < 3) { setAErr("Judul ajakan minimal 3 karakter"); return; }
    if (!aTanggal) { setAErr("Tanggal wajib diisi"); return; }
    if (aLokasi.trim().length < 2) { setAErr("Lokasi wajib diisi"); return; }
    if (aKontak.trim().length < 5) { setAErr("Kontak WA wajib diisi"); return; }

    setASaving(true);
    try {
      await apiFetch("/api/komunitas/ajak", {
        method: "POST",
        body: JSON.stringify({
          judul: aJudul.trim(),
          kategori: aKat,
          tanggal: aTanggal,
          jam: aJam.trim() || null,
          lokasi: aLokasi.trim(),
          kuota: Number(aKuota) || 6,
          kontakWa: aKontak.trim(),
          deskripsi: aDeskripsi.trim() || aJudul.trim(),
        }),
      });
      setAjakModalOpen(false);
      setAJudul("");
      setALokasi("");
      setADeskripsi("");
      showToast("Ajakan berhasil diposting!");
      void loadAjak();
    } catch (ex: any) {
      setAErr(ex?.message || "Gagal membuat ajakan");
    } finally {
      setASaving(false);
    }
  }

  async function handleToggleJoinAjak(id: string) {
    try {
      await apiFetch(`/api/komunitas/ajak/${id}/toggle-join`, { method: "POST" });
      void loadAjak();
    } catch (e: any) {
      alert(e?.message || "Gagal memperbarui keikutsertaan");
    }
  }

  async function handleToggleStatusAjak(item: AjakItem) {
    try {
      await apiFetch(`/api/komunitas/ajak/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: item.status === "open" ? "closed" : "open" }),
      });
      void loadAjak();
    } catch (e: any) {
      alert(e?.message || "Gagal mengubah status ajakan");
    }
  }

  async function handleDeleteAjak(item: AjakItem) {
    if (!window.confirm(`Hapus ajakan "${item.judul}"?`)) return;
    try {
      await apiFetch(`/api/komunitas/ajak/${item.id}`, { method: "DELETE" });
      showToast("Ajakan dihapus.");
      void loadAjak();
    } catch (e: any) {
      alert(e?.message || "Gagal menghapus ajakan");
    }
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16, width: "100%", minWidth: 0 }}>
      {/* Hero Banner */}
      <div
        className="card"
        style={{
          padding: 0,
          overflow: "hidden",
          borderRadius: 20,
          background: "linear-gradient(135deg, #7c2d12 0%, #b45309 55%, #d97706 100%)",
          color: "#fff",
          boxShadow: "0 8px 28px rgba(180, 83, 9, 0.22)",
        }}
      >
        <div style={{ padding: "20px 20px 18px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.16)", padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, width: "fit-content" }}>
                <Sparkles size={12} color="#fef08a" />
                <span>Hub Komunitas Muda-Mudi</span>
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.03em", margin: 0, lineHeight: 1.2 }}>
                Komunitas &amp; Lingkar Minat
              </h2>
              <p style={{ fontSize: 12, margin: 0, opacity: 0.9, lineHeight: 1.45, maxWidth: 520 }}>
                Pintu masuk grup WhatsApp resmi, papan ajak bareng (olahraga, nebeng, belajar), dan direktori teman se-minat se-Cengkareng.
              </p>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: "rgba(255,255,255,0.16)",
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                border: "1px solid rgba(255,255,255,0.22)",
              }}
            >
              <Users size={22} color="#fff" />
            </div>
          </div>

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: "1px solid rgba(255,255,255,0.16)",
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 11,
              opacity: 0.88,
              flexWrap: "wrap",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <ShieldCheck size={13} color="#bbf7d0" /> Link WA Khusus Member Terdaftar
            </span>
            <span>•</span>
            <span>Wilayah: {me.desa ? `${me.desa}, Cengkareng` : "Daerah Cengkareng"}</span>
          </div>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          style={{
            padding: "9px 14px",
            borderRadius: 12,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: 12.5,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Check size={15} /> {toast}
        </div>
      )}

      {/* Segmented 3-Tab Bar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 6,
          background: "rgba(180, 120, 80, 0.08)",
          border: "1px solid var(--line, #e8ddd0)",
          padding: 5,
          borderRadius: 14,
        }}
      >
        {(
          [
            { key: "grup", label: "Grup WA", icon: MessageCircle },
            { key: "ajak", label: "Ajak Bareng", icon: Compass },
            { key: "kenalan", label: "Se-Minat", icon: Heart },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              style={{
                border: "none",
                borderRadius: 10,
                padding: "9px 8px",
                fontWeight: 800,
                fontSize: 12.5,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                background: active ? "#fff" : "transparent",
                color: active ? "#b45309" : "var(--muted, #64748b)",
                boxShadow: active ? "0 2px 8px rgba(15,23,42,0.08)" : "none",
              }}
            >
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* ═══ TAB 1: PINTU MASUK GRUP WA & LINGKAR MINAT ═══ */}
      {tab === "grup" && (
        <div className="card" style={{ display: "grid", gap: 14 }}>
          <div style={{ position: "relative" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", pointerEvents: "none" }} />
            <input
              type="text"
              value={grupQ}
              onChange={(e) => setGrupQ(e.target.value)}
              placeholder="Cari grup futsal, IT, kajian, perantauan, atau PIC..."
              style={{ ...INPUT_STYLE, height: 40, paddingLeft: 36 }}
            />
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setGrupKat("semua")}
              style={{
                cursor: "pointer",
                borderRadius: 999,
                padding: "5px 12px",
                fontSize: 12,
                fontWeight: 700,
                border: grupKat === "semua" ? "1px solid #b45309" : "1px solid var(--line)",
                background: grupKat === "semua" ? "#fef3c7" : "#fff",
                color: grupKat === "semua" ? "#b45309" : "var(--muted)",
              }}
            >
              Semua
            </button>
            {GRUP_KATEGORI.map((k) => {
              const active = grupKat === k.value;
              return (
                <button
                  key={k.value}
                  type="button"
                  onClick={() => setGrupKat(k.value)}
                  style={{
                    cursor: "pointer",
                    borderRadius: 999,
                    padding: "5px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    border: active ? `1px solid ${k.fg}` : "1px solid var(--line)",
                    background: active ? k.bg : "#fff",
                    color: active ? k.fg : "var(--muted)",
                  }}
                >
                  {k.label}
                </button>
              );
            })}
          </div>

          {loadingGrup ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat grup komunitas...</div>
          ) : grups.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13, borderRadius: 14, border: "1px dashed var(--line)" }}>
              Belum ada grup komunitas yang cocok.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(275px, 1fr))", gap: 14 }}>
              {grups.map((g) => {
                const kat = GRUP_KATEGORI.find((x) => x.value === g.kategori) ?? GRUP_KATEGORI[GRUP_KATEGORI.length - 1];
                const picWa = g.picKontak ? toWaHref(g.picKontak, `Halo ${g.picNama || "kak"}, saya mau tanya soal komunitas ${g.nama} di Gencar.`) : null;
                return (
                  <div
                    key={g.id}
                    style={{
                      borderRadius: 16,
                      border: g.isMatchHobi ? "1.5px solid #f59e0b" : "1px solid var(--line)",
                      background: "#fff",
                      padding: 15,
                      display: "flex",
                      flexDirection: "column",
                      gap: 9,
                      boxShadow: "0 2px 10px rgba(15,23,42,0.04)",
                    }}
                  >
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ background: kat.bg, color: kat.fg, fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 999 }}>
                        {kat.label}
                      </span>
                      {g.isMatchHobi && (
                        <span style={{ background: "#fef3c7", color: "#b45309", fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 999, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Sparkles size={11} /> Cocok Hobimu
                        </span>
                      )}
                      <span style={{ marginLeft: "auto", fontSize: 11.5, fontWeight: 700, color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Users size={12} /> {g.memberCount}
                      </span>
                    </div>

                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--ink)", lineHeight: 1.3 }}>{g.nama}</h3>
                    <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.45 }}>{g.deskripsi}</p>

                    <div style={{ display: "grid", gap: 4, fontSize: 11.5, color: "var(--muted)", marginTop: "auto", paddingTop: 4 }}>
                      {g.jadwalRutin && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <Clock size={12} /> <span>{g.jadwalRutin}</span>
                        </div>
                      )}
                      {g.lokasiRutin && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <MapPin size={12} /> <span>{g.lokasiRutin}</span>
                        </div>
                      )}
                      {g.picNama && (
                        <div>
                          PIC: <strong>{g.picNama}</strong>
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                      {g.waLink ? (
                        <a
                          href={g.waLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, textDecoration: "none", fontSize: 12, borderRadius: 9, background: "#16a34a", borderColor: "#16a34a" }}
                        >
                          <MessageCircle size={13} /> Gabung Grup WA <ExternalLink size={11} />
                        </a>
                      ) : picWa ? (
                        <a
                          href={picWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, textDecoration: "none", fontSize: 12, borderRadius: 9 }}
                        >
                          <MessageCircle size={13} /> Hubungi PIC
                        </a>
                      ) : null}

                      <button
                        type="button"
                        className={`btn btn-sm ${g.joined ? "btn-ghost" : "btn-ghost"}`}
                        onClick={() => handleToggleJoinGrup(g.id)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 12,
                          borderRadius: 9,
                          background: g.joined ? "#ecfdf5" : "#fff",
                          color: g.joined ? "#047857" : "var(--ink)",
                          borderColor: g.joined ? "#a7f3d0" : "var(--line)",
                        }}
                      >
                        {g.joined ? <UserCheck size={13} /> : <UserPlus size={13} />}
                        {g.joined ? "Tergabung" : "Tandai Gabung"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══ TAB 2: PAPAN AJAK BARENG ═══ */}
      {tab === "ajak" && (
        <div className="card" style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: "var(--ink)" }}>Papan Ajak Bareng</div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Ajak main futsal, nebeng sambung, ngopi, atau belajar bareng</div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => { setAErr(null); setAjakModalOpen(true); }}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 10, padding: "8px 14px" }}
            >
              <Plus size={15} /> Buat Ajakan
            </button>
          </div>

          <div style={{ position: "relative" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", pointerEvents: "none" }} />
            <input
              type="text"
              value={ajakQ}
              onChange={(e) => setAjakQ(e.target.value)}
              placeholder="Cari ajakan futsal, nebeng, belajar, lokasi..."
              style={{ ...INPUT_STYLE, height: 40, paddingLeft: 36 }}
            />
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setAjakKat("semua")}
              style={{
                cursor: "pointer",
                borderRadius: 999,
                padding: "5px 12px",
                fontSize: 12,
                fontWeight: 700,
                border: ajakKat === "semua" ? "1px solid #b45309" : "1px solid var(--line)",
                background: ajakKat === "semua" ? "#fef3c7" : "#fff",
                color: ajakKat === "semua" ? "#b45309" : "var(--muted)",
              }}
            >
              Semua
            </button>
            {AJAK_KATEGORI.map((k) => {
              const active = ajakKat === k.value;
              return (
                <button
                  key={k.value}
                  type="button"
                  onClick={() => setAjakKat(k.value)}
                  style={{
                    cursor: "pointer",
                    borderRadius: 999,
                    padding: "5px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    border: active ? `1px solid ${k.fg}` : "1px solid var(--line)",
                    background: active ? k.bg : "#fff",
                    color: active ? k.fg : "var(--muted)",
                  }}
                >
                  {k.label}
                </button>
              );
            })}
          </div>

          {loadingAjak ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat papan ajak bareng...</div>
          ) : ajaks.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", display: "grid", gap: 8, justifyItems: "center", borderRadius: 14, border: "1px dashed var(--line)" }}>
              <Compass size={30} style={{ color: "var(--muted)", opacity: 0.6 }} />
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>Belum ada ajakan aktif</div>
              <div className="muted" style={{ fontSize: 12.5 }}>Yuk mulai ajakan pertama — olahraga, nebeng sambung, atau nongkrong produktif!</div>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
              {ajaks.map((a) => {
                const kat = AJAK_KATEGORI.find((x) => x.value === a.kategori) ?? AJAK_KATEGORI[AJAK_KATEGORI.length - 1];
                const full = a.pesertaCount >= a.kuota;
                const pct = Math.min(100, Math.round((a.pesertaCount / Math.max(1, a.kuota)) * 100));
                const waHref = toWaHref(a.kontakWa, `Halo ${a.authorName || "kak"}, saya mau ikut ajakan "${a.judul}" di Gencar!`);
                return (
                  <div
                    key={a.id}
                    style={{
                      borderRadius: 16,
                      border: "1px solid var(--line)",
                      background: "#fff",
                      padding: 15,
                      display: "flex",
                      flexDirection: "column",
                      gap: 9,
                      opacity: a.status === "closed" ? 0.72 : 1,
                      boxShadow: "0 2px 10px rgba(15,23,42,0.04)",
                    }}
                  >
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <span style={{ background: kat.bg, color: kat.fg, fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 999 }}>
                        {kat.label}
                      </span>
                      <span
                        style={{
                          marginLeft: "auto",
                          fontSize: 11,
                          fontWeight: 800,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: a.status === "closed" ? "#f1f5f9" : full ? "#fef3c7" : "#dcfce7",
                          color: a.status === "closed" ? "#64748b" : full ? "#b45309" : "#15803d",
                        }}
                      >
                        {a.status === "closed" ? "Ditutup" : full ? "Kuota Penuh" : "Terbuka"}
                      </span>
                    </div>

                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--ink)", lineHeight: 1.3 }}>{a.judul}</h3>
                    <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)", lineHeight: 1.45 }}>{a.deskripsi}</p>

                    <div style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--ink)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Calendar size={13} color="var(--muted)" />
                        <span>{formatTanggalId(a.tanggal)}{a.jam ? ` · ${a.jam} WIB` : ""}</span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <MapPin size={13} color="var(--muted)" />
                        <span>{a.lokasi}</span>
                      </div>
                    </div>

                    {/* Quota bar */}
                    <div style={{ marginTop: "auto", paddingTop: 4 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
                        <span style={{ color: "var(--muted)" }}>Peserta ikut</span>
                        <span style={{ color: full ? "#b45309" : "#047857" }}>{a.pesertaCount} / {a.kuota}</span>
                      </div>
                      <div style={{ height: 6, borderRadius: 999, background: "#f1f5f9", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: full ? "#f59e0b" : "#10b981", borderRadius: 999 }} />
                      </div>
                      {a.peserta.length > 0 && (
                        <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 5 }}>
                          Ikut: {a.peserta.slice(0, 5).map((p) => p.name.split(" ")[0]).join(", ")}
                          {a.peserta.length > 5 ? ` +${a.peserta.length - 5} lainnya` : ""}
                        </div>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, paddingTop: 10, borderTop: "1px solid var(--line)", alignItems: "center" }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${a.joined ? "btn-ghost" : "btn-primary"}`}
                        disabled={!a.joined && (full || a.status === "closed")}
                        onClick={() => handleToggleJoinAjak(a.id)}
                        style={{
                          flex: 1,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          fontSize: 12,
                          borderRadius: 9,
                          ...(a.joined ? { background: "#ecfdf5", color: "#047857", borderColor: "#a7f3d0" } : {}),
                        }}
                      >
                        {a.joined ? <UserCheck size={13} /> : <UserPlus size={13} />}
                        {a.joined ? "Batal Ikut" : "Ikut Bareng"}
                      </button>

                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                          title="Chat WA Pembuat Ajakan"
                          style={{ padding: "6px 9px", borderRadius: 9, color: "#16a34a" }}
                        >
                          <MessageCircle size={14} />
                        </a>
                      )}

                      {a.isOwner && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title={a.status === "open" ? "Tutup ajakan" : "Buka kembali"}
                            onClick={() => handleToggleStatusAjak(a)}
                            style={{ padding: "6px 8px", borderRadius: 9 }}
                          >
                            {a.status === "open" ? <Lock size={13} /> : <Unlock size={13} />}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="Hapus ajakan"
                            onClick={() => handleDeleteAjak(a)}
                            style={{ padding: "6px 8px", borderRadius: 9, color: "#dc2626" }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══ TAB 3: DIREKTORI KENALAN SE-MINAT ═══ */}
      {tab === "kenalan" && (
        <div className="card" style={{ display: "grid", gap: 14 }}>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: "var(--ink)" }}>Teman Se-Minat &amp; Wilayah</div>
            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
              Kenali sesama warga berdasarkan hobi &amp; bidang. Nomor HP tetap privat untuk keamanan.
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div style={{ position: "relative", flex: "1 1 200px" }}>
              <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", pointerEvents: "none" }} />
              <input
                type="text"
                value={kenalanQ}
                onChange={(e) => setKenalanQ(e.target.value)}
                placeholder="Cari nama, kelompok, pekerjaan, atau asal daerah..."
                style={{ ...INPUT_STYLE, height: 40, paddingLeft: 36 }}
              />
            </div>
            <div style={{ minWidth: 155 }}>
              <Select
                value={kenalanTipe}
                onChange={setKenalanTipe}
                ariaLabel="Filter tipe warga"
                searchable={false}
                options={[
                  { value: "semua", label: "Semua Warga" },
                  { value: "perantauan", label: "Perantauan" },
                  { value: "pribumi", label: "Pribumi" },
                ]}
              />
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setKenalanHobi("semua")}
              style={{
                cursor: "pointer",
                borderRadius: 999,
                padding: "5px 11px",
                fontSize: 11.5,
                fontWeight: 700,
                border: kenalanHobi === "semua" ? "1px solid #b45309" : "1px solid var(--line)",
                background: kenalanHobi === "semua" ? "#fef3c7" : "#fff",
                color: kenalanHobi === "semua" ? "#b45309" : "var(--muted)",
              }}
            >
              Semua Hobi
            </button>
            {HOBBY_KEYS.map((h) => {
              const active = kenalanHobi === h;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => setKenalanHobi(h)}
                  style={{
                    cursor: "pointer",
                    borderRadius: 999,
                    padding: "5px 11px",
                    fontSize: 11.5,
                    fontWeight: 700,
                    border: active ? "1px solid #047857" : "1px solid var(--line)",
                    background: active ? "#ecfdf5" : "#fff",
                    color: active ? "#047857" : "var(--muted)",
                  }}
                >
                  {getHobbyLabel(h)}
                </button>
              );
            })}
          </div>

          {loadingKenalan ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>Memuat direktori teman se-minat...</div>
          ) : kenalans.length === 0 ? (
            <div style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13, borderRadius: 14, border: "1px dashed var(--line)" }}>
              Tidak ada warga yang cocok dengan filter ini.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
              {kenalans.map((k) => (
                <div
                  key={k.id}
                  style={{
                    borderRadius: 15,
                    border: k.sharedHobbies.length > 0 ? "1.5px solid #a7f3d0" : "1px solid var(--line)",
                    background: "#fff",
                    padding: 13,
                    display: "grid",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <MemberAvatar
                      me={{
                        id: k.id,
                        nama: k.nama,
                        foto: k.foto,
                        avatarId: k.avatarId,
                        jenisKelamin: k.jenisKelamin,
                        kategoriMudaMudi: k.kategoriMudaMudi,
                      }}
                      size={44}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 13.5, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {k.nama}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                        {k.kelompokNama} · {k.desaNama}
                      </div>
                      <div style={{ display: "flex", gap: 4, marginTop: 3, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: k.kategoriMudaMudi === "perantauan" ? "#fce7f3" : "#f1f5f9",
                            color: k.kategoriMudaMudi === "perantauan" ? "#be185d" : "#475569",
                            textTransform: "capitalize",
                          }}
                        >
                          {k.kategoriMudaMudi}{k.asalDaerah ? ` (${k.asalDaerah})` : ""}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(k.pekerjaan || k.pendidikan) && (
                    <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                      {[k.pendidikan, k.pekerjaan].filter(Boolean).join(" · ")}
                    </div>
                  )}

                  {k.hobbies.length > 0 && (
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {k.hobbies.map((h) => {
                        const shared = k.sharedHobbies.includes(h);
                        return (
                          <span
                            key={h}
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 999,
                              background: shared ? "#dcfce7" : "#f8fafc",
                              color: shared ? "#15803d" : "#64748b",
                              border: `1px solid ${shared ? "#86efac" : "#e2e8f0"}`,
                            }}
                          >
                            {shared ? "★ " : ""}{getHobbyLabel(h)}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Buat Ajakan Bareng */}
      {ajakModalOpen && (
        <div
          onClick={() => !aSaving && setAjakModalOpen(false)}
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
            onSubmit={handleCreateAjak}
            style={{
              width: "min(480px, 100%)",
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
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>Buat Ajakan Bareng</h3>
              <button type="button" onClick={() => setAjakModalOpen(false)} style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--muted)" }}>
                <X size={18} />
              </button>
            </div>

            {aErr && (
              <div style={{ padding: "8px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12.5 }}>
                {aErr}
              </div>
            )}

            <div>
              <label style={LABEL_STYLE}>Judul Ajakan *</label>
              <input style={INPUT_STYLE} value={aJudul} onChange={(e) => setAJudul(e.target.value)} placeholder="Contoh: Cari 4 orang futsal Sabtu pagi" required />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Kategori *</label>
                <Select
                  value={aKat}
                  onChange={setAKat}
                  ariaLabel="Kategori ajakan"
                  searchable={false}
                  options={AJAK_KATEGORI.map((k) => ({ value: k.value, label: k.label }))}
                />
              </div>
              <div>
                <label style={LABEL_STYLE}>Kuota Peserta (termasuk kamu) *</label>
                <input type="number" min={2} max={50} style={INPUT_STYLE} value={aKuota} onChange={(e) => setAKuota(e.target.value)} required />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Tanggal *</label>
                <input type="date" style={INPUT_STYLE} value={aTanggal} onChange={(e) => setATanggal(e.target.value)} required />
              </div>
              <div>
                <label style={LABEL_STYLE}>Jam (WIB)</label>
                <input type="time" style={INPUT_STYLE} value={aJam} onChange={(e) => setAJam(e.target.value)} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={LABEL_STYLE}>Lokasi / Titik Kumpul *</label>
                <input style={INPUT_STYLE} value={aLokasi} onChange={(e) => setALokasi(e.target.value)} placeholder="GOR Cengkareng / Masjid" required />
              </div>
              <div>
                <label style={LABEL_STYLE}>No WA Koordinasi *</label>
                <input style={INPUT_STYLE} value={aKontak} onChange={(e) => setAKontak(e.target.value)} placeholder="0812xxxx" required />
              </div>
            </div>

            <div>
              <label style={LABEL_STYLE}>Catatan / Detail</label>
              <textarea rows={3} style={{ ...INPUT_STYLE, resize: "vertical" }} value={aDeskripsi} onChange={(e) => setADeskripsi(e.target.value)} placeholder="Patungan lapangan, titik jemput, perlengkapan yang dibawa..." />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setAjakModalOpen(false)} style={{ borderRadius: 10 }}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={aSaving} style={{ borderRadius: 10 }}>
                {aSaving ? "Menyimpan..." : "Posting Ajakan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
