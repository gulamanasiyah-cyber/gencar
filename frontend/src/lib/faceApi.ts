// Lazy-loaded client-side biometric face recognition via @vladmandic/face-api
// Model files (~6.5 MB total) are served from /models and cached by the browser on first use.

type FaceApiModule = typeof import("@vladmandic/face-api");

export type FaceModelLoadState = {
  status: "idle" | "loading" | "ready" | "error";
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  label: string;
  error?: string;
};

const MODEL_CACHE_NAME = "gencar-face-models-v1";

const MODEL_WEIGHT_FILES = [
  { url: "/models/tiny_face_detector_model.bin", fallbackSize: 193321 },
  { url: "/models/face_landmark_68_tiny_model.bin", fallbackSize: 77224 },
  { url: "/models/face_recognition_model.bin", fallbackSize: 6444032 },
] as const;

const TOTAL_FALLBACK_BYTES = MODEL_WEIGHT_FILES.reduce((acc, f) => acc + f.fallbackSize, 0);

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;
let liveInspectCanvas: HTMLCanvasElement | null = null;
let faceFeatureEnabled = false;

export function setFaceRecognitionFeatureEnabled(enabled: boolean): void {
  faceFeatureEnabled = Boolean(enabled);
}

export function isFaceRecognitionFeatureEnabled(): boolean {
  return faceFeatureEnabled;
}
let modelLoadState: FaceModelLoadState = {
  status: "idle",
  percent: 0,
  loadedBytes: 0,
  totalBytes: TOTAL_FALLBACK_BYTES,
  label: "Menyiapkan model verifikasi wajah...",
};

const progressListeners = new Set<(state: FaceModelLoadState) => void>();

function emitModelState(patch: Partial<FaceModelLoadState>) {
  modelLoadState = { ...modelLoadState, ...patch };
  for (const fn of progressListeners) {
    try {
      fn(modelLoadState);
    } catch {}
  }
}

export function getFaceModelLoadState(): FaceModelLoadState {
  return modelLoadState;
}

export function subscribeFaceModelProgress(listener: (state: FaceModelLoadState) => void): () => void {
  progressListeners.add(listener);
  listener(modelLoadState);
  return () => {
    progressListeners.delete(listener);
  };
}

export function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function prefetchWeightsWithProgress(): Promise<void> {
  const perFileLoaded: number[] = MODEL_WEIGHT_FILES.map(() => 0);
  const perFileTotal: number[] = MODEL_WEIGHT_FILES.map((f) => f.fallbackSize);

  const report = () => {
    const loaded = perFileLoaded.reduce((a, b) => a + b, 0);
    const total = Math.max(perFileTotal.reduce((a, b) => a + b, 0), 1);
    const ratio = Math.min(1, loaded / total);
    // 10% -> 88% untuk fase unduh bobot model
    const percent = Math.min(88, Math.max(10, Math.round(10 + ratio * 78)));
    emitModelState({
      status: "loading",
      percent,
      loadedBytes: Math.min(loaded, total),
      totalBytes: total,
      label: `Mengunduh model wajah... ${percent}% (${formatMB(Math.min(loaded, total))} / ${formatMB(total)})`,
    });
  };

  report();

  let cache: Cache | null = null;
  try {
    if (typeof caches !== "undefined") {
      cache = await caches.open(MODEL_CACHE_NAME);
    }
  } catch {
    cache = null;
  }

  await Promise.all(
    MODEL_WEIGHT_FILES.map(async (item, idx) => {
      try {
        if (cache) {
          const cached = await cache.match(item.url);
          if (cached && cached.ok) {
            const cl = Number(cached.headers.get("content-length") || 0);
            if (cl > 0) perFileTotal[idx] = cl;
            perFileLoaded[idx] = perFileTotal[idx];
            report();
            return;
          }
        }
        const res = await fetch(item.url, { cache: "force-cache" });
        if (!res.ok) return;
        const cl = Number(res.headers.get("content-length") || 0);
        if (cl > 0) perFileTotal[idx] = cl;
        const resForCache = cache ? res.clone() : null;
        if (!res.body) {
          await res.arrayBuffer();
          perFileLoaded[idx] = perFileTotal[idx];
          report();
        } else {
          const reader = res.body.getReader();
          let received = 0;
          let lastEmit = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value?.byteLength ?? 0;
            perFileLoaded[idx] = received;
            const now = Date.now();
            if (now - lastEmit >= 80) {
              lastEmit = now;
              report();
            }
          }
          perFileLoaded[idx] = Math.max(received, perFileTotal[idx]);
          report();
        }
        if (cache && resForCache) {
          await cache.put(item.url, resForCache).catch(() => {});
        }
      } catch {
        // Jika prefetch gagal, biarkan loadFromUri memuat normal
      }
    })
  );
}

