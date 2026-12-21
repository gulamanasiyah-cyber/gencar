import { useEffect, useMemo, useState } from "react";
import {
  Check as IcoCheck,
  X as IcoX,
  Clock3 as IcoClock,
  Search as IcoSearch,
  AlertCircle as IcoAlert,
  UserCheck as IcoUserCheck,
  MapPin as IcoMapPin,
  Phone as IcoPhone,
  Mail as IcoMail,
  MessageCircle as IcoMessage,
  Copy as IcoCopy,
  ExternalLink as IcoExternal,
  Link2 as IcoLink,
  RefreshCw as IcoRefresh,
} from "lucide-react";
import KpiCard from "../../components/admin/KpiCard";
import SearchInput from "../../components/admin/SearchInput";
import Modal from "../../components/admin/Modal";
import { apiFetch } from "../../lib/api";

type RegStatus = "pending" | "approved" | "rejected";
type TabKey = RegStatus | "all";

type RegistrationRow = {
  userId: string;
  generusId?: string | null;
  name: string;
  email: string;
  desaId?: number | null;
  kelompokId?: number | null;
  desaNama?: string | null;
  kelompokNama?: string | null;
  approvalStatus: RegStatus;
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt?: string | null;
  nomorUnik?: string | null;
  jenisKelamin?: string | null;
  kategori?: string | null;
  kategoriUsia?: string | null;
  pendidikan?: string | null;
  kelas?: string | null;
  pekerjaan?: string | null;
  noTelp?: string | null;
  namaOrtu?: string | null;
  domisiliAnak?: string | null;
  foto?: string | null;
};

function fmtDate(s?: string | null) {
  if (!s) return "—";
  try {
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
  } catch {
    return s;
  }
}

const WA_REASON_PRESETS = [
  {
    label: "Desa & Kelompok belum diisi",
    text: "Data Desa dan Kelompok belum diisi (saat ini pengisian Desa dan Kelompok wajib di formulir pendaftaran).",
  },
  {
    label: "Foto wajah kurang jelas",
    text: "Foto profil belum sesuai ketentuan (wajib foto wajah jelas menghadap lurus ke kamera, tanpa masker/kacamata hitam).",
  },
  {
    label: "Data diri belum lengkap",
    text: "Data identitas diri (nama lengkap, tanggal lahir, atau nomor WA aktif) belum lengkap.",
  },
  {
    label: "Wilayah tidak sesuai",
    text: "Pilihan Desa atau Kelompok belum sesuai dengan wilayah asal/domisili kamu.",
  },
] as const;

function normalizeWaPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D+/g, "");
  if (digits.length < 9) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  if (digits.startsWith("62")) return digits;
  return digits;
}

function detectDefaultCorrectionReason(r: RegistrationRow): string {
  const missingWilayah = !r.desaId || !r.kelompokId || !r.desaNama || !r.kelompokNama;
  if (missingWilayah) {
    return WA_REASON_PRESETS[0].text;
  }
  if (!r.foto || !r.foto.trim()) {
    return WA_REASON_PRESETS[1].text;
  }
  return WA_REASON_PRESETS[2].text;
}

function getRegistrationFixUrl(): string {
  try {
    return `${window.location.origin}/daftar`;
  } catch {
    return "https://gencar.my.id/daftar";
  }
}

function buildWaCorrectionMessage(r: RegistrationRow, reason: string, fixUrl: string, fixCode?: string | null): string {
  const cleanReason = reason.trim() || WA_REASON_PRESETS[0].text;
  const codeLine = fixCode ? `Kode Perbaikan: *${fixCode}*` : null;
  return [
    `Assalamu'alaikum Wr. Wb. *${r.name}*,`,
    "",
    "Mohon maaf, pendaftaran akun Gencar kamu sebelumnya belum dapat kami setujui karena:",
    `• ${cleanReason}`,
    "",
    "Silakan lengkapi / perbaiki data melalui tautan khusus berikut (data yang sudah kamu isi sebelumnya otomatis terisi, tinggal lengkapi bagian yang kurang):",
    fixUrl,
    ...(codeLine ? [codeLine] : []),
    "",
    "Link ini bersifat pribadi, berlaku 7 hari, dan sekali pakai. Setelah dikirim ulang akan segera kami verifikasi. Terima kasih 🙏",
    "— Pengurus Gencar",
  ].join("\n");
}

function RegistrationAvatar({ foto, name, size = 40 }: { foto?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [foto]);

  if (foto && foto.trim() && !failed) {
    return (
      <img
        src={foto}
        alt={name}
        onError={() => setFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          border: "1px solid var(--line)",
          background: "var(--surface-sunken, #f8fafc)",
        }}
      />
    );
  }

  return (
    <div
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.3)), flexShrink: 0 }}
    >
      {(name || "??").slice(0, 2).toUpperCase()}
    </div>
  );
}

