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

// A single logical text position per sutra, shared by both reading modes.
const POSITION_PREFIX = "readingPosition:";
let readingPosition = null;
let saveTimer = null;
let layoutFrame = null;
let restoringPosition = false;

function readingMode() {
  return store.get("readingMode", "scroll") === "page" ? "page" : "scroll";
}
function positionBlocks() {
  return $("app").querySelectorAll(".text > p, .text > .note");
}
function clamp(value, max) {
  return Math.max(0, Math.min(Number(value) || 0, Math.max(0, max)));
}
function pageMax() {
  const app = $("app");
  return app.scrollWidth - app.clientWidth;
}
function pageOffset(left) {
  const width = $("app").clientWidth || 1;
  return clamp(Math.round(left / width) * width, pageMax());
}
function scrollMax() {
  return document.documentElement.scrollHeight - window.innerHeight;
}
function readerTop() {
  return Math.max(0, $("bar").getBoundingClientRect().bottom,
    $("font-tools").getBoundingClientRect().bottom);
}
function updatePageHeight() {
  // The toolbar wraps on narrow iPhones; use its real height, not a
  // fixed 190px deduction. Reserve room for the existing back button.
  const app = $("app");
  if (readingMode() === "page") {
    const height = Math.max(80, window.innerHeight - app.offsetTop - 76);
    app.style.setProperty("--reader-height", height + "px");
  } else {
    app.style.removeProperty("--reader-height");
  }
}
function layoutKey() {
  const app = $("app");
  return [readingMode(), window.innerWidth, window.innerHeight,
    app.clientWidth, readingMode() === "page" ? app.clientHeight : 0,
    $("font-tools").offsetHeight, store.get("fs", 20)].join(":");
}
function characterRect(block, offset) {
  // Each rendered body/original/source block has a single text node.
  const node = block.firstChild;
  if (!node || node.nodeType !== 3 || !node.length) return null;
  const i = clamp(offset, node.length - 1);
  const range = document.createRange();
  range.setStart(node, i);
  range.setEnd(node, i + 1);
  return range.getClientRects()[0] || null;
}
function readAnchor(mode, offset) {
  if (offset <= 1) return { block: 0, offset: 0 };
  const app = $("app");
  const blocks = positionBlocks();
  const edge = mode === "page"
    ? app.getBoundingClientRect().left + app.clientLeft + 18
      + offset - app.scrollLeft
    : readerTop() + 1;
  const afterEdge = (r) => !!r && (mode === "page" ? r.right > edge : r.bottom > edge);
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!Array.from(block.getClientRects()).some(afterEdge)) continue;
    const length = block.firstChild?.length || 0;
    if (!length) continue;
    // Find the first character on or after the visible line/column.
    let lo = 0, hi = length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (afterEdge(characterRect(block, mid))) hi = mid;
      else lo = mid + 1;
    }
    if (afterEdge(characterRect(block, lo))) return { block: i, offset: lo };
  }
  const last = Math.max(0, blocks.length - 1);
  return { block: last, offset: Math.max(0, (blocks[last]?.firstChild?.length || 1) - 1) };
}
function currentOffset(mode) {
  return mode === "page" ? pageOffset($("app").scrollLeft) : clamp(window.scrollY, scrollMax());
}
function capturePosition() {
  const mode = readingMode();
  const offset = currentOffset(mode);
  return { id: current.id, mode, offset, anchor: readAnchor(mode, offset),
    layout: layoutKey() };
}
function writePosition(position) {
  if (!position) return;
  try {
    store.set(POSITION_PREFIX + position.id, position);
    // Keep the old vertical key for backward compatibility.
    if (position.mode === "scroll") store.set("scroll:" + position.id, position.offset);
  } catch (error) {
    console.warn("이어읽기 위치 저장 실패:", error);
  }
}
function cancelSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
}
function flushPosition() {
  cancelSave();
  if (!current) return;
  const mode = readingMode();
  // A viewport change may precede the resize event. Never capture a
  // reflowed layout over the logical position we already know.
  if (!readingPosition || (readingPosition.layout === layoutKey() &&
      Math.abs(currentOffset(mode) - readingPosition.offset) > 1)) {
    readingPosition = capturePosition();
  }
  writePosition(readingPosition);
}
function restorePosition(saved) {
  if (!current) return;
  cancelSave();
  restoringPosition = true;
  try {
    const app = $("app");
    const mode = readingMode();
    updatePageHeight();
    const layout = layoutKey();
    let offset = 0;
    if (saved?.mode === mode && (saved.layout === layout || !saved.anchor)) {
      offset = saved.offset;
    } else if (saved?.anchor) {
      const blocks = positionBlocks();
      const block = blocks[clamp(saved.anchor.block, blocks.length - 1)];
      if (block && (saved.anchor.block !== 0 || saved.anchor.offset !== 0)) {
        const rect = characterRect(block, saved.anchor.offset);
        if (rect) {
          if (mode === "page") {
            const origin = app.getBoundingClientRect().left + app.clientLeft + 20;
            const width = app.clientWidth || 1;
            offset = Math.floor((rect.left + app.scrollLeft - origin + 2) / width) * width;
          } else {
            offset = rect.top + window.scrollY - readerTop();
          }
        }
      }
    }
    if (mode === "page") {
      window.scrollTo(0, 0);
      app.scrollTo({ left: pageOffset(offset), behavior: "auto" });
    } else {
      app.scrollLeft = 0;
      window.scrollTo({ top: clamp(offset, scrollMax()), behavior: "auto" });
    }
    readingPosition = capturePosition();
    // Preserve the exact logical anchor through a reflow/mode switch,
    // even when that anchor falls in the middle of the resulting page.
    if (saved?.anchor) readingPosition.anchor = saved.anchor;
    writePosition(readingPosition);
  } finally {
    restoringPosition = false;
  }
}
function scheduleLayoutRestore() {
  if (!current || layoutFrame !== null) return;
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = null;
    if (!current || !readingPosition) return;
    if (readingPosition.layout !== layoutKey()) restorePosition(readingPosition);
  });
}
function onReadingScroll(mode) {
  if (!current || restoringPosition || mode !== readingMode()) return;
  if (readingPosition && readingPosition.layout !== layoutKey()) {
    scheduleLayoutRestore();
    return;
  }
  if (readingPosition && Math.abs(currentOffset(mode) - readingPosition.offset) <= 1) return;
  readingPosition = capturePosition();
  cancelSave();
  // Capture the ID and geometry NOW. The timer must never dereference
  // whatever sutra happens to be open 300ms later.
  const snapshot = readingPosition;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writePosition(snapshot);
  }, 300);
}

