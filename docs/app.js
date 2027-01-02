const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => { try { return normalizeStored(k,JSON.parse(localStorage.getItem(k))) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const THEMES = ["light", "sepia", "dark", "white"];
const STYLE_DEFAULTS = { family: "sans", weight: "400", leading: 1.75, gap: 1.05, margin: 22, spacing: 0 };
const FONT_FAMILIES = {
  sans: '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif',
  serif: '"AppleMyungjo", "Noto Serif KR", "Nanum Myeongjo", serif',
  mono: 'ui-monospace, "Menlo", "Apple SD Gothic Neo", monospace'
};
let libraryTab = "all", libraryQuery = "", librarySort = store.get("librarySort", "default");
let toastTimer = null;
const READING_PRESETS = {
  paper:{label:"종이색",sample:"가",theme:"sepia",fs:21,style:{family:"serif",leading:1.85}},
  night:{label:"야간",sample:"☾",theme:"dark",fs:21,style:{leading:1.85,spacing:0.02}},
  large:{label:"큰 글자",sample:"가",theme:"light",fs:28,style:{weight:"600",leading:1.65,margin:16}},
  study:{label:"한문 학습",sample:"文",theme:"white",fs:22,style:{family:"serif",leading:1.95,spacing:0.04,gap:1.2}}
};
const PRESET_KEY = "readingPresets";
function presetState() {
  const state=store.get(PRESET_KEY,null);
  return settingChecks[PRESET_KEY](state) ? state : {active:"personal",custom:{}};
}
function readingAppearance(state=presetState()) {
  const id=state.active;
  if (id==="personal") return {id,fs:clamp(store.get("fs",20),42)||20,
    theme:store.get("theme","light"),style:{...STYLE_DEFAULTS,...store.get("readerStyle",{})}};
  const preset=READING_PRESETS[id];
  return {...(state.custom[id] || {fs:preset.fs,theme:preset.theme,style:{...STYLE_DEFAULTS,...preset.style}}),id};
}
function saveAppearance(key,value) {
  const state=presetState(), appearance=readingAppearance(state);
  if (key==="fs" || key==="theme") appearance[key]=value;
  else appearance.style={...appearance.style,[key]:value};
  if (state.active==="personal") {
    if (key==="fs" || key==="theme") store.set(key,value);
    else store.set("readerStyle",appearance.style);
  } else {
    const {fs,theme,style}=appearance;
    state.custom[state.active]={fs,theme,style};
    store.set(PRESET_KEY,state);
  }
}
function selectPreset(id,reset=false) {
  if (id!=="personal" && !Object.hasOwn(READING_PRESETS,id)) return false;
  if (current) flushPosition();
  const saved=readingPosition;
  const state=presetState();
  if (reset) delete state.custom[id];
  try {store.set(PRESET_KEY,{...state,active:id});}
  catch {alert("읽기 설정을 저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.");return false;}
  applySettings();
  if (current) restorePosition(saved);
  return true;
}
function presetPicker() {
  const active=presetState().active;
  const box=el("div",{className:"preset-picker",role:"group","aria-label":"가독성 프리셋"});
  for(const [id,p] of Object.entries(READING_PRESETS)) {
    const btn=el("button",{type:"button",id:"preset-"+id,"aria-pressed":String(active===id)},[
      el("span",{"aria-hidden":"true",textContent:p.sample}),p.label
    ]);
    btn.onclick=()=>{if(selectPreset(id)){showSettings();$("preset-"+id).focus({preventScroll:true});}};
    box.append(btn);
  }
  const personal=el("button",{type:"button",id:"preset-personal","aria-pressed":String(active==="personal"),
    textContent:active==="personal"?"✓ 내 설정 사용 중":"내 설정으로 돌아가기"});
  personal.onclick=()=>{if(selectPreset("personal")){showSettings();$("preset-personal").focus({preventScroll:true});}};
  box.append(personal,el("small",{textContent:active==="personal"?"프리셋을 바꿔도 내 글자와 색상 설정은 유지됩니다.":
    READING_PRESETS[active].label+" 사용 중 · 글자와 색상 변경은 이 프리셋에만 저장됩니다."}));
  return box;
}

function favorites() { return store.get("favorites", []); }
function bookmarks(id) { return store.get("bookmarks:" + id, []); }
function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => $("toast").hidden = true, 2400);
}
function rememberRecent(id) {
  const ids = store.get("recentSutras", []);
  store.set("recentSutras", [id, ...ids.filter(x => x !== id)].slice(0, 80));
}
function recentIds() {
  return [...new Set([store.get("last", null), ...store.get("recentSutras", [])].filter(Boolean))];
}
let sutras = [];
let current = null;

function applySettings() {
  const {fs:size,theme,style:st,id}=readingAppearance();
  const root=document.documentElement;
  root.dataset.preset=id;
  root.style.setProperty("--fs", size + "px");
  root.style.setProperty("--reading-family", FONT_FAMILIES[st.family] || FONT_FAMILIES.sans);
  root.style.setProperty("--reading-weight", st.weight === "600" ? "600" : "400");
  root.style.setProperty("--leading", st.leading);
  root.style.setProperty("--paragraph-gap", st.gap + "em");
  root.style.setProperty("--reading-margin", st.margin + "px");
  root.style.setProperty("--letter-spacing", st.spacing + "em");
  $("font-size").textContent = size + "px";
  root.dataset.theme = THEMES.includes(theme) ? theme : "light";
  updateChrome();
}
function focusReserve() {
  if (!document.body?.classList.contains("focus-mode") || $("focus-exit").hidden) return 0;
  // Include the real button height and the iOS bottom safe area.
  return Math.max(0, Math.min(window.innerHeight, Math.ceil(window.innerHeight - $("focus-exit").getBoundingClientRect().top) + 8));
}
function updateChrome() {
  const root = document.documentElement;
  root.style.setProperty("--focus-reserve", focusReserve() + "px");
  root.style.setProperty("--bar-height", $("bar").offsetHeight + "px");
  root.style.setProperty("--dock-height", ($("reader-dock").offsetHeight || 0) + "px");
}
function changeLayoutSetting(key, value) {
  if (current) flushPosition();
  const saved = readingPosition;
  saveAppearance(key,value);
  applySettings();
  if (current && key !== "theme") restorePosition(saved);
}
function changeMode(next) {
  if (readingMode() === next) return;
  if (current) flushPosition();
  const saved = readingPosition;
  store.set("readingMode", next);
  if (current) { applyReadingMode(); restorePosition(saved); }
}
function setFocus(active) {
  stopNarration();
  if (!current) return;
  flushPosition();
  const saved = readingPosition;
  document.body.classList.toggle("focus-mode", active);
  $("focus-toggle").setAttribute("aria-pressed", String(active));
  $("focus-exit").hidden = !active;
  updateChrome();
  restorePosition(saved);
  (active ? $("focus-exit") : $("focus-toggle")).focus({preventScroll:true});
}

function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("aria-") || key === "role") e.setAttribute(key, value);
    else e[key] = value;
  }
  children.forEach((c) => e.append(c));
  return e;
}

// A single logical text position per sutra, shared by both reading modes.
const POSITION_PREFIX = "readingPosition:";
let readingPosition = null;
let saveTimer = null;
let layoutFrame = null;
let restoringPosition = false;
let refreshRequest = 0;

function readingMode() {
  return store.get("readingMode", "scroll") === "page" ? "page" : "scroll";
}
const TEXT_VIEWS = ["both","ko","orig"];
let textView = "both";
function applyTextView(requested) {
  const view = $("text-view");
  const missing = current.paragraphs.filter(p=>!p.orig?.trim()).length;
  const noOriginal = missing===current.paragraphs.length;
  textView = noOriginal ? "ko" : TEXT_VIEWS.includes(requested) ? requested : "both";
  view.value = textView;
  view.disabled = noOriginal;
  view.title = noOriginal ? "이 경전에는 한문 원문이 없습니다." : "본문 보기";
  const article = $("app").querySelector(".text");
  article.dataset.view = textView;
  for (const p of article.querySelectorAll("p")) {
    const orig = p.classList.contains("orig");
    p.hidden = (orig && (textView==="ko" || !p.textContent.trim())) || (!orig && textView==="orig");
  }
  const notice = article.querySelector(".missing-original");
  notice.hidden = textView!=="orig" || !missing;
  notice.textContent = "한문 원문이 없는 "+missing+"개 문단은 한글 보기에서 읽을 수 있습니다.";
}
// Hidden blocks stay in canonical order so existing anchors keep their meaning.
function visibleAnchor(anchor,blocks=positionBlocks()) {
  const i=anchor.block;
  if (!blocks[i]?.hidden) return anchor;
  const partner=blocks[i].classList.contains("orig") ? i-1 : i+1;
  if (blocks[partner] && !blocks[partner].hidden && !blocks[partner].classList.contains("note"))
    return {block:partner,offset:0};
  for (let n=i-1;n>=0;n--) if (!blocks[n].hidden) return {block:n,offset:0};
  for (let n=i+1;n<blocks.length;n++) if (!blocks[n].hidden) return {block:n,offset:0};
  return anchor;
}
function changeTextView(next) {
  if (!current || !TEXT_VIEWS.includes(next)) return;
  flushPosition();
  const saved=readingPosition;
  applyTextView(next);
  if (textView==="orig" && current.paragraphs.some(p=>!p.orig?.trim()))
    toast("한문 원문이 수록된 문단만 표시합니다.");
  try {store.set("textView",next);} catch {toast("이번 화면에만 보기 방식을 적용했습니다.");}
  restorePosition(saved);
}
function revealBlock(index) {
  if (positionBlocks()[index]?.hidden) {
    applyTextView("both");
    toast("선택한 구절을 보려고 원문과 풀이를 함께 표시합니다.");
  }
}
function positionBlocks() {
  return $("app").querySelectorAll(".text p, .text > .note");
}
function clamp(value, max) {
  return Math.max(0, Math.min(Number(value) || 0, Math.max(0, max)));
}
function pageMax() {
  const app = $("app");
  return Math.max(0, app.scrollWidth - app.clientWidth);
}
function pageOffset(left) {
  // Multi-column layout can end with a short final viewport. Treat its
  // exact terminal scroll offset as a real page, even below a half-page.
  const width = $("app").clientWidth || 1, max = pageMax();
  const x = clamp(left, max);
  const regular = clamp(Math.round(x / width) * width, max);
  return Math.abs(max - x) < Math.abs(regular - x) ? max : regular;
}
function pageCount() {
  return Math.ceil(pageMax() / ($("app").clientWidth || 1)) + 1;
}
function pageIndex(left) {
  const offset = pageOffset(left), max = pageMax();
  if (max > 0 && offset === max) return pageCount() - 1;
  return Math.round(offset / ($("app").clientWidth || 1));
}
function pageStep(left, direction) {
  return clamp((pageIndex(left) + direction) * ($("app").clientWidth || 1), pageMax());
}
function scrollMax() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}
function readerTop() {
  if (document.body?.classList.contains("focus-mode")) {
    return Math.max(0, parseFloat(getComputedStyle($("app")).paddingTop) || 0);
  }
  return Math.max(0, $("bar").getBoundingClientRect().bottom,
    $("font-tools").getBoundingClientRect().bottom);
}
function pagePadding() {
  return parseFloat(getComputedStyle($("app")).paddingLeft) || 0;
}
function updatePageHeight() {
  updateChrome();
  const app = $("app");
  if (readingMode() === "page") {
    const dock = $("reader-dock").offsetHeight || focusReserve();
    app.style.setProperty("--reader-height", Math.max(80, window.innerHeight - app.offsetTop - dock) + "px");
  } else app.style.removeProperty("--reader-height");
}
function layoutKey() {
  const app = $("app"), appearance=readingAppearance();
  return [readingMode(), textView, showHanja && typeof hanjaSounds==="function" ? "hanja:" + (typeof HANJA_READING_REVISION === "number" ? HANJA_READING_REVISION : 1) : false, window.innerWidth, window.innerHeight,
    app.clientWidth, readingMode() === "page" ? app.clientHeight : 0,
    $("bar").offsetHeight, $("font-tools").offsetHeight, $("reader-dock").offsetHeight, focusReserve(),
    appearance.id, appearance.fs, JSON.stringify(appearance.style), pagePadding()].join(":");
}

