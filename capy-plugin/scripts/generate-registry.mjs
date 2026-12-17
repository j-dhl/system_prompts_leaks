#!/usr/bin/env node
// Regenerates the prompt registry embedded in ../hooks.ts (and the human index
// in ../PROMPTS.md) from the markdown files that actually live in this repo.
//
//   node capy-plugin/scripts/generate-registry.mjs           # rewrite
//   node capy-plugin/scripts/generate-registry.mjs --check   # fail if stale
//
// Every markdown file in the repo is registered, so any leak can be used as a
// system prompt. Slugs are derived at load time from the repo-relative path
// (lowercased, minus `.md`), which keeps the generated block small and stable.
//
// Flags: p = prompt-level (the file a session would run under), s = skill or
// supporting section, o = superseded (under an old/ directory).

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = dirname(HERE);
const ROOT = dirname(PLUGIN_DIR);
const HOOKS = join(PLUGIN_DIR, "hooks.ts");
const INDEX = join(PLUGIN_DIR, "PROMPTS.md");

const SKIP_DIRS = new Set([".git", "node_modules", ".github", "capy-plugin"]);
// Repo documentation and index files, not prompts.
const SKIP_FILES = new Set(["readme.md"]);
const PROMPT_DIRS = new Set(["agents", "prompts", "slash-commands", "output-styles"]);
const DEPRECATED_DIRS = new Set(["old", "legacy"]);
const MAX_PROMPT_DEPTH = 3;

const BEGIN = "  // >>> GENERATED:PROMPTS";
const END = "  // <<< GENERATED:PROMPTS";

function walk(dir, out = []) {
  for (const dirent of readdirSync(dir, { withFileTypes: true })) {
    if (dirent.isSymbolicLink()) continue;
    const abs = join(dir, dirent.name);
    if (dirent.isDirectory()) {
      if (SKIP_DIRS.has(dirent.name)) continue;
      walk(abs, out);
    } else if (dirent.isFile() && dirent.name.toLowerCase().endsWith(".md")) {
      out.push(abs);
    }
  }
  return out;
}

function classify(abs) {
  const rel = relative(ROOT, abs).split(sep).join("/");
  const segments = rel.split("/");
  const name = segments[segments.length - 1].toLowerCase();
  if (SKIP_FILES.has(name)) return null;
  if (segments.some((s) => SKIP_DIRS.has(s))) return null;

  const superseded = segments.some((s) => DEPRECATED_DIRS.has(s.toLowerCase()));
  const promptLevel =
    !superseded && (segments.length <= MAX_PROMPT_DEPTH || segments.some((s) => PROMPT_DIRS.has(s)));

  const flags = `${promptLevel ? "p" : "s"}${superseded ? "o" : ""}`;
  return { rel, bytes: statSync(abs).size, flags, promptLevel, superseded };
}

function build() {
  const rows = walk(ROOT)
    .map(classify)
    .filter(Boolean)
    .sort((a, b) => a.rel.toLowerCase().localeCompare(b.rel.toLowerCase()));

  const seen = new Map();
  for (const row of rows) {
    const slug = row.rel.slice(0, -3).toLowerCase();
    if (seen.has(slug)) throw new Error(`duplicate slug ${slug}: ${seen.get(slug)} vs ${row.rel}`);
    seen.set(slug, row.rel);
  }
  return rows;
}

