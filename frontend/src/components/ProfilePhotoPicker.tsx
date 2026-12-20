import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Download, Loader2, Trash2, Upload } from "lucide-react";
import { uploadImageDirect, uploadImageWithInvite } from "../lib/storage";
import { apiFetch } from "../lib/api";
import { useFeatureFlags } from "../lib/featureFlags";
import {
  extractSingleFace,
  formatMB,
  getFaceModelLoadState,
  subscribeFaceModelProgress,
  type FaceModelLoadState,
} from "../lib/faceApi";
import { PhotoCropModal } from "./PhotoCropModal";

async function compressImageToDataUrl(file: File, maxDim = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ""));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result || ""));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export function ProfilePhotoPicker({
  value,
  onChange,
  inviteToken,
  label = "Foto Profil",
  requireFaceEnrollment = false,
  requireKenariQuality,
  onFaceExtracted,
  onQualityVerified,
}: {
  value: string;
  onChange: (val: string) => void;
  inviteToken?: string;
  label?: string;
  requireFaceEnrollment?: boolean;
  requireKenariQuality?: boolean;
  onFaceExtracted?: (data: { embedding: number[]; imageBase64: string } | null) => void;
  onQualityVerified?: (imageBase64: string | null) => void;
}) {
  const { features } = useFeatureFlags();
  const effectiveRequireEmbedding = Boolean(requireFaceEnrollment && features.selfiePresensi);
  const effectiveRequireKenari = Boolean(requireKenariQuality ?? requireFaceEnrollment);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [modelState, setModelState] = useState<FaceModelLoadState>(() => getFaceModelLoadState());
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [faceOk, setFaceOk] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setImgBroken(false);
  }, [value]);

  useEffect(() => {
    if (!effectiveRequireEmbedding) return;
    return subscribeFaceModelProgress(setModelState);
  }, [effectiveRequireEmbedding]);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      setErr("Hanya file gambar (JPG, PNG, WebP) yang diperbolehkan.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErr("Ukuran foto maksimal 5 MB.");
      return;
    }
    setErr(null);
    setFaceOk(false);
    setUploading(true);
    try {
      let extracted: { embedding: number[]; imageBase64: string } | null = null;
      let qualityImageBase64: string | null = null;

      if (effectiveRequireEmbedding) {
        const resFace = await extractSingleFace(file, (s) => setStage(s));
        extracted = { embedding: resFace.embedding, imageBase64: resFace.imageBase64 };
        qualityImageBase64 = resFace.imageBase64;
      }

      if (effectiveRequireKenari) {
        setStage("Memeriksa kejelasan wajah (Kenari AI)...");
        const imgForCheck = qualityImageBase64 ?? (await compressImageToDataUrl(file, 512));
        qualityImageBase64 = imgForCheck;
        await apiFetch("/api/face/check-quality", {
          method: "POST",
          body: JSON.stringify({ imageBase64: imgForCheck, inviteToken: inviteToken || undefined }),
        });
      }

      setStage("Mengunggah foto...");
      let finalUrl = "";
      try {
        const res = inviteToken
          ? await uploadImageWithInvite(file, inviteToken)
          : await uploadImageDirect(file);
        finalUrl = res.viewUrl;
      } catch {
        finalUrl = await compressImageToDataUrl(file);
      }

      onChange(finalUrl);
      if (extracted) {
        setFaceOk(true);
        onFaceExtracted?.(extracted);
        onQualityVerified?.(extracted.imageBase64);
      } else if (effectiveRequireKenari) {
        setFaceOk(true);
        onQualityVerified?.(qualityImageBase64);
      }
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Gagal memproses foto.");
      onFaceExtracted?.(null);
      onQualityVerified?.(null);
    } finally {
      setUploading(false);
      setStage(null);
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setErr("Hanya file gambar (JPG, PNG, WebP) yang diperbolehkan.");
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setErr("Ukuran foto maksimal 15 MB.");
      return;
    }
    setErr(null);
    setCropFile(f);
  }

  return (
    <div className="field">
      <label>{label}</label>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={onFileChange}
        style={{ display: "none" }}
      />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "10px 12px",
          borderRadius: 12,
          border: "1px dashed var(--line, #cbd5e1)",
          background: "var(--surface-sunken, #f8fafc)",
        }}
      >
        <div
          onClick={() => !uploading && inputRef.current?.click()}
          style={{
            width: 58,
            height: 58,
            borderRadius: "50%",
            overflow: "hidden",
            background: "#fff",
            border: "1.5px solid var(--line, #e2e8f0)",
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            cursor: uploading ? "wait" : "pointer",
            color: "var(--muted)",
          }}
        >
          {uploading ? (
            <Loader2 size={20} style={{ animation: "spin 1s linear infinite" }} />
          ) : value && !imgBroken ? (
            <img
              src={value}
              alt="Foto profil"
              onError={() => setImgBroken(true)}
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          ) : (
            <Camera size={20} />
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: imgBroken ? "#b45309" : "var(--ink)" }}>
            {uploading
              ? stage || "Memproses foto..."
              : value && imgBroken
                ? "Foto lama tidak dapat dimuat — silakan unggah ulang"
                : value
                  ? "Foto profil terpilih"
                  : "Unggah foto profil (JPG/PNG/WebP)"}
          </div>
          {uploading && effectiveRequireEmbedding && modelState.status === "loading" && (
            <div style={{ display: "grid", gap: 5, marginTop: 2 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 11,
                  color: "#0f766e",
                  fontWeight: 600,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Download size={12} style={{ animation: "pulse 1.4s ease-in-out infinite" }} />
                  Mengunduh model wajah (sekali unduh)
                </span>
                <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                  {modelState.percent}%
                  {modelState.totalBytes > 0
                    ? ` · ${formatMB(modelState.loadedBytes)}/${formatMB(modelState.totalBytes)}`
                    : ""}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={modelState.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{
                  width: "100%",
                  height: 6,
                  borderRadius: 999,
                  background: "#e2e8f0",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, modelState.percent)}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: "linear-gradient(90deg, #0d9488 0%, #14b8a6 100%)",
                    transition: "width 180ms ease-out",
                  }}
                />
              </div>
            </div>
          )}
          {faceOk && !uploading && (
            <div style={{ fontSize: 11, color: "#15803d", display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
              <CheckCircle2 size={12} />{" "}
              {effectiveRequireEmbedding ? "Wajah jelas & terverifikasi untuk absensi 1:1" : "Foto wajah lolos verifikasi Kenari AI"}
            </div>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              style={{ fontSize: 11, padding: "4px 10px", display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <Upload size={12} /> {value ? "Ganti Foto" : "Pilih Foto"}
            </button>
            {value && !uploading && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  onChange("");
                  setFaceOk(false);
                  onFaceExtracted?.(null);
                  onQualityVerified?.(null);
                }}
                style={{ fontSize: 11, padding: "4px 10px", color: "#dc2626", display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <Trash2 size={12} /> Hapus
              </button>
            )}
          </div>
          {err && <div style={{ fontSize: 11, color: "#dc2626" }}>{err}</div>}
        </div>
      </div>

      {cropFile && (
        <PhotoCropModal
          file={cropFile}
          title="Potong Foto Profil"
          subtitle={
            effectiveRequireEmbedding || effectiveRequireKenari
              ? "Geser & perbesar agar wajah berada di tengah lingkaran dan jelas untuk verifikasi."
              : "Geser & perbesar untuk menyesuaikan foto profil."
          }
          onCancel={() => setCropFile(null)}
          onConfirm={(cropped) => {
            setCropFile(null);
            void handleFile(cropped);
          }}
        />
      )}
    </div>
  );
}
