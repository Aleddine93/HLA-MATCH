/* Football Organisation — service worker.
   Goal: always show the NEWEST version of the app when online, and still open when offline.
   It never stores anything from Supabase or other websites (so logins and data are never cached). */
const CACHE = "hf-league-v7";            // change this number if you ever want to force a full refresh
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icons/logo.svg?v=2", "./icons/wordmark.svg", "./icons/icon-32.png?v=2", "./icons/icon-192.png?v=2", "./icons/icon-512.png?v=2", "./icons/icon-maskable-192.png?v=2", "./icons/icon-maskable-512.png?v=2", "./icons/apple-touch-icon.png?v=2", "./blow.mp3"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;   // leave Supabase / CDNs alone
  e.respondWith(
    fetch(req).then(res => {                                                  // network first = always fresh
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match("./index.html")))
  );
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