function applyReadingMode() {
  const mode = readingMode();
  const pageMode = mode === "page";
  const app = $("app");
  app.classList.toggle("page-mode", pageMode);
  $("page-controls").hidden = !pageMode;
  document.querySelectorAll("#reading-mode-menu [data-mode]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
  window.scrollTo(0, 0);
  app.scrollLeft = 0;
  updatePageHeight();
}
function movePage(direction) {
  if (!current) return;
  const app = $("app");
  const step = app.clientWidth;
  app.scrollTo({ left: pageOffset(pageOffset(app.scrollLeft) + direction * step), behavior: "smooth" });
}

async function refreshList() {
  // 현재 경전 화면이나 URL 해시를 유지하지 않고 홈 목록으로 돌아간 뒤
  // 최신 기본 경전 목록을 다시 받아온다. 사용자가 추가한 경전은 보존한다.
  history.replaceState(null, "", location.pathname + location.search);
  showList();
  try {
    const response = await fetch("data/sutras.json?refresh=" + Date.now(), { cache: "no-store" });
    if (!response.ok) throw new Error("경전 목록을 불러오지 못했습니다.");
    const latest = await response.json();
    sutras = latest.concat(store.get("mySutras", []));
    showList();
  } catch (error) {
    console.warn("경전 목록 새로고침 실패:", error);
  }
}

function showList() {
  flushPosition();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  readingPosition = null;
  current = null;
  $("reader-back").hidden = true;
  document.body.classList.remove("reading-open");
  history.replaceState(null, "", "#");
  $("title").textContent = "경전 읽기";
  $("back").hidden = true;
  $("tools").hidden = true;
  $("font-tools").hidden = true;
  $("reading-mode-menu").hidden = true;
  $("reading-options").setAttribute("aria-expanded", "false");
  $("page-controls").hidden = true;
  $("app").classList.remove("page-mode");
  $("app").style.removeProperty("--reader-height");
  const app = $("app");
  app.replaceChildren();

  const last = store.get("last", null);
  const lastSutra = sutras.find((s) => s.id === last);
  const homeActions = el("div", { className: "home-actions" });
  const addButton = el("button", { className: "add-sutra", textContent: "＋ 내 경전 추가하기", type: "button" });
  addButton.onclick = showImportForm;
  const homeRestart = el("button", {
    className: "home-restart restart-icon",
    textContent: "↻",
    type: "button",
    title: "앱 새로고침",
    "aria-label": "앱 새로고침"
  });
  homeRestart.onclick = refreshList;
  const homeOptions = el("button", {
    className: "home-options",
    textContent: "옵션",
    type: "button",
    "aria-label": "읽기 방식 옵션",
    "aria-expanded": "false"
  });
  const homeModeMenu = el("div", { className: "home-mode-menu", hidden: true });
  ["scroll", "page"].forEach((mode) => {
    const option = el("button", {
      type: "button",
      textContent: mode === "scroll" ? "스크롤 읽기" : "좌우 넘기기",
      "aria-pressed": String(store.get("readingMode", "scroll") === mode)
    });
    option.onclick = () => {
      store.set("readingMode", mode);
      homeModeMenu.querySelectorAll("button").forEach((button, index) => {
        button.setAttribute("aria-pressed", String((index === 0 ? "scroll" : "page") === mode));
      });
      homeModeMenu.hidden = true;
      homeOptions.setAttribute("aria-expanded", "false");
    };
    homeModeMenu.append(option);
  });
  homeOptions.onclick = () => {
    homeModeMenu.hidden = !homeModeMenu.hidden;
    homeOptions.setAttribute("aria-expanded", String(!homeModeMenu.hidden));
  };
  homeActions.append(addButton, homeOptions, homeRestart);
  app.append(homeActions, homeModeMenu);
  const folderCreate = el("button", { className: "create-folder", type: "button", textContent: "＋ 폴더 만들기" });
  folderCreate.onclick = createFolder;
  app.append(folderCreate);
  if (lastSutra) {
    app.append(el("div", { className: "group", textContent: "이어 읽기" }));
    app.append(itemButton(lastSutra, "resume"));
  }
  const builtInGroups = {};
  const personal = sutras.filter((s) => s.id.startsWith("my-"));
  sutras.filter((s) => !s.id.startsWith("my-")).forEach((s) => (builtInGroups[s.group] ??= []).push(s));
  for (const [g, list] of Object.entries(builtInGroups)) {
    app.append(el("div", { className: "group", textContent: g }));
    list.forEach((s) => app.append(itemButton(s)));
  }
  const folders = store.get("myFolders", []);
  const unfiled = personal.filter((s) => !s.folderId || !folders.some((f) => f.id === s.folderId));
  if (unfiled.length) {
    app.append(el("div", { className: "group", textContent: "내 경전" }));
    unfiled.forEach((s) => app.append(itemButton(s)));
  }
  folders.forEach((folder) => {
    const contents = personal.filter((s) => s.folderId === folder.id);
    app.append(el("div", { className: "group folder-heading", textContent: "▰ " + folder.name + " · " + contents.length }));
    contents.forEach((s) => app.append(itemButton(s)));
  });
  app.append(el("div", { className: "note", textContent: "현재는 샘플 경전만 들어 있습니다. 한글대장경 본문은 이용 조건을 확인한 뒤 추가할 예정입니다." }));
  window.scrollTo(0, 0);
}


function createFolder() {
  const name = prompt("새 폴더 이름을 입력해 주세요.");
  if (name === null) return;
  const clean = name.trim();
  if (!clean) { alert("폴더 이름을 입력해 주세요."); return; }
  const folders = store.get("myFolders", []);
  if (folders.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
    alert("같은 이름의 폴더가 이미 있습니다.");
    return;
  }
  folders.push({ id: "folder-" + Date.now(), name: clean });
  store.set("myFolders", folders);
  showList();
}

function showImportForm() {
  const app = $("app");
  const panel = el("section", { className: "import-panel" });
  panel.append(el("h2", { textContent: "내 경전 추가하기" }));
  panel.append(el("p", { className: "import-help", textContent: "텍스트를 붙여넣거나 .txt 파일을 선택해 주세요. HWP 파일은 한글에서 본문을 복사한 뒤 아래 칸에 붙여넣으면 됩니다." }));

  const titleInput = el("input", { type: "text", placeholder: "경전 제목", className: "import-title", maxLength: 100 });
  const sourceInput = el("input", { type: "text", placeholder: "출처 또는 메모 (선택)", className: "import-source", maxLength: 300 });
  const fileInput = el("input", { type: "file", accept: ".txt,text/plain", className: "import-file" });
  const bodyInput = el("textarea", { placeholder: "여기에 경전 본문을 붙여넣으세요. 빈 줄로 문단을 나누면 읽기 화면에서도 문단별로 표시됩니다.", className: "import-body", rows: 12 });
  const actions = el("div", { className: "import-actions" });
  const cancel = el("button", { type: "button", textContent: "취소" });
  const save = el("button", { type: "button", textContent: "저장하고 읽기" });
  cancel.onclick = showList;
  fileInput.onchange = async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let decoded;
      if (bytes[0] === 0xff && bytes[1] === 0xfe) {
        decoded = new TextDecoder("utf-16le").decode(buffer);
      } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
        decoded = new TextDecoder("utf-16be").decode(buffer);
      } else {
        try {
          decoded = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
        } catch {
          decoded = new TextDecoder("euc-kr").decode(buffer);
        }
      }
      bodyInput.value = decoded.replace(/^\uFEFF/, "");
      if (!titleInput.value) titleInput.value = file.name.replace(/\.txt$/i, "");
    } catch {
      alert("파일을 읽지 못했습니다. 텍스트를 직접 복사해 붙여넣어 주세요.");
    }
  };
  save.onclick = () => {
    const title = titleInput.value.trim();
    const raw = bodyInput.value.trim();
    if (!title || !raw) {
      alert("경전 제목과 본문을 입력해 주세요.");
      return;
    }
    const parts = raw.split(/\n\s*\n+/).map((part) => part.trim()).filter(Boolean);
    // 제목이 본문 첫 문단에도 들어 있는 경우 읽기 화면에서 중복 표시하지 않음
    if (parts.length && parts[0].replace(/\s+/g, " ") === title.replace(/\s+/g, " ")) parts.shift();
    if (!parts.length) {
      alert("제목을 제외한 본문 내용을 입력해 주세요.");
      return;
    }
    const paragraphs = parts.map((ko) => ({ ko }));
    const added = store.get("mySutras", []);
    const s = {
      id: "my-" + Date.now(),
      group: "내 경전",
      title,
      subtitle: paragraphs.length + "개 문단",
      source: sourceInput.value.trim() || "사용자가 직접 추가한 경전입니다.",
      paragraphs
    };
    added.push(s);
    store.set("mySutras", added);
    sutras.push(s);
    openSutra(s.id);
  };
  actions.append(cancel, save);
  panel.append(titleInput, sourceInput, fileInput, bodyInput, actions);
  app.replaceChildren(panel);
  titleInput.focus();
}