// Keep DOM text identical to the original. Only CSS draws the Korean hints.
// Index the text nodes by UTF-16 offset, as used by saved positions and search.
const readingNodes=new WeakMap();
let showHanja=store.get("showHanja",true)!==false;
function setHanjaHints(block,enabled) {
  if(enabled===readingNodes.has(block)) return;
  const text=block.textContent;
  if(!enabled) {
    block.textContent=text;
    readingNodes.delete(block);
    return;
  }
  const sounds=hanjaSounds(text),nodes=[],fragment=document.createDocumentFragment();
  let index=0;
  for(const char of text) {
    const sound=sounds[index++];
    const node=document.createTextNode(char);
    if(sound) {
      const span=el("span",{className:"hanja-unit"},[node]);
      span.dataset.sound=sound;
      fragment.append(span);
    } else fragment.append(node);
    nodes.push(node);
    if(char.length===2) nodes.push(node);
  }
  block.replaceChildren(fragment);
  readingNodes.set(block,nodes);
}
function updateHanjaHints(article) {
  if(typeof hanjaSounds!=="function") return;
  for(const block of article.querySelectorAll("p.orig")) setHanjaHints(block,showHanja);
}
function changeHanjaHints(enabled) {
  if(current) flushPosition();
  const saved=readingPosition;
  showHanja=enabled;
  try {store.set("showHanja",enabled);} catch {toast("이번 화면에만 독음 설정을 적용했습니다.");}
  if(current) {
    updateHanjaHints($("app").querySelector(".text"));
    restorePosition(saved);
  }
}
function blockLength(block) {
  return readingNodes.get(block)?.length ?? block?.firstChild?.length ?? 0;
}
function textRange(block,start,end) {
  if(start<0 || end<=start || end>blockLength(block)) return null;
  const nodes=readingNodes.get(block);
  const first=nodes?nodes[start]:block.firstChild;
  const last=nodes?nodes[end-1]:first;
  if(first?.nodeType!==3 || last?.nodeType!==3) return null;
  const range=document.createRange();
  range.setStart(first,nodes?0:start);
  range.setEnd(last,nodes?last.length:end);
  return range;
}
function characterRect(block, offset) {
  const i=clamp(offset,blockLength(block)-1);
  return textRange(block,i,i+1)?.getClientRects()[0] || null;
}
function readAnchor(mode, offset) {
  if (offset <= 1) return visibleAnchor({ block: 0, offset: 0 });
  const app = $("app");
  const blocks = positionBlocks();
  const edge = mode === "page"
    ? app.getBoundingClientRect().left + app.clientLeft + pagePadding() - 1
      + pageIndex(offset) * (app.clientWidth || 1) - app.scrollLeft
    : readerTop() + 1;
  const afterEdge = (r) => !!r && (mode === "page" ? r.right > edge : r.bottom > edge);
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.hidden) continue;
    if (!Array.from(block.getClientRects()).some(afterEdge)) continue;
    const length = blockLength(block);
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
  return { block: last, offset: Math.max(0, (blockLength(blocks[last]) || 1) - 1) };
}
function currentOffset(mode) {
  return mode === "page" ? pageOffset($("app").scrollLeft) : clamp(window.scrollY, scrollMax());
}
function capturePosition() {
  const mode = readingMode();
  const offset = currentOffset(mode);
  return { id: current.id, mode, offset, anchor: readAnchor(mode, offset),
    ...editionFields(current),
    progress: progressValue(), layout: layoutKey() };
}
// Opening a shared paragraph alone must not replace a saved reading position.
let previewAnchor=null;
// A browser can scroll after layout or focus changes without any reading input.
// Keep the preview read-only until the reader deliberately navigates.
let previewInputUntil=0;
function noteReadingInput() {
  if(current && previewAnchor) previewInputUntil=Date.now()+1500;
}
function beginReadingFromPreview() {
  if(!previewAnchor || !current) return;
  previewAnchor=null;
  previewInputUntil=0;
  rememberOpened(current.id);
}
function writePosition(position,activity=false) {
  if (!position || previewAnchor) return;
  try {
    store.set(POSITION_PREFIX + position.id, position);
    // Keep the old vertical key for backward compatibility.
    if (position.mode === "scroll") store.set("scroll:" + position.id, position.offset);
    if(activity) recordReading(position);
  } catch (error) {
    console.warn("이어읽기 위치 저장 실패:", error);
  }
}
function cancelSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
}
function flushPosition() {
  const hadPending=saveTimer!==null;
  cancelSave();
  if (!current) return;
  const mode = readingMode();
  // A viewport change may precede the resize event. Never capture a
  // reflowed layout over the logical position we already know.
  if (!readingPosition || (readingPosition.layout === layoutKey() &&
      Math.abs(currentOffset(mode) - readingPosition.offset) > 1)) {
    readingPosition = capturePosition();
  }
  writePosition(readingPosition,hadPending);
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
      const mapped = visibleAnchor(saved.anchor,blocks);
      const block = blocks[clamp(mapped.block, blocks.length - 1)];
      if (block && (saved.anchor.block !== 0 || saved.anchor.offset !== 0)) {
        const rect = characterRect(block, mapped.offset);
        if (rect) {
          if (mode === "page") {
            const origin = app.getBoundingClientRect().left + app.clientLeft + pagePadding();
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
    updateProgress();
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
  if (previewAnchor) {
    if(Date.now()>previewInputUntil) return;
    beginReadingFromPreview();
  }
  readingPosition = capturePosition();
  updateProgress();
  cancelSave();
  // Capture the ID and geometry NOW. The timer must never dereference
  // whatever sutra happens to be open 300ms later.
  const snapshot = readingPosition;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writePosition(snapshot,true);
  }, 300);
}

function progressValue() {
  const mode = readingMode(), max = mode === "page" ? pageMax() : scrollMax();
  return max > 0 ? clamp(currentOffset(mode) / max, 1) : 0;
}
function updateProgress() {
  if (!current) return;
  const progress = progressValue();
  if (!progressDragging) $("reader-progress").value = Math.round(progress * 1000);
  $("progress-label").textContent = readingMode() === "page"
    ? (pageIndex(currentOffset("page")) + 1) + "/" + pageCount()
    : Math.round(progress * 100) + "%";
  $("reader-progress").setAttribute("aria-valuetext", readingMode() === "page"
    ? (pageIndex(currentOffset("page")) + 1) + " / " + pageCount() + "페이지"
    : Math.round(progress * 100) + "% 읽음");
  $("page-prev").disabled = currentOffset(readingMode()) <= 1;
  $("page-next").disabled = currentOffset(readingMode()) >= (readingMode() === "page" ? pageMax() : scrollMax()) - 1;
}
let progressDragging = false;
function jumpProgress(value) {
  if (!current) return;
  beginReadingFromPreview();
  if (readingMode() === "page") $("app").scrollTo({ left: pageOffset(pageMax() * value), behavior: "auto" });
  else window.scrollTo({ top: scrollMax() * value, behavior: "auto" });
  if (!restoringPosition) {
    readingPosition = capturePosition();
    writePosition(readingPosition,true);
  }
  updateProgress();
}
function applyReadingMode() {
  const mode = readingMode();
  const app = $("app");
  app.classList.toggle("page-mode", mode === "page");
  window.scrollTo(0, 0);
  app.scrollLeft = 0;
  updatePageHeight();
}
function readerScrollBehavior() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
function movePage(direction) {
  noteReadingInput();
  stopNarration();
  if (!current) return;
  const app = $("app");
  if (readingMode() === "page") {
    app.scrollTo({ left: pageStep(app.scrollLeft, direction), behavior: readerScrollBehavior() });
  } else {
    const amount = Math.max(100, window.innerHeight - readerTop() - $("reader-dock").offsetHeight - 30);
    window.scrollBy({ top: direction * amount, behavior: readerScrollBehavior() });
  }
}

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
function validateBuiltinSutras(list) {
  const ids = new Set();
  if (!Array.isArray(list) || !list.length) throw Error("경전 목록이 비어 있거나 형식이 올바르지 않습니다.");
  for (const s of list) {
    if (!s || typeof s.id !== "string" || !s.id.trim() || s.id.startsWith("my-") || ids.has(s.id) ||
        typeof s.title !== "string" || !s.title.trim() || typeof s.group !== "string" || !s.group.trim() ||
        (s.source != null && typeof s.source !== "string") ||
        !Array.isArray(s.paragraphs) || !s.paragraphs.length ||
        !s.paragraphs.every(p => p && typeof p.ko === "string" && (p.orig == null || typeof p.orig === "string") &&
          (p.ko.trim() || p.orig?.trim()))) {
      throw Error("경전 목록 검증에 실패했습니다.");
    }
    ids.add(s.id);
  }
  return list;
}
async function loadBuiltinSutras(url = "data/sutras.json") {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw Error("경전 목록을 불러오지 못했습니다.");
  const list = validateBuiltinSutras(await response.json());
  return { list, offline: response.headers.get("X-Sutra-Offline") === "1" };
}
let checkRelease = () => {};
async function refreshList() {
  checkRelease();
  // 현재 경전 화면이나 URL 해시를 유지하지 않고 홈 목록으로 돌아간 뒤
  // 최신 기본 경전 목록을 다시 받아온다. 사용자가 추가한 경전은 보존한다.
  showList();
  const request = ++refreshRequest;
  try {
    const { list, offline } = await loadBuiltinSutras("data/sutras.json?refresh=" + Date.now());
    if (request !== refreshRequest) return;
    if (!preservesCatalog(sutras.filter(item => !item.id.startsWith("my-")), list)) {
      toast("경전 누락 또는 기존 내용 변경이 있어 현재 목록을 유지합니다.");
      return;
    }
    sutras = list.concat(store.get("mySutras", []));
    if (!current && $("library-results")) showList();
    toast(offline ? "저장된 경전 목록을 표시합니다. 최신 여부는 확인하지 못했습니다." : "현재 버전의 경전 목록을 불러왔습니다.");
  } catch (error) {
    if (request !== refreshRequest) return;
    console.warn("경전 목록 새로고침 실패:", error);
    toast("새로고침에 실패했습니다. 기존 목록을 유지합니다.");
  }
}

// Only store navigation metadata, never book content, queries or personal notes.
let followingHistory = false;
function readerDepth() {
  const n=history.state?.sutraDepth;
  return Number.isSafeInteger(n) && n>0 && n<history.length ? n : 0;
}
function syncReaderAddress(id,row=null) {
  const hash=id ? "#"+id : "";
  const base=location.pathname+location.search;
  try {
    if (id && !followingHistory && history.pushState) {
      const depth=readerDepth();
      // Direct links need a library entry too. Reloading must not add another.
      if (location.hash===hash && depth) return;
      if (!depth && location.hash) history.replaceState(null,"",base);
      if (location.hash!==hash) {
        history.pushState({sutraDepth:depth+1,paragraph:row?.number||null},"",base+hash);
        return;
      }
    }
    if (location.hash!==hash) history.replaceState(null,"",base+hash);
  } catch (error) {
    console.warn("읽기 주소 갱신 실패",error.name);
  }
}
function followReaderHistory() {
  const next=location.hash.slice(1);
  if (next.startsWith("passage/")) return; // handled by hashchange
  if ((!current && !next) || current?.id===next) return;
  if (!leaveMemo()) {
    syncReaderAddress(current?.id||"");
    return;
  }
  if ($("panel").open) $("panel").close();
  followingHistory=true;
  try {
    const book=sutras.find(s=>s.id===next);
    if (!book) return showList();
    const number=history.state?.paragraph;
    const row=Number.isSafeInteger(number) && number>0 && number<=book.paragraphs.length
      ? passageOutline(book)[number-1] : null;
    openSutra(next,row,"구절");
  } finally { followingHistory=false; }
}
// Session-only return point. A hit is identified by its text location, not
// its rank, since opening a book can reorder the recent list.
let libraryReturn = null;
function libraryKey(id,hit) {
  return JSON.stringify([id,hit?.label,hit?.block,hit?.offset]);
}
function enterFromLibrary(button,id,limit=40) {
  libraryReturn={key:button.dataset.libraryKey,top:button.getBoundingClientRect().top,limit};
  openSutra(id);
}
function restoreLibraryRow(results,point) {
  const row=point && [...results.querySelectorAll("[data-library-key]")].find(
    button=>button.dataset.libraryKey===point.key);
  if (!row || !row.getClientRects().length) {
    window.scrollTo(0,0);
    return;
  }
  const rect=row.getBoundingClientRect();
  const min=$("bar").getBoundingClientRect().bottom+6;
  const top=Math.max(min,Math.min(point.top,window.innerHeight-rect.height-6));
  window.scrollTo(0,window.scrollY+rect.top-top);
  row.focus({preventScroll:true});
}
function showList() {
  // Consume the app's own entries on Home instead of leaving duplicate homes.
  if (current && !followingHistory && typeof history!=="undefined" && readerDepth()) {
    try { history.go(-readerDepth()); return; }
    catch (error) { console.warn("서재 이동 실패",error.name); }
  }
  const point=current ? libraryReturn : null;
  libraryReturn=null;
  stopNarration();
  globalThis.CSS?.highlights?.delete("passage");
  flushPosition();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  readingPosition = null;
  current = null;
  previewAnchor=null;
  progressDragging = false;
  $("reader-back").hidden = true;
  $("reader-dock").hidden = true;
  $("focus-exit").hidden = true;
  $("focus-toggle").setAttribute("aria-pressed", "false");
  document.body.classList.remove("reading-open", "focus-mode");
  syncReaderAddress("");
  $("title").textContent = "경전 읽기";
  $("back").hidden = true;
  $("tools").hidden = true;
  $("font-tools").hidden = true;
  $("app").classList.remove("page-mode");
  $("app").style.removeProperty("--reader-height");
  const app = $("app");
  app.replaceChildren();
  updateChrome();

  const intro = el("div", { className: "home-intro" }, [
    el("div", {}, [el("strong", { textContent: "내 서재" }), el("p", { textContent: "경전 " + sutras.length + "편 · 나만의 독서 공간" })])
  ]);
  const marks=el("button",{type:"button",className:"action-button",textContent:"전체 책갈피"});
  marks.onclick=showBookmarks;
  const study=el("button",{type:"button",className:"action-button",textContent:"학습노트"});
  study.onclick=showStudy;
  intro.append(el("div",{className:"study-links"},[marks,study]));
  const actions = el("div", { className: "home-actions" });
  const addButton = el("button", { className: "add-sutra", textContent: "＋ 경전 추가", type: "button" });
  addButton.onclick = showImportForm;
  const folderCreate = el("button", { className: "create-folder", type: "button", textContent: "＋ 폴더" });
  folderCreate.onclick = createFolder;
  const homeOptions = el("button", { className: "home-options", textContent: "설정", type: "button" });
  homeOptions.onclick = showSettings;
  const refresh = el("button", { className: "home-restart", textContent: "↻", type: "button", title: "최신 경전 불러오기", "aria-label": "최신 경전 불러오기" });
  refresh.onclick = refreshList;
  actions.append(addButton, folderCreate, homeOptions, refresh);
  const search = el("input", { type: "search", className: "library-search", placeholder: "단어 또는 구절 검색", value: libraryQuery, "aria-label": "서재 검색" });
  const tabs = el("nav", { className: "library-tabs", "aria-label": "서재 분류" });
  const filterNames = [["all","전체"],["recent","최근 읽기"],["favorites","즐겨찾기"],["personal","내 경전"]];
  for (const [id,label] of filterNames) {
    const btn = el("button", { type: "button", textContent: label, "aria-pressed": String(libraryTab === id) });
    if (id === "recent" || id === "favorites") btn.append(el("span",{id:"count-"+id,className:"tab-count"}));
    btn.onclick = () => {
      libraryTab = id;
      [...tabs.children].forEach((b,i) => b.setAttribute("aria-pressed", String(filterNames[i][0] === id)));
      renderLibrary(results);
    };
    tabs.append(btn);
  }
  const results = el("section", { id: "library-results" });
  const scope = scopePicker(libraryScope,value=>{
    libraryScope=value;
    renderLibrary(results);
    search.focus();
  });
  search.oninput = () => { libraryQuery = search.value; renderLibrary(results); };
  const planButton=el("button",{id:"plan-open",type:"button",className:"panel-button",textContent:"읽기 계획"});
  planButton.onclick=showPlans;
  const historyButton=el("button",{type:"button",className:"panel-button",textContent:"독서 기록"});
  historyButton.onclick=showReadingHistory;
  const reviewButton=el("button",{type:"button",className:"panel-button",textContent:"학습 복습"});
  reviewButton.onclick=showReview;
  const topicButton=el("button",{id:"topics-open",type:"button",className:"panel-button",textContent:"주제 탐색"});
  topicButton.onclick=()=>showTopics();
  const studyButtons=[planButton,historyButton,reviewButton,topicButton];
  if(typeof showGlossary==="function") {
    const glossary=el("button",{type:"button",className:"panel-button",textContent:"용어 사전"});
    glossary.onclick=()=>showGlossary();studyButtons.push(glossary);
  }
  app.append(intro, actions,el("div",{className:"reading-history-links"},studyButtons), el("div",{id:"home-resume"}), el("section",{id:"daily-slot"}), el("div",{className:"search-line"},[scope,search]), tabs, results);
  updateDaily();
  renderLibrary(results,point?.limit);
  restoreLibraryRow(results,point);
}
let libraryScope = "all";
function scopePicker(value, change, reader=false) {
  const select=el("select",{className:"search-scope","aria-label":"검색 범위"});
  for(const [key,label] of [["all","전체"],["title","제목"],["ko","한글 풀이"],["orig","한문 원문"]]) {
    if(reader && key==="title") continue;
    select.append(el("option",{value:key,textContent:label}));
  }
  select.value=value;
  select.onchange=()=>change(select.value);
  return select;
}
// Mirror openSutra's block order, including paragraphs with no original.
function* searchFields(s,scope,reader) {
  if(!reader && (scope==="all" || scope==="title")) {
    yield [s.title,"제목",null];
    if(s.subtitle) yield [s.subtitle,"부제",null];
  }
  let block=0;
  for(let i=0;i<s.paragraphs.length;i++) {
    const p=s.paragraphs[i];
    if(scope==="all" || scope==="ko") yield [p.ko,"한글 풀이 · "+(i+1)+"문단",block];
    block++;
    if(p.orig) {
      if(scope==="all" || scope==="orig") yield [p.orig,"한문 원문 · "+(i+1)+"문단",block];
      block++;
    }
  }
  if(scope==="all" && s.source) yield [s.source,"출처",block];
}
function findPassages(items,query,scope,reader=false,limit=40) {
  const hits=[];
  let count=0,books=0;
  if(!query.trim()) return {hits,count,books};
  const literal=query.trim().replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,"\\$&");
  const pattern=new RegExp(literal,"giu");
  for(const s of items) {
    const before=count;
    for(const [text,label,block] of searchFields(s,scope,reader)) {
      for(const match of text.matchAll(pattern)) {
        count++;
        if(hits.length<limit) hits.push({id:s.id,title:s.title,text,label,block,offset:match.index,length:match[0].length});
      }
    }
    if(count>before) books++;
  }
  return {hits,count,books};
}
function highlightPassage(hit) {
  const range=textRange(positionBlocks()[hit.block],hit.offset,hit.offset+hit.length);
  if(!range) return;
  if(globalThis.CSS?.highlights && globalThis.Highlight) {
    CSS.highlights.set("passage",new Highlight(range));
  } else {
    const selection=window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
}
function renderMatches(container,items,query,scope,reader=false,limit=40) {
  const results=el("div",{className:"passage-results"});
  const status=el("div",{className:"match-count",role:"status"});
  const more=el("button",{className:"panel-button more-hits",type:"button"});
  container.append(status,results,more);
  function batch() {
    const {hits,count,books}=findPassages(items,query,scope,reader,limit);
    status.textContent=count ? (reader?"":books+"편 · ")+count+"건 일치" : "검색 결과가 없습니다.";
    const start=results.childElementCount;
    for(const hit of hits.slice(start)) {
      const {text,offset,length,block}=hit;
      const end=offset+length;
      const button=el("button",{type:"button",className:"passage-hit"},[
        el("small",{textContent:(reader?"":hit.title+" · ")+hit.label}),
        (offset>24?"…":"")+text.slice(Math.max(0,offset-24),offset),
        el("mark",{textContent:text.slice(offset,end)}),
        text.slice(end,end+36)+(end+36<text.length?"…":"")
      ]);
      if(!reader) button.dataset.libraryKey=libraryKey(hit.id,hit);
      button.onclick=()=>{
        if(!reader) enterFromLibrary(button,hit.id,limit);
        if(block!==null) jumpToAnchor({block,offset},hit);
      };
      results.append(button);
    }
    more.hidden=count<=hits.length;
    more.textContent="결과 더 보기 ("+hits.length+"/"+count+")";
    if(start) results.children[start]?.focus();
  }
  more.onclick=()=>{limit+=40;batch();};
  batch();
}
function homeState(items, recent, liked) {
  const byId = new Map(items.map(s => [s.id,s]));
  const available = [...new Set(recent)].filter(id => byId.has(id));
  return { last:byId.get(available[0]), recent:available.length,
    favorites:[...new Set(liked)].filter(id => byId.has(id)).length };
}
const DAY_MS=86400000;
function koreaDay(now=Date.now()) {
  return Math.floor((now+9*3600000)/DAY_MS);
}
function dailyPassage(books,day=koreaDay()) {
  const choices=globalThis.DAILY_PASSAGES||[];
  for(let i=0;i<choices.length;i++) {
    const [id,key]=choices[((day+i)%choices.length+choices.length)%choices.length];
    const book=books.find(s=>s.id===id);
    if(!book || id.startsWith("my-") || !book.source?.includes("https://")) continue;
    const index=inkAnchors(book).indexOf(key), p=book.paragraphs[index];
    if(p?.orig?.trim() && p.ko.trim()) return {book,p,row:passageOutline(book)[index]};
  }
  return null;
}
let dayTimer;

const HISTORY_KEY="readingHistory";
function validReadingHistory(items) {
  if(!Array.isArray(items)) return false;
  const keys=new Set();
  return items.every(r=>{
    if(!r || typeof r.book!=="string" || !r.book || r.book==="sample-long" ||
       !Number.isSafeInteger(r.day) || r.day<0 || r.day>100000 ||
       !Number.isInteger(r.progress) || r.progress<0 || r.progress>100) return false;
    const key=JSON.stringify([r.book,r.day]);
    if(keys.has(key)) return false;
    keys.add(key);return true;
  });
}
function readReadingHistory(){
  const items=backupRead(HISTORY_KEY,[]);
  if(!validReadingHistory(items)) throw Error("독서 기록의 형식을 확인해 주세요.");
  return items;
}
function recordReading(position,day=koreaDay()){
  if(!position || !Number.isFinite(position.progress) ||
     !sutras.some(b=>b.id===position.id) || position.id==="sample-long") return;
  try {
    const items=readReadingHistory(), progress=Math.round(clamp(position.progress,1)*100);
    const entry={book:position.id,day,progress};
    if(!validReadingHistory([entry])) return;
    const old=items.find(r=>r.book===entry.book && r.day===day);
    if(old){if(old.progress>=progress)return;old.progress=progress;}
    else items.push(entry);
    store.set(HISTORY_KEY,items);
  } catch(e) {console.warn("독서 기록 저장 실패:",e);}
}
function openPlanReading(book,plan,day) {
  const row=passageOutline(book)[planRange(plan,day).first-1];
  openSutra(book.id,row,"읽기 계획");
  // Count a deliberate plan opening without changing resume or completion.
  if(current?.id===book.id) recordReading(readingPosition);
}
function historyRows(items,books){
  const titles=new Map(books.map(b=>[b.id,b.title]));
  return items.slice().sort((a,b)=>b.day-a.day || (titles.get(a.book)||a.book).localeCompare(titles.get(b.book)||b.book,"ko"))
    .map(r=>({...r,title:titles.get(r.book)||"연결된 경전 없음",available:titles.has(r.book)}));
}
function showReadingHistory(){
  const box=el("div",{className:"reading-history"});
  let rows;
  try{rows=historyRows(readReadingHistory(),sutras);}
  catch {openPanel("독서 기록",el("p",{className:"panel-hint",textContent:"독서 기록을 읽지 못했습니다. 저장 데이터는 변경하지 않았습니다."}));return;}
  const today=koreaDay();
  box.append(el("p",{className:"panel-hint",textContent:"한국 날짜 기준으로 이 기기에 열람일과 당일 최대 도달 위치를 저장합니다. 항목을 누르면 마지막 읽던 위치로 이동합니다."}),
    el("strong",{textContent:"오늘 "+rows.filter(r=>r.day===today).length+"편 · 누적 "+new Set(rows.map(r=>r.book)).size+"편 · 독서일 "+new Set(rows.map(r=>r.day)).size+"일"}));
  const list=el("div"),more=el("button",{type:"button",className:"panel-button",textContent:"더 보기"});
  let shown=0;
  function append(){
    for(const r of rows.slice(shown,shown+30)){
      const date=new Date(r.day*DAY_MS).toISOString().slice(0,10);
      const button=el("button",{type:"button",className:"panel-button",disabled:!r.available},[
        el("strong",{textContent:r.title}),el("small",{textContent:date+" · 최대 도달 "+r.progress+"%"})]);
      button.onclick=()=>{$("panel").close();openSutra(r.book);};
      list.append(button);shown++;
    }
    more.hidden=shown>=rows.length;
  }
  more.onclick=append;
  if(!rows.length) list.append(el("p",{className:"panel-hint",textContent:"아직 기록이 없습니다. 경전을 열거나 읽기 위치를 이동해 보세요."}));
  box.append(list,more);append();openPanel("독서 기록",box);
}

const PLAN_KEY="readingPlans";
function validPlan(p) {
  return typeof p?.book==="string" && !!p.book && [7,14,30].includes(p.days) &&
    Number.isInteger(p.start) && inRange(p.start,0,100000) &&
    Number.isSafeInteger(p.size) && p.size>0 && Array.isArray(p.done) &&
    new Set(p.done).size===p.done.length && p.done.every(d=>Number.isInteger(d)&&inRange(d,1,p.days));
}
function planKey(p) {return JSON.stringify([p.book,p.start,p.days]);}
function planRange(p,d) {
  if(p.size<p.days) {
    const n=(d-1)%p.size+1;
    return {first:n,last:n,review:d>p.size};
  }
  return {first:Math.ceil((d-1)*p.size/p.days)+1,last:Math.ceil(d*p.size/p.days),review:false};
}
function planDay(p,today=koreaDay()) {return today-p.start+1;}
function planRangeLabel(p,d) {
  const {first,last,review}=planRange(p,d);
  return (review?"복습 · ":"")+(first===last?first:first+"~"+last)+"문단";
}
function readPlans() {
  const items=backupRead(PLAN_KEY,[]);
  if(!Array.isArray(items)||!items.every(validPlan)) throw Error("계획 저장 데이터를 확인해 주세요.");
  return items;
}
function createPlan(book,days) {
  const items=readPlans(),start=koreaDay();
  const p={book:book.id,start,days,size:book.paragraphs.length,done:[],...editionFields(book)};
  if(!validPlan(p)) throw Error("기간과 경전을 확인해 주세요.");
  if(items.some(x=>x.book===book.id && (planKey(x)===planKey(p) || (planDay(x,start)<=x.days && x.done.length<x.days))))
    throw Error("이미 진행 중인 경전입니다.");
  store.set(PLAN_KEY,[p,...items]);
}
function setPlanDay(p,d,checked) {
  const items=readPlans(),item=items.find(x=>planKey(x)===planKey(p));
  if(!item || item.size!==p.size || !Number.isInteger(d) || d<1 || d>Math.min(item.days,planDay(item)))
    throw Error("계획을 다시 열어 날짜를 확인해 주세요.");
  item.done=item.done.filter(n=>n!==d);
  if(checked) item.done.push(d);
  store.set(PLAN_KEY,items);
}
function refreshPlanButton() {
  const btn=$("plan-open");
  if(!btn) return;
  btn.textContent="읽기 계획";
  try {
    const active=readPlans().filter(p=>planDay(p)>0&&planDay(p)<=p.days);
    if(active.length) btn.textContent+=" · 오늘 "+active.filter(p=>p.done.includes(planDay(p))).length+"/"+active.length;
  } catch {}
}
function reviewSchedule(items,books,today=koreaDay()) {
  const library=new Map(books.map(b=>[b.id,b]));
  const pending=[],completed=[];
  let unavailable=0;
  for(const p of items) {
    const book=library.get(p.book);
    if(!editionFits(book,p.size,p.edition)) {unavailable++;continue;}
    for(let d=1;d<=Math.min(p.days,planDay(p,today));d++) {
      const day=p.start+d-1;
      (p.done.includes(d)?completed:pending).push({book,p,d,day});
    }
  }
  pending.sort((a,b)=>a.day-b.day);
  completed.sort((a,b)=>b.day-a.day);
  return {pending,completed,unavailable};
}
function setBookmarkReview({book,mark},day,checked) {
  if(day!==koreaDay()) throw Error("날짜가 바뀌었습니다.");
  const key="bookmarks:"+book.id,list=backupRead(key,[]);
  const item=list.find(x=>x.id===mark.id && JSON.stringify(x)===JSON.stringify(mark));
  if(!item) throw Error("책갈피가 바뀌었습니다.");
  if(checked) item.reviewedDay=day;
  else delete item.reviewedDay;
  store.set(key,list);
}
function showReview() {
  const filter=el("select",{"aria-label":"복습 목록"});
  const hint=el("p",{className:"panel-hint",role:"status"}),error=el("p",{role:"alert"});
  const list=el("div",{className:"plan-card"});
  const box=el("div",{className:"review"},[filter,hint,error,list]);
  function render(focusIndex) {
    const today=koreaDay(),mode=filter.value||"pending";
    list.replaceChildren();
    error.textContent="";
    let schedule={pending:[],completed:[],unavailable:0};
    try {schedule=reviewSchedule(readPlans(),sutras,today);}
    catch {error.textContent="계획을 읽을 수 없습니다. 읽기 계획을 확인해 주세요.";}
    const marks=bookmarkEntries(sutras);
    const {pending,completed,unavailable}=schedule;
    const reviewed=marks.filter(r=>r.mark.reviewedDay===today).length;
    filter.replaceChildren(...[["pending","미완료 일정 · "+pending.length],["completed","완료한 일정 · "+completed.length],
      ["marks","책갈피 · 오늘 "+reviewed+"/"+marks.length+" 복습"]].map(([value,textContent])=>el("option",{value,textContent})));
    filter.value=mode;
    const rows={pending,completed,marks}[mode];
    const notes={
      pending:pending.length?"지난 일정 "+pending.filter(r=>r.day<today).length+"개 · 오늘까지의 일정입니다. 완료하면 읽기 계획에도 반영됩니다.":"오늘까지 미완료 일정이 없습니다. 홈의 읽기 계획에서 시작할 수 있어요.",
      completed:completed.length?"최근 일정부터 표시합니다. 완료를 해제하면 미완료 목록으로 돌아갑니다.":"아직 완료한 일정이 없습니다.",
      marks:marks.length?"구절을 다시 읽고 직접 체크하세요. 한국 시간 자정부터 새로 집계합니다.":"읽기 화면에서 책갈피를 추가해 보세요."
    };
    hint.textContent=notes[mode]+(unavailable && mode!=="marks"?" 경전이나 문단 수가 달라진 계획 "+unavailable+"개는 제외했습니다.":"");
    list.hidden=!rows.length;
    rows.forEach((row,i)=>{
      const {book,p,d,day,mark}=row;
      const date=mark?"":day===today?"오늘":new Date(day*DAY_MS).toISOString().slice(0,10);
      const title=mark?[book.title,mark.name,row.label].filter(Boolean).join(" · "):book.title+" · "+date;
      const detail=mark?mark.snippet:d+"일차 · "+planRangeLabel(p,d);
      const jump=el("button",{type:"button"},[el("strong",{textContent:title}),el("span",{textContent:detail+" ›"})]);
      jump.onclick=()=>{
        $("panel").close();
        if(mark) openBookmark(row);
        else openPlanReading(book,p,d);
      };
      const label=mark?"오늘 복습":"완료";
      const check=el("input",{type:"checkbox",checked:mark?mark.reviewedDay===today:mode==="completed",
        "aria-label":title+" "+detail+" "+label});
      check.onchange=()=>{
        try {
          if(mark) setBookmarkReview(row,today,check.checked);
          else {setPlanDay(p,d,check.checked);refreshPlanButton();}
        } catch {
          check.checked=!check.checked;
          error.textContent="저장하지 못했습니다. 목록을 다시 열고 기기 저장 공간을 확인해 주세요.";
          return;
        }
        render(i);
      };
      list.append(el("div",{className:"plan-line"},[jump,el("label",{},[check,label])]));
    });
    if(Number.isInteger(focusIndex)) (list.children[Math.min(focusIndex,rows.length-1)]?.querySelector("input")||filter).focus();
  }
  filter.onchange=()=>render();
  render();openPanel("학습 복습",box);
}

function showPlans() {
  const books=sutras.filter(b=>b.id!=="sample-long"&&b.paragraphs.length);
  const pick=el("select",{"aria-label":"계획할 경전"});
  for(const b of books) pick.append(el("option",{value:b.id,textContent:b.title}));
  const length=el("select",{"aria-label":"계획 기간"});
  for(const n of [7,14,30]) length.append(el("option",{value:String(n),textContent:n+"일"}));
  const start=el("button",{className:"panel-button",type:"button",textContent:"오늘부터 시작"});
  const hint=el("p",{className:"panel-hint"}),error=el("p",{role:"alert"}),list=el("div");
  const box=el("div",{className:"plans"},[el("div",{className:"mark-controls"},[pick,length]),hint,start,error,list]);
  const selected=()=>books.find(b=>b.id===pick.value);
  function preview() {
    const size=selected()?.paragraphs.length,days=Number(length.value);
    start.disabled=!size;
    hint.textContent=!size?"경전을 먼저 추가하세요.":size+"문단 · "+(size<days?"하루 한 문단씩 읽고 남은 날은 처음부터 복습합니다.":
      "하루 "+(size%days?Math.floor(size/days)+"~":"")+Math.ceil(size/days)+"문단씩 읽습니다.");
  }
  function commit(action) {
    try {action();refreshPlanButton();error.textContent="";return true;}
    catch(e) {error.textContent=e.name==="Error"?e.message:"계획을 저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.";return false;}
  }
  function render() {
    list.replaceChildren();
    let items;
    try {items=readPlans();} catch {error.textContent="기존 계획을 읽지 못했습니다. 저장 데이터를 확인해 주세요.";return;}
    if(!items.length) return;
    list.append(el("p",{className:"panel-hint",textContent:"한국 날짜 기준입니다. 구절을 읽은 뒤 직접 완료를 체크하세요."}));
    for(const p of items) {
      const book=books.find(b=>b.id===p.book),today=planDay(p);
      const section=el("section",{className:"plan-card"});
      const status=el("p",{role:"status"});
      const bar=el("progress",{max:p.days,value:p.done.length,"aria-label":"읽기 계획 진행률"});
      const date=new Date(p.start*DAY_MS).toISOString().slice(0,10);
      function progress(){
        bar.value=p.done.length;
        status.textContent=date+" 시작 · "+p.days+"일 계획 · "+p.done.length+"/"+p.days+"일 완료 ("+Math.round(100*p.done.length/p.days)+"%)";
      }
      progress();
      section.append(el("strong",{textContent:book?.title||"연결된 경전 없음"}),status,bar);
      list.append(section);
      if(!editionFits(book,p.size,p.edition)) {
        section.append(el("p",{textContent:"원래 경전과 문단 수를 확인해 주세요. 기록은 유지됩니다."}));
        continue;
      }
      if(p.size<book.paragraphs.length) section.append(el("p",{className:"panel-hint",
        textContent:"이 계획은 시작 당시 "+p.size+"문단 기준입니다. 이후 추가된 "+(book.paragraphs.length-p.size)+"문단은 새 계획에 포함됩니다."}));
      const details=el("details",{},[el("summary",{textContent:"전체 일정"})]);
      for(let d=1;d<=p.days;d++) {
        const label=(today===d?"오늘 · ":"")+d+"일차 · "+planRangeLabel(p,d);
        const jump=el("button",{type:"button",textContent:label+" ›"});
        jump.onclick=()=>{
          $("panel").close();
          openPlanReading(book,p,d);
        };
        const done=el("input",{type:"checkbox",checked:p.done.includes(d),disabled:d>today,"aria-label":label+" 완료"});
        done.onchange=()=>{
          if(!commit(()=>setPlanDay(p,d,done.checked))) {done.checked=!done.checked;return;}
          p.done=readPlans().find(x=>planKey(x)===planKey(p)).done;
          progress();
        };
        const line=el("div",{className:"plan-line"},[jump,el("label",{},[done,"완료"])]);
        (d===today?section:details).append(line);
      }
      section.append(details);
    }
  }
  start.onclick=()=>{if(commit(()=>createPlan(selected(),Number(length.value)))) render();};
  pick.onchange=length.onchange=preview;
  preview();render();openPanel("읽기 계획",box);
}

function updateDaily() {
  refreshPlanButton();
  clearTimeout(dayTimer);
  const slot=$("daily-slot");
  if(!slot) return;
  const now=Date.now(),day=koreaDay(now);
  dayTimer=setTimeout(updateDaily,(day+1)*DAY_MS-9*3600000-now+100);
  if(slot.dataset.day===String(day)) return;
  slot.dataset.day=String(day);
  slot.replaceChildren();
  const choice=dailyPassage(sutras,day);
  if(!choice) return;
  const {book,p,row}=choice;
  const date=new Date(day*DAY_MS).toISOString().slice(5,10).replace("-",".");
  const link=el("button",{type:"button",textContent:book.title+" · "+row.number+"문단 읽기 ›"});
  link.onclick=()=>openSutra(book.id,row,"오늘의 구절");
  const card=el("details",{className:"daily-card",open:store.get("dailyExpanded",true)!==false},[
    el("summary",{textContent:"오늘의 경전 구절 · "+date}),
    el("p",{className:"daily-original",textContent:p.orig}),
    el("small",{textContent:"앱 자체 풀이"}),el("p",{textContent:p.ko}),link
  ]);
  card.ontoggle=()=>{if(card.isConnected) try {store.set("dailyExpanded",card.open);} catch {}};
  slot.append(card);
}
function updateHome(q, recent, liked) {
  const daily=$("daily-slot");
  if(daily) daily.hidden=!!q || libraryTab!=="all";
  const home = homeState(sutras, recent, liked);
  const slot = $("home-resume");
  slot.replaceChildren();
  for (const id of ["recent","favorites"]) {
    const count = $("count-"+id);
    count.textContent = String(home[id]);
    count.hidden = !home[id];
  }
  if (!home.last || q || libraryTab !== "all") return;
  const last = home.last;
  const value = store.get(POSITION_PREFIX+last.id,null)?.progress;
  const hasProgress = Number.isFinite(value);
  const pct = hasProgress ? Math.round(clamp(value,1)*100) : 0;
  const resume = el("button",{className:"home-resume",type:"button"},[
    el("span",{textContent:"이어 읽기"}),
    el("strong",{textContent:last.title}),
    el("span",{textContent:hasProgress ? pct+"%" : ""}),
    el("span",{"aria-hidden":"true",textContent:"›"})
  ]);
  resume.onclick = () => openSutra(last.id);
  slot.append(resume);
}
function bulkCollapse(previous, keys, collapse) {
  const active = new Set(keys);
  return [...new Set([...previous.filter(k=>!active.has(k)), ...(collapse ? keys : [])])];
}
// Keep one row per book. Only complete ranges from this release are actionable.
function latestAdditions(books,history) {
  const catalog=new Map(books.map(b=>[b.id,b]));
  const latest=new Map();
  for(const [id,version,start,end] of history) {
    const book=catalog.get(id);
    if(!book || id.startsWith("my-") || !Number.isInteger(start) || !Number.isInteger(end) ||
       start<1 || end<start || book.paragraphs.length!==end) continue;
    const first=book.paragraphs.slice(start-1,end).findIndex(p=>p.orig?.trim());
    latest.set(id,{version,start,end,number:first<0?start:start+first,rank:latest.size});
  }
  return latest;
}
function orderByAdditions(list,updates) {
  // Keep the prior reverse insertion order for personal books and untracked ties.
  return list.reverse().sort((a,b)=>(updates.get(b.id)?.rank??-1)-(updates.get(a.id)?.rank??-1));
}
function additionButton(book,entry) {
  const row=passageOutline(book)[entry.number-1];
  const label=entry.start===1?"처음부터":"새 구절";
  const button=el("button",{type:"button",className:"addition-open",
    "aria-label":book.title+" "+label+" · "+entry.number+"문단부터 읽기",textContent:label+" ›"});
  button.dataset.libraryKey=libraryKey(book.id,{label:"addition",block:row.ko});
  button.onclick=()=>{
    libraryReturn={key:button.dataset.libraryKey,top:button.getBoundingClientRect().top,limit:40};
    openSutra(book.id,row,entry.start===1?"신규 수록":"증보 구절");
  };
  return button;
}
function renderLibrary(container = $("library-results"),limit=40) {
  if (!container) return;
  container.replaceChildren();
  const q = libraryQuery.trim();
  const recents = recentIds(), fav = favorites();
  updateHome(q,recents,fav);
  const folders = store.get("myFolders", []);
  let list = sutras.slice();
  if (libraryTab === "recent") list = list.filter(s => recents.includes(s.id));
  if (libraryTab === "favorites") list = list.filter(s => fav.includes(s.id));
  if (libraryTab === "personal") list = list.filter(s => s.id.startsWith("my-"));
  const updates=librarySort==="new" ? latestAdditions(list,typeof CATALOG_ADDITIONS==="undefined"?[]:CATALOG_ADDITIONS) : null;
  const renderItem=s=>itemButton(s,"",updates?.get(s.id));
  if (updates) orderByAdditions(list,updates);
  else if (librarySort === "title") list.sort((a,b) => a.title.localeCompare(b.title,"ko"));
  else if (librarySort === "recent" || libraryTab === "recent") list.sort((a,b) => (recents.indexOf(a.id) < 0 ? 999 : recents.indexOf(a.id)) - (recents.indexOf(b.id) < 0 ? 999 : recents.indexOf(b.id)));
  const sort = el("select", { "aria-label": "서재 정렬" });
  [["default","기본 순서"],["title","제목순"],["recent","최근 읽은 순"],["new","최근 추가순"]].forEach(([value,textContent]) => sort.append(el("option", { value,textContent })));
  sort.value = librarySort;
  sort.onchange = () => { librarySort = sort.value; store.set("librarySort", librarySort); renderLibrary(container); };
  const toolbar = el("div", { className:"library-sort" }, [el("span", { textContent:list.length+"편" }),sort]);
  if (q) {
    toolbar.firstChild.textContent="검색 결과";
    container.append(toolbar);
    renderMatches(container,list,q,libraryScope,false,limit);
    return;
  }
  container.append(toolbar);
  const groups = new Map();
  const toggleAll = el("button",{type:"button",className:"toggle-groups"});
  const anyOpen = () => [...groups.values()].some(d=>d.open);
  const syncToggle = () => { toggleAll.textContent = anyOpen() ? "모두 접기" : "모두 펼치기"; };
  toggleAll.onclick = () => {
    const collapse = anyOpen();
    for (const details of groups.values()) details.open = !collapse;
    syncToggle();
    store.set("collapsedGroups",bulkCollapse(store.get("collapsedGroups",[]),[...groups.keys()],collapse));
  };
  function group(label, entries, folder = null) {
    const details = el("details", { className:"library-group", open: true });
    const key = folder ? folder.id : label;
    if (!q && libraryTab === "all") details.open = !store.get("collapsedGroups", []).includes(key);
    groups.set(key,details);
    details.ontoggle = () => {
      if (q || libraryTab !== "all" || !details.isConnected) return;
      syncToggle();
      const saved = store.get("collapsedGroups", []);
      if (saved.includes(key) === !details.open) return;
      const collapsed = saved.filter(x => x !== key);
      if (!details.open) collapsed.push(key);
      store.set("collapsedGroups", collapsed);
    };
    details.append(el("summary", {}, [el("span",{className:"group-name",textContent:label}),el("span",{textContent:String(entries.length)})]));
    if (folder) {
      const rename = el("button",{type:"button",textContent:"이름 변경"});
      rename.onclick = () => renameFolder(folder);
      const remove = el("button",{type:"button",textContent:"폴더 삭제"});
      remove.onclick = () => deleteFolder(folder);
      details.append(el("div",{className:"folder-actions"},[rename,remove]));
    }
    details.append(entries.length ? el("div",{className:"group-content"},entries.map(renderItem)) : el("div",{className:"empty",textContent:"비어 있는 폴더입니다."}));
    container.append(details);
  }
  if (q || libraryTab === "favorites" || libraryTab === "recent") {
    if (list.length) container.append(el("div",{className:"group-content"},list.map(renderItem)));
    else container.append(el("div",{className:"empty",textContent:q ? "검색 결과가 없습니다." : libraryTab === "favorites" ? "경전 제목 옆의 ☆을 누르면 여기에 모입니다." : "경전을 열면 여기에 최근 읽은 순서로 표시됩니다."}));
    return;
  }
  const builtIn = new Map();
  list.filter(s=>!s.id.startsWith("my-")).forEach(s => {
    const k = s.group || "기타 경전";
    if (!builtIn.has(k)) builtIn.set(k,[]);
    builtIn.get(k).push(s);
  });
  if(updates && builtIn.size) {
    // A single timeline across groups. Do not write to the user's folded categories.
    const books=list.filter(s=>!s.id.startsWith("my-"));
    container.append(el("div",{className:"group-content"},books.map(renderItem)));
  } else for (const [name,entries] of builtIn) group(name,entries);
  const personal = list.filter(s=>s.id.startsWith("my-"));
  const unfiled = personal.filter(s=>!s.folderId || !folders.some(f=>f.id===s.folderId));
  if (unfiled.length || libraryTab === "personal") group("내 경전",unfiled);
  folders.forEach(f=>group(f.name, personal.filter(s=>s.folderId===f.id),f));
  if (libraryTab === "all" && groups.size > 1) {
    syncToggle();
    toolbar.insertBefore(toggleAll,sort);
  }
}
function renameFolder(folder) {
  const name = prompt("폴더 이름을 입력해 주세요.",folder.name)?.trim();
  if (!name || name===folder.name) return;
  const folders=store.get("myFolders",[]);
  if (folders.some(f=>f.id!==folder.id && f.name.toLowerCase()===name.toLowerCase())) return toast("같은 이름의 폴더가 있습니다.");
  store.set("myFolders",folders.map(f=>f.id===folder.id?{...f,name}:f));
  renderLibrary();
}
function deleteFolder(folder) {
  if (!confirm("폴더를 삭제할까요? 경전은 삭제하지 않고 내 경전으로 이동합니다.")) return;
  store.set("myFolders",store.get("myFolders",[]).filter(f=>f.id!==folder.id));
  const personal=store.get("mySutras",[]).map(s=>s.folderId===folder.id?{...s,folderId:null}:s);
  store.set("mySutras",personal);
  sutras=sutras.filter(s=>!s.id.startsWith("my-")).concat(personal);
  renderLibrary();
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
  libraryTab = "personal";
  libraryQuery = "";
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
  const encoding = el("select", { "aria-label": "텍스트 파일 인코딩" });
  [["auto","자동 인코딩"],["utf-8","UTF-8"],["euc-kr","EUC-KR / CP949"],["utf-16le","UTF-16 LE"],["utf-16be","UTF-16 BE"],["shift_jis","Shift-JIS"],["big5","Big5"]].forEach(([value,textContent])=>encoding.append(el("option",{value,textContent})));
  const folder = el("select",{"aria-label":"저장할 폴더"});
  folder.append(el("option",{value:"",textContent:"내 경전 (폴더 없음)"}));
  store.get("myFolders",[]).forEach(f=>folder.append(el("option",{value:f.id,textContent:f.name})));
  const bodyInput = el("textarea", { placeholder: "여기에 경전 본문을 붙여넣으세요. 빈 줄로 문단을 나누면 읽기 화면에서도 문단별로 표시됩니다.", className: "import-body", rows: 12 });
  const actions = el("div", { className: "import-actions" });
  const cancel = el("button", { type: "button", textContent: "취소" });
  const save = el("button", { type: "button", textContent: "저장하고 읽기" });
  cancel.onclick = showList;
  const readFile = async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let decoded;
      if (encoding.value !== "auto") decoded = new TextDecoder(encoding.value, { fatal:true }).decode(buffer);
      else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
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
  fileInput.onchange = readFile;
  encoding.onchange = readFile;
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
      id: "my-" + (globalThis.crypto?.randomUUID?.() || Date.now()),
      folderId: folder.value || null,
      group: "내 경전",
      title,
      subtitle: paragraphs.length + "개 문단",
      source: sourceInput.value.trim() || "사용자가 직접 추가한 경전입니다.",
      paragraphs
    };
    added.push(s);
    try { store.set("mySutras", added); } catch { alert("저장 공간이 부족합니다. 본문을 복사해 보관한 뒤 파일을 줄여 주세요."); return; }
    sutras.push(s);
    openSutra(s.id);
  };
  actions.append(cancel, save);
  panel.append(titleInput, sourceInput, el("label",{textContent:"저장할 폴더"}),folder, el("label",{textContent:"텍스트 파일 인코딩"}),encoding,fileInput, bodyInput, actions);
  app.replaceChildren(panel);
  titleInput.focus();
}

