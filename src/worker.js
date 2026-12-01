const MAX_BYTES = 3_000_000;
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src https: http:; font-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'";
const supported = {
  "www.biquge.tw": /^\/book\/\d+\/\d+\.html$/,
  "biquge.tw": /^\/book\/\d+\/\d+\.html$/,
  "zh.wikisource.org": /^\/wiki\/.+/,
  "www.gutenberg.org": /^\/(?:files|cache|ebooks)\//
};

function allowed(value, base) {
  try {
    const url = new URL(value, base);
    const path = Object.hasOwn(supported, url.hostname) && supported[url.hostname];
    if (url.protocol !== "https:" || url.port || url.username || url.password || !path?.test?.(url.pathname)) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function error(message, status) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function limitedBody(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new RangeError();
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const signature = new TextDecoder().decode(bytes.subarray(0, 4096));
  const charset = /charset\s*=\s*["']?([\w-]+)/i;
  const encoding = response.headers.get("content-type")?.match(charset)?.[1] ??
    signature.match(charset)?.[1] ?? "utf-8";
  try { return new TextDecoder(encoding).decode(bytes); }
  catch { return new TextDecoder().decode(bytes); }
}

async function readChapter(requestURL) {
  let target = allowed(requestURL.searchParams.get("url"));
  if (!target) return error("此网址无法直接加载。请试试导入网页或粘贴章节文字。", 400);
  const signal = AbortSignal.timeout(10500);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetch(target, {
        redirect: "manual", signal,
        headers: {
          "Accept": "text/html, application/xhtml+xml;q=0.9",
          "Accept-Language": "zh-CN, zh;q=0.9",
          "User-Agent": "MojuanReader/1.0 (Chinese reading view)"
        }
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        const redirect = location && allowed(location, target);
        await response.body?.cancel();
        if (!redirect) return error("网站将章节转到无法打开的网址。", 422);
        target = redirect;
        continue;
      }
      if (!response.ok || response.headers.get("cf-mitigated") === "challenge") {
        await response.body?.cancel();
        if ([401, 403, 429].includes(response.status) || response.headers.get("cf-mitigated") === "challenge") {
          return error("网站限制了自动读取。请打开原始网页，再导入文件或粘贴正文。", 422);
        }
        if (response.status === 404) return error("找不到这个章节。请确认网址。", 404);
        return error("来源网站目前无法提供章节。", 502);
      }
      if (!/text\/html|application\/xhtml\+xml/i.test(response.headers.get("content-type") ?? "")) {
        await response.body?.cancel();
        return error("这个网址没有提供 HTML 网页。", 415);
      }
      const html = await limitedBody(response);
      return Response.json({ html, source: target.href }, { headers: { "Cache-Control": "no-store" } });
    }
    return error("网站重新导向次数过多。", 422);
  } catch (reason) {
    return reason instanceof RangeError
      ? error("网页文件太大。", 413)
      : error("无法连接到来源网站。请打开原始网页，或导入已保存的章节。", 502);
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET") return new Response(null, { status: 405 });
    if (url.pathname === "/api/chapter") return readChapter(url);
    const asset = Object.hasOwn(assets, url.pathname) && assets[url.pathname];
    if (!asset) return new Response("找不到此页面", { status: 404 });
    const [type, contents, binary] = asset;
    const body = binary ? Uint8Array.from(atob(contents), byte => byte.charCodeAt(0)) : contents;
    return new Response(body, {
      headers: {
        "Content-Type": type,
        "Content-Security-Policy": CSP,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-cache"
      }
    });
  }
};
