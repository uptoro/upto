const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const THEMES = ["light", "sepia", "dark"];
let sutras = [];
let current = null;

function applySettings() {
  const size = store.get("fs", 20);
  document.documentElement.style.setProperty("--fs", size + "px");
  const sizeLabel = $("font-size");
  if (sizeLabel) sizeLabel.textContent = size + "px";
  document.documentElement.dataset.theme = store.get("theme", "light");
}

function el(tag, props = {}, children = []) {
  const e = Object.assign(document.createElement(tag), props);
  children.forEach((c) => e.append(c));
  return e;
}

function showList() {
  if (current) store.set("scroll:" + current.id, window.scrollY);
  current = null;
  history.replaceState(null, "", "#");
  $("title").textContent = "경전 읽기";
  $("back").hidden = true;
  $("tools").hidden = true;
  $("font-tools").hidden = true;
  const app = $("app");
  app.replaceChildren();

  const last = store.get("last", null);
  const lastSutra = sutras.find((s) => s.id === last);
  if (lastSutra) {
    app.append(el("div", { className: "group", textContent: "이어 읽기" }));
    app.append(itemButton(lastSutra, "resume"));
  }
  const groups = {};
  sutras.forEach((s) => (groups[s.group] ??= []).push(s));
  for (const [g, list] of Object.entries(groups)) {
    app.append(el("div", { className: "group", textContent: g }));
    list.forEach((s) => app.append(itemButton(s)));
  }
  app.append(el("div", { className: "note", textContent: "현재는 샘플 경전만 들어 있습니다. 한글대장경 본문은 이용 조건을 확인한 뒤 추가할 예정입니다." }));
  window.scrollTo(0, 0);
}

function itemButton(s, cls = "") {
  const b = el("button", { className: "item " + cls }, [s.title, el("small", { textContent: s.subtitle || "" })]);
  b.onclick = () => openSutra(s.id);
  return b;
}

function openSutra(id) {
  const s = sutras.find((x) => x.id === id);
  if (!s) return;
  current = s;
  store.set("last", id);
  history.replaceState(null, "", "#" + id);
  $("title").textContent = s.title;
  $("back").hidden = false;
  $("tools").hidden = false;
  $("font-tools").hidden = false;
  const box = el("article", { className: "text" });
  s.paragraphs.forEach((p) => {
    box.append(el("p", { textContent: p.ko }));
    if (p.orig) box.append(el("p", { className: "orig", textContent: p.orig }));
  });
  $("app").replaceChildren(box, el("div", { className: "note", textContent: s.source || "" }));
  window.scrollTo(0, store.get("scroll:" + id, 0));
}


let swipeStart = null;
document.addEventListener("touchstart", (event) => {
  if (!current || event.touches.length !== 1) {
    swipeStart = null;
    return;
  }
  const touch = event.touches[0];
  swipeStart = { x: touch.clientX, y: touch.clientY };
}, { passive: true });

document.addEventListener("touchend", (event) => {
  if (!current || !swipeStart || event.changedTouches.length !== 1) {
    swipeStart = null;
    return;
  }
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipeStart.x;
  const dy = touch.clientY - swipeStart.y;
  const startedAtLeftEdge = swipeStart.x <= 36;
  swipeStart = null;

  if (startedAtLeftEdge && dx >= 90 && Math.abs(dy) <= 70) {
    showList();
  }
}, { passive: true });

let saveTimer;
window.addEventListener("scroll", () => {
  if (!current) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set("scroll:" + current.id, window.scrollY), 300);
});

$("back").onclick = showList;
$("bigger").onclick = () => { store.set("fs", Math.min(36, store.get("fs", 20) + 2)); applySettings(); };
$("smaller").onclick = () => { store.set("fs", Math.max(14, store.get("fs", 20) - 2)); applySettings(); };
$("theme").onclick = () => {
  const i = THEMES.indexOf(store.get("theme", "light"));
  store.set("theme", THEMES[(i + 1) % THEMES.length]);
  applySettings();
};

applySettings();
fetch("data/sutras.json").then((r) => r.json()).then((d) => {
  sutras = d;
  const hash = location.hash.slice(1);
  hash && sutras.some((s) => s.id === hash) ? openSutra(hash) : showList();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
