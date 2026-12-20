import { useEffect, useMemo, useState } from "react";
import { Users, User, BarChart3, LogOut, Home, HelpCircle, Briefcase, Store, Menu, X, Camera, LifeBuoy, Lock } from "lucide-react";
import type { MemberIdentity } from "./types";
import { startMemberTour } from "../../lib/tours/tourMember";
import { useFeatureFlags } from "../../lib/featureFlags";
import { useAuth } from "../../lib/auth";
import { apiFetch } from "../../lib/api";
import { ProfilePhotoPicker } from "../../components/ProfilePhotoPicker";
import { PopupAnnouncementModal } from "../../components/PopupAnnouncementModal";

export type MemberPageKey = "beranda" | "komunitas" | "pekerjaan" | "profil" | "statistik" | "tickets";

export default function MemberShell({
  page,
  setPage,
  me,
  onExit,
  onLogout,
  onFotoUpdated,
  children,
}: {
  page: MemberPageKey;
  setPage: (k: MemberPageKey) => void;
  me: MemberIdentity;
  onExit: () => void;
  onLogout?: () => void;
  onFotoUpdated?: (fotoUrl: string) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { features } = useFeatureFlags();
  const { user, refresh } = useAuth();
  const [mandatoryFoto, setMandatoryFoto] = useState("");
  const [mandatoryFace, setMandatoryFace] = useState<{ embedding: number[]; imageBase64: string } | null>(null);
  const [mandatoryQualityImg, setMandatoryQualityImg] = useState<string | null>(null);
  const [savingFoto, setSavingFoto] = useState(false);
  const [fotoErr, setFotoErr] = useState<string | null>(null);
  const [fotoSaved, setFotoSaved] = useState(false);

  const hasOwnFoto = Boolean(String(me.foto ?? "").trim());
  const flaggedReupload = Boolean(me.facePhotoReview?.mustReupload);
  const requireFaceCheck = Boolean(features.selfiePresensi);
  const needsMandatoryFoto =
    user?.role === "generus" &&
    !fotoSaved &&
    (flaggedReupload || (Boolean(me.id) ? !hasOwnFoto : user?.hasFoto === false));

  useEffect(() => {
    setFotoSaved(false);
    setMandatoryFoto("");
    setMandatoryFace(null);
    setMandatoryQualityImg(null);
    setFotoErr(null);
  }, [user?.id, user?.userId]);

  // Kunci scroll & blokir tombol Escape selama modal upload foto wajib terbuka
  useEffect(() => {
    if (!needsMandatoryFoto) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", blockEscape, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", blockEscape, true);
    };
  }, [needsMandatoryFoto]);

  async function saveMandatoryFoto() {
    if (!mandatoryFoto) {
      setFotoErr("Pilih dan unggah foto profil terlebih dahulu.");
      return;
    }
    if (requireFaceCheck && !mandatoryFace) {
      setFotoErr("Verifikasi wajah pada foto profil belum selesai. Unggah ulang foto wajah yang jelas.");
      return;
    }
    setSavingFoto(true);
    setFotoErr(null);
    try {
      const faceImgToVerify = mandatoryFace?.imageBase64 || mandatoryQualityImg || undefined;
      await apiFetch("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          foto: mandatoryFoto,
          ...(requireFaceCheck && mandatoryFace
            ? { faceEmbedding: mandatoryFace.embedding }
            : {}),
          ...(faceImgToVerify ? { faceImageBase64: faceImgToVerify } : {}),
        }),
      });
      setFotoSaved(true);
      onFotoUpdated?.(mandatoryFoto);
      void refresh();
    } catch (e: unknown) {
      setFotoErr(e instanceof Error ? e.message : "Gagal menyimpan foto profil.");
    } finally {
      setSavingFoto(false);
    }
  }

  const NAV = useMemo(() => {
    const items: { key: MemberPageKey; label: string; icon: typeof Home; id?: string }[] = [
      { key: "beranda", label: "Beranda", icon: Home },
    ];
    if (features.komunitas) {
      items.push({ key: "komunitas", label: "Komunitas", icon: Users });
    }
    if (features.pekerjaan || features.lapak) {
      items.push({
        key: "pekerjaan",
        label: features.pekerjaan ? "Loker" : "Lapak",
        icon: features.pekerjaan ? Briefcase : Store,
        id: "tour-member-nav-pekerjaan",
      });
    }
    items.push({ key: "profil", label: "Profil", icon: User });
    items.push({ key: "statistik", label: "Statistik", icon: BarChart3 });
    items.push({ key: "tickets", label: "Tiket", icon: LifeBuoy });
    return items;
  }, [features.komunitas, features.pekerjaan, features.lapak]);
  return (
    <div className="member-shell">
      <header className="member-topbar">
        <div className="member-topbar-left">
          <img className="member-topbar-logo" src="/logos/gencar.png" alt="GENCAR" width={36} height={36} decoding="async" />
          <div style={{ minWidth: 0 }}>
            <div className="member-topbar-title">GENCAR</div>
            <div className="member-topbar-sub">Cengkareng</div>
          </div>
        </div>
        <div className="member-topbar-right">
          <button
            type="button"
            className="member-topbar-btn"
            onClick={() => {
              if (page !== "beranda") setPage("beranda");
              startMemberTour({ force: true });
            }}
            title="Panduan Aplikasi"
            aria-label="Panduan Aplikasi"
          >
            <HelpCircle size={14} />
            <span>Panduan</span>
          </button>
          <span className="pill" style={{ fontSize: 11 }}>
            <Users size={12} /> {me.nama.split(" ")[0]}
          </span>
          <button
            type="button"
            className="member-topbar-logout-btn"
            onClick={() => (onLogout ?? onExit)()}
            title="Keluar — hapus sesi"
            aria-label="Keluar akun"
          >
            <LogOut size={14} />
            <span className="member-topbar-logout-text">Keluar</span>
          </button>
          <button type="button" className="member-burger" aria-label="Menu" onClick={() => setOpen((v) => !v)}>
            {open ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </header>

      {open && <div className="member-overlay" onClick={() => setOpen(false)} />}

      <nav className={`member-nav ${open ? "open" : ""}`} aria-label="Member navigation">
        {NAV.map((n) => {
          const Icon = n.icon;
          const active = page === n.key;
          return (
            <button
              key={n.key}
              id={n.id}
              type="button"
              className={`member-nav-item ${n.id ? n.id : ""} ${active ? "active" : ""}`}
              onClick={() => {
                setPage(n.key);
                setOpen(false);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <Icon size={18} />
              <span>{n.label}</span>
            </button>
          );
        })}
        {open && (
          <>
            <div style={{ height: 1, background: "var(--line)", margin: "4px 0" }} />
            <button
              type="button"
              className="member-nav-item"
              onClick={() => {
                setOpen(false);
                if (page !== "beranda") setPage("beranda");
                startMemberTour({ force: true });
              }}
            >
              <HelpCircle size={18} />
              <span>Panduan Fitur</span>
            </button>
            <button
              type="button"
              className="member-nav-item"
              style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
              onClick={() => {
                setOpen(false);
                (onLogout ?? onExit)();
              }}
            >
              <LogOut size={18} />
              <span>Keluar dari Akun</span>
            </button>
          </>
        )}
      </nav>

      <main className="member-main">{children}</main>

      <PopupAnnouncementModal audience="member" paused={needsMandatoryFoto} />

      {needsMandatoryFoto && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mandatory-foto-title"
          onClick={(e) => e.stopPropagation()}
          style={{
            zIndex: 2000,
            display: "grid",
            placeItems: "center",
            padding: 16,
            background: "rgba(15, 23, 42, 0.72)",
            backdropFilter: "blur(6px)",
          }}
        >
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 430, width: "100%", padding: 24, borderRadius: 20, display: "grid", gap: 16 }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 14,
                  background: "rgba(15, 118, 110, 0.12)",
                  color: "#0f766e",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                }}
              >
                <Camera size={22} />
              </div>
              <div>
                <h3 id="mandatory-foto-title" style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>
                  {flaggedReupload ? "Wajib Upload Ulang Foto Profil" : "Wajib Upload Foto Profil"}
                </h3>
                <p className="muted" style={{ margin: "4px 0 0", fontSize: 12.5, lineHeight: 1.5 }}>
                  {flaggedReupload
                    ? "Foto profil kamu sebelumnya belum memenuhi syarat verifikasi wajah untuk absensi. Unggah foto baru yang jelas agar akunmu aktif kembali."
                    : "Kamu belum mengatur foto profil sendiri. Unggah foto profilmu dulu agar identitas terverifikasi saat absensi dan kegiatan."}
                </p>
              </div>
            </div>

            {flaggedReupload && me.facePhotoReview?.reason && (
              <div
                style={{
                  fontSize: 12,
                  color: "#92400e",
                  background: "#fffbeb",
                  border: "1px solid #fcd34d",
                  borderRadius: 10,
                  padding: "9px 11px",
                  lineHeight: 1.5,
                }}
              >
                <strong>Alasan perlu upload ulang:</strong> {me.facePhotoReview.reason}
              </div>
            )}

            <ProfilePhotoPicker
              value={mandatoryFoto}
              onChange={setMandatoryFoto}
              requireFaceEnrollment={requireFaceCheck}
              requireKenariQuality={true}
              onFaceExtracted={setMandatoryFace}
              onQualityVerified={setMandatoryQualityImg}
              label="Foto Profil Sendiri (Wajah Jelas) *"
            />

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 11.5,
                color: "#475569",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: "8px 10px",
              }}
            >
              <Lock size={13} style={{ flexShrink: 0, color: "#0f766e" }} />
              <span>Halaman Muda-Mudi baru bisa diakses setelah kamu mengunggah dan menyimpan foto profil.</span>
            </div>

            {fotoErr && (
              <div style={{ fontSize: 12, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "8px 10px" }}>
                {fotoErr}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={savingFoto || !mandatoryFoto}
              onClick={saveMandatoryFoto}
              style={{ width: "100%", fontWeight: 800, padding: "11px 16px" }}
            >
              {savingFoto ? "Menyimpan Foto..." : "Simpan Foto & Lanjutkan"}
            </button>
          </div>
        </div>
      )}

      <nav
        className="member-bottom"
        aria-label="Member bottom navigation"
        style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }}
      >
        {NAV.map((n) => {
          const Icon = n.icon;
          return (
            <button
              key={n.key}
              id={n.id ? `bottom-${n.id}` : undefined}
              type="button"
              className={`${n.id ? n.id : ""} ${page === n.key ? "active" : ""}`}
              onClick={() => {
                setPage(n.key);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <Icon size={18} />
              <span>{n.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