function itemButton(s, cls = "") {
  const b = el("button", { className: "item " + cls }, [s.title, el("small", { textContent: s.subtitle || "" })]);
  if (!s.id.startsWith("my-")) {
    b.onclick = () => openSutra(s.id);
    return b;
  }

  const row = el("div", { className: "personal-row" }, [b]);
  const more = el("button", {
    className: "sutra-more",
    type: "button",
    textContent: "⋯",
    title: "경전 메뉴",
    "aria-label": s.title + " 메뉴",
    "aria-expanded": "false"
  });
  const menu = el("div", { className: "sutra-menu", hidden: true });
  const moveLabel = el("div", { className: "move-label", textContent: "폴더로 이동" });
  const folderSelect = el("select", { className: "move-folder", "aria-label": "경전을 이동할 폴더" });
  folderSelect.append(el("option", { value: "", textContent: "내 경전 (폴더 없음)" }));
  store.get("myFolders", []).forEach((folder) => {
    folderSelect.append(el("option", { value: folder.id, textContent: folder.name }));
  });
  folderSelect.value = s.folderId || "";
  folderSelect.onchange = () => {
    const saved = store.get("mySutras", []);
    const target = saved.find((item) => item.id === s.id);
    if (target) target.folderId = folderSelect.value || null;
    store.set("mySutras", saved);
    s.folderId = folderSelect.value || null;
    showList();
  };
  const remove = el("button", {
    className: "delete-sutra",
    type: "button",
    textContent: "삭제"
  });

  b.onclick = () => openSutra(s.id);
  more.onclick = () => {
    const willOpen = menu.hidden;
    document.querySelectorAll(".sutra-menu").forEach((item) => { item.hidden = true; });
    document.querySelectorAll(".sutra-more").forEach((item) => item.setAttribute("aria-expanded", "false"));
    menu.hidden = !willOpen;
    more.setAttribute("aria-expanded", String(willOpen));
  };
  remove.onclick = () => {
    if (!confirm("「" + s.title + "」 경전을 삭제할까요?")) return;
    const remaining = store.get("mySutras", []).filter((item) => item.id !== s.id);
    store.set("mySutras", remaining);
    sutras = sutras.filter((item) => item.id !== s.id);
    if (store.get("last", null) === s.id) store.set("last", null);
    showList();
  };

  menu.append(moveLabel, folderSelect, remove);
  row.append(more, menu);
  return row;
}

