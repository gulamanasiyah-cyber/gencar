import React, { useRef, useState } from "react";
import { Camera, Loader2, Trash2, Upload } from "lucide-react";
import { uploadImageDirect, uploadImageWithInvite } from "../lib/storage";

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
}: {
  value: string;
  onChange: (val: string) => void;
  inviteToken?: string;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
    setUploading(true);
    try {
      const res = inviteToken
        ? await uploadImageWithInvite(file, inviteToken)
        : await uploadImageDirect(file);
      onChange(res.viewUrl);
    } catch {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        onChange(dataUrl);
      } catch {
        setErr("Gagal memproses foto.");
      }
    } finally {
      setUploading(false);
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) void handleFile(f);
    e.target.value = "";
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
          ) : value ? (
            <img
              src={value}
              alt="Foto profil"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
          ) : (
            <Camera size={20} />
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink)" }}>
            {value ? "Foto profil terpilih" : "Unggah foto profil (JPG/PNG/WebP)"}
          </div>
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
                onClick={() => onChange("")}
                style={{ fontSize: 11, padding: "4px 10px", color: "#dc2626", display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <Trash2 size={12} /> Hapus
              </button>
            )}
          </div>
          {err && <div style={{ fontSize: 11, color: "#dc2626" }}>{err}</div>}
        </div>
      </div>
    </div>
  );
}
