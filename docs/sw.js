const CACHE = "sutra-v103";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=103", "app.js?v=103", "daily.js?v=103", "topics.js?v=103", "glossary.js?v=103", "guides.js?v=103", "sections.js?v=103", "hanja.js?v=103", "icon.svg", "manifest.webmanifest", "data/sutras.json"];
// Shell version is independent from the cache namespace: a data-only
// update may increment the cache version without changing HTML/JS/CSS.
const VERSION = new URL(FILES.find(path => path.startsWith("app.js?")), self.registration.scope).searchParams.get("v");
const SCOPE = new URL(self.registration.scope);
const assetURL = path => new URL(path, SCOPE).href;
// Compare by ID, so list sorting and new books do not affect existing anchors.
function preservesCatalog(previous, list) {
  const incoming = new Map(list.map(book => [book.id, book]));
  return previous.every(book => {
    const next = incoming.get(book.id);
    if (!next || next.group !== book.group || next.paragraphs.length < book.paragraphs.length) return false;
    const source = book.source || "", updated = next.source || "";
    if (source !== updated && !(next.paragraphs.length > book.paragraphs.length &&
        updated.startsWith(source + "\n") && updated.slice(source.length).trim())) return false;
    return book.paragraphs.every((p,i) => p.ko === next.paragraphs[i].ko &&
      (p.orig || "") === (next.paragraphs[i].orig || ""));
  });
}
function isSutraList(list) {
  if (!Array.isArray(list) || !list.length) return false;
  const ids = new Set();
  return list.every(s => {
    if (!s || typeof s.id !== "string" || !s.id.trim() || s.id.startsWith("my-") || ids.has(s.id) ||
        typeof s.title !== "string" || !s.title.trim() || typeof s.group !== "string" || !s.group.trim() ||
        (s.source != null && typeof s.source !== "string") ||
        !Array.isArray(s.paragraphs) || !s.paragraphs.length ||
        !s.paragraphs.every(p => p && typeof p.ko === "string" && (p.orig == null || typeof p.orig === "string") &&
          (p.ko.trim() || p.orig?.trim()))) return false;
    ids.add(s.id);
    return true;
  });
}
const olderRelease = name => /^sutra-v\d+$/.test(name) && Number(name.slice(7)) < Number(CACHE.slice(7));
function missingEntries(old, list) {
  const sizes = new Map(list.map(item => [item.id,item.paragraphs.length]));
  return isSutraList(old) && old.some(item => (sizes.get(item.id)||0)<item.paragraphs.length);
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
          !html.includes('hanja.js?v=' + VERSION + '"') ||
          !html.includes('sections.js?v=' + VERSION + '"') ||
          !html.includes('glossary.js?v=' + VERSION + '"') ||
          !html.includes('>v' + VERSION + '<')) throw Error("Release shell version mismatch");
    }
    const data = await cache.match(assetURL("data/sutras.json"));
    const list = data && await data.json();
    if (!isSutraList(list)) throw Error("Invalid scripture cache");
    for (const name of (await caches.keys()).filter(olderRelease)) {
      const saved = await (await caches.open(name)).match(dataURL);
      if (!saved) continue;
      const old = await saved.json().catch(() => null);
      // Pre-v100 releases include the earlier SA379 source and other legacy editions.
      if (Number(name.slice(7)) < 100 ? missingEntries(old, list) :
          isSutraList(old) && !preservesCatalog(old, list)) {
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
// A captive or stalled connection may never reject. Bound the wait only
// when this release has a local copy. A cold online load still gets time.
const NETWORK_WAIT_MS = 3000;
async function withLocalFallback(network,local) {
  let timer;
  const timeout=new Promise(resolve=>{
    timer=setTimeout(()=>resolve(local().then(saved=>saved || network)),NETWORK_WAIT_MS);
  });
  try { return await Promise.race([network,timeout]); }
  finally { clearTimeout(timer); }
}
async function readData(request) {
  return withLocalFallback(fetchCatalog(request),async()=>{
    const saved=await cached(dataURL);
    return saved && fallback(saved);
  });
}
async function fetchCatalog(request) {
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
        if (number < lastStored || (isSutraList(old) && !preservesCatalog(old, list))) {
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
async function cachedShell() {
  return (await cached(assetURL("index.html"))) || cached(assetURL("./"));
}
async function readNavigation(request) {
  try {
    const network=fetch(request,{cache:"no-cache"}).then(async response=>{
      if (!response.ok) throw Error("Navigation unavailable");
      // Include the body in the timeout, not just the initial headers.
      await response.clone().arrayBuffer();
      return response;
    });
    return await withLocalFallback(network,cachedShell);
  } catch {
    return (await cachedShell()) || new Response("Offline", {status:503});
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
  else if (["daily.js", "topics.js", "app.js", "glossary.js", "guides.js", "sections.js", "hanja.js", "style.css", "icon.svg", "manifest.webmanifest"].includes(path)) e.respondWith(readAsset(request));
});
