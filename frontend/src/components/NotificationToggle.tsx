import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, BellOff, BellRing, CheckCircle2, Loader2, Send } from "lucide-react";
import {
  disablePushNotifications,
  enablePushNotifications,
  fetchFcmStatus,
  getNotificationPermission,
  isPushSupported,
  sendTestNotification,
  type FcmStatusResponse,
} from "../lib/fcm";

export interface NotificationToggleProps {
  /** Role user saat ini (opsional) — jika "admin_daerah", tombol tes notifikasi ditampilkan */
  role?: string;
  /** Alternatif eksplisit untuk menampilkan tombol "Kirim Notifikasi Tes" */
  isAdminDaerah?: boolean;
  /** Mode kartu ringkas */
  compact?: boolean;
  className?: string;
}

type UiStatus = "loading" | "unsupported" | "unconfigured" | "blocked" | "active" | "inactive";

export default function NotificationToggle({
  role,
  isAdminDaerah,
  compact = false,
  className = "",
}: NotificationToggleProps) {
  const showTestButton = Boolean(isAdminDaerah || role === "admin_daerah");

  const [statusData, setStatusData] = useState<FcmStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    getNotificationPermission()
  );

  const refresh = useCallback(async () => {
    setPermission(getNotificationPermission());
    if (!isPushSupported()) {
      setLoading(false);
      return;
    }
    try {
      const data = await fetchFcmStatus();
      setStatusData(data);
    } catch {
      setStatusData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const uiStatus: UiStatus = (() => {
    if (loading) return "loading";
    if (!isPushSupported()) return "unsupported";
    if (permission === "denied") return "blocked";
    if (!statusData?.configured) return "unconfigured";
    if (statusData.registered && permission === "granted") return "active";
    return "inactive";
  })();

  const badgeConfig: Record<
    Exclude<UiStatus, "loading">,
    { label: string; bg: string; color: string; border: string }
  > = {
    active: {
      label: "Aktif",
      bg: "#ecfdf5",
      color: "#065f46",
      border: "#a7f3d0",
    },
    inactive: {
      label: "Nonaktif",
      bg: "#f1f5f9",
      color: "#475569",
      border: "#cbd5e1",
    },
    blocked: {
      label: "Diblokir Browser",
      bg: "#fef2f2",
      color: "#991b1b",
      border: "#fecaca",
    },
    unconfigured: {
      label: "Server Belum Dikonfigurasi",
      bg: "#fffbeb",
      color: "#92400e",
      border: "#fde68a",
    },
    unsupported: {
      label: "Tidak Didukung",
      bg: "#f1f5f9",
      color: "#64748b",
      border: "#cbd5e1",
    },
  };

  async function handleToggle() {
    setFeedback(null);
    setBusy(true);
    try {
      if (uiStatus === "active") {
        const res = await disablePushNotifications();
        setFeedback({ type: res.ok ? "ok" : "err", text: res.message });
      } else {
        const res = await enablePushNotifications();
        setFeedback({ type: res.ok ? "ok" : "err", text: res.message });
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    setFeedback(null);
    setTesting(true);
    try {
      const res = await sendTestNotification();
      if (res.success) {
        setFeedback({
          type: "ok",
          text: `Notifikasi tes terkirim ke ${res.sent} perangkat.`,
        });
      } else {
        setFeedback({
          type: "err",
          text: res.error || "Notifikasi tes gagal terkirim.",
        });
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal mengirim notifikasi tes.",
      });
    } finally {
      setTesting(false);
    }
  }

  const badge = uiStatus !== "loading" ? badgeConfig[uiStatus] : null;
  const canToggle =
    !loading && !busy && (uiStatus === "active" || uiStatus === "inactive");

  return (
    <div
      className={`card ${className}`.trim()}
      style={{ padding: compact ? 14 : 18, display: "grid", gap: 12 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background:
                uiStatus === "active"
                  ? "rgba(15, 118, 110, 0.12)"
                  : uiStatus === "blocked"
                  ? "rgba(220, 38, 38, 0.1)"
                  : "rgba(100, 116, 139, 0.12)",
              color:
                uiStatus === "active"
                  ? "#0f766e"
                  : uiStatus === "blocked"
                  ? "#dc2626"
                  : "#475569",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            {uiStatus === "active" ? (
              <BellRing size={18} />
            ) : uiStatus === "blocked" ? (
              <BellOff size={18} />
            ) : (
              <Bell size={18} />
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
                Notifikasi Kegiatan Baru
              </h3>
              {badge && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: badge.bg,
                    color: badge.color,
                    border: `1px solid ${badge.border}`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {badge.label}
                </span>
              )}
            </div>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
              {uiStatus === "blocked"
                ? "Izin notifikasi diblokir. Ubah izin di pengaturan situs browser Anda."
                : uiStatus === "unconfigured"
                ? "Layanan push notification belum dikonfigurasi di server."
                : uiStatus === "unsupported"
                ? "Browser ini belum mendukung Web Push Notification."
                : "Terima pemberitahuan langsung saat ada kegiatan baru di wilayah Anda."}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={uiStatus === "active" ? "btn" : "btn btn-primary"}
            disabled={!canToggle}
            onClick={handleToggle}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              padding: "7px 12px",
            }}
          >
            {loading || busy ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                {loading ? "Memuat..." : "Memproses..."}
              </>
            ) : uiStatus === "active" ? (
              <>
                <BellOff size={14} /> Nonaktifkan
              </>
            ) : (
              <>
                <Bell size={14} /> Aktifkan
              </>
            )}
          </button>

          {showTestButton && (
            <button
              type="button"
              className="btn"
              disabled={testing || uiStatus !== "active"}
              onClick={handleTest}
              title={
                uiStatus !== "active"
                  ? "Aktifkan notifikasi terlebih dahulu untuk mengirim tes"
                  : "Kirim notifikasi tes ke perangkat Anda"
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                padding: "7px 12px",
              }}
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Kirim Notifikasi Tes
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          style={{
            fontSize: 12,
            color: feedback.type === "ok" ? "#065f46" : "#991b1b",
            background: feedback.type === "ok" ? "#ecfdf5" : "#fef2f2",
            border: `1px solid ${feedback.type === "ok" ? "#a7f3d0" : "#fecaca"}`,
            borderRadius: 10,
            padding: "8px 10px",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {feedback.type === "ok" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