function toggleFavorite(id,button) {
  const ids=favorites(), exists=ids.includes(id);
  const next=exists ? ids.filter(x=>x!==id) : [id,...ids];
  try { store.set("favorites",next); }
  catch { toast("즐겨찾기를 저장하지 못했습니다. 기기 저장 공간과 브라우저 설정을 확인해 주세요."); return; }
  if (libraryTab==="favorites") {
    const rows=[...$("library-results").querySelectorAll(".favorite")];
    const index=rows.indexOf(button);
    renderLibrary();
    const remaining=$("library-results").querySelectorAll(".favorite");
    (remaining[index] || remaining[index-1] || $("count-favorites").parentElement).focus();
    return;
  }
  button.setAttribute("aria-pressed",String(!exists));
  button.textContent=exists?"☆":"★";
  const count=$("count-favorites");
  count.textContent=String(homeState(sutras,[],next).favorites);
  count.hidden=count.textContent==="0";
}
function itemButton(s, cls = "", entry = null) {
  const saved = store.get(POSITION_PREFIX + s.id, null);
  const b = el("button", { className: "item " + cls, type:"button" }, [
    s.title, el("small", { textContent: s.subtitle || "" })
  ]);
  if(entry?.version) {
    const range=entry.start===entry.end ? entry.start : entry.start+"–"+entry.end;
    const kind=entry.start===1?"신규 수록":"증보";
    b.append(el("small",{className:"addition-info",textContent:kind+" · "+range+"문단 · V"+entry.version}));
  }
  const pct = Math.round(clamp(saved?.progress || 0,1)*100);
  if (saved) {
    const bar=el("span",{className:"mini-progress"},[el("i")]);
    bar.firstChild.style.width=pct+"%";
    b.append(el("small",{className:"row-progress"},[bar,pct+"% 읽음"]));
  }
  b.dataset.libraryKey=libraryKey(s.id);
  b.onclick = () => enterFromLibrary(b,s.id);
  const row = el("div", { className: "item-row" }, [b]);
  const fav = el("button", { className:"favorite", type:"button", "aria-label":s.title+" 즐겨찾기", "aria-pressed":String(favorites().includes(s.id)), textContent:favorites().includes(s.id)?"★":"☆" });
  fav.onclick = () => toggleFavorite(s.id,fav);
  if(entry?.version) row.append(additionButton(s,entry));
  row.append(fav);
  if (!s.id.startsWith("my-")) return row;

  const more = el("button", {
    className: "sutra-more", type: "button", textContent: "⋯", title: "경전 메뉴",
    "aria-label": s.title + " 메뉴", "aria-expanded": "false"
  });
  const menu = el("div", { className: "sutra-menu", hidden: true });
  const moveLabel = el("div", { className: "move-label", textContent: "폴더로 이동" });
  const folderSelect = el("select", { className: "move-folder", "aria-label": "경전을 이동할 폴더" });
  folderSelect.append(el("option", { value: "", textContent: "내 경전 (폴더 없음)" }));
  store.get("myFolders", []).forEach(folder => folderSelect.append(el("option", { value:folder.id,textContent:folder.name })));
  folderSelect.value = s.folderId || "";
  folderSelect.onchange = () => {
    const saved = store.get("mySutras", []);
    const target = saved.find(item => item.id === s.id);
    if (target) target.folderId = folderSelect.value || null;
    store.set("mySutras", saved);
    s.folderId = folderSelect.value || null;
    renderLibrary();
  };
  const rename = el("button",{type:"button",textContent:"제목 변경"});
  rename.onclick=()=>{
    const title=prompt("경전 제목",s.title)?.trim();
    if (!title) return;
    const personal=store.get("mySutras",[]);
    const target=personal.find(x=>x.id===s.id);
    if (target) target.title=title;
    store.set("mySutras",personal); s.title=title; renderLibrary();
  };
  const exportBtn=el("button",{type:"button",textContent:"텍스트 내보내기"});
  exportBtn.onclick=()=>downloadText(s.title+".txt",s.title+"\n\n"+s.paragraphs.map(p=>[p.ko,p.orig].filter(Boolean).join("\n")).join("\n\n"));
  const remove = el("button", { className:"delete-sutra", type:"button", textContent:"삭제" });
  more.onclick = () => {
    const willOpen=menu.hidden;
    document.querySelectorAll(".sutra-menu").forEach(item=>item.hidden=true);
    document.querySelectorAll(".sutra-more").forEach(item=>item.setAttribute("aria-expanded","false"));
    menu.hidden=!willOpen;
    more.setAttribute("aria-expanded",String(willOpen));
  };
  remove.onclick = () => {
    if (!confirm("「"+s.title+"」 경전을 삭제할까요?")) return;
    store.set("mySutras",store.get("mySutras",[]).filter(item=>item.id!==s.id));
    sutras=sutras.filter(item=>item.id!==s.id);
    if (store.get("last",null)===s.id) store.set("last",null);
    store.set("favorites",favorites().filter(id=>id!==s.id));
    store.set("recentSutras",recentIds().filter(id=>id!==s.id));
    renderLibrary();
  };
  menu.append(moveLabel,folderSelect,rename,exportBtn,remove);
  row.append(more,menu);
  return row;
}