async function warmupFaceModels(faceapi: FaceApiModule): Promise<void> {
  try {
    const tiny = document.createElement("canvas");
    tiny.width = 64;
    tiny.height = 64;
    const ctx = tiny.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 64, 64);
    }
    await faceapi
      .detectSingleFace(tiny, new faceapi.TinyFaceDetectorOptions({ inputSize: 128, scoreThreshold: 0.5 }))
      .withFaceLandmarks(true);
  } catch {
    // Warmup bersifat opsional, abaikan bila gagal
  }
}

export async function loadFaceApi(
  onProgress?: (state: FaceModelLoadState) => void,
  options?: { bypassFeatureGate?: boolean }
): Promise<FaceApiModule> {
  if (!faceFeatureEnabled && !options?.bypassFeatureGate) {
    throw new Error("Fitur absensi wajah sedang tidak aktif.");
  }
  const unsub = onProgress ? subscribeFaceModelProgress(onProgress) : null;
  try {
    if (modelLoadState.status !== "ready") {
      emitModelState({
        status: "loading",
        percent: Math.max(modelLoadState.percent, 5),
        label: "Memuat modul verifikasi wajah...",
        error: undefined,
      });
    }
    if (!faceApiPromise) {
      faceApiPromise = import("@vladmandic/face-api");
    }
    const faceapi = await faceApiPromise;
    if (!modelsLoadedPromise) {
      modelsLoadedPromise = (async () => {
        try {
          await prefetchWeightsWithProgress();
          emitModelState({
            status: "loading",
            percent: 92,
            loadedBytes: modelLoadState.totalBytes,
            label: "Menginisialisasi sensor wajah...",
          });
          await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
            faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models"),
            faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
          ]);
          emitModelState({
            status: "loading",
            percent: 97,
            loadedBytes: modelLoadState.totalBytes,
            label: "Menghangatkan engine biometrik...",
          });
          await warmupFaceModels(faceapi);
          emitModelState({
            status: "ready",
            percent: 100,
            loadedBytes: modelLoadState.totalBytes,
            label: "Model wajah siap",
          });
        } catch (err) {
          modelsLoadedPromise = null;
          const msg = err instanceof Error ? err.message : "Gagal mengunduh model verifikasi wajah.";
          emitModelState({ status: "error", error: msg, label: msg });
          throw err;
        }
      })();
    }
    await modelsLoadedPromise;
    return faceapi;
  } finally {
    unsub?.();
  }
}

export function isFaceModelsLoaded(): boolean {
  return modelLoadState.status === "ready";
}

export async function renderToCanvas(
  source: File | HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxDim = 512
): Promise<{ canvas: HTMLCanvasElement; dataUrl: string }> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia di browser ini.");

  if (source instanceof HTMLCanvasElement) {
    const scale = Math.min(1, maxDim / Math.max(source.width, source.height, 1));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
  }

  if (source instanceof HTMLVideoElement) {
    const vw = source.videoWidth || 640;
    const vh = source.videoHeight || 480;
    const scale = Math.min(1, maxDim / Math.max(vw, vh, 1));
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
  }

  if (source instanceof HTMLImageElement) {
    const iw = source.naturalWidth || source.width || 512;
    const ih = source.naturalHeight || source.height || 512;
    const scale = Math.min(1, maxDim / Math.max(iw, ih, 1));
    canvas.width = Math.max(1, Math.round(iw * scale));
    canvas.height = Math.max(1, Math.round(ih * scale));
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
  }

  // File -> Image -> Canvas
  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat file gambar."));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.85) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type ExtractedFace = {
  embedding: number[];
  imageBase64: string;
  detectionScore: number;
};

