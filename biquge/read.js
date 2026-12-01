(() => {
  const hostId = "mojuan-biquge-reader";
  const initialURL = location.href;
  function pageURL(href, base = initialURL) {
    if (!href) return null;
    try {
      const url = new URL(href, base);
      if (!/^https?:$/.test(url.protocol) || url.origin !== location.origin ||
          url.username || url.password) return null;
      url.hash = "";
      return url.href;
    } catch {
      return null;
    }
  }
  if (!pageURL(initialURL)) {
    alert("请先打开网页，再启动朗读。");
    return;
  }
  if (document.getElementById(hostId)) return;

  const normalize = value => String(value ?? "").replace(/[\u200B-\u200D\uFEFF]/gu, "").replace(/\s+/gu, " ").trim();
  const notice = /^(?:[（(【\[]\s*)?(?:(?:上一章|下一章|目[录錄]|本章完)\s*[。！!）)】\]]*$|(?:[请請]收藏本站|[请請][记記]住本站|[请請]牢[记記]本站|最新网址|手机阅读|笔趣阁手机版|本章未完.{0,30}点击下一页))/u;
  const noise = [
    "script", "style", "noscript", "iframe", "nav", "aside", "footer", "button", "form",
    "figure", "[hidden]", "[aria-hidden=true]", "[role=navigation]", "[role=complementary]",
    "[role=dialog]", "[role=banner]", "[role=contentinfo]", ".ad", ".ads", ".advertisement",
    "[id^=ad-]", ".read-page", ".chapter-nav", ".comments", "#comments", ".related-posts",
    ".share-buttons", ".mw-editsection", ".noprint", ".navbox", ".mw-references-wrap"
  ].join(",");

  function paragraphsFrom(root, { ignoreLinks = false } = {}) {
    const copy = root.cloneNode(true);
    copy.querySelectorAll(noise).forEach(node => node.remove());
    const paragraphs = [];
    let line = "";
    function flush() {
      const text = normalize(line);
      if (text && !notice.test(text)) paragraphs.push(text);
      line = "";
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        line += node.textContent;
        return;
      }
      const tag = node.tagName ?? "";
      if (ignoreLinks && tag === "A") {
        const label = normalize(node.textContent);
        if (label.length < 45 && node.parentElement?.matches("LI, UL, OL, DIV, HEADER")) return;
      }
      const block = /^(ARTICLE|P|DIV|SECTION|BLOCKQUOTE|LI|PRE|BR|HR|H[1-6])$/u.test(tag);
      if (block) flush();
      for (const child of node.childNodes) visit(child);
      if (block) flush();
    }
    visit(copy);
    flush();
    return paragraphs;
  }

  function findArticle(doc, title) {
    const direct = doc.querySelector("#chaptercontent, #chapter-content, #chapter_content, .read-content");
    if (direct) {
      const paragraphs = paragraphsFrom(direct);
      if (paragraphs.length) return paragraphs;
    }
    const candidates = Array.from(doc.querySelectorAll(
      'article, [itemprop="articleBody"], main, [role=main], #content, .entry-content, .post-content, .article-content, .chapter-content, .mw-parser-output'
    )).filter(node => !node.closest(noise)).slice(0, 40);
    let best;
    let bestScore = 0;
    for (const node of candidates) {
      const paragraphs = paragraphsFrom(node, { ignoreLinks: true }).filter(text => text !== title);
      const long = paragraphs.filter(text => text.length >= 30);
      const bodySize = long.reduce((sum, text) => sum + Math.min(text.length, 450), 0);
      const clutter = (paragraphs.length - long.length) * 11;
      const bonus = node.matches('article,[itemprop=articleBody],.entry-content,.post-content,.article-content,.chapter-content,.mw-parser-output') ? 45 : 0;
      const score = bodySize - clutter + bonus;
      if (long.length && score > bestScore) {
        best = paragraphs;
        bestScore = score;
      }
    }
    if (best) return best;
    if (!doc.body) return [];
    return paragraphsFrom(doc.body, { ignoreLinks: true }).filter(text => text !== title && text.length >= 12);
  }

  function readChapter(doc, url, selectedText = "") {
    const chapter = doc.querySelector(".book.read h1, article h1, main h1, [role=main] h1") ?? doc.querySelector("h1");
    const title = (normalize(chapter?.textContent) || normalize(doc.title) || "网页正文")
      .replace(/\s*[（(]\s*\d+\s*\/\s*\d+\s*[）)]$/u, "");
    const book = normalize(doc.querySelector('.navigator a[href^="/book/"]')?.textContent) ||
      normalize(doc.querySelector('meta[property="og:site_name"]')?.content) || new URL(url).hostname;
    const paragraphs = selectedText
      ? selectedText.split(/\r?\n+/u).map(normalize).filter(Boolean)
      : findArticle(doc, title);
    if (!paragraphs.length) return null;
    if (selectedText) return { url, title: "选中的文字", book, paragraphs };

    const isChapter = /^第\s*[零〇一二三四五六七八九十百千万萬两兩0-9]+\s*[章节節回]/u.test(title) ||
      Boolean(doc.querySelector("#chaptercontent, #chapter-content, #chapter_content, .chapter-content"));
    let previous = null;
    let next = null;
    for (const link of doc.querySelectorAll("a[href], link[rel~=prev][href], link[rel~=next][href]")) {
      const label = normalize(link.textContent).replace(/^[〈‹«←\s]+|[〉›»→\s]+$/gu, "");
      const rel = (link.getAttribute("rel") ?? "").split(/\s+/u);
      const namedPrevious = /^(?:上一|前一)[章节節回]$/u.test(label);
      const namedNext = /^(?:下一|后一|後一|下)[章节節回]$/u.test(label);
      const prior = namedPrevious || (isChapter && (rel.includes("prev") || link.id === "prev_url"));
      const following = namedNext || (isChapter && (rel.includes("next") || link.id === "next_url"));
      if (!prior && !following) continue;
      const target = pageURL(link.getAttribute("href"), url);
      if (!target || target === url) continue;
      if (prior) previous ??= target;
      if (following) next ??= target;
      if (previous && next) break;
    }
    return { url, title, book, paragraphs, previous, next };
  }

  const selection = globalThis.getSelection()?.toString().trim() ?? "";
  let active = readChapter(document, pageURL(initialURL), selection);
  if (!active) {
    alert("没有找到可朗读的正文。请先选中网页中的文字，再点击「朗读」。");
    return;
  }

  const host = document.createElement("div");
  host.id = hostId;
  host.lang = "zh-CN";
  const root = host.attachShadow({ mode: "open" });
  const styles = new CSSStyleSheet();
  styles.replaceSync("__MOJUAN_STYLES__");
  root.adoptedStyleSheets = [styles];
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "mojuan-title");
  dialog.innerHTML = `
    <div class="bar">
      <div class="controls">
        <span class="brand"><span class="seal">墨</span> 墨卷</span>
        <button id="play" class="primary" type="button">朗读</button>
        <button id="stop" type="button" disabled>停止</button>
        <select id="rate" aria-label="朗读语速" title="朗读语速">
          <option value="1">1 倍速</option>
          <option value="1.25">1.25 倍速</option>
          <option value="1.5">1.5 倍速</option>
          <option value="1.75">1.75 倍速</option>
          <option value="2">2 倍速</option>
          <option value="2.25">2.25 倍速</option>
          <option value="2.5">2.5 倍速</option>
          <option value="2.75">2.75 倍速</option>
          <option value="3">3 倍速</option>
        </select>
        <label class="option"><input id="auto" type="checkbox">自动下一章</label>
        <button id="top-previous" type="button">上一章</button>
        <button id="top-next" type="button">下一章</button>
        <button id="theme" type="button" aria-pressed="false">夜间</button>
        <button id="exit" type="button">退出</button>
      </div>
      <div id="status" class="status" role="status" aria-live="polite"></div>
    </div>
    <div id="scroller" class="scroller">
      <article class="paper">
        <header><p id="book" class="kicker"></p><h1 id="mojuan-title"></h1></header>
        <div id="text" class="text"></div>
        <nav class="footer" aria-label="章节导航">
          <button id="previous" type="button">上一章</button>
          <button id="next" type="button">下一章</button>
        </nav>
      </article>
    </div>`;
  root.append(dialog);
  const el = id => root.getElementById(id);
  const preference = key => "mojuan-biquge-" + key;
  function getPreference(key) {
    try { return localStorage.getItem(preference(key)); } catch { return null; }
  }
  function setPreference(key, value) {
    try { localStorage.setItem(preference(key), String(value)); } catch {}
  }
  const autoplay = el("auto");
  const rate = el("rate");
  autoplay.checked = getPreference("auto") === "true";
  const savedRate = getPreference("rate");
  if (Array.from(rate.options).some(option => option.value === savedRate)) rate.value = savedRate;
  function showTheme(dark) {
    host.dataset.theme = dark ? "dark" : "light";
    el("theme").setAttribute("aria-pressed", String(dark));
    el("theme").textContent = dark ? "日间" : "夜间";
  }
  showTheme(getPreference("dark") === "true");

  const synth = globalThis.speechSynthesis;
  const speechAvailable = Boolean(synth && globalThis.SpeechSynthesisUtterance);
  const scroller = el("scroller");
  let paragraphs = [];
  let queue = [];
  let offset = 0;
  let mode = "idle";
  let token = 0;
  let loading = null;
  let highlighted = null;
  let utterance;
  const automaticHistory = new Set([active.url]);

  function status(message = "", original) {
    const area = el("status");
    area.replaceChildren(message);
    if (original) {
      const link = document.createElement("a");
      link.href = original;
      link.textContent = "打开原网页";
      link.addEventListener("click", closeForNavigation);
      area.append(link);
    }
  }

  function updateControls() {
    el("play").textContent = mode === "playing" ? "暂停" : mode === "paused" ? "继续朗读" : "朗读";
    el("play").disabled = Boolean(loading) || !speechAvailable;
    el("stop").disabled = mode === "idle" || Boolean(loading);
    el("auto").disabled = !active.next;
    for (const id of ["previous", "top-previous"]) el(id).disabled = !active.previous || Boolean(loading);
    for (const id of ["next", "top-next"]) el(id).disabled = !active.next || Boolean(loading);
  }

  function highlight(index, follow) {
    highlighted?.removeAttribute("data-speaking");
    highlighted = paragraphs[index] ?? null;
    if (!highlighted) return;
    highlighted.setAttribute("data-speaking", "");
    if (follow) {
      const p = highlighted.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      if (p.top < bounds.top + 10 || p.bottom > bounds.bottom - 10) {
        scroller.scrollTop += p.top - bounds.top - 20;
      }
    }
  }

  function speechState(nextMode) {
    token += 1;
    if (utterance && speechAvailable) synth.cancel();
    utterance = null;
    mode = nextMode;
    if (nextMode === "idle") {
      queue = [];
      offset = 0;
      highlight(-1, false);
    }
    updateControls();
  }

  function speechQueue(from) {
    return active.paragraphs.slice(from).flatMap((text, index) => {
      const sentences = text.match(/[^。！？!?；;]+[。！？!?；;]*|[。！？!?；;]+/gu) ?? [text];
      const groups = [];
      let buffer = "";
      for (const sentence of sentences) {
        if (buffer && buffer.length + sentence.length > 110) {
          groups.push(buffer);
          buffer = "";
        }
        const points = Array.from(sentence);
        while (points.length > 110) groups.push(points.splice(0, 110).join(""));
        buffer += points.join("");
      }
      if (buffer) groups.push(buffer);
      return groups.map(text => ({ text, paragraph: from + index }));
    });
  }

  function selectVoice() {
    const voices = synth.getVoices();
    const isMandarin = voice => /^(?:cmn(?:-|$)|zh(?:-(?:CN|TW|SG|Hans|Hant))(?:-|$))/i.test(voice.lang.replaceAll("_", "-")) &&
      !/cantonese|粤语|粵語/i.test(voice.name);
    const mandarin = voices.filter(isMandarin);
    return mandarin.find(voice => /^(?:zh[-_]CN|cmn[-_]CN)\b/i.test(voice.lang)) ?? mandarin[0];
  }

  function speakPart() {
    const part = queue[offset];
    if (!part) {
      speechState("idle");
      if (autoplay.checked && active.next && !automaticHistory.has(active.next)) {
        navigate(active.next, { continueAudio: true, automatic: true });
      } else {
        status("本章朗读完毕。");
      }
      return;
    }
    const currentToken = token;
    const current = new SpeechSynthesisUtterance(part.text);
    utterance = current;
    const voice = selectVoice();
    current.lang = voice?.lang || "zh-CN";
    if (voice) current.voice = voice;
    current.rate = Number(rate.value);
    highlight(part.paragraph, true);
    current.onend = () => {
      if (currentToken !== token || mode !== "playing") return;
      utterance = null;
      offset += 1;
      speakPart();
    };
    current.onerror = event => {
      if (currentToken !== token) return;
      speechState("paused");
      status(event.error === "not-allowed"
        ? "请点击“继续朗读”以启用声音。"
        : "无法播放普通话。请检查设备是否已启用中文普通话语音，再试一次。");
    };
    synth.speak(current);
  }

  function start(fromBeginning = false) {
    if (!speechAvailable || loading) return;
    if (!queue.length) {
      const top = scroller.getBoundingClientRect().top + 18;
      const visible = paragraphs.findIndex(paragraph => paragraph.getBoundingClientRect().bottom > top);
      queue = speechQueue(fromBeginning ? 0 : Math.max(0, visible));
      offset = 0;
    }
    status();
    mode = "playing";
    token += 1;
    updateControls();
    speakPart();
  }

  function render() {
    el("book").textContent = active.book;
    el("mojuan-title").textContent = active.title;
    paragraphs = active.paragraphs.map(text => {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      return paragraph;
    });
    el("text").replaceChildren(...paragraphs);
    scroller.scrollTop = 0;
    updateControls();
  }

  async function decodeChapter(response, url) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const prefix = new TextDecoder("windows-1252").decode(bytes.subarray(0, 4096));
    const charset = /charset\s*=\s*["']?([\w-]+)/i;
    const metadata = prefix.match(/<meta\b[^>]*charset\s*=[^>]*>/i)?.[0];
    const bom = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le"
      : bytes[0] === 254 && bytes[1] === 255 ? "utf-16be"
      : bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? "utf-8" : null;
    const encodings = new Set([
      bom, response.headers.get("content-type")?.match(charset)?.[1],
      metadata?.match(charset)?.[1], "utf-8", document.characterSet, "gb18030", "big5"
    ].filter(Boolean).map(label => label.toLowerCase()));
    const han = /\p{Script=Han}/u;
    const expectsChinese = han.test(active.title + active.paragraphs.slice(0, 5).join(""));
    let alternative;
    for (const encoding of encodings) {
      let html;
      try { html = new TextDecoder(encoding, { fatal: true }).decode(bytes); } catch { continue; }
      const item = readChapter(new DOMParser().parseFromString(html, "text/html"), url);
      if (!item) continue;
      const preview = item.title + item.paragraphs.slice(0, 5).join("");
      const damaged = (preview.match(/\uFFFD/gu) ?? []).length;
      if (damaged > Math.max(2, preview.length * 0.02)) continue;
      if (!expectsChinese || han.test(preview)) return item;
      alternative ??= item;
    }
    return alternative;
  }

  async function navigate(url, { continueAudio = mode === "playing", automatic = false, push = true } = {}) {
    if (loading || !url || url === active.url) return;
    const request = new AbortController();
    loading = request;
    speechState(mode === "playing" ? "paused" : mode);
    status("正在打开章节…");
    const timer = setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(url, { credentials: "same-origin", signal: request.signal });
      if (!response.ok) throw new Error();
      const resultingURL = pageURL(response.url || url);
      if (!resultingURL || resultingURL === active.url || (automatic && automaticHistory.has(resultingURL))) throw new Error();
      const next = await decodeChapter(response, resultingURL);
      if (loading !== request) return;
      if (!next) throw new Error();
      if (push) history.pushState({ mojuan: true }, "", resultingURL);
      speechState("idle");
      active = next;
      if (!automatic) automaticHistory.clear();
      automaticHistory.add(next.url);
      loading = null;
      status();
      render();
      if (continueAudio) start(true);
    } catch {
      if (loading !== request) return;
      loading = null;
      updateControls();
      status("无法直接加载该章节，可以打开原始页面后再次启用朗读。", url);
    } finally {
      clearTimeout(timer);
    }
  }

  function closeForNavigation() {
    loading?.abort();
    loading = null;
    speechState("idle");
  }

  function exit() {
    closeForNavigation();
    window.removeEventListener("popstate", onHistory);
    window.removeEventListener("pagehide", closeForNavigation);
    dialog.close();
    host.remove();
    if (location.href !== initialURL) location.reload();
  }
  function onHistory() {
    const target = pageURL(location.href);
    if (!target) { exit(); return; }
    loading?.abort();
    loading = null;
    if (target !== active.url) navigate(target, { push: false });
    else updateControls();
  }

  el("play").addEventListener("click", () => mode === "playing" ? speechState("paused") : start());
  el("stop").addEventListener("click", () => { speechState("idle"); status(); });
  for (const id of ["previous", "top-previous"]) el(id).addEventListener("click", () => navigate(active.previous));
  for (const id of ["next", "top-next"]) el(id).addEventListener("click", () => navigate(active.next));
  el("exit").addEventListener("click", exit);
  dialog.addEventListener("cancel", event => { event.preventDefault(); exit(); });
  autoplay.addEventListener("change", () => setPreference("auto", autoplay.checked));
  rate.addEventListener("change", () => setPreference("rate", rate.value));
  el("theme").addEventListener("click", () => {
    const dark = host.dataset.theme !== "dark";
    showTheme(dark);
    setPreference("dark", dark);
  });
  window.addEventListener("popstate", onHistory);
  window.addEventListener("pagehide", closeForNavigation);
  document.body.append(host);
  render();
  dialog.showModal();
  if (speechAvailable) start(true);
  else status("当前浏览器不支持朗读，可以继续阅读正文。");
})();