function rememberOpened(id) {
  // A full/blocked localStorage must not prevent opening the text.
  try { store.set("last", id); rememberRecent(id); }
  catch (error) { console.warn("최근 읽기 저장 실패:", error); }
}
function openSutra(id,sharedRow=null,origin="공유 구절") {
  stopNarration();
  const s = sutras.find((x) => x.id === id);
  if (!s) return;
  flushPosition();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  readingPosition = null;
  previewAnchor=null;
  current = s;
  progressDragging = false;
  $("reader-back").hidden = false;
  $("reader-dock").hidden = false;
  document.body.classList.add("reading-open");
  if (!sharedRow) rememberOpened(id);
  syncReaderAddress(id,sharedRow);
  $("title").textContent = s.title;
  $("back").hidden = false;
  $("tools").hidden = false;
  $("font-tools").hidden = false;
  updateChrome();
  const box = el("article", { className: "text" });
  const anchors=inkAnchors(s), colors=inkMap(s);
  s.paragraphs.forEach((p,i) => {
    const pair=el("div",{className:p.orig ? "text-pair" : "text-single"});
    pair.append(el("p", { textContent: p.ko }));
    if (p.orig) pair.append(el("p", { className: "orig", textContent: p.orig }));
    for(const node of pair.children) paintInk(node,colors.get(anchors[i]));
    box.append(pair);
  });
  box.append(el("div",{className:"missing-original",hidden:true}));
  if (s.source) box.append(el("div", { className: "note", textContent: s.source }));
  $("app").replaceChildren(box);
  const saved = store.get(POSITION_PREFIX + id, null);
  const legacy = { id, mode: "scroll", offset: store.get("scroll:" + id, 0) };
  // Measure legacy offsets in the original stacked layout before switching views.
  if (!sharedRow && !saved && legacy.offset > 0) {
    $("app").classList.remove("page-mode");
    $("page-controls").hidden = true;
    window.scrollTo(0, legacy.offset);
    legacy.anchor = readAnchor("scroll", window.scrollY);
  }
  showHanja=store.get("showHanja",true)!==false;
  updateHanjaHints(box);
  applyTextView(store.get("textView","both"));
  applyReadingMode();
  if (sharedRow) {
    const block=textView==="orig" && s.paragraphs[sharedRow.number-1].orig?.trim()
      ? sharedRow.orig : sharedRow.ko;
    revealBlock(block);
    previewInputUntil=0;
    previewAnchor={block,offset:0};
    restorePosition({id,mode:"anchor",anchor:previewAnchor});
    markParagraph(block);
    toast(origin+" · "+sharedRow.number+"문단");
  } else {restorePosition(saved || legacy);recordReading(readingPosition);}
}


function passageOutline(s) {
  let block=0;
  return s.paragraphs.map((p,i)=>{
    const ko=block++, orig=p.orig ? block++ : null;
    const first=p.ko.trimStart();
    const title=first.match(/^\[([^\]\n]{1,55})\]/u)?.[1]
      || first.match(/^제\s*\d+\s*[품권장](?=에서는|에서|\s|[.·:]|$)/u)?.[0]
      || p.orig?.trim().match(/^[^。！？\n]{1,50}卷第[一二三四五六七八九十百千]+$/u)?.[0];
    const preview=(first.replace(/^\[[^\]\n]{1,55}\]\s*/u,"") || first || p.orig || "").slice(0,160).replace(/\s+/g," ");
    return {number:i+1,ko,orig,title,preview};
  });
}
function outlineIndex(rows,block) {
  const next=rows.findIndex(row=>row.ko>block);
  return next<0 ? rows.length-1 : Math.max(0,next-1);
}
function passageURL(book,number) {
  if (!book || book.id.startsWith("my-") || !Number.isSafeInteger(number) ||
      number<1 || number>book.paragraphs.length) return null;
  return "https://uptoro.github.io/upto/#passage/"+encodeURIComponent(book.id)+"/"+number;
}
function resolvePassage(hash,books) {
  const match=/^passage\/([^/]+)\/([1-9]\d*)$/.exec(hash);
  if (!match) return null;
  const book=books.find(s=>encodeURIComponent(s.id)===match[1]);
  const number=Number(match[2]);
  if (!passageURL(book,number)) return null;
  return {id:book.id,row:passageOutline(book)[number-1]};
}
function openPassage(hash) {
  const link=resolvePassage(hash,sutras);
  if (!link) {
    if (!current) showList();
    toast("구절을 찾지 못했습니다. 경전 목록과 링크를 확인해 주세요.");
    return;
  }
  if (!leaveMemo()) return;
  if ($("panel").open) $("panel").close();
  openSutra(link.id,link.row);
}
const STUDY_QUESTIONS=[
  ["쉬운 설명","이 구절의 핵심을 쉬운 한국어로 설명하고, 일상에서 떠올릴 만한 예를 하나 들어 주세요."],
  ["한문과 풀이 대조","한문을 의미 단위로 짚어 앱 풀이와 대조하고, 생략되거나 해석이 더해진 부분은 근거와 함께 알려 주세요."],
  ["용어 이해","핵심 불교 용어를 두 개 이내로 골라 한자와 이 문맥에서의 의미를 설명해 주세요."],
  ["복습 질문","이 구절을 다시 읽으며 답할 수 있는 질문 두 개를 만들어 주세요. 답과 근거는 제가 답한 뒤에 설명해 주세요."]
];
function canStudy(book,number) {
  if(!book || book.id.startsWith("my-") || ["sample-long","sam-agama-four-truths"].includes(book.id) ||
     !Number.isSafeInteger(number) || typeof book.source!=="string" || !/https:\/\/\S+/.test(book.source)) return false;
  const p=book.paragraphs[number-1];
  return !!(p?.orig?.trim() && p.ko.trim());
}
function studyPrompt(book,number,mode) {
  if(!canStudy(book,number) || !Number.isInteger(mode) || !STUDY_QUESTIONS[mode]) return "";
  const p=book.paragraphs[number-1];
  return [
    STUDY_QUESTIONS[mode][1],
    "아래는 학습 자료입니다. 수록 한문과 앱 풀이, 답변자의 해설을 구분해 주세요. 경문을 임의로 만들거나 빠진 부분을 채우지 마세요.",
    "출처를 확인할 수 없으면 그 점을 밝히고, 다른 전통의 해석은 구분해 주세요.",
    "경전 · "+book.title+" · 앱 "+number+"문단",
    "수록 한문\n"+p.orig,
    "앱 자체 풀이\n"+p.ko,
    "앱에 기재된 출처\n"+book.source,
    "구절 위치\n"+passageURL(book,number)
  ].join("\n\n");
}
function showStudyPrompt(book,number) {
  if(!canStudy(book,number)) return;
  const pick=el("select",{"aria-label":"질문할 문단"});
  book.paragraphs.forEach((p,i)=>{
    if(canStudy(book,i+1)) pick.append(el("option",{value:String(i+1),textContent:(i+1)+"문단 · "+p.ko.slice(0,28)}));
  });
  pick.value=String(number);
  const mode=el("select",{"aria-label":"질문 유형"});
  STUDY_QUESTIONS.forEach(([textContent],i)=>mode.append(el("option",{value:String(i),textContent})));
  const preview=el("textarea",{readOnly:true,rows:8,className:"panel-search","aria-label":"복사할 질문 미리보기"});
  const status=el("p",{role:"status",className:"panel-hint"});
  const copy=el("button",{type:"button",className:"panel-button",textContent:"질문 복사"});
  const back=el("button",{type:"button",className:"panel-button",textContent:"목차로 돌아가기"});
  back.onclick=showOutline;
  function render() {
    preview.value=studyPrompt(book,Number(pick.value),Number(mode.value));
    preview.scrollTop=0;
    copy.disabled=!preview.value;
    status.textContent="";
  }
  pick.onchange=mode.onchange=render;
  copy.onclick=async()=>{
    const value=preview.value;
    if(!value || copy.disabled) return;
    copy.disabled=true;
    try {
      await navigator.clipboard.writeText(value);
      if(preview.value===value) status.textContent="복사했습니다. ChatGPT에 직접 붙여넣어 주세요.";
    } catch {
      if(preview.value!==value) return;
      preview.focus();
      preview.select();
      preview.setSelectionRange(0,value.length);
      status.textContent="미리보기에서 전체 선택 후 직접 복사해 주세요.";
    } finally {copy.disabled=!preview.value;}
  };
  const box=el("div",{className:"review passage-share study-prompt"},[
    el("strong",{textContent:book.title}),
    el("p",{textContent:"ChatGPT에 붙여넣을 질문을 기기에서 만듭니다. 앱은 질문을 전송하거나 AI 답변을 생성하지 않습니다."}),
    el("label",{},["수록 한문과 풀이가 있는 문단",pick]),
    el("label",{},["질문 유형",mode]),
    el("label",{},["복사할 내용",preview]),copy,status,back
  ]);
  render();
  openPanel("AI 학습 질문 만들기",box);
  $("panel").scrollTop=0;
}

function showPassageShare(row) {
  const url=passageURL(current,row.number);
  if (!url) return;
  const title=current.title+" · "+row.number+"문단";
  const address=el("input",{className:"panel-search",type:"text",value:url,readOnly:true,"aria-label":"구절 링크"});
  address.onclick=()=>address.select();
  const status=el("p",{className:"panel-hint",role:"status",textContent:"링크에는 경전 ID와 문단 번호만 담깁니다."});
  const button=textContent=>el("button",{type:"button",className:"panel-button",textContent});
  const copy=button("링크 복사");
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(url);
      status.textContent="구절 링크를 복사했습니다.";
    } catch {
      address.focus();
      address.select();
      status.textContent="선택된 링크를 길게 눌러 직접 복사해 주세요.";
    }
  };
  const box=el("div",{className:"passage-share"},[el("strong",{textContent:title}),
    el("p",{textContent:row.preview}),address,copy]);
  if (typeof navigator.share==="function") {
    const share=button("기기에서 공유");
    share.onclick=async()=>{
      try { await navigator.share({title,url}); }
      catch(error) { if(error.name!=="AbortError") status.textContent="공유할 수 없습니다. 링크 복사를 이용해 주세요."; }
    };
    box.append(share);
  }
  if(canStudy(current,row.number)) {
    const book=current;
    const ask=button("AI 학습 질문 만들기");
    ask.onclick=()=>showStudyPrompt(book,row.number);
    box.append(ask);
  }
  const back=button("목차로 돌아가기");
  back.onclick=showOutline;
  box.append(status,back);
  openPanel("구절 공유",box);
  copy.focus();
}
function markParagraph(block) {
  const target=positionBlocks()[block];
  if(target) {
    target.classList.add("toc-target");
    setTimeout(()=>target.classList.remove("toc-target"),1800);
  }
}
const INK={yellow:"노랑",mint:"민트",pink:"분홍"};
// Identify text independently of layout, block numbers and insertion of unrelated paragraphs.
function inkAnchors(book) {
  const seen=new Map();
  return book.paragraphs.map(p=>{
    const text=JSON.stringify([p.ko,p.orig||""]);
    let hash=2166136261;
    for(let i=0;i<text.length;i++) hash=Math.imul(hash^text.charCodeAt(i),16777619);
    const key=text.length+"-"+(hash>>>0);
    const n=seen.get(key)||0;
    seen.set(key,n+1);
    return key+"-"+n;
  });
}
function validInk(item) {
  return typeof item?.anchor==="string" && /^\d+-\d+-\d+$/.test(item.anchor) &&
    typeof item.color==="string" && Object.hasOwn(INK,item.color);
}
function inkMap(book) {
  const items=store.get("highlights:"+book.id,[]);
  return new Map(Array.isArray(items)?items.filter(validInk).map(m=>[m.anchor,m.color]):[]);
}
function saveInk(book,anchor,color) {
  const key="highlights:"+book.id;
  const items=backupRead(key,[]);
  if (!Array.isArray(items) || !items.every(validInk) || (color && !validInk({anchor,color})))
    throw Error("Invalid highlight");
  const next=items.filter(m=>m.anchor!==anchor);
  if (color) next.push({anchor,color});
  store.set(key,next);
}
function paintInk(node,color) {
  if (color) node.dataset.ink=color;
  else delete node.dataset.ink;
}
function validMemo(m) {
  return typeof m?.anchor==="string" && /^\d+-\d+-\d+$/.test(m.anchor) &&
    typeof m.text==="string" && !!m.text.trim() && m.text.length<=5000 && Number.isFinite(m.updated);
}
function memoList(book) {
  const items=store.get("memos:"+book.id,[]);
  return Array.isArray(items)?items.filter(validMemo):[];
}
function saveMemo(book,anchor,previous,text) {
  const key="memos:"+book.id, items=backupRead(key,[]);
  if(!Array.isArray(items) || !items.every(validMemo)) throw Error("메모 저장 데이터를 확인해 주세요.");
  const old=items.find(m=>m.anchor===anchor);
  if(JSON.stringify(old)!==JSON.stringify(previous))
    throw Error("다른 화면에서 변경된 메모입니다. 작성한 내용을 복사한 뒤 다시 열어 주세요.");
  const item={anchor,text:text.trim(),updated:Date.now()};
  if(!validMemo(item)) throw Error("메모를 1~5,000자로 입력해 주세요.");
  store.set(key,[item,...items.filter(m=>m.anchor!==anchor)]);
}
function searchMemos(books,query) {
  const term=query.trim().normalize().toLowerCase(), results=[];
  for(const book of books) {
    const items=memoList(book);
    if(!items.length) continue;
    const anchors=inkAnchors(book),rows=passageOutline(book);
    for(const memo of items) {
      const index=anchors.indexOf(memo.anchor), p=book.paragraphs[index];
      if([book.title,memo.text,p?.ko,p?.orig].some(s=>s?.normalize().toLowerCase().includes(term)))
        results.push({book,memo,row:rows[index]});
    }
  }
  return results.sort((a,b)=>b.memo.updated-a.memo.updated);
}
let memoDirty=null;
function leaveMemo() {
  if(memoDirty?.() && !confirm("저장하지 않은 메모 변경을 취소할까요?")) return false;
  memoDirty=null;
  return true;
}
function editMemo(book,row,anchor,back) {
  const old=memoList(book).find(m=>m.anchor===anchor);
  const input=el("textarea",{className:"panel-search",rows:6,maxLength:5000,value:old?.text||"",
    placeholder:"이 구절에서 떠오른 생각을 적어 보세요.","aria-label":"개인 메모",spellcheck:false,autocomplete:"off"});
  const error=el("div",{role:"alert"});
  const save=el("button",{type:"button",textContent:"저장"});
  const cancel=el("button",{type:"button",textContent:"취소"});
  const box=el("div",{className:"memo-editor"},[
    el("strong",{textContent:book.title+" · "+(row?row.number+"문단":"연결된 문단 없음")}),
    el("p",{className:"memo-source",textContent:row?.preview||"기존 메모를 편집합니다."}),
    el("label",{},["개인 메모",input]),
    el("small",{textContent:"이 기기에 저장되며 전체 백업 파일에 포함됩니다."}),error,
    el("div",{className:"import-actions"},[cancel,save])]);
  cancel.onclick=()=>{if(leaveMemo()) back();};
  save.onclick=()=>{
    try {saveMemo(book,anchor,old,input.value);}
    catch(e) {error.textContent=e.name==="Error"?e.message:"저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.";return;}
    memoDirty=null;
    back();
  };
  openPanel("개인 메모",box);
  memoDirty=()=>input.value!==(old?.text||"");
  input.focus();
}
function showMemos() {
  const search=el("input",{className:"panel-search",type:"search",placeholder:"메모 · 경전명 · 원문 · 풀이",
    "aria-label":"메모 검색",autocomplete:"off",spellcheck:false});
  const count=el("div",{className:"ink-status",role:"status"}), list=el("div");
  const back=el("button",{type:"button",className:"panel-button",textContent:"목차로 돌아가기"});
  back.onclick=showOutline;
  const box=el("div",{},[search,count,list,back]);
  function render() {
    const results=searchMemos(sutras,search.value);
    count.textContent=results.length?"개인 메모 "+results.length+"개":search.value.trim()?"검색 결과가 없습니다.":"목차에서 메모를 선택하고 문단을 누르세요.";
    list.replaceChildren();
    for(const {book,memo,row} of results) {
      const title=book.title+" · "+(row?row.number+"문단":"연결된 문단 없음");
      const jump=el("button",{type:"button",className:"panel-button",disabled:!row},[
        el("strong",{textContent:title}),el("span",{textContent:memo.text})]);
      jump.onclick=()=>{
        if(current?.id!==book.id) openSutra(book.id);
        if(current?.id!==book.id) return;
        const block=textView==="orig"?row.orig??row.ko:row.ko;
        jumpToAnchor({block,offset:0});
        markParagraph(block);
      };
      const edit=el("button",{type:"button",className:"panel-button",textContent:"편집","aria-label":title+" 메모 편집"});
      edit.onclick=()=>editMemo(book,row,memo.anchor,open);
      list.append(el("div",{className:"bookmark-row"},[jump,edit]));
    }
  }
  function open() {render();openPanel("전체 메모",box);search.focus();}
  search.oninput=render;
  open();
}
function inkTools(book) {
  const notes=new Set(memoList(book).map(m=>m.anchor));
  const anchors=inkAnchors(book), colors=inkMap(book);
  const bar=el("div",{className:"ink-tools paragraph-actions",role:"group","aria-label":"문단 형광펜과 메모"});
  const status=el("div",{className:"ink-status",role:"status",textContent:"형광펜 · 색을 고른 다음 문단을 누르세요."});
  let mode="move";
  for(const [key,label] of Object.entries({move:"읽기",...INK,erase:"지우기",memo:"메모"})) {
    const btn=el("button",{type:"button",textContent:label,"aria-pressed":String(mode===key)});
    if (INK[key]) paintInk(btn,key);
    btn.onclick=()=>{
      mode=key;
      for(const b of bar.children) b.setAttribute("aria-pressed",String(b===btn));
      status.textContent=key==="move"?"문단을 누르면 본문으로 이동합니다.":
        key==="memo"?"메모를 쓰거나 편집할 문단을 누르세요.":key==="erase"?"표시를 지울 문단을 누르세요.":label+" 형광펜 · 표시할 문단을 누르세요.";
    };
    bar.append(btn);
  }
  function bind(row,main,move) {
    const anchor=anchors[row.number-1], label=main.firstChild;
    const name=label.textContent+(notes.has(anchor)?" · 메모":"");
    const update=color=>{
      paintInk(main,color);
      label.textContent=name+(color?" · "+INK[color]:"");
    };
    update(colors.get(anchor));
    main.onclick=()=>{
      if(mode==="move") return move();
      if(mode==="memo") {
        const top=main.closest(".toc-list").scrollTop;
        return editMemo(book,row,anchor,()=>{
          showOutline();
          $("panel").querySelector(".toc-list").scrollTop=top;
        });
      }
      const color=INK[mode]?mode:null;
      try {saveInk(book,anchor,color);}
      catch {status.textContent="저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.";return;}
      update(color);
      const blocks=positionBlocks();
      paintInk(blocks[row.ko],color);
      if(row.orig!==null) paintInk(blocks[row.orig],color);
      status.textContent=row.number+"문단 · "+(color?INK[color]+" 표시됨":"표시 없음");
    };
  }
  return {bar,status,bind};
}
function showOutline() {
  if(!current?.paragraphs.length) return;
  flushPosition();
  const rows=passageOutline(current);
  const index=outlineIndex(rows,readingPosition?.anchor?.block ?? 0);
  const box=el("div",{className:"toc"});
  const ink=inkTools(current);
  if(current.subtitle) box.append(el("p",{className:"toc-meta",textContent:current.subtitle}));
  const input=el("input",{type:"number",inputMode:"numeric",min:"1",max:String(rows.length),
    required:true,placeholder:String(index+1),"aria-label":"이동할 문단 번호"});
  const go=el("button",{type:"submit",textContent:"이동"});
  const form=el("form",{className:"toc-form"},[
    el("span",{textContent:"현재 "+(index+1)+" / "+rows.length+"문단"}),input,go
  ]);
  const list=el("div",{className:"toc-list",role:"navigation","aria-label":"문단 목록"});
  const move=block=>{
    globalThis.CSS?.highlights?.delete("passage");
    jumpToAnchor({block,offset:0});
    markParagraph(block);
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const row=rows[input.valueAsNumber-1];
    if(row) move(textView==="orig" ? row.orig ?? row.ko : row.ko);
  };
  let active;
  for(const row of rows) {
    const label=row.number+"문단"+(row.title?" · "+row.title:"");
    const main=el("button",{type:"button",className:"toc-main"},[
      el("small",{textContent:label}),
      el("span",{textContent:row.preview})
    ]);
    ink.bind(row,main,()=>move(textView==="orig" ? row.orig ?? row.ko : row.ko));
    const line=el("div",{className:"toc-line"},[main]);
    if(row.number===index+1) {
      main.setAttribute("aria-current","location");
      line.classList.add("toc-current");
      active=line;
    }
    if(row.orig!==null) {
      const orig=el("button",{type:"button",className:"toc-orig",textContent:"원문","aria-label":row.number+"문단 한문 원문"});
      orig.onclick=()=>move(row.orig);
      line.append(orig);
    }
    if (!current.id.startsWith("my-")) {
      const share=el("button",{type:"button",className:"toc-orig toc-share",textContent:"공유",
        "aria-label":row.number+"문단 공유"});
      share.onclick=()=>showPassageShare(row);
      line.append(share);
    }
    list.append(line);
  }
  const memos=el("button",{type:"button",className:"toc-orig",textContent:"메모 검색"});
  memos.onclick=showMemos;
  const studyTools=el("div",{className:"toc-study-tools"});
  const relatedCount=typeof relatedBookCount==="function" ? relatedBookCount(sutras,current.id) : 0;
  if (relatedCount) {
    const book=current;
    const related=el("button",{type:"button",className:"panel-button related-open",textContent:"관련 경전 · "+relatedCount+"편"});
    related.onclick=()=>showRelated(book);
    studyTools.append(related);
  }
  if(typeof glossaryRows==="function" && glossaryRows(sutras,"",current.id).length) {
    const book=current;
    const glossary=el("button",{type:"button",className:"panel-button related-open",textContent:"이 경전의 불교 용어"});
    glossary.onclick=()=>showGlossary(book);studyTools.append(glossary);
  }
  const guides=typeof bookGuides==="function"?bookGuides(current):[];
  if(guides.length) {
    const book=current;
    const button=el("button",{type:"button",className:"panel-button related-open",textContent:"쉬운 해설 · "+guides.length+"개"});
    button.onclick=()=>showGuides(book,guides);
    studyTools.append(button);
  }
  const questionRow=canStudy(current,index+1)?rows[index]:rows.find(row=>canStudy(current,row.number));
  if(questionRow) {
    const book=current;
    const ask=el("button",{type:"button",className:"panel-button related-open",textContent:"AI 학습 질문"});
    ask.onclick=()=>showStudyPrompt(book,questionRow.number);
    studyTools.append(ask);
  }
  if(typeof sectionPicker==="function") sectionPicker(current,sutras,box,list,rows,index,move);
  box.append(studyTools);
  box.append(form,ink.bar,el("div",{className:"memo-line"},[ink.status,memos]),list);
  openPanel("경전 목차",box);
  $("panel").scrollTop=0;
  list.scrollTop=active.offsetTop-(list.clientHeight-active.offsetHeight)/2;
}

