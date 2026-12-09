# Screenshots

`docs/images/` holds the README screenshots. They are taken against a **throwaway
DSH profile**, never against the maintainer's own install: the seeded catalog is
invented, so no private skill name, alias or usage count ever reaches the repo.

## Prerequisites

- `playwright` (or `playwright-core`) reachable from `NODE_PATH`, or set `PLAYWRIGHT_PATH`
- Google Chrome installed — the shots use `channel: 'chrome'`. The Chromium headless
  shell drops `backdrop-filter`, and the slash menu renders half-transparent over it.

## 1. Seed a disposable profile

```bash
node scripts/capture/seed.mjs /tmp/atlas-capture/.dsh            # Chinese
node scripts/capture/seed.mjs /tmp/atlas-capture-en/.dsh --locale en
```

This writes fictional skills, a curated catalog, usage timestamps and one pending
category proposal into that `DSH_HOME`. It touches nothing outside the directory you
name.

`--locale en` gives the skills English descriptions. The plugin translates its own
copy, not the skills', so an English capture needs English skills or the hero reads
as a half-translated page.

## 2. Boot a profile that uses it

`DSH_HOME` and `DSH_AGENTS_HOME` both point at the throwaway home, so neither the
plugin's catalog nor the host's skill list can see the real `~/.dsh`:

```bash
DSH_HOME=/tmp/atlas-capture/.dsh \
DSH_AGENTS_HOME=/tmp/atlas-capture/.agents \
dsh plugin --profile capture add "$PWD"

DSH_HOME=/tmp/atlas-capture/.dsh \
DSH_AGENTS_HOME=/tmp/atlas-capture/.agents \
dsh --profile capture --port 55415 --no-open
```

`dsh web` prints the URL with its browser token. The capture profile has no
credentials, so the sign-in dialog would block the UI: drop a placeholder record in
`$DSH_HOME/.credentials.yaml` (a fake token, never a real one).

The profile's `package.json` needs `@deepseek-ai/dsh-web-app` in
`dsh.profile.bundles`, or the web UI never serves.

## 3. Shoot

```bash
node scripts/capture/shoot.mjs --url 'http://127.0.0.1:55415/?token=...' --out docs/images
```

Writes `menu-frequent`, `menu-categories`, `menu-drill`, `menu-semantic` and
`panel`, each in a `.zh.png` and `.en.png` variant. Pass `--locale zh` or
`--locale en` for one only.

These are the still figures. The video is recorded separately, as a real
interaction — see step 5.

## 4. Record the interaction

```bash
node scripts/capture/flow.mjs --url 'http://127.0.0.1:55415/?token=...' \
  --out scripts/capture/remotion/out --mode loop
node scripts/capture/flow.mjs --url 'http://127.0.0.1:55416/?token=...' \
  --out scripts/capture/remotion/out --mode film --locale en
```

The English recording needs its own instance, seeded with `--locale en` and
listening on its own port.

Playwright drives the real interface and records it. The page gets a fake
cursor, a highlight ring and the captions injected into it, so the pointer, the
highlight and the words share one clock with the pixels they describe and
cannot drift from them.

Each run writes `flow-<mode>.webm` and `flow-<mode>.webm.offset` (where the
action starts inside the capture).

## 5. Render the animated media

```bash
cd scripts/capture/remotion && npm install
cd ../.. && scripts/capture/render.sh
```

`render.sh` trims the dead time off the recordings, writes
`docs/images/atlas-loop.zh.webp` and `atlas-loop.en.webp` — the animated hero —
and `scripts/capture/remotion/out/atlas-intro.mp4`, a 38-second film for a
release or a social post.

The Remotion compositions play the recording and frame it; the captions are
already in the pixels. The loop's first and last frames are the same state, so
the hero has no seam.

Two tools, and they are not interchangeable: `img2webp` (from `brew install webp`)
writes the animated WebP, and Homebrew's `ffmpeg` build has no `libwebp` at all,
so it cannot. Remotion writes the MP4 itself.

## Notes for future changes

- The hero shows a crop of the recording, not the whole window: the README column
  is about 920 px wide, and the menu's own text would shrink to six pixels. The
  crop is 976×626 at the recording's own size, so nothing is resampled.
- The slash menu is a fixed 400 px scroller. All eight categories never fit at once,
  which is why `menu-categories` is the *scrolled* view and `menu-frequent` is the
  top one.
- The category rows carry a trailing `›`. Clicking the row text lists that
  category's skills in place; clicking the chevron (or pressing Tab on the row)
  expands the category and adds the row at the top that goes back up.
- A row's `>` chevron is `role="button"`; drive it by coordinates, since it stops
  the row's own mouse-down from firing.
- `menu-semantic` stages the host's answer to `POST /api/skill-atlas/semantic`
  with a Playwright route: the capture profile has no model. The query
  `做个竞品对比表` matches no skill name, alias or category, and its prefilter
  narrows the model's candidates to exactly `vendor-scan`, so the staged answer is
  the one the real system would return.
- The semantic client waits for the query to settle before it asks the model, so
  a burst of typing asks once and the answer is about the final query. The mock
  route delays its answer by 1.4 s, which is what makes the placeholder row
  visible in the recording.
