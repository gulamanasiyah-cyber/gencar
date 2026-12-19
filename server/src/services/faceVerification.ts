export type FaceQualityResult = {
  ok: boolean;
  configured: boolean;
  skipped?: boolean;
  wajahJelas: number | null;
  jarakIdeal: number | null;
  pencahayaanTajam: number | null;
  menghadapDepan: number | null;
  bukanLayar: number | null;
  menutupAurat: number | null;
  reason?: string;
  reasonCodes?: string[];
};

export const FACE_EMBEDDING_DIM = 128;
// Kalibrasi threshold untuk @vladmandic/face-api ResNet-34 128-d (default resmi 0.60; 0.56 aman terhadap orang lain sekaligus mencegah false-reject 0.51-0.55 saat beda pencahayaan/lensa selfie HP vs foto profil)
export const FACE_MATCH_MAX_DISTANCE = 0.56;
export const FACE_QUALITY_MIN_SCORE = 0.65;
export const FACE_DISTANCE_MIN_SCORE = 0.60;
export const FACE_LIGHTING_MIN_SCORE = 0.60;
export const FACE_POSE_MIN_SCORE = 0.60;
export const FACE_REAL_MIN_SCORE = 0.55;
export const FACE_AURAT_MIN_SCORE = 0.60;

export function parseEmbedding(raw: unknown): number[] | null {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(arr) || arr.length !== FACE_EMBEDDING_DIM) return null;
  const nums: number[] = [];
  for (const item of arr) {
    const n = Number(item);
    if (!Number.isFinite(n)) return null;
    nums.push(n);
  }
  return nums;
}

export function euclideanDistance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function stripDataUrlPrefix(input: string): { format: "jpg" | "png"; base64: string } | null {
  const trimmed = String(input || "").trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (match) {
    const rawFmt = match[1].toLowerCase();
    const format: "jpg" | "png" = rawFmt === "png" ? "png" : "jpg";
    return { format, base64: match[2].trim() };
  }
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length > 100) {
    return { format: "jpg", base64: trimmed.replace(/\s+/g, "") };
  }
  return null;
}

/**
 * Validasi kualitas & kejelasan wajah melalui Kenari System One (jev-1-14).
 * Menilai 6 aspek: kejelasan wajah, jarak (tidak kejauhan/terpotong), ketajaman & cahaya,
 * arah hadap kamera, keaslian (bukan layar/cetakan/kartun), serta kesopanan/menutup aurat.
 */