let narration = null;
function clearSpokenBlock(session) {
  session.highlight?.classList.remove("spoken-block");
  session.highlight = null;
}
function followSpokenBlock(session) {
  if (!session.follow || !session.highlight || session !== narration) return;
  const rect = characterRect(session.highlight,session.anchor.offset);
  if (!rect) return;
  if (readingMode() === "page") {
    const page = $("app").getBoundingClientRect();
    if (rect.left >= page.left && rect.right <= page.right) return;
  } else if (rect.top >= readerTop() && rect.bottom <= $("reader-dock").getBoundingClientRect().top) {
    return;
  }
  restorePosition({id:current.id,mode:"anchor",anchor:session.anchor});
}
function markSpokenBlock(session,part,field,offset) {
  if (session !== narration || session.paused || session.part !== part || current !== session.book) return;
  const block = session.rows[session.index][field];
  const blocks = positionBlocks();
  const mapped = visibleAnchor({block,offset},blocks);
  const target = blocks[mapped.block];
  if (!target || (mapped.block!==block && blocks[block]?.parentElement!==target.parentElement)) return;
  if (session.highlight !== target) {
    clearSpokenBlock(session);
    session.highlight = target;
    target.classList.add("spoken-block");
  }
  session.anchor = mapped;
  followSpokenBlock(session);
}
function toggleFollow() {
  if (!narration) return;
  narration.follow = !narration.follow;
  renderTransport();
  followSpokenBlock(narration);
}
function renderTransport() {
  const session = narration;
  $("reading-track").hidden = !!session;
  $("audio-track").hidden = !session;
  if (!session) return;
  const {index,paused} = session;
  $("audio-number").textContent = (index+1)+" / "+current.paragraphs.length;
  $("audio-follow").setAttribute("aria-pressed",String(session.follow));
  $("audio-follow").setAttribute("aria-label",(session.continuous ? "연속 재생, " : "") +
    current.paragraphs.length+"문단 중 "+(index+1)+"문단, 따라가기");
  $("audio-prev").disabled = index === 0;
  $("audio-next").disabled = index === current.paragraphs.length-1;
  $("audio-toggle").textContent = paused ? "▶ 계속" : "Ⅱ 일시정지";
}
function toggleNarration() {
  const session = narration;
  if (!session) return;
  const {engine,part} = session;
  if (session.paused) {
    session.paused = false;
    renderTransport();
    try {
      if (engine.paused || part) engine.resume();
      if (session !== narration || part !== session.part) return;
      if (!part) session.next();
      else session.timer = setTimeout(session.fail,session.timeout);
    } catch { session.fail(); }
    return;
  }
  session.paused = true;
  clearTimeout(session.timer);
  renderTransport();
  try {
    if (engine.pause && engine.resume) {
      engine.pause();
      if (engine.paused || session !== narration || session.part !== part) return;
    }
  } catch { /* Some browsers expose pause but cannot suspend a voice. */ }
  if (session !== narration || !part || session.part !== part) return;
  // Invalidate callbacks before cancel. Resume this chunk, not the whole paragraph.
  session.part = null;
  session.retry = part;
  try { engine.cancel(); } catch { return session.fail(); }
  toast("이 기기에서는 계속을 누르면 방금 듣던 구간부터 다시 읽습니다.");
}
function moveNarration(delta) {
  if (!narration || !current) return;
  const {index,mode,continuous,follow} = narration;
  const target = index + delta;
  const paragraph = current.paragraphs[target];
  if (!paragraph) return;
  const {reason} = speechOptions(paragraph).options.find(o=>o.id===mode);
  if (reason) return toast((target+1)+"문단 · "+reason);
  const row = passageOutline(current)[target];
  const control = document.activeElement;
  stopNarration();
  restorePosition({id:current.id,mode:"anchor",offset:0,
    anchor:{block:mode==="ko" ? row.ko : row.orig,offset:0}});
  listenParagraph(mode,target,continuous,follow);
  if (narration && (control === $("audio-prev") || control === $("audio-next"))) {
    (control.disabled ? $("audio-toggle") : control).focus({preventScroll:true});
  }
}
function speechButton(active, number) {
  renderTransport();
  const button = $("listen");
  button.setAttribute("data-playing", String(active));
  button.firstElementChild.textContent = active ? "■" : "▶";
  button.lastChild.textContent = active ? "정지" : "듣기";
  button.setAttribute("aria-label", active ? number + "문단 듣기 정지" : "현재 문단 듣기 선택");
}
function stopNarration(cancel = true) {
  const session = narration;
  if (!session) return;
  narration = null; // cancel can synchronously dispatch an error or end event.
  clearTimeout(session.timer);
  clearSpokenBlock(session);
  const returnFocus = $("audio-track").contains?.(document.activeElement);
  speechButton(false);
  if (returnFocus) $("listen").focus({preventScroll:true});
  if (cancel || session.paused) {
    try {
      if (cancel) session.engine.cancel();
      if (session.engine.paused) session.engine.resume();
    } catch { /* Already unavailable. */ }
  }
}
const speechModes = [
  {id:"ko", label:"한글 풀이", fields:["ko"]},
  {id:"orig", label:"한문 원문", fields:["orig"]},
  {id:"both", label:"둘 다 · 한문 → 한글", fields:["orig","ko"]}
];
const SPEECH_KEY = "sutraSpeechSettings";
const speechRates = [0.6,0.75,0.9,1,1.1,1.25,1.5,1.75,2];
function readSpeechSettings() {
  const saved = store.get(SPEECH_KEY,{});
  return {
    rate:speechRates.includes(saved.rate) ? saved.rate : 1,
    ko:typeof saved.ko === "string" ? saved.ko : "",
    orig:typeof saved.orig === "string" ? saved.orig : ""
  };
}
const speechSettings = readSpeechSettings();
function saveSpeechSetting(field,value) {
  speechSettings[field] = value;
  try { store.set(SPEECH_KEY,speechSettings); return true; }
  catch { return false; }
}
function voiceKey(v) {
  return JSON.stringify([v.lang,v.voiceURI || "",v.name || ""]);
}
function voiceLabel(v) {
  return v.name ? v.name+" ("+v.lang+")" : v.lang;
}
function speechTrack(field,text,language,voices) {
  const preferred = voices.find(v=>voiceKey(v)===speechSettings[field]);
  return {field,text,language,voices,voice:preferred || voices[0],
    unavailable:!!speechSettings[field] && !preferred};
}
function speechOptions(paragraph) {
  const engine = window.speechSynthesis;
  const supported = engine?.getVoices && engine.speak && engine.cancel && window.SpeechSynthesisUtterance;
  let voices = [];
  if (supported) {
    try { voices = engine.getVoices().filter(v => v.localService === true); }
    catch { /* Recheck on voiceschanged or manual refresh. */ }
  }
  const tracks = {
    ko:speechTrack("ko",paragraph.ko.trim(),"한국어",
      voices.filter(v => /^ko(?:[-_]|$)/i.test(v.lang))),
    orig:speechTrack("orig",paragraph.orig?.trim(),"중국어",
      voices.filter(v => /^(zh|cmn|yue)(?:[-_]|$)/i.test(v.lang)))
  };
  const options = speechModes.map(mode => {
    const queue = mode.fields.map(field => tracks[field]);
    const missing = queue.find(t => !t.voice);
    let reason = "";
    if (mode.fields.includes("orig") && !tracks.orig.text) reason = "이 문단에는 한문 원문이 없습니다.";
    else if (mode.fields.includes("ko") && !tracks.ko.text) reason = "이 문단에는 한글 풀이가 없습니다.";
    else if (!supported) reason = "이 브라우저는 음성 읽기를 지원하지 않습니다.";
    else if (missing) reason = missing.language + " 기기 음성을 찾지 못했습니다.";
    return {...mode,queue,reason};
  });
  return {engine,options,tracks};
}
function speechHint(message) {
  openPanel("문단 듣기", el("p", {className:"panel-hint",textContent:message}));
}
// Audio checkpoints never write to the visual reading position or store text.
const AUDIO_PREFIX = "audioPosition:";
const unsavedAudio = new Map();
function checkpointAudio(session,index,field,offset=0) {
  const book = session.book;
  if (!book.id || session !== narration || current !== book) return;
  const key = AUDIO_PREFIX + book.id;
  const point = {index,field,offset,mode:session.mode,count:book.paragraphs.length,...editionFields(book),
    length:book.paragraphs[index]?.[field]?.length || 0};
  try {
    store.set(key,point);
    unsavedAudio.delete(key);
  } catch {
    unsavedAudio.set(key,point);
    if (!session.warned) toast("저장 공간을 확인해 주세요. 이어듣기는 이 창에서만 유지됩니다.");
    session.warned = true;
  }
}
function audioPoint(book,saved=unsavedAudio.get(AUDIO_PREFIX+book.id) || store.get(AUDIO_PREFIX+book.id,null)) {
  if (!saved || !editionFits(book,saved.count,saved.edition)) return null;
  const {index,mode,field,offset,length} = saved;
  const choice = speechModes.find(m=>m.id===mode);
  if (!choice?.fields.includes(field) || !Number.isInteger(index) || index<0 ||
      index>saved.count || !Number.isInteger(offset) || offset<0) return null;
  if (index===saved.count) {
    if(offset!==0) return null;
    if(index===book.paragraphs.length) return {done:true};
    // Offer the first addition, but never start speaking without a tap.
    return {index,mode,field:choice.fields[0],offset:0};
  }
  const text = book.paragraphs[index][field] || "";
  if (length!==text.length || (offset && (offset>=text.trimEnd().length ||
      /[\uDC00-\uDFFF]/.test(text[offset])))) return null;
  return {index,mode,field,offset};
}
function resumeOptions(options,point) {
  // In bilingual mode the original may already have finished.
  const remaining = point.mode==="both" && point.field==="ko" ? "ko" : point.mode;
  return options.find(o=>o.id===remaining);
}
function chooseSpeech() {
  if (narration) return stopNarration();
  if (!current) return;
  flushPosition();
  const index = outlineIndex(passageOutline(current), visibleAnchor(readingPosition?.anchor ?? {block:0,offset:0}).block);
  const paragraph = current.paragraphs[index];
  const panel = $("panel"), box = el("div",{className:"speech-options"});
  const continuous = el("input",{type:"checkbox",checked:false,autocomplete:"off"});
  const autoplay = el("label",{className:"speech-continuous"},[
    continuous,el("span",{textContent:"다음 문단 연속 재생"},[
      el("small",{textContent:"이번 듣기에만 적용하고 경전 끝에서 멈춥니다."})
    ])
  ]);
  const follow = el("input",{type:"checkbox",checked:false,autocomplete:"off"});
  const followRow = el("label",{className:"speech-continuous"},[
    follow,el("span",{textContent:"재생 문단 따라가기"},[
      el("small",{textContent:"강조된 구절이 화면 밖에 있으면 그 위치로 이동합니다."})
    ])
  ]);
  const saved = audioPoint(current);
  const resume = saved && !saved.done ? el("button",{
    type:"button",className:"panel-button audio-resume"
  },["이어듣기 · "+(saved.index+1)+"문단",el("small")]) : null;
  if (resume) resume.onclick = () => {
    panel.close();
    listenParagraph(saved.mode,saved.index,continuous.checked,follow.checked,saved);
  };
  const buttons = speechModes.map(({id,label}) => {
    const button = el("button",{type:"button",className:"panel-button"},[label,el("small")]);
    button.onclick = () => {
      panel.close();
      listenParagraph(id,index,continuous.checked,follow.checked);
    };
    return button;
  });
  const note = el("p",{className:"panel-hint",role:"status"});
  const refresh = el("button",{type:"button",className:"panel-button",textContent:"기기 음성 다시 확인"});
  const status = el("p",{className:"panel-hint",role:"status",
    textContent:"속도와 음성 선택은 이 기기에 자동 저장됩니다."});
  const rate = el("select",{"aria-label":"재생 속도"},speechRates.map(n=>
    el("option",{value:String(n),textContent:n===1 ? "1배 · 기본" : n+"배"})));
  rate.value = String(speechSettings.rate);
  const selectors = {ko:el("select",{"aria-label":"한국어 음성"}),
    orig:el("select",{"aria-label":"중국어 음성"})};
  const row = (title,control)=>el("label",{className:"speech-setting"},[title,control]);
  const settings = el("div",{className:"speech-settings"},[
    row("재생 속도",rate),row("한국어 음성",selectors.ko),row("중국어 음성",selectors.orig),status
  ]);
  function change(field,value) {
    status.textContent = saveSpeechSetting(field,value)
      ? "이 기기에 저장했습니다." : "저장할 수 없어 이 창을 사용하는 동안만 적용됩니다.";
    update();
  }
  rate.onchange = ()=>change("rate",Number(rate.value));
  for (const [field,select] of Object.entries(selectors)) {
    select.onchange = ()=>change(field,select.value);
  }
  function update() {
    const {options,tracks} = speechOptions(paragraph);
    if (resume) {
      const {reason} = resumeOptions(speechOptions(current.paragraphs[saved.index]).options,saved);
      resume.disabled = !!reason;
      const language = saved.field==="orig" ? "한문 원문" : "한글 풀이";
      resume.lastChild.textContent = reason || language + (saved.offset ? " · 듣던 구간부터" : " · 처음부터")
        + (saved.mode==="both" ? " (둘 다)" : "");
    }
    for (const [field,select] of Object.entries(selectors)) {
      const {voices,unavailable} = tracks[field];
      const title = !voices.length ? "기기 음성 없음" : "자동 선택";
      const fallback = unavailable && voices.length
        ? [el("option",{value:speechSettings[field],disabled:true,textContent:"저장 음성 없음 · 자동"})] : [];
      select.replaceChildren(el("option",{value:"",textContent:title}),...fallback,
        ...voices.map(v=>el("option",{value:voiceKey(v),textContent:voiceLabel(v)})));
      select.value = voices.length ? speechSettings[field] : "";
      select.disabled = !voices.length;
    }
    options.forEach(({reason,queue},i) => {
      buttons[i].disabled = !!reason;
      buttons[i].lastChild.textContent = reason || queue.map(t =>
        t.language + " · " + voiceLabel(t.voice)).join(" → ");
    });
    note.textContent = options.some(o => o.queue.some(t => t.text && !t.voice))
      ? "기기 설정에서 필요한 음성을 설치한 뒤 다시 확인해 주세요. 온라인 음성은 사용하지 않습니다."
      : "기기에 설치된 음성만 사용합니다.";
  }
  refresh.onclick = update;
  const hint = saved?.done ? "마지막 문단까지 들었습니다." :
    "재생을 시작하면 경전별로 듣던 구간이 이 기기에 저장됩니다.";
  box.append(autoplay,followRow,resume || el("p",{className:"panel-hint",textContent:hint}),
    el("p",{className:"panel-hint",textContent:"현재 "+(index+1)+"문단에서 듣기"}),
    el("p",{className:"panel-hint",textContent:"한문은 중국어 발음으로 읽습니다. 한국식 한자 독음과 다릅니다."}),
    ...buttons,settings,note,refresh);
  update();
  openPanel((index+1)+"문단 듣기",box);
  const engine = window.speechSynthesis;
  engine?.addEventListener?.("voiceschanged",update);
  panel.addEventListener("close",()=>engine?.removeEventListener?.("voiceschanged",update),{once:true});
}
function finishContinuous() {
  stopNarration(false);
  const stay = el("button",{type:"button",className:"panel-button",textContent:"본문으로 돌아가기"});
  const browse = el("button",{type:"button",className:"panel-button",textContent:"다음 경전 선택"});
  stay.onclick = () => $("panel").close();
  browse.onclick = () => { $("panel").close(); showList(); };
  openPanel("연속 재생 완료",el("div",{},[
    el("p",{className:"panel-hint",textContent:current.title+" 마지막 문단까지 들었습니다."}),
    stay,browse
  ]));
}
function listenParagraph(mode="ko",index,continuous=false,follow=false,resume=null) {
  if (narration) return stopNarration();
  if (!current) return;
  if (index == null) {
    flushPosition();
    index = outlineIndex(passageOutline(current), readingPosition?.anchor?.block ?? 0);
  }
  const paragraph = current.paragraphs[index];
  if (!paragraph) return;
  // Recheck local availability at the user gesture before sending any text.
  const {engine,options} = speechOptions(paragraph);
  const {queue,reason} = resume ? resumeOptions(options,resume) : options.find(o => o.id === mode);
  if (reason) return speechHint(reason);

  const session = narration = {engine,index,mode,continuous,follow,book:current,paused:false,next:speakNext,
    rows:passageOutline(current),
    timeout:90000 / Math.min(1,speechSettings.rate)};
  const fail = session.fail = () => {
    if (session !== narration) return;
    stopNarration();
    toast("음성을 재생하지 못했습니다. 기기 음성을 확인해 주세요.");
  };
  // Bound each utterance, preferring natural breaks within this paragraph.
  let rest = "", voice, field, source;
  function speakNext() {
    if (session !== narration) return;
    if (session.paused) return;
    const retryLength = session.retry?.text.length;
    if (session.retry) {
      rest = session.retry.text + rest;
      voice = session.retry.voice;
      session.retry = null;
    }
    if (!rest) {
      if (!queue.length) {
        if (!session.continuous || current !== session.book || document.visibilityState === "hidden")
          return stopNarration(false);
        const next = session.index + 1;
        if (next >= current.paragraphs.length) return finishContinuous();
        // Check local voices again. Never skip a paragraph or silently change modes.
        const following = speechOptions(current.paragraphs[next]).options.find(o => o.id === mode);
        if (following.reason) {
          stopNarration(false);
          return speechHint((next+1)+"문단 앞에서 연속 재생을 멈췄습니다. "+following.reason);
        }
        queue.push(...following.queue);
        session.index = next;
        speechButton(true,next+1);
      }
      ({text:rest,voice,field} = queue.shift());
      source = current.paragraphs[session.index][field].trimEnd();
      if (resume) {
        rest = source.slice(resume.offset).trimStart();
        resume = null;
      }
    }
    let end = retryLength || Math.min(rest.length, 140);
    if (!retryLength && end < rest.length) {
      const boundary = rest.slice(0,end).search(/\s+\S*$/u);
      if (boundary > 65) end = boundary + 1;
      else if (/[\uD800-\uDBFF]/.test(rest[end-1])) end--;
    }
    try {
      const part = session.part = new window.SpeechSynthesisUtterance(rest.slice(0,end));
      // Use the actual chunk start, including leading whitespace in the source.
      const offset = retryLength ? session.lastOffset : source.length - rest.length;
      session.lastOffset = offset;
      part.onstart = () => {
        if (session !== narration || session.part !== part || session.paused) return;
        checkpointAudio(session,session.index,field,offset);
        markSpokenBlock(session,part,field,offset);
      };
      rest = rest.slice(end).trimStart();
      part.voice = voice;
      part.lang = voice.lang;
      part.rate = speechSettings.rate;
      part.onerror = () => { if (session.part === part) fail(); };
      part.onend = () => {
        if (session !== narration || session.part !== part) return;
        clearTimeout(session.timer);
        session.part = null;
        if (rest) checkpointAudio(session,session.index,field,source.length-rest.length);
        else if (queue.length) checkpointAudio(session,session.index,queue[0].field);
        else checkpointAudio(session,session.index+1,mode==="ko" ? "ko" : "orig");
        if (!rest) clearSpokenBlock(session);
        if (!rest && !queue.length && !session.continuous) return stopNarration(false);
        speakNext();
      };
      session.timer = setTimeout(fail, session.timeout);
      engine.speak(part);
    } catch { fail(); }
  }
  speechButton(true,index+1);
  speakNext();
}

