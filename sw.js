/* Football Organisation — service worker.
   Goal: always show the NEWEST version of the app when online, and still open when offline.
   It never stores anything from Supabase or other websites (so logins and data are never cached). */
const CACHE = "hf-league-v4";            // change this number if you ever want to force a full refresh
const FILES = ["./", "./Index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./blow.mp3"];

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
    }).catch(() => caches.match(req).then(hit => hit || caches.match("./Index.html")))
  );
});

/* ---- Background push: the server sends these even when the app is closed ---- */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Football Organisation", {
    body: d.body || "",
    tag: d.tag || "hf-league",            // same tag as the in-app alerts, so you never get a duplicate
    renotify: true,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    data: { url: d.url || "./Index.html" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./Index.html";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
