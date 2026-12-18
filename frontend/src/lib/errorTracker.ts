// Global client-side error reporter -> /api/errors/report
const recentKeys = new Map<string, number>();
const DEDUP_WINDOW_MS = 15000;

export function reportClientError(payload: {
  message: string;
  stack?: string;
  level?: "error" | "warning" | "fatal";
  meta?: Record<string, unknown>;
}) {
  try {
    const msg = String(payload.message || "").trim();
    if (!msg) return;
    // Skip noisy benign browser ResizeObserver warnings
    if (msg.includes("ResizeObserver loop")) return;

    const key = `${payload.level || "error"}:${msg.slice(0, 140)}`;
    const now = Date.now();
    const prev = recentKeys.get(key) || 0;
    if (now - prev < DEDUP_WINDOW_MS) return;
    recentKeys.set(key, now);

    const body = JSON.stringify({
      message: msg.slice(0, 600),
      stack: payload.stack ? String(payload.stack).slice(0, 4000) : undefined,
      level: payload.level || "error",
      route: window.location.pathname + window.location.search,
      meta: {
        ...(payload.meta || {}),
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        online: navigator.onLine,
      },
    });

    fetch("/api/errors/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      credentials: "include",
      body,
      keepalive: true,
    }).catch(() => {
      // never throw from error tracker
    });
  } catch {
    // ignore
  }
}

let initialized = false;

export function initGlobalErrorTracking() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("error", (event) => {
    const err = event.error;
    const msg = err?.message || event.message || "Script error";
    const stack = err?.stack || (event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined);
    reportClientError({ message: msg, stack, level: "error", meta: { type: "window.error" } });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : JSON.stringify(reason || "Unhandled promise rejection");
    const stack = reason instanceof Error ? reason.stack : undefined;
    reportClientError({ message: msg, stack, level: "error", meta: { type: "unhandledrejection" } });
  });
}
