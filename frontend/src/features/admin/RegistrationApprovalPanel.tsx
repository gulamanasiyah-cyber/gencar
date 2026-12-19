import { useEffect, useMemo, useState } from "react";
import { Check as IcoCheck, X as IcoX, Clock3 as IcoClock, Search as IcoSearch, AlertCircle as IcoAlert, UserCheck as IcoUserCheck, MapPin as IcoMapPin, Phone as IcoPhone, Mail as IcoMail } from "lucide-react";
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

              <div className="member-card-actions" style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetail(r)}>
                  <IcoSearch size={14} /> Detail
                </button>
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
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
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
    </div>
  );
}
