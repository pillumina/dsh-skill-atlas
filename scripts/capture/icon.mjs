/**
 * Render the marketplace tile: a 192×192 PNG with the four-pane mark on a
 * tinted rounded square. The SVG uses currentColor, so it has to be drawn
 * against a background rather than converted as-is.
 *
 *   node scripts/capture/icon.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')
const PW = process.env.PLAYWRIGHT_PATH ?? 'playwright'
const playwright = await import(PW)
const chromium = playwright.chromium ?? playwright.default?.chromium

const SIZE = 192

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; background: transparent; }
  .tile {
    width: ${SIZE}px; height: ${SIZE}px;
    border-radius: 42px;
    background: linear-gradient(160deg, #4b7bf7 0%, #2f5fe0 100%);
    display: flex; align-items: center; justify-content: center;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.14);
  }
  svg { width: 118px; height: 118px; color: #ffffff; }
</style>
</head>
<body>
  <div class="tile">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/>
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/>
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/>
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>
    </svg>
  </div>
</body>
</html>`

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: SIZE, height: SIZE },
  deviceScaleFactor: 1,
})
await page.setContent(html)
await page.waitForTimeout(500)

const out = path.join(repo, 'assets', 'icon-192.png')
fs.mkdirSync(path.dirname(out), { recursive: true })
await page.screenshot({ path: out, omitBackground: true })
await browser.close()

const { size } = fs.statSync(out)
console.log(`wrote ${out} (${size} bytes)`)
