import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportClientError } from "../lib/errorTracker";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || "Terjadi kesalahan tampilan." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientError({
      message: error?.message || "React render crash",
      stack: [error?.stack, info?.componentStack].filter(Boolean).join("\n\n"),
      level: "fatal",
      meta: { type: "react.ErrorBoundary" },
    });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          background: "#faf7f2",
          color: "#1b0f0a",
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: "100%",
            background: "#fff",
            borderRadius: 16,
            padding: 24,
            boxShadow: "0 10px 30px rgba(0,0,0,0.08)",
            border: "1px solid rgba(27,15,10,0.1)",
            textAlign: "center",
          }}
        >
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Halaman Mengalami Gangguan</h2>
          <p style={{ fontSize: 13.5, color: "#6b5e55", marginBottom: 18 }}>
            Laporan error sudah otomatis dikirim ke tim Admin Daerah agar segera diperbaiki.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: "#1b0f0a",
              color: "#fff",
              border: "none",
              borderRadius: 10,
              padding: "10px 18px",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Muat Ulang Halaman
          </button>
        </div>
      </div>
    );
  }
}