function openSutra(id) {
  const s = sutras.find((x) => x.id === id);
  if (!s) return;
  flushPosition();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  readingPosition = null;
  current = s;
  $("reader-back").hidden = false;
  document.body.classList.add("reading-open");
  store.set("last", id);
  history.replaceState(null, "", "#" + id);
  $("title").textContent = s.title;
  $("back").hidden = false;
  $("tools").hidden = false;
  $("font-tools").hidden = false;
  $("reading-mode-menu").hidden = true;
  $("reading-options").setAttribute("aria-expanded", "false");
  const box = el("article", { className: "text" });
  s.paragraphs.forEach((p) => {
    box.append(el("p", { textContent: p.ko }));
    if (p.orig) box.append(el("p", { className: "orig", textContent: p.orig }));
  });
  if (s.source) box.append(el("div", { className: "note", textContent: s.source }));
  $("app").replaceChildren(box);
  const saved = store.get(POSITION_PREFIX + id, null);
  const legacy = { id, mode: "scroll", offset: store.get("scroll:" + id, 0) };
  // Migrate old vertical-only bookmarks even if page mode is selected.
  if (!saved && readingMode() === "page" && legacy.offset > 0) {
    $("app").classList.remove("page-mode");
    $("page-controls").hidden = true;
    window.scrollTo(0, legacy.offset);
    legacy.anchor = readAnchor("scroll", window.scrollY);
  }
  applyReadingMode();
  restorePosition(saved || legacy);
}