export type LivenessChallenge = "blink" | "turn_left" | "turn_right";

export type LiveFaceFrameStats = {
  faceCount: number;
  ear: number | null;
  yawRatio: number | null;
  score: number | null;
  tooFar?: boolean;
  tooDark?: boolean;
};

function ptDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function calcEyeAspectRatio(pts: Array<{ x: number; y: number }>): number {
  if (pts.length < 6) return 0.3;
  const v1 = ptDist(pts[1], pts[5]);
  const v2 = ptDist(pts[2], pts[4]);
  const h = Math.max(ptDist(pts[0], pts[3]), 1e-4);
  return (v1 + v2) / (2 * h);
}

/**
 * Mengukur kecerahan rata-rata (0-255) & ketajaman tepi (gradien) pada area kotak wajah.
 */
function measureFaceBoxMetrics(
  canvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): { avgLuma: number; sharpness: number } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { avgLuma: 128, sharpness: 25 };

  const sx = Math.max(0, Math.floor(box.x));
  const sy = Math.max(0, Math.floor(box.y));
  const sw = Math.max(2, Math.min(canvas.width - sx, Math.floor(box.width)));
  const sh = Math.max(2, Math.min(canvas.height - sy, Math.floor(box.height)));
  const data = ctx.getImageData(sx, sy, sw, sh).data;

  let lumaSum = 0;
  let lumaSamples = 0;
  for (let i = 0; i < data.length; i += 16) {
    lumaSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lumaSamples++;
  }
  const avgLuma = lumaSamples > 0 ? lumaSum / lumaSamples : 128;

  // Estimasi ketajaman cepat via rata-rata gradien horizontal & vertikal (stride 3px)
  let gradSum = 0;
  let gradSamples = 0;
  const step = 3;
  for (let y = 1; y < sh - 1; y += step) {
    for (let x = 1; x < sw - 1; x += step) {
      const idx = (y * sw + x) * 4;
      const idxR = (y * sw + (x + 1)) * 4;
      const idxD = ((y + 1) * sw + x) * 4;
      const c = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      const r = 0.299 * data[idxR] + 0.587 * data[idxR + 1] + 0.114 * data[idxR + 2];
      const d = 0.299 * data[idxD] + 0.587 * data[idxD + 1] + 0.114 * data[idxD + 2];
      gradSum += Math.abs(c - r) + Math.abs(c - d);
      gradSamples++;
    }
  }
  const sharpness = gradSamples > 0 ? gradSum / gradSamples : 20;
  return { avgLuma, sharpness };
}

/**
 * Normalisasi kecerahan & kontras adaptif pada salinan canvas analisis
 * (hanya aktif saat foto agak gelap / kontras rendah agar embedding ResNet-34 jauh lebih stabil di malam hari).
 */
function createNormalizedAnalysisCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const sCtx = src.getContext("2d", { willReadFrequently: true });
  if (!sCtx) return src;
  const img = sCtx.getImageData(0, 0, src.width, src.height);
  const d = img.data;

  let lumaSum = 0;
  let minL = 255;
  let maxL = 0;
  let count = 0;
  for (let i = 0; i < d.length; i += 32) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    lumaSum += l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
    count++;
  }
  const avgL = count > 0 ? lumaSum / count : 128;
  const range = maxL - minL;

  // Jika pencahayaan sudah ideal & kontras cukup, tidak perlu diubah
  if (avgL >= 98 && avgL <= 185 && range >= 130) {
    return src;
  }

  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const oCtx = out.getContext("2d");
  if (!oCtx) return src;

  const outImg = oCtx.createImageData(src.width, src.height);
  const od = outImg.data;

  // Gamma lift lembut untuk kondisi gelap (ruangan malam/backlight) + peregangan kontras halus
  const gamma = avgL < 98 ? Math.max(0.58, Math.min(0.92, avgL / 112)) : avgL > 185 ? 1.15 : 1.0;
  const lut = new Uint8Array(256);
  const lo = Math.min(minL, 40);
  const hi = Math.max(maxL, 215);
  const span = Math.max(hi - lo, 60);
  for (let v = 0; v < 256; v++) {
    const stretched = Math.max(0, Math.min(1, (v - lo) / span));
    const corrected = Math.pow(stretched, gamma);
    lut[v] = Math.max(0, Math.min(255, Math.round(corrected * 255)));
  }

  for (let i = 0; i < d.length; i += 4) {
    od[i] = lut[d[i]];
    od[i + 1] = lut[d[i + 1]];
    od[i + 2] = lut[d[i + 2]];
    od[i + 3] = d[i + 3];
  }
  oCtx.putImageData(outImg, 0, 0);
  return out;
}