function block(rows) {
  const lines = rows.map((r) => `    "${r.rel}|${r.bytes}|${r.flags}",`);
  return `${BEGIN}\n${lines.join("\n")}\n${END}`;
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Mirrors titleOf() in hooks.ts — keep the two in step.
const BRAND_CASE = {
  gpt: "GPT", glm: "GLM", qwen: "Qwen", kimi: "Kimi", claude: "Claude", gemini: "Gemini",
  grok: "Grok", muse: "Muse", llama: "Llama", minimax: "MiniMax", deepseek: "DeepSeek",
  copilot: "Copilot", cursor: "Cursor", mistral: "Mistral", perplexity: "Perplexity",
  notion: "Notion", anthropic: "Anthropic", openai: "OpenAI", meta: "Meta", xai: "xAI",
  google: "Google", microsoft: "Microsoft", pi: "Pi", misc: "Misc",
  api: "API", cli: "CLI", ide: "IDE", sdk: "SDK", mcp: "MCP", ios: "iOS", macos: "macOS",
  tts: "TTS", asr: "ASR", vlm: "VLM", llm: "LLM", pdf: "PDF", pptx: "PPTX", xlsx: "XLSX",
  cua: "CUA", ui: "UI", ai: "AI", sql: "SQL", css: "CSS", html: "HTML", json: "JSON",
};

function titleToken(token) {
  const lower = token.toLowerCase();
  if (BRAND_CASE[lower]) return BRAND_CASE[lower];
  if (/^[0-9v][0-9a-z.]*$/i.test(token)) return token;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function titleOf(rel) {
  const parts = rel.replace(/\.md$/, "").split("/");
  const vendor = titleToken(parts[0] ?? "");
  const name = parts[parts.length - 1] ?? "";
  const dated = /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(name);
  const product = (dated ? dated[2] : name)
    .split(/[-_ ]+/)
    .filter(Boolean)
    .map(titleToken)
    .join(" ");
  if (!product) return vendor;
  return dated ? `${vendor} — ${product} (${dated[1]})` : `${vendor} — ${product}`;
}

/** Two prompt-level files claiming one model title would make routing ambiguous. */
function titleCollisions(rows) {
  const byTitle = new Map();
  for (const row of rows) {
    if (!row.promptLevel) continue;
    const title = titleOf(row.rel);
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(row.rel);
  }
  return [...byTitle.entries()].filter(([, rels]) => rels.length > 1);
}

function index(rows) {
  const prompts = rows.filter((r) => r.promptLevel);
  const others = rows.filter((r) => !r.promptLevel);
  const byVendor = new Map();
  for (const row of rows) {
    const vendor = row.rel.split("/")[0];
    if (!byVendor.has(vendor)) byVendor.set(vendor, []);
    byVendor.get(vendor).push(row);
  }

  const out = [
    "# Prompt index",
    "",
    "Generated by `scripts/generate-registry.mjs` from the markdown in this repo — do not edit by hand.",
    "Re-run it after new leaks land. Every slug below is accepted by `/sysprompt <slug>`.",
    "",
    `**${rows.length} entries**: ${prompts.length} prompt-level (a session can run under these directly), ` +
      `${others.length} skill or supporting sections, ` +
      `${rows.filter((r) => r.superseded).length} superseded.`,
    "",
    "Slugs are the repo-relative path without `.md`, lowercased — `Anthropic/claude-opus-5.md` is",
    "`anthropic/claude-opus-5`.",
    "",
  ];

  for (const vendor of [...byVendor.keys()].sort()) {
    const files = byVendor.get(vendor);
    const main = files.filter((r) => r.promptLevel);
    const aux = files.filter((r) => !r.promptLevel);
    out.push(`## ${vendor}`, "");
    for (const row of main) {
      out.push(`- **${titleOf(row.rel)}** — \`${row.rel.slice(0, -3).toLowerCase()}\` · ${formatBytes(row.bytes)}`);
    }
    if (aux.length > 0) {
      out.push("", `<details><summary>${aux.length} skill / supporting files</summary>`, "");
      for (const row of aux) {
        out.push(
          `- ${titleOf(row.rel)} — \`${row.rel.slice(0, -3).toLowerCase()}\` · ${formatBytes(row.bytes)}${row.superseded ? " _(superseded)_" : ""}`,
        );
      }
      out.push("", "</details>");
    }
    out.push("");
  }
  return out.join("\n");
}

const rows = build();
const nextHooks = readFileSync(HOOKS, "utf8");
const start = nextHooks.indexOf(BEGIN);
const end = nextHooks.indexOf(END);
if (start === -1 || end === -1 || end < start) {
  throw new Error(`generated-registry markers missing from ${HOOKS}`);
}
const updated = `${nextHooks.slice(0, start)}${block(rows)}${nextHooks.slice(end + END.length)}`;
const nextIndex = index(rows);

if (process.argv.includes("--check")) {
  const hooksStale = nextHooks !== updated;
  const indexStale = readFileSync(INDEX, "utf8") !== nextIndex;
  if (hooksStale || indexStale) {
    console.error("registry is stale — run: node capy-plugin/scripts/generate-registry.mjs");
    process.exit(1);
  }
  console.log(`registry up to date (${rows.length} entries)`);
  process.exit(0);
}

writeFileSync(HOOKS, updated, "utf8");
writeFileSync(INDEX, nextIndex, "utf8");
const prompts = rows.filter((r) => r.promptLevel).length;
console.log(
  `wrote ${rows.length} entries (${prompts} prompt-level, ${rows.length - prompts} skill/supporting, ` +
    `${rows.filter((r) => r.superseded).length} superseded) into hooks.ts and PROMPTS.md`,
);
const collisions = titleCollisions(rows);
console.log(
  collisions.length === 0
    ? "titles: every prompt-level file has its own model title"
    : `titles: ${collisions.length} titles shared by more than one prompt-level file (routing prefers the shallowest):`,
);
for (const [title, rels] of collisions.slice(0, 20)) {
  console.log(`  ${title}: ${rels.join(", ")}`);
}