let swipeStart = null;
document.addEventListener("touchstart", (event) => {
  if (!current || event.touches.length !== 1) {
    swipeStart = null;
    return;
  }
  const touch = event.touches[0];
  swipeStart = { x: touch.clientX, y: touch.clientY, left: $("app").scrollLeft };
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
  const startLeft = swipeStart.left;
  swipeStart = null;

  if ($("app").classList.contains("page-mode")) {
    if (Math.abs(dx) > 40 && Math.abs(dy) < 90) {
      const width = $("app").clientWidth;
      const target = pageOffset(pageOffset(startLeft) + (dx < 0 ? width : -width));
      $("app").scrollTo({ left: target, behavior: "smooth" });
    }
    return;
  }
  if (startedAtLeftEdge && dx >= 90 && Math.abs(dy) <= 70) showList();
}, { passive: true });

window.addEventListener("scroll", () => onReadingScroll("scroll"), { passive: true });
$("app").addEventListener("scroll", () => onReadingScroll("page"), { passive: true });
window.addEventListener("resize", scheduleLayoutRestore);
window.addEventListener("orientationchange", scheduleLayoutRestore);
if (window.visualViewport) window.visualViewport.addEventListener("resize", scheduleLayoutRestore);
if ("ResizeObserver" in window) {
  const observer = new ResizeObserver(scheduleLayoutRestore);
  observer.observe($("font-tools"));
  observer.observe($("app"));
}
window.addEventListener("pagehide", flushPosition);
window.addEventListener("pageshow", scheduleLayoutRestore);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPosition();
  else scheduleLayoutRestore();
});
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

