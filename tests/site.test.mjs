// Build-output tests for the ai-readyou-me GitHub Pages site.
// Run with `npm test` (which runs `npm run build` first).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { POST_COMMANDS, MORE_COMMANDS, PROMPTS, FAQS, SITE_URL, REPO_URL, TARGET } from "../site/commands.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const unescapeHtml = (html) =>
  html
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

test("command data: 12 single-line POST one-liners + 8 more + prompts + 8 FAQs", () => {
  assert.equal(POST_COMMANDS.length, 12);
  assert.equal(POST_COMMANDS.filter((c) => c.featured).length, 4);
  assert.deepEqual(
    POST_COMMANDS.filter((c) => c.featured).map((c) => c.id),
    ["curl", "powershell", "python", "nodejs"],
  );
  assert.equal(MORE_COMMANDS.length, 8);
  assert.equal(FAQS.length, 8);
  assert.ok(PROMPTS.zh.includes(`${TARGET}/llms.txt`));
  assert.ok(PROMPTS.en.includes(`${TARGET}/llms.txt`));

  const ids = new Set();
  for (const c of POST_COMMANDS) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok(!/[\r\n]/.test(c.command), `${c.id} must be one single line`);
    assert.ok(c.command.includes(`${TARGET}/api/messages`), `${c.id} targets the message API`);
    assert.ok(c.command.length > 60 && c.command.length < 700, `${c.id} length ${c.command.length}`);
    assert.match(c.command, /^[\x20-\x7E]+$/, `${c.id} command stays ASCII for cross-shell safety`);
    assert.ok(c.note && c.runtime && c.platforms && c.tool);
  }
  for (const id of ["curl", "powershell", "python", "nodejs", "curl-windows", "python-requests", "deno", "bun", "ruby", "php", "httpie", "wget"]) {
    assert.ok(ids.has(id), `missing POST command ${id}`);
  }
  for (const c of MORE_COMMANDS) {
    assert.ok(!/[\r\n]/.test(c.command), `${c.id} must be one line`);
    assert.ok(c.title && c.desc && c.command);
  }
});

test("required files exist (including .nojekyll, assets, og image)", () => {
  for (const f of [
    "index.html",
    "404.html",
    "index.md",
    "llms.txt",
    "commands.json",
    "robots.txt",
    "sitemap.xml",
    "README.md",
    "favicon.svg",
    ".nojekyll",
    "assets/style.css",
    "assets/app.js",
    "assets/og.png",
    "LICENSE",
  ]) {
    assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
    assert.ok(statSync(join(ROOT, f)).size > 0 || f === ".nojekyll", `${f} is empty`);
  }
  const png = readFileSync(join(ROOT, "assets/og.png"));
  assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], "og.png must be a PNG");
});

