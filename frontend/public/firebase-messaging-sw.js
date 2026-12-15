/* eslint-disable no-restricted-globals */
// GENCAR Web Push / FCM Service Worker

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        notification: {
          title: "GENCAR",
          body: event.data.text(),
        },
      };
    }
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || payload.title || "GENCAR";
  const body = notif.body || payload.body || "Ada pembaruan kegiatan baru di GENCAR.";
  const targetUrl = data.url || (payload.fcmOptions && payload.fcmOptions.link) || "/";

  const options = {
    body,
    icon: notif.icon || "/favicon.png",
    badge: notif.badge || "/favicon.png",
    tag: data.kegiatanId ? `kegiatan-${data.kegiatanId}` : "gencar-notif",
    data: {
      ...data,
      url: targetUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = (event.notification && event.notification.data && event.notification.data.url) || "/";
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          if (client.url === targetUrl) {
            return client.focus();
          }
          if (client.url.startsWith(self.location.origin) && "navigate" in client) {
            return client.navigate(targetUrl).then((navigated) => (navigated ? navigated.focus() : client.focus()));
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
