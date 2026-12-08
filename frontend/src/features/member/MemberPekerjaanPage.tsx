import { useEffect, useState } from "react";
import { Briefcase, Sparkles, ShieldCheck, Store } from "lucide-react";
import type { MemberIdentity } from "./types";
import MemberLowonganPanel from "./MemberLowonganPanel";
import MemberLapakPanel from "./MemberLapakPanel";
import { useFeatureFlags } from "../../lib/featureFlags";

export default function MemberPekerjaanPage({ me }: { me: MemberIdentity }) {
  const { features } = useFeatureFlags();
  const [subTab, setSubTab] = useState<"loker" | "lapak">(() =>
    features.pekerjaan ? "loker" : "lapak"
  );

  useEffect(() => {
    if (subTab === "loker" && !features.pekerjaan && features.lapak) {
      setSubTab("lapak");
    } else if (subTab === "lapak" && !features.lapak && features.pekerjaan) {
      setSubTab("loker");
    }
  }, [subTab, features.pekerjaan, features.lapak]);

  if (!features.pekerjaan && !features.lapak) {
    return null;
  }

  const effectiveTab: "loker" | "lapak" =
    subTab === "loker" && features.pekerjaan
      ? "loker"
      : features.lapak
      ? "lapak"
      : "loker";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16, width: "100%", minWidth: 0 }}>
      {/* Header Banner */}
      <div
        className="card"
        style={{
          padding: 0,
          overflow: "hidden",
          borderRadius: 20,
          background:
            effectiveTab === "loker"
              ? "linear-gradient(135deg, #1e1b4b 0%, #312e81 60%, #4338ca 100%)"
              : "linear-gradient(135deg, #064e3b 0%, #047857 60%, #0d9488 100%)",
          color: "#fff",
          boxShadow: "0 8px 30px rgba(49, 46, 129, 0.18)",
        }}
      >
        <div style={{ padding: "20px 20px 18px", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.15)", padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, width: "fit-content", backdropFilter: "blur(8px)" }}>
                <Sparkles size={12} color="#fde047" />
                <span>{effectiveTab === "loker" ? "Peluang & Sinergi Generus" : "Ekonomi & Usaha Warga"}</span>
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.03em", margin: 0, lineHeight: 1.2 }}>
                {effectiveTab === "loker" ? "Pekerjaan & Opportunity" : "Lapak Usaha & Jasa Warga"}
              </h2>
              <p style={{ fontSize: 12, margin: 0, opacity: 0.85, lineHeight: 1.4, maxWidth: 520 }}>
                {effectiveTab === "loker"
                  ? "Ruang berbagi info lowongan kerja, peluang usaha, dan kerja sampingan antar sesama warga muda-mudi Cengkareng."
                  : "Direktori usaha kuliner, jasa servis, desain, les privat, dan produk karya sesama warga Cengkareng. Yuk saling dukung!"}
              </p>
            </div>

            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                background: "rgba(255,255,255,0.12)",
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                border: "1px solid rgba(255,255,255,0.2)",
              }}
            >
              {effectiveTab === "loker" ? <Briefcase size={22} color="#fff" /> : <Store size={22} color="#fff" />}
            </div>
          </div>

          <div
            style={{
              marginTop: 14,
              paddingTop: 12,
              borderTop: "1px solid rgba(255,255,255,0.12)",
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 11,
              opacity: 0.85,
              flexWrap: "wrap",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <ShieldCheck size={13} color="#a7f3d0" /> Postingan Langsung Tayang
            </span>
            <span>•</span>
            <span>Wilayah: {me.desa ? `${me.desa}, Cengkareng` : "Daerah Cengkareng"}</span>
          </div>
        </div>
      </div>

      {/* Sub-tabs: Lowongan Kerja | Lapak Warga (hanya tampil jika kedua fitur aktif) */}
      {features.pekerjaan && features.lapak && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 6,
            background: "rgba(180, 120, 80, 0.08)",
            border: "1px solid var(--line, #e8ddd0)",
            padding: 5,
            borderRadius: 14,
          }}
        >
          <button
            type="button"
            onClick={() => setSubTab("loker")}
            style={{
              border: "none",
              borderRadius: 10,
              padding: "10px 12px",
              fontWeight: 800,
              fontSize: 13,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              background: effectiveTab === "loker" ? "#fff" : "transparent",
              color: effectiveTab === "loker" ? "#312e81" : "var(--muted, #64748b)",
              boxShadow: effectiveTab === "loker" ? "0 2px 8px rgba(15,23,42,0.08)" : "none",
            }}
          >
            <Briefcase size={15} /> Lowongan Kerja
          </button>
          <button
            type="button"
            onClick={() => setSubTab("lapak")}
            style={{
              border: "none",
              borderRadius: 10,
              padding: "10px 12px",
              fontWeight: 800,
              fontSize: 13,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              background: effectiveTab === "lapak" ? "#fff" : "transparent",
              color: effectiveTab === "lapak" ? "#047857" : "var(--muted, #64748b)",
              boxShadow: effectiveTab === "lapak" ? "0 2px 8px rgba(15,23,42,0.08)" : "none",
            }}
          >
            <Store size={15} /> Lapak Warga
          </button>
        </div>
      )}

      {/* Main Content */}
      {effectiveTab === "loker" ? <MemberLowonganPanel /> : <MemberLapakPanel />}
    </div>
  );
}
