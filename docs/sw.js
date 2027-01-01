const CACHE = "sutra-v108";
const FILES = ["./", "index.html", "style.css", "app.js", "style.css?v=108", "app.js?v=108", "daily.js?v=108", "topics.js?v=108", "glossary.js?v=108", "guides.js?v=108", "sections.js?v=108", "hanja.js?v=108", "icon.svg", "manifest.webmanifest", "data/sutras.json"];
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
    if (!await complete(cache)) throw Error("Release files mismatch");
  } catch (error) {
    // An incomplete or mismatched release must not replace the active worker.
    await caches.delete(CACHE);
    throw error;
  }
})()));
const dataURL = assetURL("data/sutras.json");
async function matchesRelease(path, response) {
  if (!response?.ok) return false;
  const bytes = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
  return btoa(String.fromCharCode(...new Uint8Array(bytes))) === hashes[path.split("?")[0]];
}
async function complete(cache) {
  for (const path of FILES) {
    const response = await cache.match(assetURL(path));
    if (!await matchesRelease(path, response)) return false;
  }
  return true;
}
self.addEventListener("message", e => {
  if (e.data === "APPLY") e.waitUntil(self.skipWaiting());
  if (e.data === "STATUS") e.waitUntil((async () => {
    const ready = await caches.open(CACHE).then(complete).catch(() => false);
    e.ports[0]?.postMessage({ready, version:CACHE.slice(6)});
  })());
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  await self.clients.claim();
  const older = (await caches.keys()).filter(olderRelease).sort((a,b)=>Number(b.slice(7))-Number(a.slice(7)));
  await Promise.all(older.slice(1).map(k=>caches.delete(k)));
})()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(SCOPE.href)) return;
  const path = url.pathname.slice(SCOPE.pathname.length);
  const key = !path || path === "index.html" ? "index.html" :
    path === "data/sutras.json" ? path : path + url.search;
  if (!FILES.includes(key)) return;
  e.respondWith(readRelease(key, e.request));
});

// An unavailable cache must not mix an old shell with a newer online release.
async function readRelease(key, request) {
  let cache;
  try {
    cache = await caches.open(CACHE);
    const saved = await cache.match(assetURL(key)) ||
      (key === "index.html" && await cache.match(assetURL("./")));
    if (saved) return saved;
  } catch { /* Private mode or storage unavailable. Try verified network bytes. */ }
  try {
    const response = await fetch(request, {cache:"no-store"});
    if (await matchesRelease(key, response.clone())) {
      if (cache) {
        try { await cache.put(assetURL(key), response.clone()); }
        catch { /* Quota exhausted. The verified response is still readable. */ }
      }
      return response;
    }
  } catch { /* Offline and no matching local copy. */ }
  return new Response("Release unavailable", {status:503});
}
const hashes = {
  "./": "ketADEeVN4uLNskN0LpD6BP66g2Bp1oBuKmhI8HTcYw=",
  "index.html": "ketADEeVN4uLNskN0LpD6BP66g2Bp1oBuKmhI8HTcYw=",
  "style.css": "FRlw9XJFR9QHqR5NBsvhapOCVXC6RWA009KS+M/IfOA=",
  "app.js": "/PHwYh/f7Qm6lA7AwAn+5popQ1hV3uugFcPoA9xgF8s=",
  "daily.js": "D+VlcFJRe8HY4DfEG+49D1fhtqtLPG86l2xM0GSYzsQ=",
  "topics.js": "Z3ANrT78wXRGGgz7aYw3B1JL69iD/c/dT+YDExW2qR8=",
  "glossary.js": "pmD+vLohcZCDjMZVPqgv8OXuXzWTJGg3CdDita+Nn7k=",
  "guides.js": "UNtQAPMrVFQ1TkLxjL6hmvA0pBItmz9RgxodQT6DPV0=",
  "sections.js": "RthwTQC69meSkNKto51ucvmrgrYtqPmi6R2X/NwL+C0=",
  "hanja.js": "gIk7XSCpZpa6j1N+q3gXGE7DQxgNUVmj6xnAiCf5Udk=",
  "icon.svg": "jKtGIRn70wGkofHYD2NDVoceoaHL9d6RPMWxXrO5GMQ=",
  "manifest.webmanifest": "YECbJHQyA+5M1ABkPIpangNf7lW7oe1JLnHZGJuZzJU=",
  "data/sutras.json": "Zdb71AczslXhMjSOxy7Kww41R+xG6K6yp7VvU7qkZ4c="
};
