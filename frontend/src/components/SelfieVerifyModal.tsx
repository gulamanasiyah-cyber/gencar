import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Download, Eye, Loader2, RefreshCw, ShieldCheck, X, AlertTriangle } from "lucide-react";
import {
  extractMultiFrameLiveFace,
  formatMB,
  getFaceModelLoadState,
  inspectLiveFaceFrame,
  loadFaceApi,
  subscribeFaceModelProgress,
  type FaceModelLoadState,
  type LivenessChallenge,
} from "../lib/faceApi";
import { useFeatureFlags } from "../lib/featureFlags";

export type SelfieVerifyPayload = {
  faceEmbedding: number[];
  selfieImageBase64: string;
  detectionScore: number;
};

type Props = {
  open: boolean;
  kegiatanJudul?: string;
  submitting?: boolean;
  serverError?: string | null;
  onClose: () => void;
  onSubmit: (payload: SelfieVerifyPayload) => Promise<void> | void;
};

const CHALLENGES: LivenessChallenge[] = ["blink", "turn_left", "turn_right"];

function pickChallenge(exclude?: LivenessChallenge): LivenessChallenge {
  const pool = exclude ? CHALLENGES.filter((c) => c !== exclude) : CHALLENGES;
  return pool[Math.floor(Math.random() * pool.length)];
}

function challengeLabel(c: LivenessChallenge): string {
  if (c === "blink") return "Kedipkan mata 1x";
  if (c === "turn_left") return "Tolehkan kepala sedikit ke kiri";
  return "Tolehkan kepala sedikit ke kanan";
}

