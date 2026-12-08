/* Football Organisation — service worker.
   Goal: open instantly from the device cache, then quietly fetch the newest version in the background
   (the page shows an "Actualiser" bar when a newer version was found). Works offline too.
   It never stores anything from Supabase or other websites (so logins and data are never cached). */
const CACHE = "hf-league-v8";            // change this number if you ever want to force a full refresh
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./vendor/supabase.min.js?v=1", "./assets/card-bg.webp?v=1", "./icons/logo.svg?v=2", "./icons/wordmark.svg", "./icons/icon-32.png?v=2", "./icons/icon-192.png?v=2", "./icons/icon-512.png?v=2", "./icons/icon-maskable-192.png?v=2", "./icons/icon-maskable-512.png?v=2", "./icons/apple-touch-icon.png?v=2", "./blow.mp3"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function tellClients(msg) {
  return self.clients.matchAll({ includeUncontrolled: true }).then(list => list.forEach(c => c.postMessage(msg)));
}

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;   // leave Supabase / CDNs alone
  if (url.pathname.endsWith("/sw.js")) return;                              // the browser updates the worker itself
  const isPage = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = (await cache.match(req)) || (req.mode === "navigate" ? await cache.match("./index.html") : undefined);
    const net = fetch(req).then(res => {                                     // revalidate in the background
      if (res && res.ok) {
        const copy = res.clone();
        cache.put(req, copy);
        if (isPage && hit && (hit.headers.get("etag") !== res.headers.get("etag") || hit.headers.get("last-modified") !== res.headers.get("last-modified"))) tellClients({ type: "hf-update" });
      }
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }                               // cache first = instant open
    const res = await net;
    return res || (await cache.match("./index.html")) || Response.error();
  })());
});

/* ---- Background push: the server sends these even when the app is closed ---- */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Organisation Football", {
    body: d.body || "",
    tag: d.tag || "hf-league",            // same tag as the in-app alerts, so you never get a duplicate
    renotify: true,
    icon: "./icons/icon-192.png?v=2",
    badge: "./icons/icon-192.png?v=2",
    data: { url: d.url || "./index.html" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./index.html";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