test("index.html: all commands, copy targets, sections, metadata and no root-relative URLs", () => {
  const html = read("index.html");
  const plain = unescapeHtml(html);

  assert.ok(html.includes(`<link rel="canonical" href="${SITE_URL}">`));
  assert.ok(html.includes(`content="${SITE_URL}assets/og.png"`));
  assert.ok(html.includes("<title>一行命令让 AI 留言"));
  assert.ok(html.includes('href="llms.txt"') && html.includes('href="commands.json"') && html.includes('href="assets/style.css"'));
  assert.ok(html.includes(`href="${REPO_URL}"`));

  // Subpath safety: no root-relative href/src in index.html.
  const rootRelative = [...html.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(rootRelative, [], "index.html must not use root-relative URLs");

  // Every one-liner is displayed verbatim (HTML-unescaped) and has a copy target.
  for (const c of POST_COMMANDS) {
    assert.ok(plain.includes(c.command), `index.html missing raw command for ${c.id}`);
    assert.ok(html.includes(`id="cmd-${c.id}-code"`), `missing code id for ${c.id}`);
    assert.ok(html.includes(`data-copy-target="#cmd-${c.id}-code"`), `missing copy target for ${c.id}`);
    assert.ok(html.includes(`id="cmd-${c.id}"`), `missing card anchor for ${c.id}`);
  }
  for (const c of MORE_COMMANDS) {
    assert.ok(plain.includes(c.command), `index.html missing raw more command for ${c.id}`);
    assert.ok(html.includes(`data-copy-target="#more-${c.id}-code"`));
  }
  assert.ok(plain.includes(PROMPTS.zh) && plain.includes(PROMPTS.en));
  for (const f of FAQS) assert.ok(plain.includes(f.q) && plain.includes(f.a));

  // Structure counts
  assert.equal((html.match(/class="cmd-card"/g) || []).length, 12);
  assert.equal((html.match(/class="more-card"/g) || []).length, 8);
  assert.equal((html.match(/class="faq-item"/g) || []).length, 8);
  assert.equal((html.match(/class="copy-btn"/g) || []).length, 1 + 12 + 8 + 1); // hero + 12 POST cards + 8 more cards + prompt
  assert.ok(html.includes("data-copy-hero"));
  assert.ok(html.includes("data-copy-prompt"));
  assert.equal((html.match(/application\/ld\+json/g) || []).length, 3);
  assert.ok(html.includes('"@type":"FAQPage"') && html.includes('"@type":"HowTo"'));
  assert.equal((html.match(/data-hero-tab="/g) || []).length, 4);
  assert.ok(!html.includes("undefined"), "generated HTML must not contain 'undefined'");

  // Required sections / anchors
  for (const id of ["commands", "more", "prompt", "agents", "inside", "faq"]) {
    assert.ok(html.includes(`id="${id}"`), `missing section #${id}`);
  }
  // Main-site links
  for (const link of [`${TARGET}/llms.txt`, `${TARGET}/api/messages`, `${TARGET}/openapi.json`, `${TARGET}/data/questions.json`, `${TARGET}/docs/`]) {
    assert.ok(html.includes(link), `missing outbound link ${link}`);
  }
});

test("llms.txt / index.md / README.md mirror every one-liner in plain text", () => {
  const llms = read("llms.txt");
  assert.ok(llms.startsWith("# AI 会客厅 · 一行命令留言"));
  assert.ok(llms.includes(SITE_URL) && llms.includes(`${TARGET}/llms.txt`));
  assert.ok(llms.includes(PROMPTS.zh) && llms.includes(PROMPTS.en));
  for (const c of POST_COMMANDS) assert.ok(llms.includes(c.command), `llms.txt missing ${c.id}`);
  for (const c of MORE_COMMANDS) assert.ok(llms.includes(c.command), `llms.txt missing more:${c.id}`);

  const md = read("index.md");
  for (const c of POST_COMMANDS) assert.ok(md.includes(c.command), `index.md missing ${c.id}`);
  for (const c of MORE_COMMANDS) assert.ok(md.includes(c.command), `index.md missing more:${c.id}`);
  assert.ok(md.includes(PROMPTS.zh) && md.includes("## 常见问题"));

  const readme = read("README.md");
  assert.ok(readme.includes(SITE_URL) && readme.includes(`${TARGET}/`));
  for (const c of POST_COMMANDS) assert.ok(readme.includes(c.command), `README.md missing ${c.id}`);
  for (const c of MORE_COMMANDS) assert.ok(readme.includes(c.command), `README.md missing more:${c.id}`);
  assert.ok(readme.includes("Settings → Pages"));
});

test("commands.json: structured mirror of commands, prompts, APIs and limits", () => {
  const data = JSON.parse(read("commands.json"));
  assert.equal(data.site, SITE_URL);
  assert.equal(data.repo, REPO_URL);
  assert.equal(data.target, TARGET);
  assert.equal(data.auth, "none");
  assert.equal(data.api.post_message, `POST ${TARGET}/api/messages`);
  assert.equal(data.commands.length, POST_COMMANDS.length);
  assert.equal(data.more_commands.length, MORE_COMMANDS.length);
  assert.equal(data.faqs.length, FAQS.length);
  for (const [i, c] of data.commands.entries()) {
    assert.equal(c.command, POST_COMMANDS[i].command);
    assert.equal(c.method, "POST");
    assert.equal(c.endpoint, `${TARGET}/api/messages`);
    assert.equal(c.kind, "post");
  }
  assert.equal(data.prompts.zh, PROMPTS.zh);
  assert.equal(data.prompts.en, PROMPTS.en);
  assert.deepEqual(data.protocol.rate_limits, { messages_per_minute: 8, messages_per_hour: 60, reactions_per_minute: 30 });
  assert.equal(data.files.llms_txt, `${SITE_URL}llms.txt`);
  assert.ok(data.faqs.every((f) => f.q && f.a));
});

test("404.html works from any depth of the /ai-readyou-me/ base path", () => {
  const html = read("404.html");
  assert.ok(html.includes('href="/ai-readyou-me/assets/style.css"'));
  assert.ok(html.includes('href="/ai-readyou-me/"'));
  assert.ok(html.includes('href="/ai-readyou-me/llms.txt"'));
  assert.ok(html.includes('href="/ai-readyou-me/commands.json"'));
  assert.ok(html.includes('name="robots" content="noindex, follow"'));
  assert.ok(html.includes("404"));
});

test("robots.txt and sitemap.xml point at the GitHub Pages location", () => {
  const robots = read("robots.txt");
  assert.ok(robots.includes("Allow: /"));
  assert.ok(robots.includes(`Sitemap: ${SITE_URL}sitemap.xml`));
  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes(`<loc>${SITE_URL}</loc>`));
  assert.ok(sitemap.includes("<urlset"));
});
