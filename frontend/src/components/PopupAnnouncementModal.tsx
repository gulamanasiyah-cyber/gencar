import { useEffect, useState } from "react";
import { X, ExternalLink, BellRing, CheckCircle2 } from "lucide-react";
import { apiFetch } from "../lib/api";

export interface ActiveModalPopup {
  id: string;
  title: string;
  content: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  targetAudience: "admin" | "member";
  createdAt?: string | null;
}

export function PopupAnnouncementModal({
  audience,
  paused = false,
}: {
  audience: "admin" | "member";
  paused?: boolean;
}) {
  const [queue, setQueue] = useState<ActiveModalPopup[]>([]);
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (paused || loaded) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ items?: ActiveModalPopup[] }>(
          `/api/popups/active?audience=${audience}`,
        );
        if (!cancelled) {
          setQueue(Array.isArray(res.items) ? res.items : []);
          setIndex(0);
          setLoaded(true);
        }
      } catch {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audience, paused, loaded]);

  if (paused || queue.length === 0 || index >= queue.length) {
    return null;
  }

  const current = queue[index];
  const remaining = queue.length - index - 1;

  async function markSeenAndAdvance() {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/popups/${current.id}/seen`, { method: "POST" });
    } catch {
      // Tetap lanjut agar tidak memblokir pengguna
    } finally {
      setSubmitting(false);
      setIndex((prev) => prev + 1);
    }
  }

  function handleCtaClick() {
    if (!current.ctaUrl) return;
    const url = current.ctaUrl.trim();
    if (/^https?:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    } else if (url.startsWith("/")) {
      window.location.href = url;
    }
    void markSeenAndAdvance();
  }

  return (
    <div
      className="modal-backdrop"
      style={{
        zIndex: 1400,
        display: "grid",
        placeItems: "center",
        padding: 16,
        background: "rgba(15, 23, 42, 0.58)",
        backdropFilter: "blur(4px)",
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="popup-announcement-title"
    >
      <div
        className="modal"
        style={{
          maxWidth: 480,
          width: "100%",
          borderRadius: 20,
          overflow: "hidden",
          padding: 0,
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
          background: "var(--surface, #ffffff)",
        }}
      >
        {current.imageUrl && (
          <div style={{ position: "relative", width: "100%", maxHeight: 240, overflow: "hidden", background: "#f1f5f9" }}>
            <img
              src={current.imageUrl}
              alt={current.title}
              style={{ width: "100%", maxHeight: 240, objectFit: "cover", display: "block" }}
            />
            <button
              type="button"
              onClick={markSeenAndAdvance}
              disabled={submitting}
              aria-label="Tutup popup"
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                width: 34,
                height: 34,
                borderRadius: "50%",
                border: "none",
                background: "rgba(15, 23, 42, 0.65)",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>
        )}

        <div style={{ padding: 22, display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: audience === "admin" ? "#eff6ff" : "#ecfdf5",
                  color: audience === "admin" ? "#1d4ed8" : "#047857",
                  border: `1px solid ${audience === "admin" ? "#bfdbfe" : "#a7f3d0"}`,
                }}
              >
                <BellRing size={12} />
                {audience === "admin" ? "Pengumuman Admin" : "Info Terbaru"}
              </span>
              {queue.length > 1 && (
                <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>
                  {index + 1} / {queue.length}
                </span>
              )}
            </div>

            {!current.imageUrl && (
              <button
                type="button"
                onClick={markSeenAndAdvance}
                disabled={submitting}
                aria-label="Tutup popup"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  border: "1px solid var(--line, #e2e8f0)",
                  background: "transparent",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <h3
            id="popup-announcement-title"
            style={{ margin: 0, fontSize: 19, fontWeight: 900, lineHeight: 1.3 }}
          >
            {current.title}
          </h3>

          <div
            style={{
              fontSize: 14,
              lineHeight: 1.65,
              color: "var(--ink-soft, #334155)",
              whiteSpace: "pre-wrap",
              maxHeight: 260,
              overflowY: "auto",
            }}
          >
            {current.content}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
            {current.ctaLabel && current.ctaUrl && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCtaClick}
                disabled={submitting}
                style={{
                  flex: "1 1 140px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  fontWeight: 700,
                }}
              >
                <span>{current.ctaLabel}</span>
                <ExternalLink size={14} />
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={markSeenAndAdvance}
              disabled={submitting}
              style={{
                flex: "1 1 160px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                fontWeight: 800,
              }}
            >
              <CheckCircle2 size={15} />
              <span>
                {submitting
                  ? "Menyimpan..."
                  : remaining > 0
                    ? `Mengerti & Lanjut (${remaining} lagi)`
                    : "Saya Mengerti"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