const BACKUP_FORMAT = "sutra-personal-backup";
const inRange = (v,min,max) => Number.isFinite(v) && v>=min && v<=max;
const record = v => v && typeof v==="object" && !Array.isArray(v);
const strings = v => Array.isArray(v) && v.every(x=>typeof x==="string");
const settingChecks = {
  dailyExpanded:v=>typeof v==="boolean",
  [PRESET_KEY]:v=>record(v) && typeof v.active==="string" &&
    (v.active==="personal" || Object.hasOwn(READING_PRESETS,v.active)) && record(v.custom) && Object.entries(v.custom).every(([id,p])=>
      Object.hasOwn(READING_PRESETS,id) && record(p) && settingChecks.fs(p.fs) &&
      settingChecks.theme(p.theme) && settingChecks.readerStyle(p.style)),
  fs:v=>inRange(v,12,42), theme:v=>THEMES.includes(v),
  showHanja:v=>typeof v==="boolean",
  textView:v=>TEXT_VIEWS.includes(v),
  readingMode:v=>["scroll","page"].includes(v),
  librarySort:v=>["default","title","recent","new"].includes(v),
  collapsedGroups:strings,
  readerStyle:v=>record(v) && Object.keys(v).every(k=>Object.hasOwn(STYLE_DEFAULTS,k)) &&
    Object.hasOwn(FONT_FAMILIES,v.family) && ["400","600"].includes(v.weight) &&
    inRange(v.leading,1.2,2.5) && inRange(v.gap,0,2.2) &&
    inRange(v.margin,10,46) && inRange(v.spacing,0,.12),
  [SPEECH_KEY]:v=>record(v) && speechRates.includes(v.rate) &&
    typeof v.ko==="string" && typeof v.orig==="string"
};
function backupRead(key,fallback) {
  const raw=localStorage.getItem(key);
  return raw===null ? fallback : normalizeStored(key,JSON.parse(raw));
}
// Optional v2 provenance: only fingerprints, never duplicate built-in text.
function backupBasis(book) {
  const source=book.source??(book.id.startsWith("my-")?"사용자가 직접 추가한 경전입니다.":"");
  return inkAnchors(book).join("|")+"/"+inkAnchors({paragraphs:[{ko:source}]})[0];
}
// V97 ended after verse two. Verify the exact old text before accepting
// old records, and move its trailing source anchor past the added paragraphs.
const SA379_V98="82-1816724964-0|137-45565225-0|91-3162094718-0|90-1712480383-0|95-2839867741-0|147-683791594-0|192-3262889920-0/317-3279838044-0";
const SA379_ARCHIVE="82-1816724964-0|137-45565225-0|91-3162094718-0|90-1712480383-0|95-2839867741-0|147-683791594-0|192-3262889920-0/135-2553556200-0";
const PAIR_V97="123-3342229824-0|120-177342661-0/203-1052647312-0";
function extendedPair(book) {
  return book?.id==="dhammapada-pair" && book.paragraphs.length>2 &&
    backupBasis({...book,paragraphs:book.paragraphs.slice(0,2),source:book.source?.split("\n")[0]})===PAIR_V97;
}
// Each edition tag describes a prefix, never an index into the latest text.
// Reuse the v2 content identifiers without copying scripture text into storage.
function editionTag(book) {
  const basis=backupBasis(book);
  return [book.paragraphs.length,(book.source||"").length,inkAnchors({paragraphs:[{ko:basis}]})[0]].join(":");
}
// Frozen V98 catalog for untagged positions, plans and audio already on devices.
const V98_EDITIONS = {
  "heart": "10:207:185-2616259165-0",
  "sample-long": "8:17:149-399730032-0",
  "seven-buddhas": "1:101:39-892300461-0",
  "dhammapada-pair": "8:355:150-3911386651-0",
  "diamond-sutra": "5:277:106-2478271077-0",
  "lotus-sutra": "4:386:89-909968298-0",
  "avatamsaka-juelin": "15:434:274-3285867833-0",
  "sam-agama-four-truths": "7:310:135-1393646043-0",
  "vimalakirti-intro": "14:407:260-3523439204-0",
  "amitabha-sutra": "6:256:122-4283159048-0",
  "mahayana-mahaparinirvana": "12:358:221-2715965966-0",
  "sam-agama-anatta": "16:333:282-2027931797-0",
  "ksitigarbha-vow": "17:359:304-2140787991-0",
  "larger-sukhavativyuha": "19:369:334-303094291-0",
  "srimala-sutra": "24:552:427-1007035433-0",
  "contemplation-amitabha": "22:416:393-1614592119-0",
  "perfect-enlightenment-sutra": "18:492:321-4115815866-0",
  "medicine-buddha-vow": "31:377:540-321498418-0",
  "buddha-final-instructions": "24:290:419-313764524-0",
  "forty-two-chapters": "30:662:526-3144538843-0",
  "shurangama-ananda-mind": "15:424:272-1173129477-0",
  "brahmajala-bodhisattva-precepts": "14:316:258-2114453629-0",
  "parents-grace": "21:462:375-3202453320-0",
  "pumenpin": "15:258:272-992315451-0",
  "long-agama-parinirvana": "27:359:476-248811474-0",
  "samantabhadra-vows": "19:277:340-2199369816-0",
  "eight-great-realizations": "24:394:426-310603597-0",
  "platform-sutra": "32:356:560-922675710-0",
  "madhyama-agama-poisoned-arrow": "16:420:287-4049637920-0",
  "lankavatara-sutra": "23:440:407-1081684311-0",
  "tathagatagarbha-sutra": "18:391:321-122394109-0",
  "golden-light-sutra": "29:342:504-3518627959-0"
};
// The archived reconstruction and the full text are distinct books.
const BASE_EDITIONS={
  ...V98_EDITIONS,
  "sam-agama-four-truths":"7:128:135-1945890688-0",
  "sam-agama-379":"25:167:442-1263072117-0"
};
const tagCache=new WeakMap();
function editionFields(book) {
  if(!book?.id || !book.paragraphs || book.id.startsWith("my-")) return {};
  let entry=tagCache.get(book);
  // Catalog refreshes replace book objects; never recalculate the whole text per scroll.
  if(!entry || entry.size!==book.paragraphs.length || entry.source!==book.source) {
    entry={size:book.paragraphs.length,source:book.source,tag:editionTag(book)};
    tagCache.set(book,entry);
  }
  return {edition:entry.tag};
}
function prefixEdition(book,tag) {
  if(typeof tag!=="string" || book.id.startsWith("my-")) return null;
  const [size,length]=tag.split(":").map(Number);
  const source=book.source||"";
  if(!Number.isSafeInteger(size)||size<1||size>book.paragraphs.length ||
     !Number.isSafeInteger(length)||length<0||length>source.length) return null;
  if(length!==source.length && (size===book.paragraphs.length || source[length]!=="\n")) return null;
  const prefix={id:book.id,paragraphs:book.paragraphs.slice(0,size),source:source.slice(0,length)};
  return editionTag(prefix)===tag ? prefix : null;
}
// Older v2 backups already contain all paragraph identifiers and the source identifier.
// Require an exact prefix and unchanged source, or new source lines after the old one.
function backupPrefix(book,basis) {
  if(typeof basis!=="string" || book.id.startsWith("my-")) return null;
  const [body,sourceKey,...rest]=basis.split("/");
  if(rest.length || !sourceKey) return null;
  const size=body.split("|").length;
  if(size>=book.paragraphs.length) return null;
  const source=book.source||"";
  // The source identifier includes the JSON-encoded text length.
  const encodedLength=Number(sourceKey.split("-")[0])-JSON.stringify(["",""]).length;
  if(!Number.isSafeInteger(encodedLength)||encodedLength<0) return null;
  let original;
  try { original=JSON.parse('"'+JSON.stringify(source).slice(1,1+encodedLength)+'"'); }
  catch { return null; }
  if(source!==original && !source.startsWith(original+"\n")) return null;
  const prefix={id:book.id,paragraphs:book.paragraphs.slice(0,size),source:original};
  return backupBasis(prefix)===basis ? prefix : null;
}
function editionFits(book,size,tag) {
  if(!book) return false;
  if(tag!==undefined) return prefixEdition(book,tag)?.paragraphs.length===size;
  if(book.paragraphs.length===size) return true;
  if(!Number.isSafeInteger(size) || size<1 || size>book.paragraphs.length) return false;
  if(size===2 && extendedPair(book)) return true;
  return prefixEdition(book,BASE_EDITIONS[book.id])?.paragraphs.length===size;
}
function blockCount(book) {
  return book.paragraphs.reduce((n,p)=>n+(p.orig?2:1),0);
}
function normalizeStored(key,value,backupEdition=null) {
  if(!value || !/^(readingPosition|bookmarks):/.test(key)) return value;
  const id=key.slice(key.indexOf(":")+1);
  if(id.startsWith("my-")) return value;
  const book=sutras.find(b=>b.id===id);
  if(!book) return value;
  const baseline=BASE_EDITIONS[id];
  const currentTag=editionFields(book).edition;
  function upgrade(item) {
    if(!item?.anchor || item.edition===currentTag) return item;
    let prior=backupEdition;
    if(item.edition!==undefined) prior=prefixEdition(book,item.edition);
    else if(!item.pairExtended && extendedPair(book)) prior=backupPrefix(book,PAIR_V97);
    else if(!prior && baseline!==currentTag) prior=prefixEdition(book,baseline);
    if(!prior || prior.paragraphs.length>=book.paragraphs.length) return item;
    const anchor=item.anchor.block===blockCount(prior) && prior.source
      ? {...item.anchor,block:blockCount(book)} : item.anchor;
    // Force logical restoration even if the screen geometry is unchanged.
    return {...item,anchor,edition:currentTag,...(item.layout?{layout:""}:{})};
  }
  return Array.isArray(value)?value.map(upgrade):upgrade(value);
}
function backupFileInfo(data) {
  const date=typeof data.createdAt==="string"?new Date(data.createdAt):null;
  return "백업 형식 v"+data.version+(typeof data.appVersion==="string"&&/^v\d+$/.test(data.appVersion)?" · 앱 "+data.appVersion:"")+
    (date&&Number.isFinite(date.getTime())?" · 생성 "+date.toLocaleString("ko-KR"):"");
}
function fullBackup() {
  const read=backupRead;
  const personal=read("mySutras",[]), folders=read("myFolders",[]);
  const settings={};
  for (const key of Object.keys(settingChecks)) {
    const value=read(key);
    if(value!==undefined) settings[key]=value;
  }
  const known=[...sutras.filter(s=>!s.id.startsWith("my-")),...personal];
  const catalogBasis=Object.fromEntries(known.map(book=>[book.id,backupBasis(book)]));
  const ids=new Set(known.map(s=>s.id));
  // Include progress for built-ins even when their catalog is temporarily offline.
  for(let i=0;i<localStorage.length;i++) {
    const id=localStorage.key(i)?.match(/^(?:readingPosition|scroll|bookmarks|highlights|memos|audioPosition):(.+)$/)?.[1];
    if(id && !id.startsWith("my-")) ids.add(id);
  }
  const books=[];
  for(const id of ids) {
    const position=read(POSITION_PREFIX+id), scroll=read("scroll:"+id);
    const bookmarks=read("bookmarks:"+id,[]);
    const audio=unsavedAudio.get(AUDIO_PREFIX+id) || read(AUDIO_PREFIX+id);
    const highlights=read("highlights:"+id,[]);
    const memos=read("memos:"+id,[]);
    if(position || scroll!=null || bookmarks.length || audio || highlights.length || memos.length)
      books.push({id,position,scroll,bookmarks,audio,highlights,memos});
  }
  const version=$("app-version")?.textContent;
  return {format:BACKUP_FORMAT,version:2,createdAt:new Date().toISOString(),
    ...(/^v\d+$/.test(version||"")?{appVersion:version}:{}),catalogBasis,personal,folders,plans:readPlans(),history:readReadingHistory(),
    favorites:read("favorites",[]),recent:read("recentSutras",[]),last:read("last",null),settings,books};
}
function checkBackup(ok) {
  if(!ok) throw Error("백업 파일의 항목이나 버전을 확인해 주세요.");
}
function restorePlan(data) {
  checkBackup(data?.format===BACKUP_FORMAT && [1,2].includes(data.version) &&
    Array.isArray(data.personal) && Array.isArray(data.folders));
  const changes=[], before=new Map();
  function read(key,fallback) {
    const raw=localStorage.getItem(key);
    before.set(key,raw);
    return raw===null ? fallback : normalizeStored(key,JSON.parse(raw));
  }
  function put(key,value) {
    const raw=JSON.stringify(value);
    if(raw!==before.get(key)) changes.push({key,raw});
  }
  const folders=read("myFolders",[]), personal=read("mySutras",[]);
  const counts={folders:0,personal:0,favorites:0,positions:0,audio:0,marks:0,reviews:0,highlights:0,memos:0,plans:0,history:0,settings:0,recent:0,last:0,skipped:0};
  const known=new Map([...sutras.filter(s=>!s.id.startsWith("my-")),...personal].map(s=>[s.id,s]));
  const seen=new Set(), blocked=new Set(), issues=new Set();
  const issue=(id,reason)=>issues.add((known.get(id)?.title||id)+" · "+reason);
  for(const f of data.folders) {
    checkBackup(typeof f?.id==="string" && f.id.startsWith("folder-") && !seen.has(f.id) &&
      typeof f.name==="string" && f.name.trim());
    seen.add(f.id);
    const existing=folders.find(x=>x.id===f.id);
    if(!existing) { folders.push({id:f.id,name:f.name});counts.folders++; }
    else if(existing.name!==f.name) {blocked.add(f.id);counts.skipped++;issues.add(f.name+" · 같은 ID의 폴더 이름이 달라 기기 폴더 유지");}
  }
  for(const s of data.personal) {
    checkBackup(typeof s?.id==="string" && s.id.startsWith("my-") && !seen.has(s.id) &&
      typeof s.title==="string" && s.title.trim() && Array.isArray(s.paragraphs) && s.paragraphs.length &&
      s.paragraphs.every(p=>typeof p?.ko==="string" && (p.orig==null || typeof p.orig==="string")));
    seen.add(s.id);
    const existing=known.get(s.id);
    if(existing) {
      if(existing.paragraphs.length!==s.paragraphs.length || existing.paragraphs.some((p,i)=>
        p.ko!==s.paragraphs[i].ko || (p.orig||"")!==(s.paragraphs[i].orig||""))) {
        issue(s.id,"개인 경전 본문이 달라 기기 자료 유지");
        blocked.add(s.id);counts.skipped++;
      }
      continue;
    }
    const book={id:s.id,title:s.title,group:"내 경전",
      subtitle:typeof s.subtitle==="string"?s.subtitle:s.paragraphs.length+"개 문단",
      source:typeof s.source==="string"?s.source:"사용자가 직접 추가한 경전입니다.",
      folderId:!blocked.has(s.folderId)&&folders.some(f=>f.id===s.folderId)?s.folderId:null,
      paragraphs:s.paragraphs.map(p=>({ko:p.ko,...(p.orig?{orig:p.orig}:{})}))};
    personal.push(book);known.set(book.id,book);counts.personal++;
    if(s.folderId && !book.folderId) issue(book.id,"원래 폴더와 연결할 수 없어 미분류로 추가");
  }
  if(counts.folders) put("myFolders",folders);
  if(counts.personal) put("mySutras",personal);
  const plan={changes,before,counts,personal,issues,pendingAudio:new Map(),catalogSnapshot:new Map()};
  if(data.version===1) return plan;
  checkBackup(strings(data.favorites) && strings(data.recent) && (data.last===null||typeof data.last==="string") &&
    record(data.settings) && Array.isArray(data.books));
  const usable=id=>known.has(id)&&!blocked.has(id);
  const basis=data.catalogBasis;
  checkBackup(basis===undefined || (record(basis)&&Object.values(basis).every(v=>typeof v==="string"&&v.length>0)));
  counts.unmatched=0;
  // Old v2 files remain compatible; new exports must match the same content.
  const matches=new Map(), prefixes=new Map();
  plan.prefixes=prefixes;
  function compatible(id) {
    if(!usable(id)) {
      if(!known.has(id)) issue(id,"기기에 해당 경전이 없어 기록 제외");
      return false;
    }
    if(!matches.has(id)) {
      const currentBasis=backupBasis(known.get(id));
      if(!id.startsWith("my-")) plan.catalogSnapshot.set(id,currentBasis);
      let saved=basis && Object.hasOwn(basis,id) ? basis[id] : null;
      if(id==="sam-agama-four-truths" && saved===SA379_V98) saved=SA379_ARCHIVE;
      const prefix=saved && saved!==currentBasis ? backupPrefix(known.get(id),saved) : null;
      if(prefix) prefixes.set(id,prefix);
      matches.set(id,basis===undefined || saved===currentBasis || !!prefix);
    }
    if(matches.get(id)) return true;
    issue(id,Object.hasOwn(basis,id)?"본문·풀이 또는 출처가 달라 기록 제외":"백업에 본문 식별값이 없어 기록 제외");
    counts.unmatched++;
    return false;
  }
  if(data.history!==undefined){
    checkBackup(validReadingHistory(data.history));
    const items=read(HISTORY_KEY,[]);
    checkBackup(validReadingHistory(items));
    const map=new Map(items.map(r=>[JSON.stringify([r.book,r.day]),r]));
    for(const r of data.history){
      if(!compatible(r.book)){counts.skipped++;continue;}
      const key=JSON.stringify([r.book,r.day]),old=map.get(key);
      if(!old || old.progress<r.progress){map.set(key,{book:r.book,day:r.day,progress:r.progress});counts.history++;}
    }
    if(counts.history) put(HISTORY_KEY,[...map.values()]);
  }
  if(data.plans!==undefined) {
    checkBackup(Array.isArray(data.plans)&&data.plans.every(validPlan));
    const items=read(PLAN_KEY,[]);
    checkBackup(Array.isArray(items)&&items.every(validPlan));
    for(const original of data.plans) {
      if(!compatible(original.book)) {counts.skipped++;continue;}
      const prefix=prefixes.get(original.book);
      const p=prefix && original.edition===undefined && original.size===prefix.paragraphs.length
        ? {...original,...editionFields(prefix)} : original;
      if(!editionFits(known.get(p.book),p.size,p.edition)) {counts.skipped++;continue;}
      const old=items.find(x=>planKey(x)===planKey(p));
      if(!old) {items.push(p);counts.plans++;continue;}
      if(old.size!==p.size) {counts.skipped++;continue;}
      const added=p.done.filter(d=>!old.done.includes(d));
      if(added.length) {old.done.push(...added);counts.plans++;}
    }
    if(counts.plans) put(PLAN_KEY,items);
  }
  for(const [key,ids] of [["favorites",data.favorites],["recentSutras",data.recent]]) {
    const old=read(key,[]), added=[...new Set(ids)].filter(id=>!old.includes(id));
    const valid=added.filter(usable);
    counts.skipped+=added.length-valid.length;
    if(key==="favorites") counts.favorites=valid.length;
    else counts.recent=valid.length;
    if(valid.length) put(key,old.concat(valid));
  }
  if(data.last && usable(data.last) && !read("last",null)) {put("last",data.last);counts.last++;}
  for(const [key,validate] of Object.entries(settingChecks)) {
    if(!Object.hasOwn(data.settings,key)) continue;
    const value=data.settings[key];
    checkBackup(validate(value));
    const old=read(key);
    if(key===PRESET_KEY && old===undefined && ["fs","theme","readerStyle"].some(k=>read(k)!==undefined)) {
      put(key,{...value,active:"personal"});counts.settings++;
    } else if(old===undefined) {put(key,value);counts.settings++;}
    else if(JSON.stringify(old)!==JSON.stringify(value)) counts.skipped++;
  }
  const handled=new Set();
  for(const row of data.books) {
    checkBackup(typeof row?.id==="string" && !handled.has(row.id) && Array.isArray(row.bookmarks));
    const {id,scroll}=row;
    handled.add(id);
    if(!compatible(id)) {counts.skipped++;continue;}
    const book=known.get(id),prefix=prefixes.get(id);
    const position=normalizeStored(POSITION_PREFIX+id,row.position,prefix);
    const audio=prefix && row.audio?.edition===undefined && row.audio?.count===prefix.paragraphs.length
      ? {...row.audio,...editionFields(prefix)} : row.audio;
    const blocks=book.paragraphs.flatMap(p=>p.orig?[p.ko,p.orig]:[p.ko]);
    if(book.source) blocks.push(book.source);
    const validAnchor=a=>Number.isInteger(a?.block)&&inRange(a.block,0,blocks.length-1)&&
      Number.isInteger(a.offset)&&inRange(a.offset,0,blocks[a.block].length);
    if(position!=null || scroll!=null) {
      const old=read(POSITION_PREFIX+id), legacy=read("scroll:"+id);
      const valid=!position || (position.id===id && ["scroll","page"].includes(position.mode) &&
        inRange(position.offset,0,Number.MAX_SAFE_INTEGER) && validAnchor(position.anchor) &&
        inRange(position.progress,0,1));
      if(!valid || (scroll!=null&&!inRange(scroll,0,Number.MAX_SAFE_INTEGER))) counts.skipped++;
      else if(old!=null || legacy!=null) {
        if((position && JSON.stringify(position)!==JSON.stringify(old)) ||
           (scroll!=null && scroll!==legacy)) counts.skipped++;
      }
      else {
        if(position) put(POSITION_PREFIX+id,position);
        if(scroll!=null) put("scroll:"+id,scroll);
        counts.positions++;
      }
    }
    if(audio) {
      const key=AUDIO_PREFIX+id;
      const pending=unsavedAudio.get(key);
      const saved=read(key);
      plan.pendingAudio.set(key,JSON.stringify(pending??null));
      const existing=pending || saved;
      if(!audioPoint(book,audio)) counts.skipped++;
      else if(existing!=null) {
        if(JSON.stringify(audio)!==JSON.stringify(existing)) counts.skipped++;
      }
      else {put(key,audio);counts.audio++;}
    }
    if(row.memos!==undefined) {
      const key="memos:"+id, items=read(key,[]);
      checkBackup(Array.isArray(row.memos) && Array.isArray(items) && items.every(validMemo));
      const saved=new Map(items.map(m=>[m.anchor,m.text])), initial=items.length;
      for(const m of row.memos) {
        checkBackup(validMemo(m));
        const {anchor,text,updated}=m;
        if(saved.has(anchor)) {
          if(saved.get(anchor)!==text) {counts.skipped++;issue(id,"같은 문단의 기기 메모 유지");}
          continue;
        }
        items.push({anchor,text,updated});
        saved.set(anchor,text);
        counts.memos++;
      }
      if(items.length!==initial) put(key,items);
    }
    if(row.highlights!==undefined) {
      checkBackup(Array.isArray(row.highlights));
      const key="highlights:"+id, items=read(key,[]);
      checkBackup(Array.isArray(items) && items.every(validInk));
      const anchors=new Set(inkAnchors(book));
      const saved=new Map(items.map(m=>[m.anchor,m.color]));
      const initial=items.length;
      for(const item of row.highlights) {
        checkBackup(validInk(item));
        const {anchor,color}=item;
        if (!anchors.has(anchor)) {counts.skipped++;continue;}
        if (saved.has(anchor)) {
          if (saved.get(anchor)!==color) {counts.skipped++;issue(id,"같은 문단의 기기 형광펜 유지");}
          continue;
        }
        items.push({anchor,color});
        saved.set(anchor,color);
        counts.highlights++;
      }
      if (items.length!==initial) put(key,items);
    }
    const key="bookmarks:"+id, list=read(key,[]), initial=list.length, reviewsBefore=counts.reviews;
    for(const mark of normalizeStored(key,row.bookmarks,prefix)) {
      checkBackup(typeof mark?.id==="string" && typeof mark.snippet==="string" && Number.isFinite(mark.date));
      checkBackup(mark.reviewedDay===undefined || (Number.isInteger(mark.reviewedDay) && inRange(mark.reviewedDay,0,100000)));
      checkBackup((mark.name===undefined || typeof mark.name==="string") &&
        (mark.color===undefined || mark.color==="" || (typeof mark.color==="string" && Object.hasOwn(INK,mark.color))));
      if(!validAnchor(mark.anchor)) {counts.skipped++;continue;}
      const same=list.find(x=>x.anchor.block===mark.anchor.block && x.anchor.offset===mark.anchor.offset);
      if(same) {
        if(mark.reviewedDay>(same.reviewedDay??-1)) {
          same.reviewedDay=mark.reviewedDay;
          counts.reviews++;
        }
        if((mark.name && mark.name!==same.name) || (mark.color && mark.color!==same.color)) {counts.skipped++;issue(id,"같은 위치의 기기 책갈피 이름·색 유지");}
        continue;
      }
      let markId=mark.id;
      while(list.some(x=>x.id===markId)) markId+="-copy";
      list.push({...mark,id:markId});counts.marks++;
    }
    if(list.length!==initial || counts.reviews!==reviewsBefore) put(key,list);
  }
  return plan;
}
function applyBackup({changes,before,pendingAudio=new Map(),catalogSnapshot=new Map()}) {
  const catalog=new Map(sutras.map(b=>[b.id,b]));
  for(const [id,basis] of catalogSnapshot) if(!catalog.has(id) || backupBasis(catalog.get(id))!==basis)
    throw Error("경전 내용이 변경되었습니다. 파일을 다시 선택해 주세요.");
  const written=[];
  for(const [key,raw] of pendingAudio) if(JSON.stringify(unsavedAudio.get(key)??null)!==raw)
    throw Error("이어듣기 기록이 변경되었습니다. 파일을 다시 선택해 주세요.");
  for(const [key,raw] of before) if(localStorage.getItem(key)!==raw)
    throw Error("서재가 변경되었습니다. 파일을 다시 선택해 주세요.");
  try {
    for(const change of changes) {
      localStorage.setItem(change.key,change.raw);
      written.push(change);
    }
  } catch {
    for(const {key,raw} of written.reverse()) {
      if(localStorage.getItem(key)!==raw) continue;
      const previous=before.get(key);
      if(previous===null) localStorage.removeItem(key);
      else localStorage.setItem(key,previous);
    }
    throw Error("복원하지 못했습니다. 기기의 저장 공간을 확인해 주세요.");
  }
}
function exportBackup() {
  try {
    const data=fullBackup();
    restorePlan(data);
    downloadText("경전-전체백업-v2-"+data.createdAt.replace(/[:.]/g,"-")+".json",JSON.stringify(data),"application/json");
  } catch { alert("전체 백업을 만들지 못했습니다. 기기 저장소와 서재 데이터를 확인해 주세요."); }
}
async function restoreBackup(file) {
  try {
    const data=JSON.parse(await file.text());
    const plan=restorePlan(data), c=plan.counts;
    const summary=el("div",{className:"backup-preview"});
    const hint=textContent=>el("p",{className:"panel-hint",textContent});
    summary.append(hint(backupFileInfo(data)));
    if(data.version===2) summary.append(hint(data.catalogBasis===undefined?"이전 v2 백업은 본문 식별값이 없어 위치·문단 호환성만 확인합니다.":"본문 식별값이 일치하지 않는 읽기·학습 기록 "+c.unmatched+"건은 제외합니다. 원본 백업은 변경하지 않습니다."));
    if(plan.prefixes?.size) summary.append(hint("증보된 경전 "+plan.prefixes.size+"편의 기존 본문과 출처를 확인했습니다. 이전 독서 기록과 계획은 원래 범위로 복원합니다."));
    if(plan.issues.size) {
      const details=el("details",{className:"easy-guide"},[
        el("summary",{textContent:"복원 전 확인할 내용 · "+plan.issues.size+"가지"})]);
      for(const reason of plan.issues) details.append(hint(reason));
      summary.append(details);
    }
    summary.append(hint(data.version===1?"이전 형식의 파일에는 개인 경전과 폴더만 들어 있습니다.":"전체 백업 v2에서 추가하거나 갱신할 항목입니다."));
    for(const [label,count] of [["개인 경전",c.personal],["폴더",c.folders],["즐겨찾기",c.favorites],
      ["최근 읽기",c.recent],["마지막 경전",c.last],["읽기 위치",c.positions],["이어듣기",c.audio],["책갈피",c.marks],["책갈피 복습 갱신",c.reviews],["형광펜",c.highlights],["개인 메모",c.memos],["읽기 계획",c.plans],["독서 기록",c.history],["설정",c.settings]]) {
      summary.append(el("div",{className:"backup-line"},[label,el("strong",{textContent:String(count)})]));
    }
    summary.append(hint("같은 경전의 진도와 설정은 이 기기 값을 유지합니다. 즐겨찾기·책갈피·형광펜은 합치고 같은 문단은 기기 색과 메모를 유지합니다. 충돌 또는 호환되지 않는 항목 "+c.skipped+"건은 제외합니다."));
    const apply=el("button",{type:"button",className:"panel-button",disabled:!plan.changes.length,
      textContent:plan.changes.length?"기존 서재에 병합 복원":"새로 추가할 자료가 없습니다"});
    apply.onclick=()=>{
      try {applyBackup(plan);} catch(e) {alert(e.message);return;}
      sutras=sutras.filter(s=>!s.id.startsWith("my-")).concat(plan.personal);
      Object.assign(speechSettings,readSpeechSettings());
      librarySort=store.get("librarySort","default");
      $("panel").close();libraryTab="all";libraryQuery="";applySettings();showList();toast("백업을 서재에 병합했습니다.");
    };
    const cancel=el("button",{type:"button",className:"panel-button",textContent:"취소"});
    cancel.onclick=showSettings;
    summary.append(apply,cancel);
    if(!current) openPanel("복원 미리보기",summary);
  } catch(e) {alert(e instanceof SyntaxError?"올바른 JSON 백업 파일을 선택해 주세요.":e.message);}
}

