const CACHE = "sutra-v95";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=95", "app.js?v=95", "daily.js?v=95", "topics.js?v=95", "glossary.js?v=95", "guides.js?v=95", "icon.svg", "manifest.webmanifest", "data/sutras.json"];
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
const olderRelease = name => /^sutra-v\d+$/.test(name) && Number(name.slice(7)) < Number(CACHE.slice(7));
function missingEntries(old, list) {
  const ids = new Set(list.map(item => item.id));
  return isSutraList(old) && old.some(item => !ids.has(item.id));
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
          !html.includes('daily.js?v=' + VERSION + '"') ||
          !html.includes('topics.js?v=' + VERSION + '"') ||
          !html.includes('guides.js?v=' + VERSION + '"') ||
          !html.includes('glossary.js?v=' + VERSION + '"') ||
          !html.includes('>v' + VERSION + '<')) throw Error("Release shell version mismatch");
    }
    const data = await cache.match(assetURL("data/sutras.json"));
    const list = data && await data.json();
    if (!isSutraList(list)) throw Error("Invalid scripture cache");
    for (const name of (await caches.keys()).filter(olderRelease)) {
      const saved = await (await caches.open(name)).match(dataURL);
      if (saved && missingEntries(await saved.json().catch(() => null), list)) {
        throw Error("Incomplete scripture release");
      }
    }
  } catch (error) {
    // An incomplete or mismatched release must not replace the active worker.
    await caches.delete(CACHE);
    throw error;
  }
})()));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks =>
  Promise.all(ks.filter(olderRelease).map(k => caches.delete(k)))
)));
async function cached(request) {
  try { return await (await caches.open(CACHE)).match(request); }
  catch { return undefined; }
}
const dataURL = assetURL("data/sutras.json");
let requestNumber = 0, lastStored = 0;
let writes = Promise.resolve();
async function readData(request) {
  const number = ++requestNumber;
  try {
    const response = await fetch(request, {cache:"no-store"});
    if (!response.ok) throw Error("Scripture fetch failed");
    const list = await response.clone().json();
    if (!isSutraList(list)) throw Error("Invalid scripture response");
    // Serialize only the storage step. An earlier request may finish after a newer one.
    const write = writes.then(async () => {
      const saved = await cached(dataURL);
      if (saved) {
        const old = await saved.clone().json().catch(() => null);
        if (number < lastStored || missingEntries(old, list)) {
          return fallback(saved);
        }
      }
      await (await caches.open(CACHE)).put(dataURL, response.clone());
      lastStored = number;
      return response;
    }).catch(() => response);
    writes = write.then(() => undefined);
    return await write;
  } catch {
    return fallback(await cached(dataURL));
  }
}
function fallback(saved) {
  if (saved) {
    const headers = new Headers(saved.headers);
    headers.set("X-Sutra-Offline", "1");
    return new Response(saved.body, {status:saved.status, statusText:saved.statusText, headers});
  }
  return new Response("Offline", {status:503});
}
async function readNavigation(request) {
  try {
    const response = await fetch(request, {cache:"no-cache"});
    if (response.ok) return response;
    throw Error("Navigation unavailable");
  } catch {
    // Never overwrite a cached HTML shell with a different release. Offline
    // navigation restores this worker's own matched HTML/CSS/JS bundle.
    return (await cached(assetURL("index.html"))) || new Response("Offline", {status:503});
  }
}
async function readAsset(request) {
  // Do not use ignoreSearch: an old worker must not supply its old JS/CSS as
  // a different version requested by a newly deployed HTML document.
  return (await cached(request)) || fetch(request);
}
self.addEventListener("fetch", e => {
  const request = e.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== SCOPE.origin ||
      !url.pathname.startsWith(SCOPE.pathname)) return;
  const path = url.pathname.slice(SCOPE.pathname.length);
  if (path === "data/sutras.json") e.respondWith(readData(request));
  else if (request.mode === "navigate" && (path === "" || path === "index.html")) e.respondWith(readNavigation(request));
  else if (["daily.js", "topics.js", "app.js", "glossary.js", "guides.js", "style.css", "icon.svg", "manifest.webmanifest"].includes(path)) e.respondWith(readAsset(request));
});
