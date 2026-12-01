import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const files = [
  ["index.html", "text/html; charset=utf-8", false, "/"],
  ["style.css", "text/css; charset=utf-8"],
  ["reader.js", "text/javascript; charset=utf-8"],
  ["audio.js", "text/javascript; charset=utf-8"],
  ["speech-language.js", "text/javascript; charset=utf-8"],
  ["extract.js", "text/javascript; charset=utf-8"],
  ["mark.svg", "image/svg+xml"],
  ["cover.webp", "image/webp", true],
  ["install.html", "text/html; charset=utf-8", false, "/biquge"],
  ["install.css", "text/css; charset=utf-8"],
  ["install.js", "text/javascript; charset=utf-8"]
];
const assets = Object.fromEntries(await Promise.all(files.map(async ([name, mime, binary, path]) => [
  path ?? `/${name}`,
  [mime, await readFile(new URL(`./src/${name}`, import.meta.url), binary ? "base64" : "utf8"), Boolean(binary)]
])));

const dir = new URL("./biquge/", import.meta.url);
const js = await readFile(new URL("read.js", dir), "utf8");
const css = await readFile(new URL("read.css", dir), "utf8");
const speechLanguage = assets["/speech-language.js"][1].replace(/^export /gm, "");
const reader = js.replace('"__MOJUAN_STYLES__"', () => JSON.stringify(css))
  .replace("/*__MOJUAN_SPEECH_LANGUAGE__*/", () => speechLanguage);
const out = new URL("./dist/", import.meta.url);
await mkdir(new URL("server/", out), { recursive: true });

const extension = await mkdtemp(join(tmpdir(), "mojuan-build-"));
try {
  const members = ["manifest.json", "action.js", "icon32.png", "icon128.png"];
  await Promise.all(members.map(async name => writeFile(join(extension, name), await readFile(new URL(name, dir)))));
  await writeFile(join(extension, "read.js"), reader);
  await promisify(execFile)("zip", ["-q", "-X", "extension.zip", ...members, "read.js"], { cwd: extension });
  const archive = await readFile(join(extension, "extension.zip"));
  const bookmarklet = "javascript:" + encodeURIComponent(reader.trim());
  assets["/biquge"][1] = assets["/biquge"][1].replace("__BOOKMARKLET__", () => bookmarklet);
  assets["/mojuan-biquge.zip"] = ["application/zip", archive.toString("base64"), true];
  assets["/mojuan-bookmarklet.txt"] = ["text/plain; charset=utf-8", bookmarklet, false];
} finally {
  await rm(extension, { recursive: true, force: true });
}

const worker = await readFile(new URL("./src/worker.js", import.meta.url), "utf8");
await writeFile(new URL("server/index.js", out), `const assets = ${JSON.stringify(assets)};\n${worker}`);
