import { useRef, useState } from "react";
import { Download, X, ShieldCheck, MapPin, Home, GraduationCap } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toPng } from "html-to-image";
import type { MemberIdentity } from "./types";
import { MemberAvatar } from "./avatars";

export default function MemberIdCardModal({
  me,
  onClose,
}: {
  me: MemberIdentity;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    const el = cardRef.current;
    if (!el) return;
    setDownloading(true);
    try {
      const url = await toPng(el, { cacheBust: true, pixelRatio: 3 });
      const a = document.createElement("a");
      a.href = url;
      a.download = `kartu-anggota-${me.nomorUnik ?? me.id}.png`;
      a.click();
    } catch {
      alert("Gagal mengunduh kartu. Coba lagi.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        zIndex: 1000,
        display: "grid",
        placeItems: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(380px, 100%)", display: "grid", gap: 12 }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#fff" }}>
          <span style={{ fontWeight: 800, fontSize: 15 }}>Kartu Anggota Digital</span>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.16)",
              border: "none",
              color: "#fff",
              borderRadius: 999,
              width: 32,
              height: 32,
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        {/* Printable ID Card */}
        <div
          ref={cardRef}
          style={{
            borderRadius: 22,
            overflow: "hidden",
            background: "#ffffff",
            boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
            border: "1px solid rgba(255,255,255,0.2)",
          }}
        >
          {/* Card Header Banner */}
          <div
            style={{
              background: "linear-gradient(135deg, #064e3b 0%, #047857 55%, #0d9488 100%)",
              color: "#fff",
              padding: "18px 20px 16px",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 10, letterSpacing: "0.14em", fontWeight: 800, opacity: 0.85, textTransform: "uppercase" }}>
                  KARTU ANGGOTA DIGITAL
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, letterSpacing: "-0.02em" }}>GENCAR CENGKARENG</div>
              </div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  background: "rgba(255,255,255,0.18)",
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 800,
                  textTransform: "uppercase",
                }}
              >
                <ShieldCheck size={12} /> {me.status === "aktif" ? "Aktif" : "Pending"}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  borderRadius: 16,
                  padding: 3,
                  background: "rgba(255,255,255,0.25)",
                  flexShrink: 0,
                }}
              >
                <MemberAvatar me={me} size={62} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 900, lineHeight: 1.2, wordBreak: "break-word" }}>{me.nama}</div>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.9, marginTop: 3, letterSpacing: "0.04em" }}>
                  {me.nomorUnik || me.id}
                </div>
                <div style={{ fontSize: 11, opacity: 0.85, marginTop: 3, textTransform: "capitalize" }}>
                  {me.kategoriMudaMudi || "Anggota"} {me.pendidikan ? `• ${me.pendidikan}` : ""}
                </div>
              </div>
            </div>
          </div>

          {/* Card Details & QR */}
          <div style={{ padding: "18px 20px 20px", display: "grid", gap: 14, justifyItems: "center" }}>
            <div
              style={{
                width: "100%",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
                background: "#f8fafc",
                borderRadius: 12,
                padding: "10px 12px",
                border: "1px solid #e2e8f0",
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                  <MapPin size={10} /> DESA
                </div>
                <div style={{ fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{me.desa || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                  <Home size={10} /> KELOMPOK
                </div>
                <div style={{ fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{me.kelompok || "—"}</div>
              </div>
              {me.pendidikan && (
                <div style={{ gridColumn: "1 / -1", paddingTop: 6, borderTop: "1px dashed #e2e8f0" }}>
                  <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
                    <GraduationCap size={10} /> PENDIDIKAN / PEKERJAAN
                  </div>
                  <div style={{ fontWeight: 700, color: "#0f172a", marginTop: 2 }}>
                    {me.pendidikan}{me.pekerjaan ? ` · ${me.pekerjaan}` : ""}
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 16,
                background: "#fff",
                border: "1.5px solid #e2e8f0",
                display: "grid",
                placeItems: "center",
              }}
            >
              <QRCodeCanvas value={me.nomorUnik ?? me.id} size={168} level="M" />
            </div>

            <div style={{ fontSize: 11, color: "#64748b", textAlign: "center" }}>
              Tunjukkan QR ini ke panitia saat absensi kegiatan Gencar.
            </div>
          </div>
        </div>

        {/* Download CTA */}
        <button
          type="button"
          className="btn btn-primary"
          disabled={downloading}
          onClick={handleDownload}
          style={{
            width: "100%",
            padding: "12px 16px",
            borderRadius: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            fontWeight: 800,
          }}
        >
          <Download size={16} />
          {downloading ? "Menyiapkan PNG..." : "Download Kartu Anggota (PNG)"}
        </button>
      </div>
    </div>
  );
}
