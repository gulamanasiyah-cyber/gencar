// Gencar v2 Service Worker — App Shell, Static Assets & Face-API Model Caching
const CACHE_NAME = "gencar-static-v2";
const MODEL_CACHE = "gencar-models-v1";

const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/logos/gencar.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== MODEL_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept API calls, auth, or cross-origin requests
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for heavy face-api models (/models/*)
  if (url.pathname.startsWith("/models/")) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      })
    );
    return;
  }

  // Stale-while-revalidate for static assets (/assets/*, /avatars/*, /achievements/*, /icons/*, /logos/*)
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/avatars/") ||
    url.pathname.startsWith("/achievements/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/logos/")
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const fetchPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // Network-first for navigation (SPA HTML) with automatic fallback to "/" on 404/offline
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req, { cache: "no-store" });
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put("/", copy)).catch(() => undefined);
            return res;
          }
          // Jika deep-link mengembalikan 404 dari edge/proxy, muat app shell "/" dari network
          const shellRes = await fetch("/", { cache: "no-store" });
          if (shellRes.ok) {
            const copy = shellRes.clone();
            caches.open(CACHE_NAME).then((c) => c.put("/", copy)).catch(() => undefined);
            return shellRes;
          }
          return res;
        } catch {
          const cached = await caches.match("/");
          return cached || new Response("Offline — periksa koneksi internet Anda.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
  }
});
