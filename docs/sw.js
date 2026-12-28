const CACHE = "sutra-v62";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=62", "app.js?v=62", "manifest.webmanifest", "data/sutras.json"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("sutra-v") && k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(response => {
    if (response.ok && (e.request.mode === "navigate" || /\/data\/sutras\.json$/.test(new URL(e.request.url).pathname))) {
      const copy=response.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request.mode==="navigate"?"./":"data/sutras.json",copy)).catch(()=>{}));
    }
    return response;
  }).catch(async () => {
    const cache=await caches.open(CACHE);
    return (await cache.match(e.request)) || (e.request.mode==="navigate"?await cache.match("./"):null) ||
      (/\/(app\.js|style\.css)$/.test(new URL(e.request.url).pathname)?await cache.match(e.request,{ignoreSearch:true}):null) ||
      (new URL(e.request.url).pathname.endsWith("/data/sutras.json")?await cache.match("data/sutras.json"):null) ||
      new Response("Offline", {status:503});
  }));
});
