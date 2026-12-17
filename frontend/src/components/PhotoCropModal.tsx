import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, RotateCw, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

const VIEW_SIZE = 280;
const OUTPUT_SIZE = 768;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

type Props = {
  file: File;
  title?: string;
  subtitle?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function PhotoCropModal({
  file,
  title = "Sesuaikan Foto Profil",
  subtitle = "Geser & perbesar agar wajah berada di tengah lingkaran dan terlihat jelas.",
  onCancel,
  onConfirm,
}: Props) {
  const [imgUrl, setImgUrl] = useState<string>("");
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [exporting, setExporting] = useState<boolean>(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setNatSize(null);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setLoadErr(null);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const metrics = useMemo(() => {
    if (!natSize) {
      return { baseScale: 1, totalScale: 1, maxX: 0, maxY: 0 };
    }
    const swapped = rotation % 180 !== 0;
    const effW = swapped ? natSize.h : natSize.w;
    const effH = swapped ? natSize.w : natSize.h;
    const baseScale = Math.max(VIEW_SIZE / effW, VIEW_SIZE / effH);
    const totalScale = baseScale * zoom;
    const dispW = effW * totalScale;
    const dispH = effH * totalScale;
    const maxX = Math.max(0, (dispW - VIEW_SIZE) / 2);
    const maxY = Math.max(0, (dispH - VIEW_SIZE) / 2);
    return { baseScale, totalScale, maxX, maxY };
  }, [natSize, rotation, zoom]);

  const clampOffset = useCallback(
    (x: number, y: number, customMaxX?: number, customMaxY?: number) => {
      const mx = customMaxX ?? metrics.maxX;
      const my = customMaxY ?? metrics.maxY;
      return {
        x: clamp(x, -mx, mx),
        y: clamp(y, -my, my),
      };
    },
    [metrics.maxX, metrics.maxY]
  );

  // Pastikan offset tetap dalam batas saat zoom atau rotasi berubah
  useEffect(() => {
    setOffset((prev) => clampOffset(prev.x, prev.y));
  }, [clampOffset]);

  // Tutup dengan tombol Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !exporting) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exporting, onCancel]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!natSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 1) {
      dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
      pinchStartRef.current = null;
    } else if (activePointers.current.size === 2) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom };
      dragStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const nextZoom = clamp(
        pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist),
        MIN_ZOOM,
        MAX_ZOOM
      );
      setZoom(nextZoom);
      return;
    }

    if (activePointers.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (activePointers.current.size === 1) {
      const [remaining] = Array.from(activePointers.current.values());
      dragStartRef.current = { x: remaining.x, y: remaining.y, ox: offset.x, oy: offset.y };
      pinchStartRef.current = null;
    } else if (activePointers.current.size === 0) {
      dragStartRef.current = null;
      pinchStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = -e.deltaY * 0.002;
    setZoom((z) => clamp(Number((z + delta).toFixed(3)), MIN_ZOOM, MAX_ZOOM));
  };

  const handleRotate = () => {
    setRotation((r) => (r + 90) % 360);
    setOffset({ x: 0, y: 0 });
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !natSize || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas tidak didukung browser.");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      const ratio = OUTPUT_SIZE / VIEW_SIZE;
      ctx.save();
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
      ctx.scale(metrics.totalScale * ratio, metrics.totalScale * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -natSize.w / 2, -natSize.h / 2, natSize.w, natSize.h);
      ctx.restore();

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar crop."))),
          "image/jpeg",
          0.92
        );
      });

      const baseName = file.name.replace(/\.[^.]+$/, "") || "profile";
      const croppedFile = new File([blob], `${baseName}-cropped.jpg`, { type: "image/jpeg" });
      onConfirm(croppedFile);
    } catch (err: unknown) {
      setLoadErr(err instanceof Error ? err.message : "Gagal memotong foto.");
      setExporting(false);
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => !exporting && onCancel()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(6px)",
        display: "grid",
        placeItems: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 380,
          background: "#ffffff",
          borderRadius: 20,
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.35)",
          overflow: "hidden",
          display: "grid",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px 10px",
            borderBottom: "1px solid #f1f5f9",
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a" }}>{title}</div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>{subtitle}</div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            aria-label="Tutup"
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "#f1f5f9",
              color: "#475569",
              display: "grid",
              placeItems: "center",
              cursor: exporting ? "not-allowed" : "pointer",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Crop Viewport */}
        <div
          style={{
            padding: "16px 16px 12px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            background: "#f8fafc",
          }}
        >
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{
              position: "relative",
              width: VIEW_SIZE,
              height: VIEW_SIZE,
              borderRadius: 16,
              overflow: "hidden",
              background: "#0f172a",
              cursor: natSize ? "grab" : "wait",
              touchAction: "none",
              userSelect: "none",
              boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.12)",
            }}
          >
            {imgUrl && (
              <img
                ref={imgRef}
                src={imgUrl}
                alt="Pratinjau crop"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                    setNatSize({ w: el.naturalWidth, h: el.naturalHeight });
                  } else {
                    setLoadErr("Gagal membaca dimensi gambar.");
                  }
                }}
                onError={() => setLoadErr("Gambar tidak dapat dimuat.")}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: natSize ? natSize.w : undefined,
                  height: natSize ? natSize.h : undefined,
                  maxWidth: "none",
                  maxHeight: "none",
                  transformOrigin: "center center",
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${metrics.totalScale}) rotate(${rotation}deg)`,
                  opacity: natSize ? 1 : 0,
                  pointerEvents: "none",
                }}
              />
            )}

            {!natSize && !loadErr && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "grid",
                  placeItems: "center",
                  color: "#cbd5e1",
                }}
              >
                <Loader2 size={26} style={{ animation: "spin 1s linear infinite" }} />
              </div>
            )}

            {/* Circular Avatar Mask + Face Guide */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 14,
                  borderRadius: "50%",
                  boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.48)",
                  border: "2px solid rgba(255, 255, 255, 0.92)",
                }}
              />
              {/* Subtle face center guide */}
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "46%",
                  width: 112,
                  height: 142,
                  transform: "translate(-50%, -50%)",
                  borderRadius: "50%",
                  border: "1.5px dashed rgba(255, 255, 255, 0.45)",
                }}
              />
            </div>
          </div>

          {/* Zoom & Rotate Controls */}
          <div style={{ width: "100%", maxWidth: VIEW_SIZE, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Number((z - 0.2).toFixed(2)), MIN_ZOOM, MAX_ZOOM))}
                disabled={exporting || zoom <= MIN_ZOOM}
                aria-label="Perkecil"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#fff",
                  color: "#334155",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <ZoomOut size={15} />
              </button>
              <input
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.02}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                disabled={exporting || !natSize}
                aria-label="Zoom foto"
                style={{ flex: 1, accentColor: "#0d9488", cursor: "pointer" }}
              />
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Number((z + 0.2).toFixed(2)), MIN_ZOOM, MAX_ZOOM))}
                disabled={exporting || zoom >= MAX_ZOOM}
                aria-label="Perbesar"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#fff",
                  color: "#334155",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <ZoomIn size={15} />
              </button>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={handleRotate}
                disabled={exporting || !natSize}
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px" }}
              >
                <RotateCw size={13} /> Putar 90°
              </button>
              <span style={{ fontSize: 11, color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleReset}
                disabled={exporting || (!offset.x && !offset.y && zoom === 1 && rotation === 0)}
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px" }}
              >
                <RotateCcw size={13} /> Reset
              </button>
            </div>
          </div>

          {loadErr && (
            <div style={{ fontSize: 12, color: "#dc2626", textAlign: "center" }}>{loadErr}</div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "12px 16px",
            borderTop: "1px solid #f1f5f9",
            background: "#ffffff",
          }}
        >
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onCancel}
            disabled={exporting}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleConfirm}
            disabled={exporting || !natSize || Boolean(loadErr)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            {exporting ? (
              <>
                <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Memproses...
              </>
            ) : (
              <>
                <Check size={14} /> Gunakan Foto
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
