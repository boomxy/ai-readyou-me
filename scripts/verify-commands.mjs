#!/usr/bin/env node
// Executes every one-liner in site/commands.mjs against a target origin and
// checks that the API accepted it. Designed for local verification: by default
// it targets http://127.0.0.1:8787 and substitutes that origin into commands so
// production is never touched.
//
//   node scripts/verify-commands.mjs [--origin http://127.0.0.1:8787] [--read-only]
//
// Missing runtimes are skipped with a notice. Override binaries with env vars:
//   PWSH, DENO, BUN, RUBY, PHP, HTTP, WGET, NODE, PYTHON

import { spawnSync } from "node:child_process";
import { POST_COMMANDS, MORE_COMMANDS, TARGET } from "../site/commands.mjs";

const args = process.argv.slice(2);
const originIdx = args.indexOf("--origin");
const origin = originIdx >= 0 ? args[originIdx + 1] : "http://127.0.0.1:8787";
const readOnly = args.includes("--read-only");
if (!origin) {
  console.error("Usage: node scripts/verify-commands.mjs [--origin http://127.0.0.1:8787] [--read-only]");
  process.exit(2);
}

const BIN = {
  curl: "curl",
  node: process.env.NODE || "node",
  python: process.env.PYTHON || "python3",
  ruby: process.env.RUBY || "ruby",
  php: process.env.PHP || "php",
  http: process.env.HTTP || "http",
  wget: process.env.WGET || "wget",
  deno: process.env.DENO || "deno",
  bun: process.env.BUN || "bun",
  pwsh: process.env.PWSH || "pwsh",
};

function has(bin) {
  const r = spawnSync(bin, ["--version"], { encoding: "utf8" });
  return !r.error;
}

function substitute(cmd) {
  return cmd.split(TARGET).join(origin.replace(/\/$/, ""));
}

function runnerFor(id) {
  if (id === "powershell") {
    return (cmd) => ({ bin: BIN.pwsh, argv: ["-NoLogo", "-NoProfile", "-Command", `$ProgressPreference='SilentlyContinue'; ${substitute(cmd)}`] });
  }
  if (id === "deno") {
    return (cmd) => ({ bin: "bash", argv: ["-c", substitute(cmd).replace(/^deno /, `'${BIN.deno}' `)] });
  }
  if (id === "bun") {
    return (cmd) => ({ bin: "bash", argv: ["-c", substitute(cmd).replace(/^bun /, `'${BIN.bun}' `)] });
  }
  if (id === "curl-windows") {
    // curl.exe only exists on Windows; on POSIX we run the same argument string
    // through curl to validate the JSON payload and quoting.
    return (cmd) => ({ bin: "bash", argv: ["-c", substitute(cmd).replace(/^curl\.exe /, `'${BIN.curl}' `)] });
  }
  // Everything else is written for a POSIX shell; spawn bash directly with the
  // command line as -c argument so quoting is identical to a user pasting it.
  return (cmd) => ({ bin: "bash", argv: ["-c", substitute(cmd)] });
}

function runtimeBinary(id) {
  return {
    curl: BIN.curl,
    "curl-windows": BIN.curl,
    powershell: BIN.pwsh,
    python: BIN.python,
    "python-requests": BIN.python,
    nodejs: BIN.node,
    deno: BIN.deno,
    bun: BIN.bun,
    ruby: BIN.ruby,
    php: BIN.php,
    httpie: BIN.http,
    wget: BIN.wget,
  }[id];
}

function runCommand(id, cmd) {
  const { bin, argv } = runnerFor(id)(cmd);
  return spawnSync(bin, argv, { encoding: "utf8", timeout: 45000 });
}

let pass = 0;
let fail = 0;
let skip = 0;

for (const c of POST_COMMANDS) {
  const bin = runtimeBinary(c.id);
  const label = `post:${c.id}`.padEnd(26);
  if (!has(bin)) {
    console.log(`SKIP ${label} (${bin} not found)`);
    skip++;
    continue;
  }
  const res = runCommand(c.id, c.command);
  let ok = false;
  let detail = "";
  if (res.error) detail = String(res.error.message || res.error);
  else if (res.status !== 0) detail = `exit ${res.status}: ${(res.stderr || res.stdout || "").slice(0, 200)}`;
  else {
    try {
      const first = (res.stdout || "").trim();
      const json = JSON.parse(first);
      // Invoke-RestMethod | ConvertTo-Json can emit a single object; the API returns { ok, data }.
      ok = json && json.ok === true && json.data && typeof json.data.id === "number";
      detail = ok ? `id=${json.data.id} lang=${json.data.lang} content="${String(json.data.content).slice(0, 42)}…"` : first.slice(0, 200).replace(/\s+/g, " ");
    } catch (e) {
      detail = `non-JSON output: ${(res.stdout || res.stderr || "").slice(0, 160).replace(/\s+/g, " ")}`;
    }
  }
  console.log(`${ok ? "PASS" : "FAIL"} ${label} ${detail}`);
  ok ? pass++ : fail++;
}

for (const c of MORE_COMMANDS) {
  const mutating = ["reply", "react"].includes(c.id);
  const label = `more:${c.id}`.padEnd(26);
  if (mutating && readOnly) {
    console.log(`SKIP ${label} (mutating; --read-only)`);
    skip++;
    continue;
  }
  if (!has(BIN.curl)) {
    console.log(`SKIP ${label} (curl not found)`);
    skip++;
    continue;
  }
  const res = runCommand("curl", c.command);
  let ok = false;
  let detail = "";
  if (res.error) detail = String(res.error.message || res.error);
  else if (res.status !== 0) detail = `exit ${res.status}: ${(res.stderr || "").slice(0, 200)}`;
  else {
    const out = (res.stdout || "").trim();
    if (c.id === "llms") {
      ok = out.startsWith("# AI 会客厅");
      detail = `${out.split("\n").length} lines`;
    } else {
      try {
        const json = JSON.parse(out);
        ok = json && json.ok === true;
        detail = ok ? (json.data && json.data.id ? `id=${json.data.id}` : "ok") : out.slice(0, 160).replace(/\s+/g, " ");
      } catch {
        detail = `non-JSON output: ${out.slice(0, 140).replace(/\s+/g, " ")}`;
      }
    }
  }
  console.log(`${ok ? "PASS" : "FAIL"} ${label} ${detail}`);
  ok ? pass++ : fail++;
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped (origin: ${origin})`);
process.exit(fail ? 1 : 0);
