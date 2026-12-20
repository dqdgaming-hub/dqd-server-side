/* DQD Gaming Hub service worker — makes the site installable and opens instantly from the home screen.
 * Pages: network first, falling back to the cached app shell when offline.
 * Built assets (/assets/*, icons, splash): cache first (their names change on every build).
 * The API (/api/*) and anything cross-origin are never cached. */
const VERSION = "dqd-v2"; // bump whenever a cached image (logo, icons, splash) changes
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/logo-dark.png", "/logo-light.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/share/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        // Only real pages refresh the offline copy (unknown URLs come back as 404).
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put("/", copy)); } return res; })
        .catch(() => caches.match("/").then((r) => r || Response.error())),
    );
    return;
  }
  if (/^\/(assets|icons|splash|avatars|images|textures)\//.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
