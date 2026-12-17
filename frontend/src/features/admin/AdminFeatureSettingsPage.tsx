import { useState } from "react";
import { Briefcase, Store, MessagesSquare, UserCheck, ScanFace, Eye, EyeOff, Info, CheckCircle2, AlertCircle } from "lucide-react";
import PageHeader from "../../components/admin/PageHeader";
import ChangePasswordCard from "../../components/ChangePasswordCard";
import NotificationToggle from "../../components/NotificationToggle";
import { useFeatureFlags } from "../../lib/featureFlags";
import type { FeatureFlagKey } from "../../../../shared/featureFlags";

type FeatureCardItem = {
  key: FeatureFlagKey;
  title: string;
  subtitle: string;
  impact: string;
  onLabel?: string;
  offLabel?: string;
  icon: typeof Briefcase;
  accentBg: string;
  accentColor: string;
};

const FEATURE_ITEMS: FeatureCardItem[] = [
  {
    key: "registrationApproval",
    title: "Approval Pendaftaran Anggota",
    subtitle: "Setiap anggota baru yang mendaftar lewat link registrasi wajib disetujui admin wilayah terlebih dahulu sebelum bisa login.",
    impact: "Admin Daerah dapat menyetujui seluruh wilayah, Admin Desa khusus desanya, dan Admin Kelompok khusus kelompoknya di menu Pengajuan → Pendaftaran Anggota.",
    onLabel: "Wajib Approval",
    offLabel: "Langsung Aktif",
    icon: UserCheck,
    accentBg: "#fef3c7",
    accentColor: "#b45309",
  },
  {
    key: "selfiePresensi",
    title: "Selfie Presensi (Verifikasi Wajah 1:1)",
    subtitle: "Wajibkan selfie kamera langsung (liveness + cocok 1:1 foto profil) saat anggota scan QR presensi kegiatan.",
    impact: "Jika dimatikan, scan QR langsung mencatat kehadiran tanpa selfie. Pendaftaran wajah saat upload foto profil & registrasi akun tetap wajib.",
    onLabel: "Wajib Selfie",
    offLabel: "Tanpa Selfie",
    icon: ScanFace,
    accentBg: "#f0fdfa",
    accentColor: "#0f766e",
  },
  {
    key: "pekerjaan",
    title: "Pekerjaan (Lowongan Kerja)",
    subtitle: "Papan lowongan kerja, peluang usaha, dan kerja sampingan antar warga.",
    impact: "Menyembunyikan tab Lowongan Kerja di Member, kartu Info Loker di Beranda, dan menu Loker di Admin.",
    icon: Briefcase,
    accentBg: "#eef2ff",
    accentColor: "#4338ca",
  },
  {
    key: "lapak",
    title: "Lapak Warga",
    subtitle: "Direktori usaha kuliner, jasa servis, desain, les privat, dan produk warga.",
    impact: "Menyembunyikan tab Lapak Warga di halaman Pekerjaan Member dan menu Lapak Warga di Admin.",
    icon: Store,
    accentBg: "#ecfdf5",
    accentColor: "#047857",
  },
  {
    key: "komunitas",
    title: "Komunitas",
    subtitle: "Hub Komunitas berisi Pintu Masuk Grup WA, Papan Ajak Bareng, dan Teman Se-Minat.",
    impact: "Menyembunyikan menu Komunitas di navigasi Member dan menu pengelolaan Komunitas di Admin.",
    icon: MessagesSquare,
    accentBg: "#fff7ed",
    accentColor: "#c2410c",
  },
];

