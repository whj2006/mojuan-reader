const bodies = [
  "#chaptercontent", "#chapter-content", "#chapter_content", "#read-content", "#readContent",
  "#content", ".chapter-content", ".chapter-content-wrap", ".read-content", ".read-content-wrap",
  ".noveltext", ".yd_text2", ".mw-parser-output", "article", "main", "[role=main]", ".content"
];
const discard = [
  "script", "style", "noscript", "iframe", "object", "embed", "img", "video", "audio",
  "nav", "header", "footer", "aside", "form", "button", "[hidden]", "[aria-hidden=true]",
  ".navigator", ".read-page",
  ".ads", ".ad", ".advertisement", ".bottem", ".bottem1", ".page_chapter", ".chapter-nav",
  ".mw-editsection", ".noprint", ".hatnote", ".navbox", ".mw-references-wrap"
].join(",");
const block = /^(ADDRESS|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|H[1-6]|LI|P|PRE|SECTION|TD)$/;
const noise = /^(?:上一章|上一頁|下一章|下一[頁页]|章[節节]目[錄录]|目[錄录]|加入[書书]架|返回[書书][頁页]|手機閱讀|請收藏本站|請記住本站|本章完)(?:[。！!.\s]*$|[：:])/u;
const clean = value => String(value ?? "").replace(/\s+/gu, " ").trim();

export function readURL(value, base) {
  try {
    const url = new URL(value, base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

function collectText(root) {
  const segments = [];
  let buffer = "";
  function flush() {
    const line = clean(buffer);
    if (line && !noise.test(line)) segments.push(line);
    buffer = "";
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      buffer += node.nodeValue.replace(/[\u200B-\u200D\uFEFF]/gu, "");
      return;
    }
    const tag = node.tagName ?? "";
    if (tag === "BR") {
      flush();
      return;
    }
    const breaks = block.test(tag) && node !== root;
    if (breaks) flush();
    for (const child of node.childNodes) visit(child);
    if (breaks) flush();
  }
  visit(root);
  flush();
  return segments;
}

function siblingLinks(doc, source) {
  if (!source) return {};
  const links = {};
  const aliases = {
    prev: /^(?:上一章|上一[頁页]|前一章|上章|前一[頁页])$/,
    next: /^(?:下一章|下一[頁页]|[後后]一章|下章|[後后]一[頁页])$/,
    index: /^(?:章[節节]目[錄录]|目[錄录]|返回[書书][頁页]|回目[錄录]|[書书][頁页]|返回目[錄录])$/
  };
  for (const anchor of doc.querySelectorAll("a[href], link[rel][href]")) {
    const rel = (anchor.getAttribute("rel") ?? "").split(/\s+/);
    const label = clean(anchor.textContent).replace(/[«»‹›←→〈〉＜＞：:\s]/gu, "");
    for (const [direction, pattern] of Object.entries(aliases)) {
      if (links[direction] || !(rel.includes(direction) || pattern.test(label))) continue;
      const href = readURL(anchor.getAttribute("href"), source);
      if (href && href !== source && new URL(href).host === new URL(source).host) links[direction] = href;
    }
  }
  return links;
}

export function parseChapter(html, { source, titleOverride } = {}) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const metadata = (...names) => names.map(name =>
    doc.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.content
  ).find(Boolean);
  if (!source) {
    const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
    source = canonical ? readURL(canonical) : null;
  }
  const heading = clean(doc.querySelector("h1,.chaptername,.chapter-title")?.textContent)
    .replace(/\s*[（(]\s*\d+\s*\/\s*\d+\s*[）)]$/u, "");
  const title = clean(titleOverride) || clean(metadata("og:novel:chapter_name")) ||
    heading || clean(doc.title.split(/[_|｜]/u)[0]) || "导入章节";

  const links = siblingLinks(doc, source);
  const host = source ? new URL(source).hostname : null;
  const path = source ? new URL(source).pathname : "";
  const biqugeBook = /^(?:www\.)?biquge\.tw$/i.test(host ?? "") && path.match(/^\/book\/\d+\//)?.[0];
  const book = clean(metadata("og:novel:book_name", "og:book:title")) ||
    clean(doc.querySelector('.navigator a[href^="/book/"],.bookname a[href*="/book/"],.crumbs a:nth-last-child(2)')?.textContent) ||
    clean(doc.title.split(/[_|｜]/u)[1]) || host || "导入的章节";
  for (const element of doc.querySelectorAll(discard)) element.remove();
  for (const element of doc.querySelectorAll("h1")) element.remove();

  let paragraphs = [];
  for (const selector of [...bodies, "body"]) {
    for (const node of doc.querySelectorAll(selector)) {
      const current = collectText(node).filter(line => clean(line) !== title);
      const chinese = (current.join("").match(/\p{Script=Han}/gu) ?? []).length;
      if (chinese >= (selector === "body" ? 65 : 30)) {
        paragraphs = current;
        break;
      }
    }
    if (paragraphs.length) break;
  }
  if (!paragraphs.length) throw new Error("找不到中文正文。可以直接粘贴章节文字。");
  return {
    id: source ?? crypto.randomUUID(), kind: source ? "web" : "import",
    key: biqugeBook ? `biquge.tw${biqugeBook}` : links.index ?? source ?? "import",
    title, book, paragraphs, source, links
  };
}
