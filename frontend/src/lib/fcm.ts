import { apiFetch } from "./api";

const LOCAL_TOKEN_KEY = "gencar_fcm_token";
const SW_PATH = "/firebase-messaging-sw.js";
const FIREBASE_CDN_VERSION = "10.14.1";

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
}

export interface FcmStatusResponse {
  configured: boolean;
  registered: boolean;
  tokenCount: number;
  vapidKey: string | null;
  firebaseConfig: FirebaseWebConfig | null;
}

export interface EnablePushResult {
  ok: boolean;
  token?: string;
  message: string;
}

export interface TestPushResult {
  success: boolean;
  sent: number;
  failed: number;
  invalidTokensRemoved?: number;
  error?: string;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (!isPushSupported()) return "unsupported";
  return Notification.permission;
}

export async function fetchFcmStatus(): Promise<FcmStatusResponse> {
  return apiFetch<FcmStatusResponse>("/api/fcm/status", { method: "GET" });
}

function getStoredToken(): string | null {
  try {
    const val = localStorage.getItem(LOCAL_TOKEN_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(LOCAL_TOKEN_KEY, token);
    else localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(SW_PATH);
  if (existing) return existing;
  const reg = await navigator.serviceWorker.register(SW_PATH, { scope: "/" });
  await navigator.serviceWorker.ready;
  return reg;
}

// Dynamic ESM import helper that bypasses Vite static bundling
async function importRemoteModule<T = Record<string, unknown>>(url: string): Promise<T> {
  return (await import(/* @vite-ignore */ url)) as T;
}

async function obtainFirebaseToken(
  config: FirebaseWebConfig,
  vapidKey: string | null,
  registration: ServiceWorkerRegistration
): Promise<string> {
  const appUrl = `https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-app.js`;
  const msgUrl = `https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-messaging.js`;

  const firebaseApp = await importRemoteModule<{
    initializeApp: (cfg: FirebaseWebConfig, name?: string) => unknown;
    getApps: () => Array<{ name: string }>;
    getApp: (name?: string) => unknown;
  }>(appUrl);

  const firebaseMessaging = await importRemoteModule<{
    getMessaging: (app: unknown) => unknown;
    getToken: (
      messaging: unknown,
      options: { vapidKey?: string; serviceWorkerRegistration?: ServiceWorkerRegistration }
    ) => Promise<string>;
  }>(msgUrl);

  const appName = "gencar-fcm";
  const hasApp = firebaseApp.getApps().some((a) => a.name === appName);
  const app = hasApp ? firebaseApp.getApp(appName) : firebaseApp.initializeApp(config, appName);
  const messaging = firebaseMessaging.getMessaging(app);

  const token = await firebaseMessaging.getToken(messaging, {
    ...(vapidKey ? { vapidKey } : {}),
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    throw new Error("Gagal mendapatkan token FCM dari Firebase.");
  }
  return token;
}

async function obtainPushManagerToken(
  vapidKey: string,
  registration: ServiceWorkerRegistration
): Promise<string> {
  if (!("pushManager" in registration)) {
    throw new Error("Browser ini tidak mendukung PushManager.");
  }
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
    });
  }
  return sub.endpoint;
}

function detectPlatform(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Android/i.test(ua)) return "web-android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "web-ios";
  return "web-desktop";
}

export async function enablePushNotifications(): Promise<EnablePushResult> {
  if (!isPushSupported()) {
    return { ok: false, message: "Browser ini tidak mendukung notifikasi push." };
  }

  let status: FcmStatusResponse;
  try {
    status = await fetchFcmStatus();
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Gagal memeriksa status notifikasi server.",
    };
  }

  if (!status.configured) {
    return {
      ok: false,
      message: "Server belum mengonfigurasi FCM. Hubungi Admin Daerah.",
    };
  }

  if (!status.firebaseConfig && !status.vapidKey) {
    return {
      ok: false,
      message:
        "Konfigurasi Firebase Web (FIREBASE_WEB_* / FIREBASE_VAPID_KEY) belum diatur di server.",
    };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    return {
      ok: false,
      message:
        permission === "denied"
          ? "Izin notifikasi diblokir browser. Aktifkan izin notifikasi di pengaturan situs browser Anda."
          : "Izin notifikasi belum diberikan.",
    };
  }

  try {
    const registration = await registerServiceWorker();
    const token = status.firebaseConfig
      ? await obtainFirebaseToken(status.firebaseConfig, status.vapidKey, registration)
      : await obtainPushManagerToken(status.vapidKey!, registration);

    await apiFetch("/api/fcm/register", {
      method: "POST",
      body: JSON.stringify({
        token,
        platform: detectPlatform(),
      }),
    });

    setStoredToken(token);
    return {
      ok: true,
      token,
      message: "Notifikasi push kegiatan baru berhasil diaktifkan.",
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "Gagal mendaftarkan perangkat untuk notifikasi push.",
    };
  }
}

export async function disablePushNotifications(): Promise<{ ok: boolean; message: string }> {
  const token = getStoredToken();
  try {
    await apiFetch("/api/fcm/unregister", {
      method: "DELETE",
      body: JSON.stringify(token ? { token } : {}),
    });

    if (isPushSupported()) {
      const reg = await navigator.serviceWorker.getRegistration(SW_PATH).catch(() => undefined);
      const sub = await reg?.pushManager?.getSubscription().catch(() => null);
      if (sub) {
        await sub.unsubscribe().catch(() => undefined);
      }
    }

    setStoredToken(null);
    return { ok: true, message: "Notifikasi push telah dinonaktifkan." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Gagal menonaktifkan notifikasi push.",
    };
  }
}

export async function sendTestNotification(): Promise<TestPushResult> {
  return apiFetch<TestPushResult>("/api/fcm/test", { method: "POST" });
}
