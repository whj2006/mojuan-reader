import { parseChapter, readURL } from "./extract.js";
import { narration } from "./audio.js";
import { configureSpeechLanguage } from "./speech-language.js";

const byId = id => document.getElementById(id);
const exampleURL = "https://www.biquge.tw/book/876254/78701117.html";
const defaults = { theme: "paper", size: 20, line: 2.1 };
const storageKey = "mojuan-reader-v1";
const narrow = matchMedia("(max-width:760px)");

let persisted;
try { persisted = JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
catch { persisted = {}; }
const state = {
  chapters: Object.fromEntries(Object.entries(persisted.chapters ?? {}).filter(([, item]) => item.kind !== "sample")),
  positions: persisted.positions ?? {},
  shelf: Object.fromEntries(Object.entries(persisted.shelf ?? {}).filter(([, book]) => book.key !== "sample")),
  settings: { ...defaults, ...persisted.settings },
  last: persisted.last
};
let active;
let tab = "chapters";
let pending;
let progressFrame = 0;
let readyToSave = false;
let saveTimer;
const webRate = byId("web-rate");
if (Array.from(webRate.options).some(option => option.value === state.settings.rate)) webRate.value = state.settings.rate;
webRate.addEventListener("change", () => {
  state.settings.rate = webRate.value;
  save();
});
const webLanguage = byId("web-language");
configureSpeechLanguage(webLanguage, state.settings.language, value => {
  state.settings.language = value;
  save();
});
const audio = narration({
  play: byId("web-play"),
  stop: byId("web-stop"),
  rate: webRate,
  language: webLanguage,
  autoplay: byId("web-auto"),
  status: byId("web-audio-status"),
  body: byId("chapter-text"),
  onNext() {
    const next = neighbors(active).next;
    if (!next) return false;
    go(next, { continueAudio: true });
    return true;
  }
});

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      chapters: state.chapters, positions: state.positions, shelf: state.shelf, settings: state.settings, last: state.last
    }));
  } catch {
    // The active session remains usable when storage is disabled or full.
  }
}

function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 250);
}

function paragraphList(item) {
  return item.paragraphs.map(line => {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    return paragraph;
  });
}

function letteredTitle(item) {
  const heading = item.title.match(/^(第\s*[零〇一二三四五六七八九十百千万萬两兩\d]+\s*[章回节節卷])(?:[\s　、.：:－-]+)?(.*)$/u);
  return {
    label: item.label ?? (heading?.[2] ? heading[1] : ""),
    title: heading?.[2] || item.title
  };
}

function neighbors(item) {
  return item?.links ?? {};
}

function showNotice(message = "", source) {
  const notice = byId("notice");
  notice.hidden = !message;
  byId("notice-text").textContent = message;
  byId("notice-actions").hidden = !source;
  if (source) byId("notice-link").href = source;
}

function render(item) {
  const heading = letteredTitle(item);
  const domain = item.source ? new URL(item.source).hostname.replace(/^www\./, "") : "";
  const meta = domain || "本地导入";
  byId("paper").hidden = false;
  byId("empty-reader").hidden = true;
  byId("book-card").hidden = false;
  byId("side-footer").hidden = false;
  byId("book-title").textContent = item.book;
  byId("cover-title").textContent = item.book.slice(0, 7);
  byId("book-meta").textContent = meta;
  byId("chapter-number").textContent = heading.label;
  byId("chapter-number").hidden = !heading.label;
  byId("chapter-title").textContent = heading.title;
  const separator = document.createElement("span");
  separator.textContent = "／";
  const footnote = item.book === meta ? "" : meta;
  byId("chapter-meta").replaceChildren(item.book, ...(footnote ? [separator, footnote] : []));
  byId("breadcrumb").textContent = heading.label || heading.title;
  byId("chapter-text").replaceChildren(...paragraphList(item));
  byId("web-audio").hidden = false;
  byId("open-source").hidden = !item.source;
  byId("example").hidden = Boolean(item.source);
  if (item.source) byId("open-source").href = item.source;
  byId("previous").disabled = !neighbors(item).prev;
  byId("next").disabled = !neighbors(item).next;
  document.title = `${heading.title} · 墨卷`;
  renderSide();
}