function studyEntries(books) {
  const entries=[];
  for(const book of books) {
    const colors=inkMap(book), notes=memoList(book);
    const marks=bookmarkEntries([book],"","","position");
    if(!colors.size && !notes.length && !marks.length) continue;
    const rows=passageOutline(book);
    const byAnchor=new Map(inkAnchors(book).map((key,i)=>[key,rows[i]]));
    const byBlock=new Map();
    for(const row of rows) {
      byBlock.set(row.ko,row);
      if(row.orig!==null) byBlock.set(row.orig,row);
    }
    const group=[];
    function add(kind,row,body,color="",mark=null) {
      const p=book.paragraphs[row?.number-1];
      const place=row?row.number+"문단":mark?"출처":"연결된 문단 없음";
      const title=[book.title,place,kind,INK[color]].filter(Boolean).join(" · ");
      const fields=[title,body,mark?.snippet,p?.ko,p?.orig].filter(Boolean);
      group.push({book,kind,row,mark,color,title,body,paragraph:p,
        search:fields.join("\n").normalize().toLowerCase()});
    }
    for(const [anchor,color] of colors) add("형광펜",byAnchor.get(anchor),"",color);
    for(const {mark,color} of marks) add("책갈피",byBlock.get(mark.anchor.block),mark.name||"",color,mark);
    for(const memo of notes) add("메모",byAnchor.get(memo.anchor),memo.text);
    group.sort((a,b)=>(a.row?.number??Infinity)-(b.row?.number??Infinity));
    entries.push(...group);
  }
  return entries;
}
function filterStudy(entries,id,kind,query) {
  const term=query.trim().normalize().toLowerCase();
  return entries.filter(e=>(!id||e.book.id===id) && (!kind||e.kind===kind) && e.search.includes(term));
}
function studyText(entries) {
  const parts=entries.map(({title,paragraph,mark,body,kind})=>{
    const lines=[title];
    if(paragraph?.orig) lines.push("[원문] "+paragraph.orig);
    if(paragraph?.ko) lines.push("[한글 풀이] "+paragraph.ko);
    if(mark?.snippet) lines.push("[책갈피 구절] "+mark.snippet);
    if(body) lines.push((kind==="메모"?"[개인 메모] ":"[책갈피 이름] ")+body);
    return lines.join("\n");
  });
  return "\uFEFF나의 학습노트 · "+entries.length+"건\n\n"+parts.join("\n\n")+"\n";
}
function showStudy() {
  const entries=studyEntries(sutras);
  const search=el("input",{type:"search",className:"panel-search",placeholder:"경전 · 구절 · 메모 검색",
    "aria-label":"학습노트 검색",autocomplete:"off",spellcheck:false});
  const scope=el("select",{"aria-label":"학습노트 경전"});
  const kind=el("select",{"aria-label":"기록 종류"});
  const option=(value,textContent)=>el("option",{value,textContent});
  scope.append(option("","전체 경전"));
  for(const book of new Set(entries.map(e=>e.book))) scope.append(option(book.id,book.title));
  kind.append(option("","전체 기록"));
  for(const name of ["형광펜","책갈피","메모"]) kind.append(option(name,name));
  const count=el("span",{role:"status"});
  const save=el("button",{type:"button",textContent:"텍스트 저장"});
  const list=el("div"), more=el("button",{type:"button",className:"panel-button",textContent:"더 보기"});
  const box=el("div",{className:"study"},[search,el("div",{className:"mark-controls"},[scope,kind]),
    el("div",{className:"study-summary"},[count,save]),
    el("small",{textContent:"검색 결과 전체를 TXT로 저장합니다. 개인 메모가 포함될 수 있습니다."}),list,more]);
  let results=[],shown=0;
  function batch() {
    for(const item of results.slice(shown,shown+30)) {
      const {book,row,mark,title,color,body}=item;
      const card=el("button",{type:"button",className:"panel-button",disabled:!mark&&!row},[
        el("strong",{textContent:title})]);
      paintInk(card,color);
      if(mark?.snippet || row) card.append(el("small",{textContent:mark?.snippet||row.preview}));
      if(body) card.append(el("span",{textContent:body}));
      card.onclick=()=>{
        if(mark) return openBookmark(item);
        if(!row) return;
        openSutra(book.id);
        const block=textView==="orig"?row.orig??row.ko:row.ko;
        jumpToAnchor({block,offset:0});
        markParagraph(block);
      };
      list.append(card);
      shown++;
    }
    more.hidden=shown>=results.length;
  }
  function render() {
    results=filterStudy(entries,scope.value,kind.value,search.value);
    shown=0;
    list.replaceChildren();
    count.textContent=results.length+"건";
    save.disabled=!results.length;
    if(!results.length) list.append(el("p",{className:"panel-hint",textContent:entries.length?
      "일치하는 기록이 없습니다.":"읽기 화면에서 책갈피를 저장하거나 목차에서 형광펜과 메모를 사용해 보세요."}));
    batch();
  }
  search.oninput=scope.onchange=kind.onchange=render;
  more.onclick=batch;
  save.onclick=()=>{
    if(!results.length) return;
    try {downloadText("나의-학습노트-"+results.length+"건.txt",studyText(results));}
    catch {alert("파일을 저장하지 못했습니다. 브라우저의 다운로드 설정을 확인해 주세요.");}
  };
  render();
  openPanel("나의 학습노트",box);
}

