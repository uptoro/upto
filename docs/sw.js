const CACHE = "sutra-v60";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=60", "app.js?v=60", "manifest.webmanifest", "data/sutras.json"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) =>
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request))));