/**
 * Deteksi 2 tahap: cepat di inputSize 320, lalu fallback otomatis ke inputSize 416 + scoreThreshold 0.38
 * jika wajah belum tertangkap pada pass pertama (mis. foto sedikit gelap atau agak jauh).
 */
async function detectFacesWithFallback(faceapi: FaceApiModule, analysisCanvas: HTMLCanvasElement) {
  let detections = await faceapi
    .detectAllFaces(analysisCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  if (!detections || detections.length === 0) {
    detections = await faceapi
      .detectAllFaces(analysisCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.38 }))
      .withFaceLandmarks(true)
      .withFaceDescriptors();
  }
  return detections;
}

/**
 * Inspeksi ringan frame video kamera langsung (tanpa ekstraksi descriptor)
 * untuk active liveness: kedip mata (EAR), toleh kiri/kanan (yawRatio),
 * serta umpan balik langsung jarak & cahaya sebelum selfie diambil.
 */
export async function inspectLiveFaceFrame(video: HTMLVideoElement): Promise<LiveFaceFrameStats> {
  if (!faceFeatureEnabled) {
    return { faceCount: 0, ear: null, yawRatio: null, score: null };
  }
  if (
    video.readyState < 2 ||
    video.paused ||
    video.ended ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return { faceCount: 0, ear: null, yawRatio: null, score: null };
  }
  const stream = video.srcObject as MediaStream | null;
  const liveTrack = stream?.getVideoTracks().some((t) => t.readyState === "live");
  if (!liveTrack) {
    return { faceCount: 0, ear: null, yawRatio: null, score: null };
  }

  const faceapi = await loadFaceApi();
  // inputSize 160 jauh lebih ringan & responsif di HP kelas menengah/bawah
  const detections = await faceapi
    .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.42 }))
    .withFaceLandmarks(true);

  if (!detections || detections.length === 0) {
    return { faceCount: 0, ear: null, yawRatio: null, score: null };
  }
  if (detections.length > 1) {
    return { faceCount: detections.length, ear: null, yawRatio: null, score: null };
  }

  const det = detections[0];
  const pts = det.landmarks.positions;
  const leftEye = pts.slice(36, 42);
  const rightEye = pts.slice(42, 48);
  const ear = (calcEyeAspectRatio(leftEye) + calcEyeAspectRatio(rightEye)) / 2;

  const leftJaw = pts[0];
  const rightJaw = pts[16];
  const noseTip = pts[30];
  const jawWidth = Math.max(rightJaw.x - leftJaw.x, 1);
  const yawRatio = (noseTip.x - leftJaw.x) / jawWidth;

  const box = det.detection.box;
  const minVideoSide = Math.min(video.videoWidth, video.videoHeight);
  const tooFar = box.width / Math.max(minVideoSide, 1) < 0.2;

  let tooDark = false;
  try {
    if (!liveInspectCanvas) liveInspectCanvas = document.createElement("canvas");
    liveInspectCanvas.width = 96;
    liveInspectCanvas.height = 96;
    const lctx = liveInspectCanvas.getContext("2d", { willReadFrequently: true });
    if (lctx) {
      const sx = Math.max(0, Math.floor(box.x));
      const sy = Math.max(0, Math.floor(box.y));
      const sw = Math.max(1, Math.min(video.videoWidth - sx, Math.floor(box.width)));
      const sh = Math.max(1, Math.min(video.videoHeight - sy, Math.floor(box.height)));
      lctx.drawImage(video, sx, sy, sw, sh, 0, 0, 96, 96);
      const data = lctx.getImageData(0, 0, 96, 96).data;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < data.length; i += 32) {
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        n++;
      }
      tooDark = n > 0 && sum / n < 44;
    }
  } catch {
    tooDark = false;
  }

  return {
    faceCount: 1,
    ear: Number(ear.toFixed(4)),
    yawRatio: Number(yawRatio.toFixed(4)),
    score: Number(det.detection.score.toFixed(3)),
    tooFar,
    tooDark,
  };
}

