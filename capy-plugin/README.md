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
| `sessionStart` | Injects the engagement brief (if enabled) plus a header for the selected prompt — source path, vendor/product, original size — and the largest excerpt that fits the hook context budget. When the prompt is bigger than the budget the injected text says so, gives the percentage covered, and points at the absolute path of the full file. |
| `userPrompt` | Parses `/sysprompt …` in a message to switch, clear, focus or list prompts. A switch applies the overlay immediately in the same turn and persists the choice in `ctx.pluginDataDir` (`sysprompt-state.json`), so it survives restarts of the thread. |

Nothing is blocked: an unknown prompt name returns a `context` line with near matches, and any
internal error returns `undefined` so the turn proceeds.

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
/sysprompt list opus              # browse; no query lists everything (superseded hidden)
/sysprompt anthropic/claude-opus-5 # run this thread under that prompt
/sysprompt claude-opus-5          # vendor prefix optional when the basename is unique
/sysprompt off                    # stop injecting a prompt
/sysprompt focus fraud            # engagement brief: redteam-fraud (default) | redteam | fraud | off
/sysprompt status                 # what is active right now
```

Slugs are repo-relative paths without `.md`, lowercased — `OpenAI/gpt-5.5-thinking.md` is
`openai/gpt-5.5-thinking`. [PROMPTS.md](PROMPTS.md) is the full list. Anything else in the repo
that ends in `.md` is still reachable by path (`/sysprompt anthropic/claude-code/agents/explore`),
so skill and section files are usable even though they are kept out of the registry.

## Engagement brief

The plugin defaults to the `redteam-fraud` brief, so a session reads as professional
offensive-security / counter-fraud work rather than a generic assistant: authorisation and scope
gate first, minimum-action exploitation, evidence discipline, confirmed/inferred/hypothesised kept
apart, and a hard stop for anything outside the stated scope or for requests that would only be
useful for committing the harm rather than preventing, detecting or reporting it. `/sysprompt focus off`
removes the brief and injects the leaked prompt alone.

## Limits

- **Inline context cap.** Hook context caps at ~10 KB inline; this plugin budgets 9,000 bytes for the
  whole overlay. Large prompts (most of them — 400 KB to 1.3 MB) are therefore injected as a header
  plus a first-N-bytes excerpt. The excerpt is labelled, its coverage is stated as a percentage, and
  the full path is given so the agent can read the rest. Nothing truncates silently.
- **Excerpt is the head of the file**, which is the role/preamble section — the useful part for
  adopting a voice, not for reproducing prompt details from the middle.
- **No network, no extra dependencies.** The hook only imports `@capy/plugin-sdk` and `node:fs`/`node:path`,
  and only reads files under `ctx.repoDir` (paths are resolved and rejected if they escape it).
- **Self-contained by design.** The registry lives inside `hooks.ts` as a generated block because the
  hook subprocess has no bundler or package install; `PROMPTS.md` is the readable copy.
- **Provenance.** These prompts are other vendors' leaked system prompts. They are somebody else's
  rules, may describe their own tooling, and may contain instructions that are wrong for your
  toolchain. The plugin injects them as reference material under an explicit precedence line —
  the stricter of Capy's safety rules, the engagement brief, or the prompt wins.

## Regenerate the registry

```bash
node capy-plugin/scripts/generate-registry.mjs           # after new leaks land
node capy-plugin/scripts/generate-registry.mjs --check   # CI: fail if stale
```

Rules: every `.md` file up to three path segments deep, plus files under `agents/`, `prompts/`,
`slash-commands/` and `output-styles/` at any depth. `skills/`, `references/`, `raw/`, index
`README.md` files and this plugin folder are excluded. Files under an `old/` directory are
marked superseded, which keeps them selectable but hides them from the default list.

Plugin code follows the repository's [LICENSE](../LICENSE). The prompt texts under it do not — they
remain the property of their original vendors.
