/* Tracacon App – Hintergrund-Dienst für Mitteilungen aufs Handy.
   Er zeigt nur Mitteilungen an und öffnet beim Antippen die passende Seite; sonst nichts (kein Zwischenspeicher). */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Tracacon App";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/aktivitaet" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/aktivitaet", self.location.origin).href;
  // Nur Fenster, die dieser Dienst steuert: Andere lassen sich nicht weiterleiten, dann öffnet sich ein neues.
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((list) => {
      const client = list.find((c) => new URL(c.url).origin === self.location.origin && "focus" in c);
      if (!client) return self.clients.openWindow(url);
      // Beides zugleich: Bei langsamem Netz soll die App trotzdem sofort nach vorn kommen.
      return Promise.allSettled([client.navigate(url), client.focus()]);
    }),
  );
});