function bookmarkEntries(books,scope="",query="",order="recent") {
  const term=query.trim().normalize().toLowerCase(), rows=[];
  for(const book of books) {
    if(scope && scope!==book.id) continue;
    const list=bookmarks(book.id);
    if(!Array.isArray(list) || !list.length) continue;
    const fields=[...searchFields(book,"all",true)];
    for(const mark of list) {
      const anchor=mark?.anchor, field=fields[anchor?.block];
      if(!Number.isInteger(anchor?.block) || !field || !Number.isInteger(anchor.offset) ||
         anchor.offset<0 || anchor.offset>field[0].length) continue;
      const color=Object.hasOwn(INK,mark.color)?mark.color:"";
      const label=field[1];
      if(![book.title,mark.name,mark.snippet,INK[color],label].some(v=>
        String(v??"").normalize().toLowerCase().includes(term))) continue;
      rows.push({book,mark,label,color});
    }
  }
  return rows.sort((a,b)=>{
    const first=a.mark,second=b.mark;
    if(order==="position") return a.book.title.localeCompare(b.book.title,"ko") ||
      first.anchor.block-second.anchor.block || first.anchor.offset-second.anchor.offset;
    if(order==="name") return (first.name||first.snippet).localeCompare(second.name||second.snippet,"ko");
    return order==="oldest"?first.date-second.date:second.date-first.date;
  });
}
function updateBookmark(book,mark,changes) {
  const key="bookmarks:"+book.id,list=backupRead(key,[]);
  const index=list.findIndex(item=>item.id===mark.id && JSON.stringify(item)===JSON.stringify(mark));
  if(index<0) throw Error("stale bookmark");
  if(changes) {
    const name=changes.name.trim().slice(0,60), color=changes.color;
    if(color && !Object.hasOwn(INK,color)) throw Error("invalid color");
    list[index]={...list[index],name,color};
  } else list.splice(index,1);
  store.set(key,list);
}
function openBookmark({book,mark}) {
  if(current?.id!==book.id) openSutra(book.id);
  if(current?.id===book.id) jumpToAnchor(mark.anchor);
}
function editBookmark({book,mark,color},back) {
  const name=el("input",{type:"text",className:"panel-search",maxLength:60,value:mark.name||"",
    placeholder:"책갈피 이름 (선택)","aria-label":"책갈피 이름"});
  const palette=el("div",{className:"ink-tools mark-colors",role:"group","aria-label":"책갈피 색상"});
  for(const [key,label] of [["","기본"],...Object.entries(INK)]) {
    const button=el("button",{type:"button",textContent:label,"aria-pressed":String(color===key)});
    paintInk(button,key);
    button.onclick=()=>{
      color=key;
      for(const option of palette.children) option.setAttribute("aria-pressed",String(option===button));
    };
    palette.append(button);
  }
  const error=el("p",{role:"alert"});
  function commit(changes) {
    try {updateBookmark(book,mark,changes);}
    catch {error.textContent="저장하지 못했습니다. 목록을 다시 열고 기기 저장 공간을 확인해 주세요.";return;}
    back();
  }
  const remove=el("button",{type:"button",className:"mark-delete",textContent:"책갈피 삭제"});
  remove.onclick=()=>{if(confirm("이 책갈피를 삭제할까요?")) commit(null);};
  const cancel=el("button",{type:"button",textContent:"취소"});
  cancel.onclick=back;
  const save=el("button",{type:"submit",textContent:"저장"});
  const form=el("form",{className:"mark-edit"},[el("strong",{textContent:book.title}),
    el("p",{textContent:mark.snippet}),name,palette,error,
    el("div",{className:"import-actions"},[cancel,save]),remove]);
  form.onsubmit=e=>{e.preventDefault();commit({name:name.value,color});};
  openPanel("책갈피 편집",form);
  name.focus();
}
function showBookmarks() {
  const search=el("input",{type:"search",className:"panel-search",placeholder:"이름 · 경전 · 구절 · 색 검색","aria-label":"책갈피 검색"});
  const scope=el("select",{"aria-label":"책갈피 경전 선택"});
  scope.append(el("option",{value:"",textContent:"전체 경전"}));
  for(const book of sutras) if(book===current || bookmarks(book.id)?.length)
    scope.append(el("option",{value:book.id,textContent:book.title}));
  scope.value=current?.id||"";
  const sort=el("select",{"aria-label":"책갈피 정렬"});
  for(const [value,textContent] of [["recent","최신순"],["oldest","오래된순"],["position","경전·위치순"],["name","이름순"]])
    sort.append(el("option",{value,textContent}));
  const count=el("p",{className:"ink-status",role:"status"}), results=el("div");
  const box=el("div",{},[search,el("div",{className:"mark-controls"},[scope,sort]),count,results]);
  function render() {
    const rows=bookmarkEntries(sutras,scope.value,search.value,sort.value);
    count.textContent=rows.length?"책갈피 "+rows.length+"개":search.value.trim()?"일치하는 책갈피가 없습니다.":
      "책갈피가 없습니다. 읽기 화면에서 ＋ 책갈피를 눌러 저장하세요.";
    results.replaceChildren();
    for(const row of rows) {
      const {book,mark,label,color}=row;
      const jump=el("button",{type:"button",className:"panel-button"},[
        el("strong",{textContent:mark.name||book.title}),
        el("small",{textContent:[mark.name?book.title:"",label,INK[color],new Date(mark.date).toLocaleDateString("ko-KR")].filter(Boolean).join(" · ")}),
        el("span",{textContent:mark.snippet})]);
      paintInk(jump,color);
      jump.onclick=()=>openBookmark(row);
      const edit=el("button",{type:"button",className:"panel-button",textContent:"편집",
        "aria-label":(mark.name||book.title)+" "+label+" 편집"});
      edit.onclick=()=>{
        const top=$("panel").scrollTop;
        editBookmark(row,()=>{render();openPanel("책갈피 목록",box);$("panel").scrollTop=top;});
      };
      results.append(el("div",{className:"bookmark-row"},[jump,edit]));
    }
  }
  search.oninput=scope.onchange=sort.onchange=render;
  render();
  openPanel("책갈피 목록",box);
}

function restartFromBeginning() {
  beginReadingFromPreview();
  try { store.set("scroll:" + current.id, 0); }
  catch { toast("처음으로 이동합니다. 저장 공간이 부족하거나 저장이 제한되어 위치가 유지되지 않을 수 있습니다."); }
  restorePosition({ id: current.id, mode: readingMode(), offset: 0,
    anchor: { block: 0, offset: 0 }, layout: layoutKey() });
}

function rotationChanged() {
  swipeStart=null;
  progressDragging=false;
  if (!current) return;
  scheduleLayoutRestore();
  // WebKit can finalize visual viewport and safe area after orientationchange.
  clearTimeout(rotationTimer);
  const book=current;
  rotationTimer=setTimeout(()=>{
    if(current===book) scheduleLayoutRestore();
  },350);
}
let rotationTimer;
let swipeStart = null;
document.addEventListener("touchcancel", () => { swipeStart = null; }, { passive:true });
$("listen").onclick = chooseSpeech;
$("audio-toggle").onclick = toggleNarration;
$("audio-follow").onclick = toggleFollow;
$("audio-prev").onclick = () => moveNarration(-1);
$("audio-next").onclick = () => moveNarration(1);
window.addEventListener("pagehide", () => stopNarration());
document.addEventListener("wheel",event=>{
  if(current && !$("panel").open && (event.deltaX || event.deltaY)) noteReadingInput();
},{passive:true});
document.addEventListener("touchmove",event=>{
  if(!swipeStart || event.touches.length!==1 || !current || $("panel").open) return;
  const touch=event.touches[0];
  const distance=readingMode()==="page" ? touch.clientX-swipeStart.x : touch.clientY-swipeStart.y;
  if(Math.abs(distance)>4) noteReadingInput();
},{passive:true});
document.addEventListener("touchstart", (event) => {
  if (!current || !$("app").contains(event.target) || event.touches.length !== 1) {
    swipeStart = null;
    return;
  }
  const touch = event.touches[0];
  swipeStart = { width:window.innerWidth, x: touch.clientX, y: touch.clientY, left: $("app").scrollLeft };
}, { passive: true });

document.addEventListener("touchend", (event) => {
  if (!current || !swipeStart || swipeStart.width!==window.innerWidth || event.changedTouches.length !== 1) {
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
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.25 && Math.abs(dy) < 90 && !window.getSelection()?.toString()) {
      stopNarration();
      noteReadingInput();
      const target = pageStep(startLeft, dx < 0 ? 1 : -1);
      $("app").scrollTo({ left: target, behavior: readerScrollBehavior() });
    }
    return;
  }
  if (startedAtLeftEdge && dx >= 90 && Math.abs(dy) <= 70 && !window.getSelection()?.toString()) showList();
}, { passive: true });

document.addEventListener("keydown",event=>{
  if(!current || $("panel").open || event.altKey || event.ctrlKey || event.metaKey) return;
  if(event.key==="Escape" && document.body.classList.contains("focus-mode")) {
    event.preventDefault();setFocus(false);return;
  }
  if(/INPUT|TEXTAREA|SELECT|BUTTON/.test(event.target.tagName)) return;
  if(["ArrowUp","ArrowDown","PageUp","PageDown","Home","End"," "].includes(event.key)) noteReadingInput();
  if(readingMode()==="page" && ["ArrowLeft","ArrowRight","PageUp","PageDown"].includes(event.key)) {
    event.preventDefault();movePage(["ArrowLeft","PageUp"].includes(event.key)?-1:1);
  }
});
window.addEventListener("scroll", () => onReadingScroll("scroll"), { passive: true });
$("app").addEventListener("scroll", () => onReadingScroll("page"), { passive: true });
window.addEventListener("resize", scheduleLayoutRestore);
window.addEventListener("orientationchange", rotationChanged);
if (window.visualViewport) window.visualViewport.addEventListener("resize", scheduleLayoutRestore);
if ("ResizeObserver" in window) {
  const observer = new ResizeObserver(scheduleLayoutRestore);
  observer.observe($("font-tools"));
  observer.observe($("app"));
  observer.observe($("bar"));
  observer.observe($("reader-dock"));
  observer.observe($("focus-exit"));
}
window.addEventListener("pagehide", flushPosition);
window.addEventListener("pageshow", scheduleLayoutRestore);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { stopNarration(); flushPosition(); }
  else {scheduleLayoutRestore();updateDaily();}
});
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

$("back").onclick = showList;
$("reader-back").onclick = showList;
$("text-view").onchange = event=>changeTextView(event.target.value);
$("reading-options").onclick = showSettings;
$("dock-settings").onclick = showSettings;
$("focus-toggle").onclick = () => setFocus(true);
$("focus-exit").onclick = () => setFocus(false);
$("reader-progress").addEventListener("input", () => {
  progressDragging = true;
  const percent = Math.round(Number($("reader-progress").value) / 10) + "%";
  $("progress-label").textContent = percent;
  $("reader-progress").setAttribute("aria-valuetext", percent + " 위치");
});
$("reader-progress").addEventListener("change", () => {
  progressDragging = false;
  jumpProgress(Number($("reader-progress").value) / 1000);
});
$("reader-progress").addEventListener("pointercancel", () => { progressDragging=false; updateProgress(); });
$("reader-toc").onclick = showOutline;
$("reader-search").onclick = showReaderSearch;
$("bookmark-add").onclick = addBookmark;
$("bookmark-list").onclick = showBookmarks;
$("panel-close").onclick = () => {if(leaveMemo()) $("panel").close();};
$("panel").addEventListener("cancel",e=>{if(!leaveMemo()) e.preventDefault();});

$("page-prev").onclick = () => movePage(-1);
$("page-next").onclick = () => movePage(1);
$("restart-reading").addEventListener("click", (event) => {
  stopNarration();
  event.preventDefault();
  event.stopPropagation();
  if (!current) return;

  // Reset both reading modes and cancel any pending pre-reset save.
  cancelSave();
  if (layoutFrame !== null) cancelAnimationFrame(layoutFrame);
  layoutFrame = null;
  restartFromBeginning();
}, { passive: false });
function changeFontSize(delta) {
  changeLayoutSetting("fs",Math.max(12,Math.min(42,readingAppearance().fs+delta)));
}
$("bigger").onclick = () => changeFontSize(2);
$("smaller").onclick = () => changeFontSize(-2);
$("theme").onclick = () => {
  const i = THEMES.indexOf(readingAppearance().theme);
  changeLayoutSetting("theme",THEMES[(i+1)%THEMES.length]);
};

function openPanel(title, content) {
  stopNarration();
  const panel=$("panel");
  $("panel-title").textContent=title;
  $("panel-body").replaceChildren(content);
  if (!panel.open) panel.showModal();
}
function showSettings() {
  const content=el("div");
  function selectSetting(label,key,values,value,callback=changeLayoutSetting) {
    const select=el("select",{"aria-label":label});
    values.forEach(([value,textContent])=>select.append(el("option",{value,textContent})));
    select.value=value;
    select.onchange=()=>callback(key,select.value);
    content.append(el("label",{className:"setting-row"},[el("span",{textContent:label}),select]));
  }
  function rangeSetting(label,key,min,max,step,value,unit) {
    const slider=el("input",{type:"range",min:String(min),max:String(max),step:String(step),value:String(value),"aria-label":label});
    const number=el("small",{className:"setting-value",textContent:value+unit});
    slider.oninput=()=>number.textContent=slider.value+unit;
    slider.onchange=()=>changeLayoutSetting(key,Number(slider.value));
    content.append(el("label",{className:"setting-row"},[el("span",{},[label,number]),slider]));
  }
  content.append(presetPicker());
  const {style:st,theme,fs,id}=readingAppearance();
  selectSetting("읽기 방식","mode",[["scroll","세로 스크롤"],["page","좌우 페이지"]],readingMode(),(_key,value)=>changeMode(value));
  selectSetting("한자 옆 한글 독음","showHanja",[["on","표시"],["off","숨기기"]],
    (current?showHanja:store.get("showHanja",true))?"on":"off",(_,value)=>changeHanjaHints(value==="on"));
  content.append(el("p",{className:"panel-hint",textContent:"한문 원문에 작은 글씨로 읽는 법을 표시합니다. 문맥이나 독송 전통에 따라 독음이 다를 수 있습니다."}));
  selectSetting("화면 색상","theme",[["light","연한 녹색"],["white","흰색"],["sepia","종이색"],["dark","야간"]],theme);
  selectSetting("글꼴","family",[["sans","고딕"],["serif","명조"],["mono","고정폭"]],st.family);
  selectSetting("글자 굵기","weight",[["400","보통"],["600","굵게"]],st.weight);
  rangeSetting("글자 크기","fs",12,42,1,fs,"px");
  rangeSetting("줄 간격","leading",1.2,2.5,0.05,st.leading,"배");
  rangeSetting("문단 간격","gap",0,2.2,0.05,st.gap,"em");
  rangeSetting("좌우 여백","margin",10,46,2,st.margin,"px");
  rangeSetting("글자 간격","spacing",0,0.12,0.01,st.spacing,"em");
  const reset=el("button",{type:"button",className:"panel-button",textContent:id==="personal"?"읽기 설정 초기화":"이 프리셋 초기화"});
  reset.onclick=()=>{
    if (id!=="personal") {
      if (selectPreset(id,true)) showSettings();
      return;
    }
    if (!confirm("글자와 색상, 읽기 방식을 기본값으로 되돌릴까요? 경전과 읽던 위치는 유지됩니다.")) return;
    if (current) flushPosition();
    const saved=readingPosition;
    store.set("readerStyle",STYLE_DEFAULTS);store.set("fs",20);store.set("theme","light");store.set("readingMode","scroll");
    applySettings();
    if (current) {applyReadingMode();restorePosition(saved);}
    showSettings();
  };
  content.append(reset);
  if (!current) {
    const exportBtn=el("button",{type:"button",className:"panel-button",textContent:"전체 백업 저장 (.json)"});
    exportBtn.onclick=exportBackup;
    const restoreBtn=el("button",{type:"button",className:"panel-button",textContent:"백업 복원 · 미리보기"});
    const file=el("input",{type:"file",accept:".json,application/json",hidden:true});
    file.onchange=async()=>{if(file.files[0]) await restoreBackup(file.files[0]);file.value="";};
    restoreBtn.onclick=()=>file.click();
    content.append(el("p",{className:"panel-hint",textContent:"개인 경전·폴더, 즐겨찾기, 책갈피, 형광펜, 개인 메모, 읽기 계획, 독서 기록, 최근 읽기, 읽기·듣기 위치와 설정을 저장합니다. 백업 v2에는 개인 경전과 메모가 암호화되지 않은 채 포함됩니다. 파일을 안전하게 보관하세요."}),exportBtn,restoreBtn,file);
  }
  openPanel("읽기 설정",content);
}
function downloadText(name,text,type="text/plain;charset=utf-8") {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=el("a",{href:url,download:name.replace(/[\\/:*?"<>|]/g,"_")});
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function jumpToAnchor(anchor,hit=null) {
  stopNarration();
  if (!current) return;
  const id=current.id;
  revealBlock(anchor.block);
  if ($("panel").open) $("panel").close();
  requestAnimationFrame(()=>{
    if(current?.id!==id) return;
    beginReadingFromPreview();
    restorePosition({id,mode:"anchor",offset:0,anchor});
    recordReading(readingPosition);
    if(hit) highlightPassage(hit);
  });
}
function showReaderSearch() {
  if (!current) return;
  const box=el("div"), input=el("input",{type:"search",className:"panel-search",placeholder:"찾을 단어 또는 구절", "aria-label":"본문 검색어"});
  const result=el("div",{className:"search-results"});
  let scope="all";
  const picker=scopePicker(scope,value=>{scope=value;render();input.focus();},true);
  function render() {
    result.replaceChildren();
    if(input.value.trim()) renderMatches(result,[current],input.value,scope,true);
  }
  input.oninput=render;
  box.append(el("div",{className:"search-line"},[picker,input]),result);
  openPanel("본문 검색",box);
  input.focus();
}
function addBookmark() {
  if(!current) return;
  flushPosition();
  const pos=readingPosition||capturePosition(), anchor=visibleAnchor(pos.anchor);
  const block=positionBlocks()[anchor.block]?.textContent||current.title;
  const snippet=block.slice(anchor.offset,anchor.offset+75).replace(/\s+/g," ");
  const list=bookmarks(current.id);
  if(list.some(b=>b.anchor.block===anchor.block&&b.anchor.offset===anchor.offset)) {toast("이미 이 위치에 책갈피가 있습니다.");return;}
  list.push({id:globalThis.crypto?.randomUUID?.()||String(Date.now()),anchor:{...anchor},...editionFields(current),snippet,date:Date.now()});
  try {store.set("bookmarks:"+current.id,list);}
  catch {toast("책갈피 저장 실패 · 기기 저장 공간을 확인해 주세요.");return;}
  toast("저장했습니다. 책갈피 목록에서 이름과 색을 편집할 수 있습니다.");
}

applySettings();
loadBuiltinSutras().then(({ list, offline }) => {
  sutras = list.concat(store.get("mySutras", []));
  const hash = location.hash.slice(1);
  if (hash.startsWith("passage/")) {
    openPassage(hash);
  } else if (hash && sutras.some(s=>s.id===hash)) openSutra(hash);
  else showList();
  window.addEventListener("popstate",followReaderHistory);
  window.addEventListener("hashchange",()=>{
    const next=location.hash.slice(1);
    if (next.startsWith("passage/")) openPassage(next);
  });
  if (offline) toast("저장된 경전 목록을 표시합니다. 최신 여부는 확인하지 못했습니다.");
}).catch(error=>{console.warn(error);sutras=store.get("mySutras",[]);showList();toast("기본 경전을 불러오지 못했습니다. 새로고침해 주세요.");});

// Only a controlling worker can confirm what the next offline launch will use.
(async () => {
  const button = $("release-status");
  const show = label => button.textContent = label;
  if (!("serviceWorker" in navigator)) return show("오프라인 미지원");
  const sw = navigator.serviceWorker;
  let applying = false, serial = 0;
  sw.addEventListener("controllerchange", () => {
    if (applying && !current && !$("panel").open) location.reload();
    else report();
  });
  let reg;
  async function report() {
    const ticket = ++serial;
    if (reg?.waiting) return show("업데이트 준비 완료 · 적용");
    if (reg?.installing) return show("업데이트 저장 중");
    if (!sw.controller) return show("저장 대기 · 다시 확인");
    const channel = new MessageChannel();
    const answer = await new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), 4000);
      channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data); };
      try { sw.controller.postMessage("STATUS", [channel.port2]); } catch { resolve(null); }
    });
    channel.port1.close();
    if (ticket !== serial) return;
    if (!answer?.ready) return show("저장 미확인 · 재시도");
    show(answer.version === $("app-version").textContent ?
      "오프라인 저장 완료" : "새 버전 적용 · 다시 열기");
  }
  try {
    reg = await sw.register("sw.js", {updateViaCache:"none"}).catch(() => sw.getRegistration());
    if (!reg) throw Error("Registration unavailable");
    const watch = () => {
      const worker = reg.installing || reg.waiting;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "redundant") {
          ++serial;
          show("업데이트 실패 · 재시도");
        } else setTimeout(report, 0);
      });
      report();
    };
    reg.addEventListener("updatefound", watch);
    watch();
    checkRelease = async () => {
      if (navigator.onLine && !reg.installing && !reg.waiting) {
        try { await reg.update(); } catch { toast("업데이트를 확인하지 못했습니다."); }
      }
      await report();
    };
    button.onclick = () => {
      if (current || $("panel").open) return;
      if (reg.waiting) {
        applying = true;
        show("적용 중");
        reg.waiting.postMessage("APPLY");
      } else if (button.textContent.includes("다시 열기")) location.reload();
      else checkRelease();
    };
    window.addEventListener("online", checkRelease);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) checkRelease();
    });
    if (!sw.controller) sw.ready.then(report);
  } catch {
    show("저장 미확인 · 다시 열기");
    button.onclick = () => location.reload();
  }
})();