function listButton(label, action, { current } = {}) {
  const button = document.createElement("button");
  button.className = "list-item";
  if (current) button.setAttribute("aria-current", "true");
  const title = document.createElement("span");
  title.className = "item-label";
  title.textContent = label;
  title.title = label;
  button.append(title);
  button.addEventListener("click", action);
  return button;
}

function renderSide() {
  byId("tab-chapters").setAttribute("aria-pressed", String(tab === "chapters"));
  byId("tab-shelf").setAttribute("aria-pressed", String(tab === "shelf"));
  const added = Boolean(active && state.shelf[active.key]);
  byId("save-book").setAttribute("aria-pressed", String(added));
  byId("save-book").querySelector("span").textContent = added ? "已加入书架" : "加入书架";
  const list = byId("side-list");
  const heading = document.createElement("div");
  heading.className = "list-heading";
  if (tab === "shelf") {
    const books = Object.values(state.shelf).sort((a, b) => b.updated - a.updated);
    heading.textContent = books.length ? `${books.length} 本书` : "书架目前是空的";
    list.replaceChildren(heading, ...books.map(book =>
      listButton(book.book, () => { go(book.id); closeSidebar(); }, { current: book.key === active?.key })
    ));
    return;
  }
  const chapters = Object.values(state.chapters).filter(chapter => chapter.key === active?.key);
  heading.textContent = active ? "已打开的章节" : "还没有打开章节";
  list.replaceChildren(heading, ...chapters.map(chapter => {
    const { label, title } = letteredTitle(chapter);
    return listButton([label, title].filter(Boolean).join("　"), () => { go(chapter.id); closeSidebar(); }, {
      current: chapter.id === active.id
    });
  }));
  const indexURL = neighbors(active).index;
  if (indexURL) {
    const anchor = document.createElement("a");
    anchor.className = "list-item";
    anchor.href = indexURL;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = "原始章节目录";
    list.append(anchor);
  }
}

function updateProgress() {
  const max = document.documentElement.scrollHeight - innerHeight;
  const percent = max > 0 ? Math.round(Math.min(1, Math.max(0, scrollY / max)) * 100) : 100;
  byId("percentage").value = `${percent}%`;
  byId("progress").value = percent;
  if (active && readyToSave) {
    state.positions[active.id] = scrollY;
    queueSave();
  }
}

function openChapter(item, { restore = true, continueAudio = false } = {}) {
  audio.reset();
  if (active && readyToSave) state.positions[active.id] = scrollY;
  readyToSave = false;
  active = item;
  state.chapters[item.id] = item;
  state.last = item.id;
  if (state.shelf[item.key]) {
    state.shelf[item.key] = { key: item.key, id: item.id, book: item.book, updated: Date.now() };
  }
  showNotice();
  render(item);
  if (item.source) byId("url").value = item.source;
  const position = restore && !continueAudio ? state.positions[item.id] ?? 0 : 0;
  scrollTo(0, position);
  requestAnimationFrame(() => {
    if (active !== item) return;
    scrollTo(0, position);
    readyToSave = true;
    updateProgress();
    if (continueAudio) audio.start();
  });
  save();
}

