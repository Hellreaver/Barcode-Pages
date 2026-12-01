// Offline copy of the page. Every request goes to the network first, so a new version shows up
// on the next visit; the cached copy answers only when there is no connection.
const CACHE = "barcode-pages-web";
const FILES = [
  "./", "index.html", "style.css", "app.js", "store.js", "code128.js", "killswitch.js",
  "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "qr.svg",
  "fonts/barlow_regular.ttf", "fonts/barlow_semibold.ttf", "fonts/barlow_condensed_bold.ttf",
  "fonts/plex_mono_medium.ttf", "fonts/plex_mono_semibold.ttf",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // status.json on GitHub must never come from a cache: it is the off switch.
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then((hit) => hit || (e.request.mode === "navigate" ? caches.match("index.html") : undefined))
        .then((hit) => hit || Response.error())),
  );
});
