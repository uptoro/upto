const CACHE = "sutra-v63";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=63", "app.js?v=63", "manifest.webmanifest", "data/sutras.json"];
// Shell version is independent from the cache namespace: a data-only
// update may increment the cache version without changing HTML/JS/CSS.
const VERSION = new URL(FILES.find(path => path.startsWith("app.js?")), self.registration.scope).searchParams.get("v");
const SCOPE = new URL(self.registration.scope);
const assetURL = path => new URL(path, SCOPE).href;
function isSutraList(list) {
  if (!Array.isArray(list) || !list.length) return false;
  const ids = new Set();
  return list.every(s => {
    if (!s || typeof s.id !== "string" || !s.id.trim() || s.id.startsWith("my-") || ids.has(s.id) ||
        typeof s.title !== "string" || !s.title.trim() || typeof s.group !== "string" ||
        !Array.isArray(s.paragraphs) || !s.paragraphs.length ||
        !s.paragraphs.every(p => p && typeof p.ko === "string" && (p.orig == null || typeof p.orig === "string"))) return false;
    ids.add(s.id);
    return true;
  });
}
self.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // Fetch a complete release together, rather than warming it from the old HTTP cache.
  try {
    await cache.addAll(FILES.map(path => new Request(assetURL(path), {cache: "reload"})));
    for (const path of ["./", "index.html"]) {
      const shell = await cache.match(assetURL(path));
      const html = shell && await shell.text();
      if (!html || !html.includes('style.css?v=' + VERSION + '"') ||
          !html.includes('app.js?v=' + VERSION + '"') ||
          !html.includes('>v' + VERSION + '<')) throw Error("Release shell version mismatch");
    }
    const data = await cache.match(assetURL("data/sutras.json"));
    if (!data || !isSutraList(await data.json())) throw Error("Invalid scripture cache");
  } catch (error) {
    // An incomplete or mismatched release must not replace the active worker.
    await caches.delete(CACHE);
    throw error;
  }
})()));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks =>
  Promise.all(ks.filter(k => /^sutra-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k)))
)));
async function readData(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, {cache:"no-store"});
    if (!response.ok || !isSutraList(await response.clone().json())) throw Error("Invalid scripture response");
    // Cache only validated data. Failed cache writes must not hide a good network response.
    await cache.put(assetURL("data/sutras.json"), response.clone()).catch(() => {});
    return response;
  } catch {
    const saved = await cache.match(assetURL("data/sutras.json"));
    if (saved) {
      const headers = new Headers(saved.headers);
      headers.set("X-Sutra-Offline", "1");
      return new Response(saved.body, {status:saved.status, statusText:saved.statusText, headers});
    }
    return new Response("Offline", {status:503});
  }
}
async function readNavigation(request) {
  try {
    const response = await fetch(request, {cache:"no-cache"});
    if (response.ok) return response;
    throw Error("Navigation unavailable");
  } catch {
    const cache = await caches.open(CACHE);
    // Never overwrite a cached HTML shell with a different release. Offline
    // navigation restores this worker's own matched HTML/CSS/JS bundle.
    return (await cache.match(assetURL("index.html"))) || new Response("Offline", {status:503});
  }
}
async function readAsset(request) {
  const cache = await caches.open(CACHE);
  // Do not use ignoreSearch: an old worker must not supply its old JS/CSS as
  // a different version requested by a newly deployed HTML document.
  return (await cache.match(request)) || fetch(request);
}
self.addEventListener("fetch", e => {
  const request = e.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== SCOPE.origin ||
      !url.pathname.startsWith(SCOPE.pathname)) return;
  const path = url.pathname.slice(SCOPE.pathname.length);
  if (path === "data/sutras.json") e.respondWith(readData(request));
  else if (request.mode === "navigate" && (path === "" || path === "index.html")) e.respondWith(readNavigation(request));
  else if (["app.js", "style.css", "manifest.webmanifest"].includes(path)) e.respondWith(readAsset(request));
});