export default function AdminFeatureSettingsPage() {
  const { features, loading, updateFeatures } = useFeatureFlags();
  const [savingKey, setSavingKey] = useState<FeatureFlagKey | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const activeCount = FEATURE_ITEMS.filter((item) => features[item.key]).length;

  const handleToggle = async (item: FeatureCardItem) => {
    const nextVal = !features[item.key];
    setSavingKey(item.key);
    setToast(null);
    try {
      await updateFeatures({ [item.key]: nextVal });
      setToast({
        type: "ok",
        text: nextVal
          ? `Fitur "${item.title}" sekarang ditampilkan.`
          : `Fitur "${item.title}" disembunyikan sementara.`,
      });
    } catch (e: any) {
      setToast({
        type: "err",
        text: e?.message || "Gagal menyimpan pengaturan fitur.",
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 820 }}>
      <PageHeader
        title="Pengaturan Fitur"
        sub="Atur fitur mana saja yang ditampilkan atau disembunyikan sementara di aplikasi Member dan Admin."
        action={
          <span className="pill" style={{ fontSize: 12, fontWeight: 700 }}>
            {activeCount} / {FEATURE_ITEMS.length} fitur aktif
          </span>
        }
      />

      <div
        className="card"
        style={{
          padding: "12px 16px",
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          background: "#f8fafc",
          borderColor: "#e2e8f0",
          fontSize: 13,
          color: "var(--muted)",
          lineHeight: 1.5,
        }}
      >
        <Info size={18} style={{ color: "var(--primary)", flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong style={{ color: "var(--ink)" }}>Data tetap aman.</strong> Menyembunyikan fitur tidak menghapus
          data yang sudah ada di database — fitur hanya disembunyikan dari menu dan diblokir aksesnya sampai Admin
          Daerah mengaktifkannya kembali.
        </div>
      </div>

      {toast && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            fontWeight: 600,
            background: toast.type === "ok" ? "#ecfdf5" : "#fef2f2",
            color: toast.type === "ok" ? "#065f46" : "#991b1b",
            border: `1px solid ${toast.type === "ok" ? "#a7f3d0" : "#fecaca"}`,
          }}
        >
          {toast.type === "ok" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {FEATURE_ITEMS.map((item) => {
          const Icon = item.icon;
          const enabled = features[item.key];
          const isSaving = savingKey === item.key;

          return (
            <div
              key={item.key}
              className="card"
              style={{
                padding: 18,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
                flexWrap: "wrap",
                opacity: loading ? 0.65 : 1,
                borderColor: enabled ? "var(--line)" : "#e2e8f0",
                background: enabled ? "#fff" : "#fafafa",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flex: "1 1 320px", minWidth: 0 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: enabled ? item.accentBg : "#f1f5f9",
                    color: enabled ? item.accentColor : "#64748b",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon size={22} />
                </div>

                <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--ink)" }}>{item.title}</h3>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 9px",
                        borderRadius: 999,
                        background: enabled ? "#dcfce7" : "#f1f5f9",
                        color: enabled ? "#166534" : "#475569",
                      }}
                    >
                      {enabled ? <Eye size={12} /> : <EyeOff size={12} />}
                      {enabled ? (item.onLabel ?? "Ditampilkan") : (item.offLabel ?? "Disembunyikan")}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--ink)", opacity: 0.85, lineHeight: 1.45 }}>
                    {item.subtitle}
                  </p>
                  <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.4 }}>
                    {item.impact}
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`Ubah status fitur ${item.title}`}
                  disabled={loading || isSaving}
                  onClick={() => void handleToggle(item)}
                  style={{
                    position: "relative",
                    width: 52,
                    height: 28,
                    borderRadius: 999,
                    border: "none",
                    padding: 0,
                    cursor: loading || isSaving ? "wait" : "pointer",
                    background: enabled ? "var(--primary, #ea580c)" : "#cbd5e1",
                    transition: "background 160ms ease",
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      position: "absolute",
                      top: 3,
                      left: enabled ? 27 : 3,
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                      background: "#fff",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.22)",
                      transition: "left 160ms ease",
                    }}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
        <NotificationToggle role="admin_daerah" isAdminDaerah />
        <ChangePasswordCard />
      </div>
    </div>
  );
}