async function downloadChapter(source, signal) {
  const host = new URL(source).hostname;
  const isSupported = ["www.biquge.tw", "biquge.tw", "zh.wikisource.org", "www.gutenberg.org"].includes(host);
  if (!isSupported) {
    const response = await fetch(source, { signal, credentials: "omit" });
    if (!response.ok) throw new Error("网站目前无法提供章节。");
    const html = await response.text();
    if (html.length > 3_000_000) throw new Error("网页文件太大。");
    return { html, source: readURL(response.url) ?? source };
  }
  const response = await fetch(`/api/chapter?url=${encodeURIComponent(source)}`, { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "网站目前无法提供章节。");
  return result;
}

async function loadURL(value, { continueAudio = false } = {}) {
  const source = readURL(value.trim());
  if (!source) {
    showNotice("请输入有效的网页网址。");
    return;
  }
  audio.reset();
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const timeout = setTimeout(() => controller.abort("timeout"), 14000);
  byId("load").disabled = true;
  byId("load").textContent = "读取中…";
  byId("url").value = source;
  showNotice("正在加载章节…");
  try {
    const result = await downloadChapter(source, controller.signal);
    if (pending !== controller) return;
    const item = parseChapter(result.html, { source: result.source });
    openChapter(item, { continueAudio });
  } catch (error) {
    if (pending !== controller) return;
    const message = controller.signal.aborted
      ? "网站响应超时。你可以打开原始网页，再导入文件或粘贴正文。"
      : error instanceof TypeError
        ? "无法直接读取这个网站。你可以打开原始网页，再导入文件或粘贴正文。"
        : error.message;
    showNotice(message, source);
    window.scrollTo(0, 0);
  } finally {
    clearTimeout(timeout);
    if (pending === controller) cancelLoad();
  }
}

function cancelLoad() {
  pending?.abort();
  pending = null;
  byId("load").disabled = false;
  byId("load").textContent = "打开章节";
}

function go(id, options) {
  if (!id) return;
  if (state.chapters[id]) {
    cancelLoad();
    openChapter(state.chapters[id], options);
  } else loadURL(id, options);
}

function showSidebar() {
  tab = "chapters";
  renderSide();
  if (narrow.matches) {
    byId("sidebar").classList.add("open");
    byId("scrim").hidden = false;
    byId("close-sidebar").focus();
  } else {
    byId("tab-chapters").focus({ preventScroll: true });
  }
}

function closeSidebar() {
  if (byId("sidebar").classList.contains("open")) {
    if (narrow.matches && byId("sidebar").contains(document.activeElement)) byId("open-sidebar").focus();
    byId("sidebar").classList.remove("open");
    byId("scrim").hidden = true;
  }
}

function applySettings() {
  const { theme, size, line } = state.settings;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty("--font-size", `${size / 16}rem`);
  document.documentElement.style.setProperty("--line-height", line);
  byId("font-size").value = size;
  byId("font-output").value = `${size} px`;
  byId("line-height").value = line;
  byId("line-output").value = `${Number(line).toFixed(1)} 倍`;
  document.querySelectorAll("[data-theme-choice]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
  });
  if (active) updateProgress();
}

function openImport() {
  closeSidebar();
  byId("import-error").textContent = "";
  byId("import-dialog").showModal();
}

async function decodeFile(file) {
  const buffer = await file.arrayBuffer();
  const first = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096));
  const signature = new TextDecoder().decode(first);
  const label = signature.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
  if (label) {
    try { return new TextDecoder(label).decode(buffer); } catch { /* use encoding detection below */ }
  }
  if (first[0] === 255 && first[1] === 254) return new TextDecoder("utf-16le").decode(buffer);
  if (first[0] === 254 && first[1] === 255) return new TextDecoder("utf-16be").decode(buffer);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { return new TextDecoder("big5").decode(buffer); }
}

