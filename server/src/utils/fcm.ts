import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { fcmTokens, generus } from "../../../shared/schema";
import { getDb } from "./db";

export interface FcmPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface SendFcmResult {
  sent: number;
  failed: number;
  invalidTokens: string[];
  skipped?: boolean;
  reason?: string;
}

export interface NotifyKegiatanRow {
  id: string;
  judul: string;
  tanggal: string;
  jamMulai?: string | null;
  lokasi?: string | null;
  desaId?: number | null;
  kelompokId?: number | null;
}

export interface NotifyKegiatanResult {
  sent: number;
  failed: number;
  skipped?: boolean;
  reason?: string;
}

interface FcmCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

interface CachedAccessToken {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
}

let tokenCache: CachedAccessToken | null = null;

function readCredentials(env: Record<string, unknown>): FcmCredentials | null {
  const projectId = typeof env?.FIREBASE_PROJECT_ID === "string" ? env.FIREBASE_PROJECT_ID.trim() : "";
  const clientEmail = typeof env?.FIREBASE_CLIENT_EMAIL === "string" ? env.FIREBASE_CLIENT_EMAIL.trim() : "";
  const rawKey = typeof env?.FIREBASE_PRIVATE_KEY === "string" ? env.FIREBASE_PRIVATE_KEY.trim() : "";
  if (!projectId || !clientEmail || !rawKey) return null;

  // Handle escaped \n and optional surrounding quotes from env/secrets
  const unquoted =
    (rawKey.startsWith('"') && rawKey.endsWith('"')) || (rawKey.startsWith("'") && rawKey.endsWith("'"))
      ? rawKey.slice(1, -1)
      : rawKey;
  const privateKey = unquoted.replace(/\\n/g, "\n").trim();
  if (!privateKey) return null;

  return { projectId, clientEmail, privateKey };
}

export function isFcmConfigured(env: Record<string, unknown>): boolean {
  return readCredentials(env) !== null;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const stripped = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(stripped);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function createServiceAccountJwt(creds: FcmCredentials): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const keyData = pemToArrayBuffer(creds.privateKey);
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyData,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function getOAuthAccessToken(creds: FcmCredentials): Promise<string> {
  const cacheKey = `${creds.projectId}:${creds.clientEmail}`;
  if (tokenCache && tokenCache.cacheKey === cacheKey && Date.now() < tokenCache.expiresAtMs - 60_000) {
    return tokenCache.accessToken;
  }

  const assertion = await createServiceAccountJwt(creds);
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`FCM OAuth2 token exchange failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("FCM OAuth2 response missing access_token");
  }

  const expiresInSec = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600;
  tokenCache = {
    cacheKey,
    accessToken: data.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
  return data.access_token;
}

function isInvalidTokenError(status: number, errBody: unknown): boolean {
  if (status === 404) return true;
  if (status !== 400 && status !== 404) return false;

  const errorObj = (errBody as { error?: { status?: string; message?: string; details?: Array<{ errorCode?: string }> } })?.error;
  const errStatus = String(errorObj?.status ?? "").toUpperCase();
  const errMsg = String(errorObj?.message ?? "").toUpperCase();
  const detailCodes = Array.isArray(errorObj?.details)
    ? errorObj.details.map((d) => String(d?.errorCode ?? "").toUpperCase())
    : [];

  if (detailCodes.includes("UNREGISTERED") || detailCodes.includes("INVALID_ARGUMENT")) {
    return true;
  }
  if (errStatus === "NOT_FOUND" || errStatus === "UNREGISTERED") {
    return true;
  }
  if (
    errStatus === "INVALID_ARGUMENT" &&
    (errMsg.includes("REGISTRATION TOKEN") || errMsg.includes("NOT A VALID FCM") || errMsg.includes("TOKEN"))
  ) {
    return true;
  }
  return false;
}

function normalizeDataMap(data?: Record<string, string>): Record<string, string> {
  if (!data) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== null) out[k] = String(v);
  }
  return out;
}

export async function sendFcmToTokens(
  env: Record<string, unknown>,
  tokens: string[],
  payload: FcmPayload
): Promise<SendFcmResult> {
  const creds = readCredentials(env);
  if (!creds) {
    return { sent: 0, failed: 0, invalidTokens: [], skipped: true, reason: "fcm_not_configured" };
  }

  const uniqueTokens = Array.from(new Set(tokens.map((t) => String(t ?? "").trim()).filter(Boolean)));
  if (uniqueTokens.length === 0) {
    return { sent: 0, failed: 0, invalidTokens: [] };
  }

  let accessToken: string;
  try {
    accessToken = await getOAuthAccessToken(creds);
  } catch (err) {
    console.error("[fcm] Failed to acquire OAuth2 token:", err);
    return { sent: 0, failed: uniqueTokens.length, invalidTokens: [] };
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/messages:send`;
  const dataMap = normalizeDataMap(payload.data);
  const linkUrl = dataMap.url || "/";

  let sent = 0;
  let failed = 0;
  const invalidTokens: string[] = [];

  const BATCH_SIZE = 10;
  for (let i = 0; i < uniqueTokens.length; i += BATCH_SIZE) {
    const batch = uniqueTokens.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (token) => {
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token,
                notification: {
                  title: payload.title,
                  body: payload.body,
                },
                data: dataMap,
                webpush: {
                  notification: {
                    title: payload.title,
                    body: payload.body,
                    icon: "/favicon.png",
                    badge: "/favicon.png",
                  },
                  fcm_options: {
                    link: linkUrl,
                  },
                },
              },
            }),
          });

          if (res.ok) {
            sent += 1;
            return;
          }

          failed += 1;
          const errJson = await res.json().catch(() => null);
          if (isInvalidTokenError(res.status, errJson)) {
            invalidTokens.push(token);
          }
        } catch (err) {
          failed += 1;
          console.error("[fcm] Error sending to token:", err);
        }
      })
    );
  }

  return { sent, failed, invalidTokens };
}

