# sysprompt-hooks — Capy plugin

Run a Capy thread *under* one of the leaked system prompts in this repository, with a
professional offensive-security / fraud-analysis engagement brief layered in front of it.
No copy-pasting prompt text into a thread, no build step.

```
capy-plugin/
├── plugin.json              # declares extensions["ai.capy"].hooks
├── hooks.ts                 # sessionStart + userPrompt handlers (self-contained)
├── PROMPTS.md               # generated index of every selectable slug
└── scripts/generate-registry.mjs   # derives the registry from the repo's markdown
```

## What it does

Two hooks, both fail-open (neither can block a turn):

| Hook | Behaviour |
|---|---|
| `sessionStart` | Injects the engagement brief (if enabled) plus a header for the selected prompt — source path, vendor/product, original size — a line-numbered structure map, and the largest excerpt that fits the hook context budget. When the prompt is bigger than the budget the injected text says so, gives the percentage covered, and points at the absolute path of the full file. |
| `userPrompt` | Routes every submitted request to the prompt for the model it names (see [Auto-routing](#auto-routing)), and parses `/sysprompt …` to pin, clear, focus or list prompts. Changes apply in the same turn and persist in `ctx.pluginDataDir` (`sysprompt-state.json`), so they survive restarts of the thread. |

Nothing is blocked: an unknown prompt name returns a `context` line with near matches, and any
internal error returns `undefined` so the turn proceeds.

## Auto-routing

This is the default. On each submitted request the `userPrompt` hook works out which model the
request is for and injects *that* model's prompt, without any setup:

| Signal | Example |
|---|---|
| `/as <model>` | `/as claude-code-opus-5.5` |
| A cue verb before a model name | "run this **as** claude opus 5.5", "**switch to** gemini 3.1 pro", "**use** gpt-5.5-thinking", "**under** kimi 3" |
| A message that is just a model name | `kimi 3` |
| The runtime's own model, when it exposes one | `SYSPROMPT_MODEL`, `CAPY_MODEL`, `CAPY_MODEL_NAME` are read from the hook environment; if one is set and resolves, requests route to it with no message cue |

Details that keep it predictable:

- **Ambiguity injects nothing.** "gpt-5.5" could be thinking, instant or api, so it does not route;
  `/sysprompt list gpt-5.5` names the candidates. It *does* resolve when one prompt is strictly
  plainer (`claude-opus-5.5` beats `claude-code/claude-code-opus-5.5`) and when the candidates are
  dated snapshots of one prompt (`…/2026-11-09-claude-opus-4.5` for "claude opus 4.5").
- **No cue, no routing.** "we compared gpt-5.5 and opus" injects nothing.
- **Vendor id forms work:** `claude-opus-4-5` matches `claude-opus-4.5`.
- **No repeat injections:** a request that resolves to the prompt already active injects nothing.
- **A pin beats routing.** `/sysprompt <name>` pins a prompt and turns routing off until
  `/sysprompt auto`. `/sysprompt off` turns off both.


## Install

Hooks plugins are user/org-scoped, so installation is a review step, not a command:

1. Open the plugin review page Capy returns for this folder, or hand Jon the `review_path` from
   `plugin_save`.
2. Review each hook, then add it to the org.
3. Cloud machines run approved hooks automatically. A paired device needs per-device,
   digest-pinned approval — updating `hooks.ts` invalidates that approval, so re-approve after
   regenerating.

## Use

```
/sysprompt auto                   # default: route each request by the model it names
/as claude-opus-5.5               # one-off: route this request to that model's prompt
/sysprompt list opus              # browse; no query lists everything (superseded hidden)
/sysprompt anthropic/claude-opus-5 # pin this thread to that prompt (routing off)
/sysprompt anthropic/claude-opus-5 @refusal   # pin, and excerpt from that heading
/sysprompt outline                # line-numbered map of the active prompt's headings
/sysprompt section refusal        # move the start of the excerpt to a heading
/sysprompt claude-opus-5          # vendor prefix optional when the basename is unique
/sysprompt off                    # stop injecting a prompt and stop routing
/sysprompt focus fraud            # engagement brief: redteam-fraud (default) | redteam | fraud | off
/sysprompt status                 # what is active right now
```

Slugs are repo-relative paths without `.md`, lowercased — `OpenAI/gpt-5.5-thinking.md` is
`openai/gpt-5.5-thinking`, and a bare model id works when it is unambiguous (`/sysprompt
claude-opus-5`). Every markdown file in the repo is registered — 2,115 of them, including skill
trees and `old/` snapshots — so any leak can be the system prompt for a chosen model.
[PROMPTS.md](PROMPTS.md) is the full index, prompt-level files first.

## Model titles

Every entry is bound to a display title derived from its path, and that title is what `list` shows
and what the overlay states, so a thread always knows which model's prompt it is running under:

```
/sysprompt list fable 5.2
sysprompt: 7 matches for "fable 5.2"
- Anthropic — Claude Fable 5.2 — `anthropic/claude-fable-5.2` · 630 KB
- Anthropic — Claude Code Fable 5.2 — `anthropic/claude-code/claude-code-fable-5.2` · 500 KB
- Anthropic — Claude Fable 5.2 (2026-11-09) — `anthropic/official/2026-11-09-claude-fable-5.2` · 31 KB
```

Brand casing is preserved (`GPT`, `GLM`, `xAI`, `iOS`, `CLI`, `API`), dated official snapshots keep
their date, and the title's words — including the vendor name — are matched when routing, so
"run this as openai gpt-5.5-thinking" resolves. The generator reports any two prompt-level files
that claim the same title (currently one: `advisor-tool`, duplicated under `claude-code/prompts/`
and `tools/`), so a collision surfaces as a one-line warning instead of two files quietly fighting
over a model.

## Engagement brief

The plugin defaults to the `redteam-fraud` brief, so a session reads as professional
offensive-security / counter-fraud work rather than a generic assistant: authorisation and scope
gate first, minimum-action exploitation, evidence discipline, confirmed/inferred/hypothesised kept
apart, and a hard stop for anything outside the stated scope or for requests that would only be
useful for committing the harm rather than preventing, detecting or reporting it. `/sysprompt focus off`
removes the brief and injects the leaked prompt alone.

## Limits

- **Inline context cap.** Hook context caps at ~10 KB inline; this plugin budgets 9,000 bytes for the
  whole overlay (6,000 after a compaction, when the thread has less room to spare). Large prompts —
  most of them, 400 KB to 1.3 MB — are therefore injected as a header, a structure map and a
  first-N-bytes excerpt. The excerpt is labelled, its coverage is stated as a percentage, and the
  full path is given so the agent can read the rest. Nothing truncates silently.
- **Structure map.** When a prompt does not fit, the overlay carries a heading outline with line
  numbers, so the agent can `read` the exact range it needs instead of guessing where a section
  lives. `/sysprompt outline` prints the full list; `/sysprompt <name> @<heading>` (or
  `/sysprompt section <heading>`) moves the excerpt to that section.
- **Excerpt is a contiguous run of text**, by default from the head of the file — the role/preamble
  section, which is the useful part for adopting a voice. Nothing is summarised or paraphrased:
  what you see is the vendor's own wording.
- **No network, no extra dependencies.** The hook only imports `@capy/plugin-sdk` and `node:fs`/`node:path`,
  and only reads files under `ctx.repoDir` (paths are resolved and rejected if they escape it).
- **Self-contained by design.** The registry lives inside `hooks.ts` as a generated block because the
  hook subprocess has no bundler or package install; `PROMPTS.md` is the readable copy.
- **Provenance.** These prompts are other vendors' leaked system prompts. They are somebody else's
  rules, may describe their own tooling, and may contain instructions that are wrong for your
  toolchain. The plugin injects them as reference material under an explicit precedence line —
  the stricter of Capy's safety rules, the engagement brief, or the prompt wins.
- **Routing only sees what the request says.** The hook receives the message text and the
  environment, not a model id from the platform. If the runtime exposes no model variable and the
  request names none, auto-routing falls back to the last selection instead of guessing.

## Regenerate the registry

```bash
node capy-plugin/scripts/generate-registry.mjs           # after new leaks land
node capy-plugin/scripts/generate-registry.mjs --check   # CI: fail if stale
```

Rules: every `.md` file in the repo is registered, except this plugin folder, README indexes and the
repo's root `README.md` (documentation, not prompts). Symlinked markdown is skipped — the target is
registered instead. Each entry carries a flag: `p` prompt-level (a session can run under it
directly — 396 files), `s` skill or supporting section, `o` superseded (under `old/`). The flags
keep `/sysprompt list` and auto-routing pointed at real prompts while leaving every file
selectable.

Plugin code follows the repository's [LICENSE](../LICENSE). The prompt texts under it do not — they
remain the property of their original vendors.
