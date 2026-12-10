# Skill Atlas

![Skill Atlas: find skills by category in the / menu of DeepSeek Harness](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/social-preview.png)

[![npm downloads](https://img.shields.io/npm/dm/dsh-skill-atlas?logo=npm&logoColor=red&label=downloads)](https://www.npmjs.com/package/dsh-skill-atlas)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4D6BFE)](https://www.npmjs.com/package/@deepseek-ai/dsh)
[![npm](https://img.shields.io/npm/v/dsh-skill-atlas?logo=npm&logoColor=red&label=npm)](https://www.npmjs.com/package/dsh-skill-atlas)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md)

A category-first skill browser for DeepSeek Harness. It adds a **skill category layer to the `/` menu**, a **maintenance panel** behind a sidebar icon, and a **settings page** for every model-backed feature. Skills are found by category rather than by name.

![The Skill Atlas category layer at the top of the `/` menu](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/atlas-loop.en.webp)

Install it and the categories fill themselves: new skills are filed and given aliases by the model, with no action on your part. The list of skills ordered by name stays where it was.

## Language

The UI follows the DeepSeek Harness locale. Chinese and English are both shipped: category labels, panel copy, settings and menu rows are translated at render time, and the model writes aliases and category proposals in the same language. Skill aliases authored in Chinese stay searchable but are hidden from the English panel.

## Features

- **Categories in `/`** — Design / Writing / Engineering / Deliver / Research / Organize / Method. Clicking a row lists that category's skills in place; clicking the row's `›` chevron (or pressing <kbd>Tab</kbd> on it) expands the category and adds a row at the top to go back up.
- **Frequent and Pinned** — pinned and recently used skills float above the taxonomy; pinned skills also get their own pseudo-category.
- **Semantic fallback** — when a typed query matches nothing literally, one model call guesses a candidate ("Maybe you mean…"). While the model works, the menu shows a placeholder row that the answer replaces, so the menu never sits empty; the query is sent 450 ms after typing stops, calls are at least 3 seconds apart, and the answer is cached for 24 hours. Nothing is looked up while an input method is composing pinyin.
- **Zero-perception classification** — new skills are classified and given Chinese aliases by the configured default model. Undecided ones retry after 24h.
- **Category proposals** — when existing categories cannot hold a batch of skills, the model suggests a new one. Nothing is created until you press "Create and file".
- **Hidden skills** — hide a skill from every `/` surface without deleting files; a filter chip brings them back.
- **Maintenance panel** — filters (all / pinned / used / unused / hidden), token search, sort, inline rename, aliases, subcategories, pin, hide.
- **`find_skill` tool** — lets the agent search skills that are normally invisible to it (`disable-model-invocation`), and recommend a slash command instead of invoking it.
- **Settings page** — AI master switch, per-feature toggles, model override, daily call budget, token usage, `find_skill` telemetry, last semantic attempt.
- **Skill updates** — the bundled `/skill-update` skill checks the four git sources, shows commit dates and drift, and applies only verified updates after a backup. The deterministic work (hashing, baselines, copying) is done by `tools/update-skills.mjs`; there is no settings toggle for it.

A category expanded in place. The row at the top shows where you are and goes back up; picking a row fills `/skill-name ` into the composer.

![A single category expanded in the `/` menu](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/menu-drill.en.png)

Semantic fallback: when a query matches no skill name or alias, the model proposes a candidate. `做个竞品对比表` matches no name, but `对比` occurs in `vendor-scan`'s description, and that is the skill returned.

![The semantic fallback in the `/` menu](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/menu-semantic.en.png)

The maintenance panel behind the sidebar icon: categories with counts, filters, aliases, pins and hidden skills. A category proposed by the model is written only after **Create and file**.

![The Skill Atlas maintenance panel](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/panel.en.png)

## Where things are

| Entry | What it does |
|---|---|
| `/` menu | Skills by category; pinned and recent ones first |
| Sidebar **Skill Atlas** panel | Categories, aliases, pins, hidden skills |
| `find_skill` tool | The agent looks a skill up by the task you describe, and recommends a `/command` instead of invoking it |
| `/skill-sync` | Files the uncategorized skills by hand, when the AI is off |
| Automatic classification | New skills are filed and given aliases by the model; nothing to run |
| Category proposals | When the existing categories cannot hold a batch, the model suggests a new one; it is created only after you confirm |

## Install

In **Plugins → Add plugin**, type `dsh-skill-atlas` and press **Install**. If you install through the mainland China mirror, see the [mirror note](#mirror-note) below:

![Adding dsh-skill-atlas through the Add plugin dialog](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/add-plugin.en.png)

Or from the command line:

```bash
dsh plugin --profile web add dsh-skill-atlas
```

Replace `web` with your profile name. To update later, `dsh plugin --profile web update dsh-skill-atlas`.

A git URL or a local checkout works too:

```bash
dsh plugin --profile web add github:pillumina/dsh-skill-atlas
dsh plugin --profile web add /path/to/dsh-skill-atlas
```

No build step and no restart. A 30-second walkthrough is attached to each [release](https://github.com/pillumina/dsh-skill-atlas/releases).

### Mirror note

On npmmirror, the package's first-publish placeholder version (`0.0.0-stage`) currently fails to download through pnpm with `numeric field was not a number`. This is a sync problem on the mirror's side; npmjs.org is not affected. Until the mirror catches up, point the profile at the official registry with a `.npmrc`:

```bash
echo 'registry=https://registry.npmjs.org' > ~/.dsh/profiles/web/.npmrc
```

Replace `web` with your profile name.

### First run

- The plugin seeds the eight categories and no skill mappings at `~/.dsh/skill-atlas/catalog.json`. Every installed skill starts under **Uncategorized**; with AI on, the background classifier files them in batches.
- With AI features on and a default model configured, new skills are classified in the background, in batches, with no further action.
- With AI off, or no default model, run `/skill-sync` once to file them by hand.

## Data

Everything lives in `~/.dsh/skill-atlas/`:

| File | Purpose |
|---|---|
| `catalog.json` | The truth: categories, aliases, pins, hidden flags |
| `config.json` | AI switches, model override, daily limit |
| `state.json` | Daily calls/tokens, misses, proposals, caches |
| `usage.json` | Last-used timestamps derived from session logs |
| `provenance.json` | Baseline hashes for `tools/update-skills.mjs` |

Host routes are read/write over `/api/skill-atlas/*`; writes are validated and revision-checked, and never touch any `SKILL.md`.

## Update copied skills

Use `/skill-update`; it runs the read-only check first, summarizes by status and commit date, and only writes after you confirm. The same script is usable directly:

```bash
node tools/update-skills.mjs --check          # read-only report
node tools/update-skills.mjs --pull --check   # pull sources first
node tools/update-skills.mjs --adopt          # baseline skills that already match upstream
node tools/update-skills.mjs --apply          # update only verified-stale copies, after a backup
node tools/update-skills.mjs --apply --force a,b   # explicit override, still backed up
```

Skills shipped by other plugins follow that plugin's version; skills that come with the app follow the app version. Only copied skills are managed here.

## Bundled skills

Installing the plugin also registers two user-invocable skills:

- `/skill-sync` — files uncategorized skills into categories, and proposes a new category when nothing fits.
- `/skill-update` — updates copied skills from four git sources with baseline hashes, backups and an explicit `--force` gate.

## Development

```bash
npm test          # node --test test/*.test.mjs
npm run check     # syntax check for both halves
```

`client.js` is a hand-written browser module wrapped in `window.__ModuleLoader__.load`; `index.js` is the host half (Cordis plugin). No build step.

## Known trade-offs

- No in-panel SKILL.md viewer: the body is agent instructions, and the panel is a low-frequency surface.
- One primary category per skill; secondary meaning comes from aliases.
- Two levels maximum: parent and child. A child that grows should be promoted, not nested deeper.

## License

MIT