async function cleanupInvalidTokens(env: Record<string, unknown>, invalidTokens: string[]): Promise<void> {
  if (invalidTokens.length === 0) return;
  try {
    const db = getDb(env as { DB: D1Database });
    const CHUNK = 80;
    for (let i = 0; i < invalidTokens.length; i += CHUNK) {
      const slice = invalidTokens.slice(i, i + CHUNK);
      await db.delete(fcmTokens).where(inArray(fcmTokens.token, slice));
    }
  } catch (err) {
    console.error("[fcm] Failed to delete invalid tokens:", err);
  }
}

export async function notifyNewKegiatan(
  env: Record<string, unknown>,
  kegiatanRow: NotifyKegiatanRow,
  eligibleGenerusIds?: string[]
): Promise<NotifyKegiatanResult> {
  if (!isFcmConfigured(env)) {
    return { sent: 0, failed: 0, skipped: true, reason: "fcm_not_configured" };
  }

  const db = getDb(env as { DB: D1Database });
  const targetTokens: string[] = [];

  if (Array.isArray(eligibleGenerusIds) && eligibleGenerusIds.length > 0) {
    const uniqueIds = Array.from(new Set(eligibleGenerusIds.filter(Boolean)));
    const CHUNK = 80;
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const slice = uniqueIds.slice(i, i + CHUNK);
      const rows = await db
        .select({ token: fcmTokens.token })
        .from(fcmTokens)
        .where(inArray(fcmTokens.generusId, slice));
      for (const r of rows) {
        if (r.token) targetTokens.push(r.token);
      }
    }
  } else if (kegiatanRow.kelompokId != null) {
    const rows = await db
      .select({ token: fcmTokens.token })
      .from(fcmTokens)
      .innerJoin(generus, eq(fcmTokens.generusId, generus.id))
      .where(and(eq(generus.kelompokId, kegiatanRow.kelompokId), isNull(generus.deletedAt)));
    for (const r of rows) {
      if (r.token) targetTokens.push(r.token);
    }
  } else if (kegiatanRow.desaId != null) {
    const rows = await db
      .select({ token: fcmTokens.token })
      .from(fcmTokens)
      .innerJoin(generus, eq(fcmTokens.generusId, generus.id))
      .where(and(eq(generus.desaId, kegiatanRow.desaId), isNull(generus.deletedAt)));
    for (const r of rows) {
      if (r.token) targetTokens.push(r.token);
    }
  } else {
    // Daerah-level kegiatan: notify all active tokens (excluding soft-deleted generus)
    const rows = await db
      .select({ token: fcmTokens.token })
      .from(fcmTokens)
      .leftJoin(generus, eq(fcmTokens.generusId, generus.id))
      .where(or(isNull(fcmTokens.generusId), isNull(generus.deletedAt)));
    for (const r of rows) {
      if (r.token) targetTokens.push(r.token);
    }
  }

  if (targetTokens.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const bodyParts = [
    kegiatanRow.tanggal,
    kegiatanRow.jamMulai ? `${kegiatanRow.jamMulai} WIB` : null,
    kegiatanRow.lokasi ? kegiatanRow.lokasi : null,
  ].filter(Boolean);

  const result = await sendFcmToTokens(env, targetTokens, {
    title: `Kegiatan Baru: ${kegiatanRow.judul}`,
    body: bodyParts.join(" • ") || "Ada kegiatan baru di GENCAR. Cek detailnya sekarang.",
    data: {
      type: "kegiatan_baru",
      kegiatanId: kegiatanRow.id,
      url: "/?tab=kegiatan",
    },
  });

  if (result.invalidTokens.length > 0) {
    await cleanupInvalidTokens(env, result.invalidTokens);
  }

  return {
    sent: result.sent,
    failed: result.failed,
    ...(result.skipped ? { skipped: result.skipped } : {}),
    ...(result.reason ? { reason: result.reason } : {}),
  };
}
