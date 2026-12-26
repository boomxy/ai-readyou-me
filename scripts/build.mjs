#!/usr/bin/env node
// Builds the ai-readyou-me GitHub Pages site from site/commands.mjs:
//   index.html · 404.html · index.md · llms.txt · commands.json
//   robots.txt · sitemap.xml · README.md · assets/* · favicon.svg · .nojekyll
//
// Usage: node scripts/build.mjs

import { mkdirSync, writeFileSync, copyFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import * as page from "../site/page.mjs";
import { POST_COMMANDS, MORE_COMMANDS, FAQS, SITE_URL, TARGET } from "../site/commands.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_ASSETS = join(ROOT, "site", "assets");
const OUT_ASSETS = join(ROOT, "assets");

/* -------------------------------------------------------------------------- */
/* 1. Validate the source data before generating anything                     */
/* -------------------------------------------------------------------------- */

const errors = [];
if (POST_COMMANDS.length < 4) errors.push("need at least 4 POST commands");
for (const c of POST_COMMANDS) {
  if (/[\r\n]/.test(c.command)) errors.push(`[${c.id}] command must be a single line`);
  if (!c.command.includes(`${TARGET}/api/messages`)) errors.push(`[${c.id}] command must target ${TARGET}/api/messages`);
  if (!c.command.startsWith(c.id === "curl-windows" ? "curl.exe " : c.id === "python-requests" ? "python3 " : c.id === "httpie" ? "http " : c.id === "wget" ? "wget " : c.id === "nodejs" ? "node " : c.id === "curl" ? "curl " : c.id === "powershell" ? "Invoke-RestMethod " : c.id === "python" ? "python3 " : c.id === "deno" ? "deno " : c.id === "bun" ? "bun " : c.id === "ruby" ? "ruby " : c.id === "php" ? "php " : "")) {
    errors.push(`[${c.id}] command does not start with the expected binary`);
  }
  if (c.command.length > 700) errors.push(`[${c.id}] command unexpectedly long (${c.command.length})`);
  if (/[^\x09\x0A\x0D\x20-\x7E]/.test(c.command)) errors.push(`[${c.id}] command should stay ASCII-only for cross-shell safety`);
}
for (const c of MORE_COMMANDS) {
  if (/[\r\n]/.test(c.command)) errors.push(`[${c.id}] more command must be a single line`);
}
if (POST_COMMANDS.filter((c) => c.featured).length !== 4) errors.push("exactly 4 featured POST commands expected");
if (new Set(POST_COMMANDS.map((c) => c.id)).size !== POST_COMMANDS.length) errors.push("duplicate POST command id");
if (errors.length) {
  console.error("Source validation failed:\n" + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}

/* -------------------------------------------------------------------------- */
/* 2. Generate files                                                          */
/* -------------------------------------------------------------------------- */

const outputs = {
  "index.html": page.renderIndexHtml(),
  "404.html": page.render404Html(),
  "index.md": page.renderIndexMd(),
  "llms.txt": page.renderLlmsTxt(),
  "commands.json": page.renderCommandsJson(),
  "robots.txt": page.renderRobots(),
  "sitemap.xml": page.renderSitemap(),
  "README.md": page.renderReadme(),
  ".nojekyll": "",
};

// Subpath / subdomain safety checks.
const home = outputs["index.html"];
const rootRelative = [...home.matchAll(/(?:href|src)="(\/(?!\/)[^"]*)"/g)].map((m) => m[1]);
if (rootRelative.length) {
  console.error("index.html contains root-relative URLs (would break under /ai-readyou-me/): " + rootRelative.join(", "));
  process.exit(1);
}
for (const c of POST_COMMANDS) {
  if (!home.includes(page.esc(c.command)) && !home.includes(c.command)) {
    console.error(`index.html is missing the command for ${c.id}`);
    process.exit(1);
  }
  if (!outputs["llms.txt"].includes(c.command)) {
    console.error(`llms.txt is missing the command for ${c.id}`);
    process.exit(1);
  }
}
// JSON must round-trip.
const parsed = JSON.parse(outputs["commands.json"]);
if (parsed.commands.length !== POST_COMMANDS.length || parsed.more_commands.length !== MORE_COMMANDS.length) {
  console.error("commands.json count mismatch");
  process.exit(1);
}
if (parsed.faqs.length !== FAQS.length) {
  console.error("commands.json FAQ count mismatch");
  process.exit(1);
}
if (!outputs["llms.txt"].includes(SITE_URL) || !outputs["sitemap.xml"].includes(SITE_URL)) {
  console.error("missing canonical site URL");
  process.exit(1);
}
if (!existsSync(join(ROOT, "LICENSE"))) {
  console.warn("warning: LICENSE file is missing");
}

for (const [name, content] of Object.entries(outputs)) {
  writeFileSync(join(ROOT, name), content);
}

/* -------------------------------------------------------------------------- */
/* 3. Copy static assets                                                      */
/* -------------------------------------------------------------------------- */

mkdirSync(OUT_ASSETS, { recursive: true });
for (const file of ["style.css", "app.js", "og.png"]) {
  const src = join(SITE_ASSETS, file);
  if (!existsSync(src)) {
    if (file === "og.png") console.warn("warning: site/assets/og.png missing (run the OG image generator)");
    else throw new Error(`missing asset ${src}`);
  } else {
    copyFileSync(src, join(OUT_ASSETS, file));
  }
}
copyFileSync(join(SITE_ASSETS, "favicon.svg"), join(ROOT, "favicon.svg"));

/* -------------------------------------------------------------------------- */
/* 4. Summary                                                                 */
/* -------------------------------------------------------------------------- */

const sizes = Object.keys(outputs)
  .map((f) => [f, statSync(join(ROOT, f)).size])
  .sort((a, b) => b[1] - a[1])
  .map(([f, s]) => `${f} ${(s / 1024).toFixed(1)}KB`);
console.log(`✓ built ${Object.keys(outputs).length} files + assets`);
console.log(`  POST one-liners: ${POST_COMMANDS.length} (featured ${POST_COMMANDS.filter((c) => c.featured).length}) · more one-liners: ${MORE_COMMANDS.length} · FAQ: ${FAQS.length}`);
console.log(`  sizes: ${sizes.join(" · ")}`);
console.log(`  html sanity: no root-relative URLs · single-line commands verified · zero "${"undefined"}" check: ${!home.includes("undefined") ? "ok" : "FAILED"}`);
if (home.includes("undefined")) process.exit(1);
