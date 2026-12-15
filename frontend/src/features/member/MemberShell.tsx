import { useMemo, useState } from "react";
import { Users, User, BarChart3, LogOut, Home, HelpCircle, Briefcase, Store, Menu, X, Camera, LifeBuoy } from "lucide-react";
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
  const [savingFoto, setSavingFoto] = useState(false);
  const [fotoErr, setFotoErr] = useState<string | null>(null);
  const [fotoSaved, setFotoSaved] = useState(false);

  const needsMandatoryFoto =
    user?.role === "generus" &&
    user?.hasFoto === false &&
    Boolean(me.id) &&
    !me.foto &&
    !fotoSaved;

  async function saveMandatoryFoto() {
    if (!mandatoryFoto) {
      setFotoErr("Pilih dan unggah foto profil terlebih dahulu.");
      return;
    }
    setSavingFoto(true);
    setFotoErr(null);
    try {
      await apiFetch("/api/profile", {
        method: "PUT",
        body: JSON.stringify({ foto: mandatoryFoto }),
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
          style={{ zIndex: 1500, display: "grid", placeItems: "center", padding: 16 }}
        >
          <div
            className="modal"
            style={{ maxWidth: 420, width: "100%", padding: 22, borderRadius: 20, display: "grid", gap: 14 }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  background: "rgba(15, 118, 110, 0.12)",
                  color: "#0f766e",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                }}
              >
                <Camera size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>Lengkapi Foto Profil</h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Foto profil wajib diisi agar identitasmu terverifikasi saat absensi & kegiatan.
                </p>
              </div>
            </div>

            <ProfilePhotoPicker value={mandatoryFoto} onChange={setMandatoryFoto} />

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
              style={{ width: "100%", fontWeight: 800 }}
            >
              {savingFoto ? "Menyimpan Foto..." : "Simpan Foto Profil"}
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