/**
 * Deteksi tepat 1 wajah dan ekstrak 128-dimensi embedding biometrik di browser
 * dengan normalisasi cahaya adaptif & fallback deteksi 2 tahap.
 */
export async function extractSingleFace(
  source: File | HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  onProgress?: (stage: string) => void,
  options?: { bypassFeatureGate?: boolean }
): Promise<ExtractedFace> {
  onProgress?.(modelLoadState.status === "ready" ? "Menyiapkan sensor wajah..." : "Mengunduh model verifikasi wajah...");
  const faceapi = await loadFaceApi((st) => {
    if (st.status === "loading") onProgress?.(st.label);
  }, options);

  onProgress?.("Memeriksa posisi wajah...");
  const { canvas, dataUrl } = await renderToCanvas(source, 512);
  const analysisCanvas = createNormalizedAnalysisCanvas(canvas);
  const detections = await detectFacesWithFallback(faceapi, analysisCanvas);

  if (!detections || detections.length === 0) {
    throw new Error("Wajah tidak terdeteksi. Pastikan wajah menghadap kamera di tempat yang terang.");
  }
  if (detections.length > 1) {
    throw new Error("Terdeteksi lebih dari satu wajah. Pastikan hanya wajah kamu sendiri di dalam foto.");
  }

  const best = detections[0];
  const box = best.detection.box;
  const minSide = Math.min(canvas.width, canvas.height);

  // Pra-validasi geometris di client: cegah wajah kejauhan, terpotong, menyamping, atau terlalu gelap
  if (box.width < 75 || box.width / Math.max(minSide, 1) < 0.16) {
    throw new Error("Wajah terlalu jauh/kecil di foto. Gunakan foto close-up agar wajah terlihat jelas.");
  }
  if (
    box.x < -12 ||
    box.y < -12 ||
    box.x + box.width > canvas.width + 12 ||
    box.y + box.height > canvas.height + 12
  ) {
    throw new Error("Wajah terlalu dekat atau terpotong di tepi foto. Beri sedikit jarak agar seluruh wajah utuh.");
  }

  const pts = best.landmarks.positions;
  const jawWidth = Math.max(pts[16].x - pts[0].x, 1);
  const yawRatio = (pts[30].x - pts[0].x) / jawWidth;
  if (yawRatio < 0.28 || yawRatio > 0.72) {
    throw new Error("Posisi wajah terlalu miring/menyamping. Gunakan foto yang menghadap lurus ke depan kamera.");
  }

  const { avgLuma } = measureFaceBoxMetrics(canvas, box);
  if (avgLuma < 36) {
    throw new Error("Pencahayaan di area wajah terlalu gelap. Gunakan foto di tempat yang lebih terang.");
  }

  const embedding = Array.from(best.descriptor).map((v) => Number(v.toFixed(6)));
  return {
    embedding,
    imageBase64: dataUrl,
    detectionScore: Number(best.detection.score.toFixed(3)),
  };
}

/**
 * Pengambilan multi-frame langsung dari kamera (default 3 frame beruntun ~110ms)
 * lalu merata-ratakan vektor 128-d dan memilih foto tertajam agar akurasi lokal jauh lebih stabil.
 */