byId("import-form").addEventListener("submit", async event => {
  event.preventDefault();
  const file = byId("file").files[0];
  const title = byId("manual-title").value.trim();
  const text = byId("manual-text").value.trim();
  const submit = event.currentTarget.querySelector(".dialog-submit");
  submit.disabled = true;
  try {
    if (!text && !file) throw new Error("请选择文件，或粘贴章节正文。");
    if (!text && file.size > 3_000_000) throw new Error("请选择小于 3 MB 的文件。");
    const content = text || await decodeFile(file);
    if (content.length > 3_000_000) throw new Error("章节内容超过 300 万字符。");
    let item;
    if (!text && /\.html?$/i.test(file.name)) {
      item = parseChapter(content, { titleOverride: title });
    } else {
      const paragraphs = content.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
      if (!paragraphs.length) throw new Error("章节内容是空的。");
      item = {
        id: crypto.randomUUID(), kind: "import", key: "import", book: "导入的章节",
        title: title || file?.name.replace(/\.[^.]+$/, "") || "导入章节", paragraphs
      };
    }
    cancelLoad();
    tab = "chapters";
    openChapter(item);
    byId("import-dialog").close();
    byId("import-form").reset();
  } catch (error) {
    byId("import-error").textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

byId("url-form").addEventListener("submit", event => {
  event.preventDefault();
  loadURL(byId("url").value);
});
byId("example").addEventListener("click", () => loadURL(exampleURL));
byId("home").addEventListener("click", () => {
  cancelLoad();
  audio.reset();
  if (active && readyToSave) state.positions[active.id] = scrollY;
  active = null;
  readyToSave = false;
  state.last = null;
  tab = "chapters";
  closeSidebar();
  showNotice();
  byId("url").value = "";
  byId("paper").hidden = true;
  byId("empty-reader").hidden = false;
  byId("book-card").hidden = true;
  byId("side-footer").hidden = true;
  byId("open-source").hidden = true;
  byId("example").hidden = false;
  byId("breadcrumb").textContent = "";
  document.title = "墨卷 · 中文阅读器";
  renderSide();
  scrollTo(0, 0);
  save();
});
byId("save-book").addEventListener("click", () => {
  if (state.shelf[active.key]) delete state.shelf[active.key];
  else state.shelf[active.key] = { key: active.key, id: active.id, book: active.book, updated: Date.now() };
  save();
  renderSide();
});
byId("tab-chapters").addEventListener("click", () => { tab = "chapters"; renderSide(); });
byId("tab-shelf").addEventListener("click", () => { tab = "shelf"; renderSide(); });
byId("previous").addEventListener("click", () => go(neighbors(active).prev, { continueAudio: audio.playing() }));
byId("next").addEventListener("click", () => go(neighbors(active).next, { continueAudio: audio.playing() }));
for (const id of ["open-sidebar", "show-directory", "directory"]) byId(id).addEventListener("click", showSidebar);
for (const id of ["close-sidebar", "scrim"]) byId(id).addEventListener("click", closeSidebar);
for (const id of ["open-import", "notice-import"]) byId(id).addEventListener("click", openImport);
byId("open-settings").addEventListener("click", () => byId("settings-dialog").showModal());
document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
document.querySelectorAll("[data-theme-choice]").forEach(button => button.addEventListener("click", () => {
  state.settings.theme = button.dataset.themeChoice;
  applySettings();
  save();
}));
byId("font-size").addEventListener("input", event => { state.settings.size = event.target.valueAsNumber; applySettings(); queueSave(); });
byId("line-height").addEventListener("input", event => { state.settings.line = event.target.valueAsNumber; applySettings(); queueSave(); });
addEventListener("keydown", event => { if (event.key === "Escape") closeSidebar(); });
addEventListener("scroll", () => {
  if (progressFrame) return;
  progressFrame = requestAnimationFrame(() => { progressFrame = 0; updateProgress(); });
}, { passive: true });
addEventListener("resize", updateProgress, { passive: true });
addEventListener("pagehide", save);
narrow.addEventListener("change", () => { if (!narrow.matches) closeSidebar(); });

applySettings();
if (new URLSearchParams(location.search).has("biquge")) go(exampleURL);
else if (state.chapters[state.last]) openChapter(state.chapters[state.last]);
else renderSide();