export async function verifyFaceQualityWithKenari(
  env: Record<string, unknown>,
  rawImageBase64: string
): Promise<FaceQualityResult> {
  const emptyScores = {
    wajahJelas: null,
    jarakIdeal: null,
    pencahayaanTajam: null,
    menghadapDepan: null,
    bukanLayar: null,
    menutupAurat: null,
  };
  const apiKey = typeof env?.LLM_API_KEY === "string" ? env.LLM_API_KEY.trim() : "";
  if (!apiKey) {
    return { ok: true, configured: false, skipped: true, ...emptyScores };
  }

  const parsed = stripDataUrlPrefix(rawImageBase64);
  if (!parsed) {
    return {
      ok: false,
      configured: true,
      wajahJelas: 0,
      jarakIdeal: 0,
      pencahayaanTajam: 0,
      menghadapDepan: 0,
      bukanLayar: 0,
      menutupAurat: 0,
      reason: "Format foto tidak valid untuk pemeriksaan wajah.",
    };
  }

  const baseUrl = (
    typeof env?.LLM_API_BASE_URL === "string" && env.LLM_API_BASE_URL.trim()
      ? env.LLM_API_BASE_URL.trim()
      : "https://kenari.id/v1/systemone"
  ).replace(/\/+$/, "");
  const model =
    typeof env?.LLM_MODEL === "string" && env.LLM_MODEL.trim()
      ? env.LLM_MODEL.trim()
      : "jev-1-14";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(baseUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        assets: {
          foto: {
            type: "image",
            format: parsed.format,
            data_base64: parsed.base64,
          },
        },
        state: "Evaluasi kelayakan foto wajah untuk enroll profil & verifikasi biometrik 1:1: foto.",
        questions: {
          wajah_jelas: {
            type: "noul",
            instructions:
              "Apakah foto menampilkan tepat satu wajah manusia secara penuh dan jelas tanpa masker, tanpa tangan menutupi wajah, tanpa topi/helm atau kacamata hitam yang menutupi mata/wajah?",
          },
          jarak_ideal: {
            type: "noul",
            instructions:
              "Apakah jarak wajah ke kamera sudah ideal (close-up/setengah badan dekat sehingga wajah terlihat besar dan detail, TIDAK kejauhan/full-body kecil dan TIDAK terpotong di tepi foto dari dahi hingga dagu)?",
          },
          pencahayaan_tajam: {
            type: "noul",
            instructions:
              "Apakah wajah pada foto fokus/tajam (tidak blur/buram/goyang/pecah) dan pencahayaannya cukup terang sehingga mata, hidung, dan mulut terlihat jelas (tidak terlalu gelap atau backlight parah)?",
          },
          menghadap_depan: {
            type: "noul",
            instructions:
              "Apakah wajah menghadap cukup lurus ke arah kamera (bukan menoleh ekstrem dari samping, bukan menunduk atau tengadah parah)?",
          },
          bukan_layar: {
            type: "noul",
            instructions:
              "Apakah foto ini adalah foto wajah manusia asli (bukan memfoto layar HP/monitor, bukan foto cetakan, dan bukan kartun/anime/ilustrasi/filter berlebihan)?",
          },
          menutup_aurat: {
            type: "noul",
            instructions:
              "Apakah orang di foto berpakaian sopan dan menutup aurat (tidak memperlihatkan aurat: bagi perempuan wajib berhijab/kerudung menutup rambut, leher, dan dada dengan pakaian sopan tertutup; bagi laki-laki berpakaian sopan tertutup, tidak bertelanjang dada, tidak memakai kaus tanpa lengan/singlet terbuka, dan tidak memperlihatkan bagian tubuh yang terbuka tidak pantas)?",
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      // Fail-open agar gangguan eksternal tidak memblokir absensi, namun catat skipped
      return { ok: true, configured: true, skipped: true, ...emptyScores };
    }

    const data: any = await res.json().catch(() => ({}));
    const readNoul = (key: string): number | null =>
      typeof data?.answers?.[key]?.noul === "number" ? data.answers[key].noul : null;

    const scores = {
      wajahJelas: readNoul("wajah_jelas"),
      jarakIdeal: readNoul("jarak_ideal"),
      pencahayaanTajam: readNoul("pencahayaan_tajam"),
      menghadapDepan: readNoul("menghadap_depan"),
      bukanLayar: readNoul("bukan_layar"),
      menutupAurat: readNoul("menutup_aurat"),
    };

    const reasons: string[] = [];
    const reasonCodes: string[] = [];

    if (scores.bukanLayar !== null && scores.bukanLayar < FACE_REAL_MIN_SCORE) {
      reasonCodes.push("not_real_face");
      reasons.push("Foto terdeteksi bukan foto wajah asli (layar/cetakan/kartun/ilustrasi).");
    }

    if (scores.menutupAurat !== null && scores.menutupAurat < FACE_AURAT_MIN_SCORE) {
      reasonCodes.push("aurat_terbuka");
      reasons.push(
        "Foto terdeteksi memperlihatkan aurat atau pakaian kurang sopan/terbuka. Gunakan foto berpakaian sopan dan menutup aurat."
      );
    }

    if (scores.jarakIdeal !== null && scores.jarakIdeal < FACE_DISTANCE_MIN_SCORE) {
      reasonCodes.push("too_far");
      reasons.push("Wajah terlalu jauh/kecil atau terpotong di tepi foto.");
    }

    if (scores.wajahJelas !== null && scores.wajahJelas < FACE_QUALITY_MIN_SCORE) {
      reasonCodes.push("accessory_or_occluded");
      reasons.push("Wajah kurang jelas atau tertutup aksesoris (masker/topi/kacamata hitam).");
    }

    if (scores.pencahayaanTajam !== null && scores.pencahayaanTajam < FACE_LIGHTING_MIN_SCORE) {
      reasonCodes.push("too_dark");
      reasons.push("Foto terlalu gelap/backlight atau buram (blur).");
    }

    if (scores.menghadapDepan !== null && scores.menghadapDepan < FACE_POSE_MIN_SCORE) {
      reasonCodes.push("tilted");
      reasons.push("Posisi wajah terlalu miring/menyamping (tidak menghadap lurus ke kamera).");
    }

    if (reasons.length > 0) {
      return {
        ok: false,
        configured: true,
        ...scores,
        reason: reasons.join(" "),
        reasonCodes,
      };
    }

    return { ok: true, configured: true, ...scores, reasonCodes: [] };
  } catch {
    return { ok: true, configured: true, skipped: true, ...emptyScores };
  } finally {
    clearTimeout(timer);
  }
}