export async function extractMultiFrameLiveFace(
  video: HTMLVideoElement,
  onProgress?: (stage: string) => void,
  sampleCount = 3
): Promise<ExtractedFace> {
  onProgress?.(modelLoadState.status === "ready" ? "Menstabilkan bidikan wajah..." : "Mengunduh model verifikasi wajah...");
  const faceapi = await loadFaceApi((st) => {
    if (st.status === "loading") onProgress?.(st.label);
  });

  type Sample = {
    embedding: Float32Array;
    imageBase64: string;
    detectionScore: number;
    sharpness: number;
  };

  const samples: Sample[] = [];
  let lastError: string | null = null;
  const totalAttempts = Math.max(1, sampleCount);

  for (let i = 0; i < totalAttempts; i++) {
    onProgress?.(`Mengambil sampel wajah (${i + 1}/${totalAttempts})...`);
    try {
      const { canvas, dataUrl } = await renderToCanvas(video, 512);
      const analysisCanvas = createNormalizedAnalysisCanvas(canvas);
      const detections = await detectFacesWithFallback(faceapi, analysisCanvas);

      if (!detections || detections.length === 0) {
        lastError = "Wajah tidak terdeteksi. Pastikan wajah menghadap kamera di tempat yang terang.";
      } else if (detections.length > 1) {
        lastError = "Terdeteksi lebih dari satu wajah. Pastikan hanya wajah kamu sendiri di dalam foto.";
      } else {
        const best = detections[0];
        const box = best.detection.box;
        const minSide = Math.min(canvas.width, canvas.height);
        const pts = best.landmarks.positions;
        const jawWidth = Math.max(pts[16].x - pts[0].x, 1);
        const yawRatio = (pts[30].x - pts[0].x) / jawWidth;
        const { avgLuma, sharpness } = measureFaceBoxMetrics(canvas, box);

        if (box.width < 75 || box.width / Math.max(minSide, 1) < 0.16) {
          lastError = "Wajah terlalu jauh/kecil di kamera. Mendekat sedikit agar wajah terlihat jelas.";
        } else if (
          box.x < -12 ||
          box.y < -12 ||
          box.x + box.width > canvas.width + 12 ||
          box.y + box.height > canvas.height + 12
        ) {
          lastError = "Wajah terlalu dekat atau terpotong di tepi kamera. Mundur sedikit.";
        } else if (yawRatio < 0.28 || yawRatio > 0.72) {
          lastError = "Posisi wajah terlalu miring. Hadap lurus ke kamera saat pengambilan selfie.";
        } else if (avgLuma < 36) {
          lastError = "Pencahayaan terlalu gelap. Cari tempat yang lebih terang.";
        } else {
          samples.push({
            embedding: best.descriptor,
            imageBase64: dataUrl,
            detectionScore: best.detection.score,
            sharpness,
          });
        }
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : "Gagal membaca frame kamera.";
    }

    if (i < totalAttempts - 1) {
      await new Promise((r) => setTimeout(r, 110));
    }
  }

  if (samples.length === 0) {
    throw new Error(lastError || "Wajah tidak terdeteksi dengan stabil. Coba ulangi di tempat terang.");
  }

  // Rata-rata vektor 128-d (menjaga skala ruang vektor asli agar kompatibel dengan data profil yang sudah tersimpan)
  const dim = samples[0].embedding.length;
  const avgEmbedding = new Array<number>(dim).fill(0);
  for (const s of samples) {
    for (let j = 0; j < dim; j++) {
      avgEmbedding[j] += s.embedding[j];
    }
  }
  for (let j = 0; j < dim; j++) {
    avgEmbedding[j] = Number((avgEmbedding[j] / samples.length).toFixed(6));
  }

  // Pilih frame paling tajam & skor deteksi terbaik untuk foto selfie yang disimpan
  samples.sort((a, b) => b.sharpness * b.detectionScore - a.sharpness * a.detectionScore);
  const sharpest = samples[0];

  return {
    embedding: avgEmbedding,
    imageBase64: sharpest.imageBase64,
    detectionScore: Number(sharpest.detectionScore.toFixed(3)),
  };
}

export type PhotoAuditClientResult =
  | {
      ok: true;
      embedding: number[];
      imageBase64: string;
      detectionScore: number;
    }
  | {
      ok: false;
      reason: string;
      reasonCodes: string[];
    };

/**
 * Audit foto profil yang sudah ada (dari URL) sebelum membuat vektor 128-d:
 * memeriksa keterbacaan file, keberadaan wajah, jumlah wajah, jarak (terlalu jauh/terpotong),
 * arah hadap, dan kecerahan area wajah.
 */
export async function auditExistingPhotoUrl(photoUrl: string): Promise<PhotoAuditClientResult> {
  const faceapi = await loadFaceApi(undefined, { bypassFeatureGate: true });

  let blob: Blob;
  try {
    const res = await fetch(photoUrl, { credentials: "include" });
    if (!res.ok) {
      return {
        ok: false,
        reason: "File foto profil tidak dapat dimuat atau sudah rusak. Harap upload ulang.",
        reasonCodes: ["file_missing"],
      };
    }
    blob = await res.blob();
  } catch {
    return {
      ok: false,
      reason: "Gagal mengambil file foto profil dari server. Harap upload ulang.",
      reasonCodes: ["file_missing"],
    };
  }

  const file = new File([blob], "existing-profile.jpg", { type: blob.type || "image/jpeg" });
  let canvas: HTMLCanvasElement;
  let dataUrl: string;
  try {
    const rendered = await renderToCanvas(file, 512);
    canvas = rendered.canvas;
    dataUrl = rendered.dataUrl;
  } catch {
    return {
      ok: false,
      reason: "Format foto rusak atau tidak bisa dibaca. Harap upload ulang foto profil.",
      reasonCodes: ["file_missing"],
    };
  }

  const analysisCanvas = createNormalizedAnalysisCanvas(canvas);
  const detections = await detectFacesWithFallback(faceapi, analysisCanvas);

  if (!detections || detections.length === 0) {
    return {
      ok: false,
      reason: "Wajah tidak terlihat/tidak terdeteksi di foto (terlalu jauh, gelap, buram, atau tertutup aksesoris).",
      reasonCodes: ["no_face"],
    };
  }

  if (detections.length > 1) {
    return {
      ok: false,
      reason: `Terdeteksi ${detections.length} wajah di dalam foto. Gunakan foto profil sendiri (hanya 1 wajah).`,
      reasonCodes: ["multiple_faces"],
    };
  }

  const best = detections[0];
  const box = best.detection.box;
  const minSide = Math.min(canvas.width, canvas.height);
  const reasons: string[] = [];
  const reasonCodes: string[] = [];

  if (box.width < 75 || box.width / Math.max(minSide, 1) < 0.16) {
    reasonCodes.push("too_far");
    reasons.push("Wajah terlalu jauh/kecil di foto.");
  }

  if (
    box.x < -12 ||
    box.y < -12 ||
    box.x + box.width > canvas.width + 12 ||
    box.y + box.height > canvas.height + 12
  ) {
    reasonCodes.push("cropped");
    reasons.push("Wajah terlalu dekat atau terpotong di tepi foto.");
  }

  const pts = best.landmarks.positions;
  const jawWidth = Math.max(pts[16].x - pts[0].x, 1);
  const yawRatio = (pts[30].x - pts[0].x) / jawWidth;
  if (yawRatio < 0.28 || yawRatio > 0.72) {
    reasonCodes.push("tilted");
    reasons.push("Posisi wajah terlalu miring/menyamping.");
  }

  const ctx = canvas.getContext("2d");
  if (ctx) {
    const sx = Math.max(0, Math.floor(box.x));
    const sy = Math.max(0, Math.floor(box.y));
    const sw = Math.max(1, Math.min(canvas.width - sx, Math.floor(box.width)));
    const sh = Math.max(1, Math.min(canvas.height - sy, Math.floor(box.height)));
    const imgData = ctx.getImageData(sx, sy, sw, sh).data;
    let lumaSum = 0;
    let samples = 0;
    for (let i = 0; i < imgData.length; i += 16) {
      lumaSum += 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      samples++;
    }
    const avgLuma = samples > 0 ? lumaSum / samples : 128;
    if (avgLuma < 42) {
      reasonCodes.push("too_dark");
      reasons.push("Pencahayaan di area wajah terlalu gelap.");
    }
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      reason: reasons.join(" "),
      reasonCodes,
    };
  }

  const embedding = Array.from(best.descriptor).map((v) => Number(v.toFixed(6)));
  return {
    ok: true,
    embedding,
    imageBase64: dataUrl,
    detectionScore: Number(best.detection.score.toFixed(3)),
  };
}