export function SelfieVerifyModal({
  open,
  kegiatanJudul,
  submitting = false,
  serverError,
  onClose,
  onSubmit,
}: Props) {
  const { features } = useFeatureFlags();
  const selfieEnabled = Boolean(features.selfiePresensi);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraErr, setCameraErr] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [modelState, setModelState] = useState<FaceModelLoadState>(() => getFaceModelLoadState());
  const modelReady = modelState.status === "ready";
  const [stage, setStage] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [challenge, setChallenge] = useState<LivenessChallenge>(() => pickChallenge());
  const [livenessHint, setLivenessHint] = useState<string>("Posisikan wajah di dalam oval...");
  const [livenessPhase, setLivenessPhase] = useState<"prompt" | "align" | "passed">("prompt");

  // Mutable tracking refs for liveness detection loop
  const earBaselineRef = useRef<number | null>(null);
  const blinkClosedRef = useRef(false);
  const turnDoneRef = useRef(false);
  const capturingRef = useRef(false);

  const resetLiveness = useCallback((nextChallenge?: LivenessChallenge) => {
    earBaselineRef.current = null;
    blinkClosedRef.current = false;
    turnDoneRef.current = false;
    capturingRef.current = false;
    setLivenessPhase("prompt");
    setLivenessHint("Posisikan wajah di dalam oval...");
    if (nextChallenge) setChallenge(nextChallenge);
  }, []);

  // Lazy-load model wajah + nyalakan kamera depan saat modal dibuka (wajib live camera, tanpa galeri)
  useEffect(() => {
    if (!open || !selfieEnabled) return;
    let active = true;
    setLocalErr(null);
    setCameraErr(null);
    setPreviewUrl(null);
    setCameraReady(false);
    resetLiveness(pickChallenge());

    const unsubProgress = subscribeFaceModelProgress((st) => {
      if (active) setModelState(st);
    });

    loadFaceApi()
      .catch(() => {
        if (active) setLocalErr("Gagal memuat model verifikasi wajah. Periksa koneksi internet.");
      });

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (active) {
          setCameraErr(
            "Browser ini tidak mendukung kamera langsung. Gunakan Chrome/Safari terbaru (HTTPS) untuk absensi selfie."
          );
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (active) setCameraReady(true);
        }
      } catch {
        if (active) {
          setCameraErr(
            "Kamera langsung wajib aktif untuk absensi (tidak bisa pakai foto galeri). Izinkan akses kamera di pengaturan browser lalu coba lagi."
          );
        }
      }
    }

    void startCamera();

    return () => {
      active = false;
      unsubProgress();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, selfieEnabled, cameraAttempt, resetLiveness]);

  const captureFromLiveVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || capturingRef.current) return;
    const stream = streamRef.current;
    const hasLiveTrack = Boolean(stream?.getVideoTracks().some((t) => t.readyState === "live"));
    if (!hasLiveTrack || video.readyState < 2) {
      setLocalErr("Stream kamera tidak aktif. Nyalakan ulang kamera lalu coba lagi.");
      return;
    }

    capturingRef.current = true;
    setBusy(true);
    setLocalErr(null);
    setLivenessPhase("passed");
    try {
      // Beri jeda singkat agar gerakan kepala benar-benar stabil sebelum multi-frame sampling
      await new Promise((r) => setTimeout(r, 140));
      const extracted = await extractMultiFrameLiveFace(video, (s) => setStage(s), 3);
      setPreviewUrl(extracted.imageBase64);
      setStage("Memverifikasi wajah & kejelasan foto...");
      await onSubmit({
        faceEmbedding: extracted.embedding,
        selfieImageBase64: extracted.imageBase64,
        detectionScore: extracted.detectionScore,
      });
    } catch (e: unknown) {
      setLocalErr(e instanceof Error ? e.message : "Gagal memproses selfie.");
      setPreviewUrl(null);
      resetLiveness(pickChallenge(challenge));
    } finally {
      setBusy(false);
      setStage(null);
      capturingRef.current = false;
    }
  }, [cameraReady, challenge, onSubmit, resetLiveness]);

  // Active liveness loop: mendeteksi kedipan mata atau toleh kepala langsung dari live stream
  useEffect(() => {
    if (!open || !selfieEnabled || !cameraReady || !modelReady || previewUrl || busy || submitting || serverError) {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled || capturingRef.current || !videoRef.current) return;
      try {
        const stats = await inspectLiveFaceFrame(videoRef.current);
        if (cancelled) return;

        if (stats.faceCount === 0) {
          setLivenessHint("Posisikan wajah di dalam oval...");
        } else if (stats.faceCount > 1) {
          setLivenessHint("Hanya boleh 1 wajah di kamera.");
        } else if (stats.tooDark) {
          setLivenessHint("Cahaya terlalu gelap. Cari tempat sedikit lebih terang...");
        } else if (stats.tooFar) {
          setLivenessHint("Mendekat sedikit agar wajah memenuhi oval...");
        } else if (stats.ear !== null && stats.yawRatio !== null) {
          const { ear, yawRatio } = stats;
          const isFacingCenter = yawRatio >= 0.41 && yawRatio <= 0.59;

          if (challenge === "blink") {
            if (earBaselineRef.current === null && ear >= 0.23) {
              earBaselineRef.current = Math.min(Math.max(ear, 0.25), 0.36);
            } else if (earBaselineRef.current !== null && !blinkClosedRef.current && ear > earBaselineRef.current) {
              earBaselineRef.current = earBaselineRef.current * 0.8 + Math.min(ear, 0.36) * 0.2;
            }
            const baseline = earBaselineRef.current ?? 0.28;
            const closeThreshold = Math.min(0.22, baseline * 0.78);
            const reopenThreshold = Math.max(0.23, baseline * 0.88);

            if (!blinkClosedRef.current) {
              if (ear <= closeThreshold) {
                blinkClosedRef.current = true;
                setLivenessPhase("align");
                setLivenessHint("Kedipan terdeteksi! Buka mata & hadap kamera...");
              } else {
                setLivenessHint("Kedipkan mata 1x untuk verifikasi live...");
              }
            } else if (ear >= reopenThreshold) {
              if (isFacingCenter) {
                setLivenessHint("Terverifikasi! Mengambil selfie...");
                void captureFromLiveVideo();
                return;
              }
              setLivenessHint("Hadap lurus ke kamera...");
            }
          } else if (challenge === "turn_left") {
            // Preview di-mirror (scaleX(-1)): toleh kiri di layar = hidung bergeser ke kanan frame mentah (yawRatio >= 0.59)
            if (!turnDoneRef.current) {
              if (yawRatio >= 0.59) {
                turnDoneRef.current = true;
                setLivenessPhase("align");
                setLivenessHint("Bagus! Sekarang hadap lurus ke kamera...");
              } else {
                setLivenessHint("Tolehkan kepala sedikit ke kiri...");
              }
            } else if (isFacingCenter) {
              setLivenessHint("Terverifikasi! Mengambil selfie...");
              void captureFromLiveVideo();
              return;
            } else {
              setLivenessHint("Bagus! Sekarang hadap lurus ke kamera...");
            }
          } else if (challenge === "turn_right") {
            // Preview di-mirror (scaleX(-1)): toleh kanan di layar = hidung bergeser ke kiri frame mentah (yawRatio <= 0.41)
            if (!turnDoneRef.current) {
              if (yawRatio <= 0.41) {
                turnDoneRef.current = true;
                setLivenessPhase("align");
                setLivenessHint("Bagus! Sekarang hadap lurus ke kamera...");
              } else {
                setLivenessHint("Tolehkan kepala sedikit ke kanan...");
              }
            } else if (isFacingCenter) {
              setLivenessHint("Terverifikasi! Mengambil selfie...");
              void captureFromLiveVideo();
              return;
            } else {
              setLivenessHint("Bagus! Sekarang hadap lurus ke kamera...");
            }
          }
        }
      } catch {
        // Abaikan error frame sesaat
      }
      if (!cancelled) {
        timer = setTimeout(tick, 180);
      }
    };

    timer = setTimeout(tick, 220);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [open, selfieEnabled, cameraReady, modelReady, previewUrl, busy, submitting, serverError, challenge, captureFromLiveVideo]);

  if (!open || !selfieEnabled) return null;

  const displayError = localErr || serverError;
  const isWorking = busy || submitting;
  const ovalColor =
    livenessPhase === "passed" || livenessPhase === "align"
      ? "#22c55e"
      : "rgba(255,255,255,0.8)";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="selfie-verify-title"
      style={{
        zIndex: 1800,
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
        style={{ maxWidth: 420, width: "100%", padding: 22, borderRadius: 20, display: "grid", gap: 14 }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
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
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 id="selfie-verify-title" style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>
                Verifikasi Wajah Live
              </h3>
              {kegiatanJudul && (
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{kegiatanJudul}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={isWorking}
            aria-label="Tutup"
            style={{
              width: 36,
              height: 36,
              minWidth: 36,
              padding: 0,
              borderRadius: 999,
              flexShrink: 0,
              display: "grid",
              placeItems: "center",
            }}
          >
            <X size={16} />
          </button>
        </div>

        <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
          Absensi wajib menggunakan <strong>kamera langsung</strong> (tidak bisa dari galeri). Ikuti instruksi singkat di bawah, selfie akan diambil otomatis.
        </p>

        {/* Keterangan privasi: foto absensi tidak disimpan */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 11px",
            borderRadius: 11,
            background: "#f8fafc",
            border: "1px solid #cbd5e1",
            color: "#334155",
            fontSize: 11.5,
            lineHeight: 1.45,
          }}
        >
          <ShieldCheck size={15} color="#0f766e" style={{ flexShrink: 0 }} />
          <span>
            <strong>Foto tidak disimpan:</strong> selfie absensi hanya diproses sementara untuk verifikasi wajah dan langsung dibuang setelah cocok.
          </span>
        </div>

        {/* Banner instruksi liveness */}
        {cameraReady && !previewUrl && !displayError && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              padding: "8px 12px",
              borderRadius: 12,
              background: livenessPhase === "align" || livenessPhase === "passed" ? "#f0fdf4" : "#f0fdfa",
              border: `1px solid ${livenessPhase === "align" || livenessPhase === "passed" ? "#86efac" : "#99f6e4"}`,
              color: livenessPhase === "align" || livenessPhase === "passed" ? "#166534" : "#0f766e",
              fontSize: 12.5,
              fontWeight: 800,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Eye size={15} /> {challengeLabel(challenge)}
            </span>
            <button
              type="button"
              onClick={() => resetLiveness(pickChallenge(challenge))}
              disabled={isWorking}
              style={{
                border: "none",
                background: "transparent",
                color: "inherit",
                fontSize: 11,
                fontWeight: 700,
                textDecoration: "underline",
                cursor: "pointer",
                padding: 0,
                flexShrink: 0,
              }}
            >
              Ganti
            </button>
          </div>
        )}

        {/* Camera / Preview frame */}
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "1 / 1",
            maxHeight: 280,
            borderRadius: 16,
            overflow: "hidden",
            background: "#0f172a",
            display: "grid",
            placeItems: "center",
          }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Preview selfie"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: "scaleX(-1)",
                display: cameraReady ? "block" : "none",
              }}
            />
          )}

          {!previewUrl && cameraReady && (
            <>
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  width: "64%",
                  height: "78%",
                  borderRadius: "50%",
                  border: `2.5px dashed ${ovalColor}`,
                  boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.28)",
                  pointerEvents: "none",
                  transition: "border-color 0.2s ease",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: 10,
                  left: 12,
                  right: 12,
                  background: "rgba(15, 23, 42, 0.78)",
                  color: "#f8fafc",
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: "6px 10px",
                  borderRadius: 999,
                  textAlign: "center",
                  pointerEvents: "none",
                }}
              >
                {modelReady ? livenessHint : modelState.label || "Mengunduh model wajah..."}
              </div>
            </>
          )}

          {!previewUrl && !cameraReady && (
            <div style={{ color: "#cbd5e1", fontSize: 12, textAlign: "center", padding: 16, display: "grid", gap: 8, placeItems: "center" }}>
              {cameraErr ? (
                <>
                  <Camera size={26} style={{ opacity: 0.7 }} />
                  <span style={{ lineHeight: 1.5 }}>{cameraErr}</span>
                </>
              ) : (
                <>
                  <Loader2 size={24} className="animate-spin" />
                  <span>Menyalakan kamera depan...</span>
                </>
              )}
            </div>
          )}

          {isWorking && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(15, 23, 42, 0.6)",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                textAlign: "center",
                padding: 16,
              }}
            >
              <div style={{ display: "grid", gap: 8, placeItems: "center" }}>
                <Loader2 size={26} className="animate-spin" />
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>{stage || "Memverifikasi..."}</span>
              </div>
            </div>
          )}
        </div>

        {/* Status & indikator download model */}
        <div style={{ display: "grid", gap: 6, fontSize: 11.5, color: "var(--muted)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: modelReady ? 600 : 700, color: modelReady ? "var(--muted)" : "#0f766e" }}>
              {modelReady ? (
                <>
                  <CheckCircle2 size={13} color="#16a34a" /> Sensor liveness & model wajah siap
                </>
              ) : (
                <>
                  <Download size={13} className="animate-bounce" /> Mengunduh model wajah (sekali unduh)
                </>
              )}
            </span>
            {!modelReady && (
              <span style={{ fontWeight: 800, color: "#0f766e", fontVariantNumeric: "tabular-nums" }}>
                {modelState.percent}% · {formatMB(modelState.loadedBytes)}/{formatMB(modelState.totalBytes)}
              </span>
            )}
          </div>
          {!modelReady && (
            <div
              role="progressbar"
              aria-valuenow={modelState.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                width: "100%",
                height: 7,
                borderRadius: 999,
                background: "#e2e8f0",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.max(6, modelState.percent)}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #0f766e, #14b8a6)",
                  transition: "width 0.18s ease-out",
                }}
              />
            </div>
          )}
        </div>

        {displayError && (
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
              fontSize: 12,
              color: "#991b1b",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 10,
              padding: "9px 11px",
              lineHeight: 1.45,
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{displayError}</span>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          {!cameraReady ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isWorking}
              onClick={() => {
                setCameraErr(null);
                setCameraAttempt((n) => n + 1);
              }}
              style={{ flex: 1, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              <RefreshCw size={15} /> Coba Nyalakan Kamera Lagi
            </button>
          ) : previewUrl || displayError ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isWorking}
              onClick={() => {
                setPreviewUrl(null);
                setLocalErr(null);
                resetLiveness(pickChallenge(challenge));
              }}
              style={{ flex: 1, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              <RefreshCw size={15} /> Ulangi Verifikasi Live
            </button>
          ) : (
            <div
              style={{
                flex: 1,
                textAlign: "center",
                fontSize: 12,
                fontWeight: 700,
                color: "var(--muted)",
                padding: "10px 12px",
                borderRadius: 12,
                background: "var(--surface-sunken, #f8fafc)",
                border: "1px solid var(--line, #e2e8f0)",
              }}
            >
              Selfie diambil otomatis setelah gerakan terdeteksi
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