$("back").onclick = showList;
$("reader-back").onclick = showList;
$("reading-options").onclick = () => {
  const menu = $("reading-mode-menu");
  menu.hidden = !menu.hidden;
  $("reading-options").setAttribute("aria-expanded", String(!menu.hidden));
};
$("reading-mode-menu").querySelectorAll("[data-mode]").forEach((button) => {
  button.onclick = () => {
    const oldMode = store.get("readingMode", "scroll");
    const nextMode = button.dataset.mode;
    flushPosition();
    const saved = readingPosition;
    store.set("readingMode", nextMode);
    $("reading-mode-menu").hidden = true;
    $("reading-options").setAttribute("aria-expanded", "false");
    if (oldMode !== nextMode) {
      applyReadingMode();
      restorePosition(saved);
    }
  };
});
$("page-prev").onclick = () => movePage(-1);
$("page-next").onclick = () => movePage(1);
$("restart-reading").addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!current) return;

  // Reset both reading modes and cancel any pending pre-reset save.
  cancelSave();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  store.set("scroll:" + current.id, 0);
  restorePosition({ id: current.id, mode: readingMode(), offset: 0,
    anchor: { block: 0, offset: 0 }, layout: layoutKey() });
}, { passive: false });
function changeFontSize(delta) {
  flushPosition();
  const saved = readingPosition;
  store.set("fs", Math.max(14, Math.min(36, store.get("fs", 20) + delta)));
  applySettings();
  if (current) restorePosition(saved);
}
$("bigger").onclick = () => changeFontSize(2);
$("smaller").onclick = () => changeFontSize(-2);
$("theme").onclick = () => {
  const i = THEMES.indexOf(store.get("theme", "light"));
  store.set("theme", THEMES[(i + 1) % THEMES.length]);
  applySettings();
};

applySettings();
fetch("data/sutras.json").then((r) => r.json()).then((d) => {
  sutras = d.concat(store.get("mySutras", []));
  const hash = location.hash.slice(1);
  hash && sutras.some((s) => s.id === hash) ? openSutra(hash) : showList();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