export default function RegistrationApprovalPanel({ onChanged }: { onChanged?: () => void }) {
  const [tab, setTab] = useState<TabKey>("pending");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [detail, setDetail] = useState<RegistrationRow | null>(null);
  const [waTarget, setWaTarget] = useState<RegistrationRow | null>(null);
  const [waReason, setWaReason] = useState("");
  const [waMessage, setWaMessage] = useState("");
  const [waCopied, setWaCopied] = useState(false);
  const [waFixUrl, setWaFixUrl] = useState<string>("");
  const [waFixCode, setWaFixCode] = useState<string | null>(null);
  const [waFixExpires, setWaFixExpires] = useState<string | null>(null);
  const [waFixLoading, setWaFixLoading] = useState(false);
  const [waFixErr, setWaFixErr] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }

  async function generateFixLink(r: RegistrationRow, reasonText: string) {
    setWaFixLoading(true);
    setWaFixErr(null);
    setLinkCopied(false);
    try {
      const res = await apiFetch<{ code: string; path: string; expiresAt: string }>(
        `/api/admin/registrations/${r.userId}/fix-link`,
        { method: "POST" }
      );
      const origin = (() => {
        try { return window.location.origin; } catch { return "https://gencar.my.id"; }
      })();
      const fullUrl = `${origin}${res.path}`;
      setWaFixCode(res.code);
      setWaFixUrl(fullUrl);
      setWaFixExpires(res.expiresAt);
      setWaMessage(buildWaCorrectionMessage(r, reasonText, fullUrl, res.code));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setWaFixErr(msg || "Gagal membuat link khusus perbaikan");
      const fallbackUrl = getRegistrationFixUrl();
      setWaFixUrl(fallbackUrl);
      setWaFixCode(null);
      setWaMessage(buildWaCorrectionMessage(r, reasonText, fallbackUrl, null));
    } finally {
      setWaFixLoading(false);
    }
  }

  function openWaModal(r: RegistrationRow) {
    const defaultReason = detectDefaultCorrectionReason(r);
    setWaTarget(r);
    setWaReason(defaultReason);
    setWaFixCode(null);
    setWaFixUrl("");
    setWaFixExpires(null);
    setWaFixErr(null);
    setWaCopied(false);
    setLinkCopied(false);
    setWaMessage(buildWaCorrectionMessage(r, defaultReason, "Menyiapkan link khusus…", null));
    void generateFixLink(r, defaultReason);
  }

  function updateWaReason(nextReason: string) {
    setWaReason(nextReason);
    if (waTarget) {
      setWaMessage(
        buildWaCorrectionMessage(
          waTarget,
          nextReason,
          waFixUrl || getRegistrationFixUrl(),
          waFixCode
        )
      );
    }
    setWaCopied(false);
  }

  async function copyTextSafe(text: string): Promise<boolean> {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  async function copyFixLink() {
    if (!waFixUrl) return;
    const copied = await copyTextSafe(waFixUrl);
    if (copied) {
      setLinkCopied(true);
      showToast("Link khusus perbaikan berhasil disalin");
      setTimeout(() => setLinkCopied(false), 2500);
    } else {
      showToast("Gagal menyalin link otomatis");
    }
  }

  async function copyWaTemplate() {
    const text = waMessage.trim();
    if (!text) return;
    const copied = await copyTextSafe(text);
    if (copied) {
      setWaCopied(true);
      showToast("Template WA berhasil disalin");
      setTimeout(() => setWaCopied(false), 2500);
    } else {
      showToast("Gagal menyalin otomatis — silakan salin manual dari kotak teks");
    }
  }

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const data = await apiFetch<RegistrationRow[]>(`/api/admin/registrations?status=${encodeURIComponent(tab)}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((r) => {
      const hay = [r.name, r.email, r.nomorUnik, r.desaNama, r.kelompokNama, r.noTelp, r.kategori, r.pendidikan]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(term);
    });
  }, [rows, q]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of rows) {
      if (r.approvalStatus === "pending") pending++;
      else if (r.approvalStatus === "approved") approved++;
      else if (r.approvalStatus === "rejected") rejected++;
    }
    return { pending, approved, rejected, total: rows.length };
  }, [rows]);

  async function act(userId: string, kind: "approve" | "reject") {
    setBusyId(userId);
    setErr(null);
    try {
      await apiFetch(`/api/admin/registrations/${encodeURIComponent(userId)}/${kind}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setToast(kind === "approve" ? "Pendaftaran disetujui — anggota sudah bisa login" : "Pendaftaran ditolak");
      setDetail(null);
      setTimeout(() => setToast(null), 3200);
      try { window.dispatchEvent(new Event("pengajuan:refresh")); } catch {}
      onChanged?.();
      if (tab === "pending") {
        setRows((prev) => prev.filter((r) => r.userId !== userId));
      } else {
        void load();
      }
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "pending", label: "Menunggu" },
    { key: "approved", label: "Disetujui" },
    { key: "rejected", label: "Ditolak" },
    { key: "all", label: "Semua" },
  ];

  return (
    <div>
      <div className="kpi">
        <KpiCard icon={<span className="kpi-icon kpi-icon--amber"><IcoClock size={18} /></span>} label="Menunggu" value={counts.pending} />
        <KpiCard icon={<span className="kpi-icon kpi-icon--emerald"><IcoCheck size={18} /></span>} label="Disetujui" value={counts.approved} />
        <KpiCard icon={<span className="kpi-icon kpi-icon--peach"><IcoX size={18} /></span>} label="Ditolak" value={counts.rejected} />
        <KpiCard icon={<span className="kpi-icon kpi-icon--slate"><IcoUserCheck size={18} /></span>} label="Total (tab)" value={counts.total} />
      </div>

      <div className="admin-toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
        <SearchInput value={q} onChange={setQ} placeholder="Cari nama, email, NIK, desa/kelompok..." />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`chip ${tab === t.key ? "active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {err && (
        <div className="card" style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b", display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
          <IcoAlert size={16} /> <span style={{ fontSize: 13, fontWeight: 700 }}>{err}</span>
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} onClick={() => void load()}>Retry</button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 24,
            transform: "translateX(-50%)",
            background: "var(--ink)",
            color: "#fff",
            padding: "10px 14px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 700,
            boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
            zIndex: 80,
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <IcoCheck size={14} /> {toast}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: 24, textAlign: "center" }}><span className="muted">Memuat pendaftaran anggota…</span></div>
      ) : filtered.length === 0 ? (
        <div className="lp-empty-card">
          Tidak ada pendaftaran anggota pada tab ini{q.trim() ? ` untuk "${q.trim()}"` : ""}.
        </div>
      ) : (
        <div className="cards-grid">
          {filtered.map((r) => (
            <div key={r.userId} className="card member-card" style={{ display: "grid", gap: 10 }}>
              <div className="member-card-head">
                <RegistrationAvatar foto={r.foto} name={r.name} size={40} />
                <div className="member-card-head-info" style={{ minWidth: 0 }}>
                  <div className="member-card-name">{r.name}</div>
                  <div className="muted" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {r.nomorUnik ? `${r.nomorUnik} · ` : ""}{r.email}
                  </div>
                </div>
                <span className={`pill ${r.approvalStatus === "pending" ? "pill-amber" : r.approvalStatus === "approved" ? "pill-emerald" : "pill-red"}`}>
                  {r.approvalStatus === "pending" ? "Menunggu" : r.approvalStatus === "approved" ? "Disetujui" : "Ditolak"}
                </span>
              </div>

              <div style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <IcoMapPin size={13} />
                  <span>{r.desaNama || "—"} / {r.kelompokNama || "—"}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <IcoPhone size={13} />
                  <span>{r.noTelp || "—"} · {r.kategori || "Generus"} ({r.pendidikan || "—"}{r.kelas ? ` ${r.kelas}` : ""})</span>
                </div>
                <div style={{ fontSize: 11 }}>Daftar: {fmtDate(r.createdAt)}</div>
              </div>

              <div className="member-card-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetail(r)}>
                  <IcoSearch size={14} /> Detail
                </button>
                {r.approvalStatus === "rejected" && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openWaModal(r)}
                    title={r.noTelp ? `Kirim / salin template WA ke ${r.noTelp}` : "Salin template WA perbaikan"}
                    style={{ color: "#15803d", borderColor: "#bbf7d0", background: "#f0fdf4" }}
                  >
                    <IcoMessage size={14} /> WA Perbaikan
                  </button>
                )}
                {r.approvalStatus !== "approved" && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyId === r.userId}
                    onClick={() => void act(r.userId, "approve")}
                    style={{ flex: 1 }}
                  >
                    <IcoCheck size={14} /> Setujui
                  </button>
                )}
                {r.approvalStatus !== "rejected" && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === r.userId}
                    onClick={() => void act(r.userId, "reject")}
                    style={{ color: "#b91c1c" }}
                  >
                    <IcoX size={14} /> Tolak
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {detail && (
        <Modal
          confirmOnClose
          onClose={() => setDetail(null)}
          title={`Detail Pendaftaran — ${detail.name}`}
        >
          <div style={{ display: "grid", gap: 10, fontSize: 13 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, paddingBottom: 10, borderBottom: "1px solid var(--line)" }}>
              {detail.foto && detail.foto.trim() ? (
                <a href={detail.foto} target="_blank" rel="noreferrer" title="Buka foto ukuran penuh" style={{ display: "inline-flex", flexShrink: 0 }}>
                  <RegistrationAvatar foto={detail.foto} name={detail.name} size={64} />
                </a>
              ) : (
                <RegistrationAvatar foto={detail.foto} name={detail.name} size={64} />
              )}
              <div style={{ minWidth: 0, display: "grid", gap: 4 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: "var(--ink)" }}>{detail.name}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 12 }}>
                  <IcoMail size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{detail.email}</span>
                </div>
                <div>
                  <span className={`pill ${detail.approvalStatus === "pending" ? "pill-amber" : detail.approvalStatus === "approved" ? "pill-emerald" : "pill-red"}`}>
                    {detail.approvalStatus === "pending" ? "Menunggu" : detail.approvalStatus === "approved" ? "Disetujui" : "Ditolak"}
                  </span>
                </div>
              </div>
            </div>
            <div><strong>Nomor Unik:</strong> {detail.nomorUnik || "—"}</div>
            <div><strong>Wilayah:</strong> {detail.desaNama || "—"} / {detail.kelompokNama || "—"}</div>
            <div><strong>Jenis Kelamin:</strong> {detail.jenisKelamin === "P" ? "Perempuan" : "Laki-laki"}</div>
            <div><strong>Jenjang / Pendidikan:</strong> {detail.kategori || "Generus"} — {detail.pendidikan || "—"}{detail.kelas ? ` (${detail.kelas})` : ""}</div>
            {detail.pekerjaan && <div><strong>Pekerjaan:</strong> {detail.pekerjaan}</div>}
            <div><strong>No. WA / HP:</strong> {detail.noTelp || "—"}</div>
            <div><strong>Orang Tua:</strong> {detail.namaOrtu || "—"}</div>
            <div><strong>Domisili:</strong> {detail.domisiliAnak || "—"}</div>
            <div><strong>Waktu Daftar:</strong> {fmtDate(detail.createdAt)}</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
              {detail.approvalStatus === "rejected" && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const target = detail;
                    setDetail(null);
                    openWaModal(target);
                  }}
                  style={{ color: "#15803d", borderColor: "#bbf7d0", background: "#f0fdf4" }}
                >
                  <IcoMessage size={14} /> WA Perbaikan
                </button>
              )}
              {detail.approvalStatus !== "rejected" && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busyId === detail.userId}
                  onClick={() => void act(detail.userId, "reject")}
                  style={{ color: "#b91c1c" }}
                >
                  <IcoX size={14} /> Tolak
                </button>
              )}
              {detail.approvalStatus !== "approved" && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyId === detail.userId}
                  onClick={() => void act(detail.userId, "approve")}
                >
                  <IcoCheck size={14} /> Setujui Akun
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {waTarget && (() => {
        const waPhone = normalizeWaPhone(waTarget.noTelp);
        const waMeUrl = waPhone
          ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waMessage)}`
          : null;
        const missingWilayah = !waTarget.desaId || !waTarget.kelompokId || !waTarget.desaNama || !waTarget.kelompokNama;

        return (
          <Modal
            onClose={() => setWaTarget(null)}
            title={`Template WA Perbaikan — ${waTarget.name}`}
          >
            <div style={{ display: "grid", gap: 12, fontSize: 13 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: waPhone ? "#f0fdf4" : "#fffbeb",
                  border: `1px solid ${waPhone ? "#bbf7d0" : "#fde68a"}`,
                }}
              >
                <div style={{ display: "grid", gap: 2 }}>
                  <div style={{ fontWeight: 700, color: "var(--ink)" }}>{waTarget.name}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Wilayah: {waTarget.desaNama || "—"} / {waTarget.kelompokNama || "—"}
                    {missingWilayah && (
                      <span style={{ color: "#b91c1c", fontWeight: 600, marginLeft: 6 }}>
                        (Desa/Kelompok kosong)
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: waPhone ? "#15803d" : "#b45309" }}>
                  {waPhone ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <IcoPhone size={13} /> {waTarget.noTelp} (wa.me/{waPhone})
                    </span>
                  ) : (
                    <span>Nomor WA belum tercatat — gunakan tombol Salin Template</span>
                  )}
                </div>
              </div>

              {/* Box Link & Kode Khusus Perbaikan */}
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: waFixErr ? "1px solid #fecaca" : "1px solid #bbf7d0",
                  background: waFixErr ? "#fef2f2" : "#f0fdf4",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: waFixErr ? "#991b1b" : "#166534" }}>
                    <IcoLink size={13} />
                    Link Khusus Lengkapi Data
                    {waFixCode && (
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: "#dcfce7",
                          border: "1px solid #86efac",
                          fontFamily: "monospace",
                          fontSize: 11.5,
                          fontWeight: 800,
                          color: "#14532d",
                        }}
                      >
                        {waFixCode}
                      </span>
                    )}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={waFixLoading || !waFixUrl}
                      onClick={() => void copyFixLink()}
                      style={{ padding: "3px 8px", fontSize: 11.5, background: "#fff" }}
                    >
                      {linkCopied ? <IcoCheck size={12} /> : <IcoCopy size={12} />}
                      {linkCopied ? "Link Tersalin" : "Salin Link"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={waFixLoading}
                      onClick={() => void generateFixLink(waTarget, waReason)}
                      style={{ padding: "3px 8px", fontSize: 11.5, background: "#fff" }}
                      title="Buat kode perbaikan baru (kode lama otomatis hangus)"
                    >
                      <IcoRefresh size={12} />
                      Kode Baru
                    </button>
                  </div>
                </div>
                {waFixLoading ? (
                  <div style={{ fontSize: 12, color: "#15803d" }}>Membuat kode unik perbaikan untuk {waTarget.name}…</div>
                ) : waFixErr ? (
                  <div style={{ fontSize: 12, color: "#991b1b" }}>{waFixErr}</div>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: 12,
                        fontFamily: "monospace",
                        color: "#14532d",
                        wordBreak: "break-all",
                        background: "#ffffff",
                        padding: "6px 8px",
                        borderRadius: 6,
                        border: "1px solid #dcfce7",
                      }}
                    >
                      {waFixUrl}
                    </div>
                    <div style={{ fontSize: 11, color: "#15803d" }}>
                      Data lama pendaftar otomatis terisi saat link dibuka. Berlaku 7 hari{waFixExpires ? ` (s/d ${fmtDate(waFixExpires)})` : ""} &amp; sekali pakai.
                    </div>
                  </>
                )}
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  Pilih Cepat Alasan Perbaikan
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {WA_REASON_PRESETS.map((preset) => {
                    const active = waReason.trim() === preset.text;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => updateWaReason(preset.text)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          border: active ? "1px solid #15803d" : "1px solid var(--line)",
                          background: active ? "#dcfce7" : "var(--surface)",
                          color: active ? "#166534" : "var(--ink)",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label style={{ display: "grid", gap: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                  Alasan Perbaikan (bisa diedit)
                </span>
                <textarea
                  rows={2}
                  value={waReason}
                  onChange={(e) => updateWaReason(e.target.value)}
                  placeholder="Tulis alasan penolakan / hal yang perlu diperbaiki..."
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    fontSize: 12.5,
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
              </label>

              <label style={{ display: "grid", gap: 5 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
                    Preview Pesan WhatsApp
                  </span>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                    {waFixCode ? `Sudah termasuk link kode ${waFixCode}` : `Sudah termasuk link ${getRegistrationFixUrl()}`}
                  </span>
                </div>
                <textarea
                  rows={10}
                  value={waMessage}
                  onChange={(e) => {
                    setWaMessage(e.target.value);
                    setWaCopied(false);
                  }}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--line)",
                    fontSize: 12.5,
                    lineHeight: 1.5,
                    fontFamily: "inherit",
                    resize: "vertical",
                    background: "#fafafa",
                  }}
                />
              </label>

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setWaTarget(null)}
                >
                  Tutup
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={waFixLoading}
                  onClick={() => void copyWaTemplate()}
                  style={{
                    borderColor: waCopied ? "#86efac" : "var(--line)",
                    background: waCopied ? "#f0fdf4" : undefined,
                    color: waCopied ? "#15803d" : "var(--ink)",
                  }}
                >
                  {waCopied ? <IcoCheck size={14} /> : <IcoCopy size={14} />}
                  {waCopied ? "Tersalin!" : "Salin Template"}
                </button>
                {waMeUrl && !waFixLoading && (
                  <a
                    href={waMeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary btn-sm"
                    style={{
                      background: "#15803d",
                      borderColor: "#15803d",
                      color: "#fff",
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <IcoMessage size={14} /> Buka wa.me <IcoExternal size={12} />
                  </a>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
