/**
 * Take the README screenshots against a running disposable profile.
 *
 *   node scripts/capture/shoot.mjs --url http://127.0.0.1:55415/?token=... \
 *     --out docs/images
 *
 * Needs a Chromium that renders backdrop blur: `channel: 'chrome'` uses the
 * installed Google Chrome, which draws the slash menu the way users see it.
 * The headless shell drops the blur and lets the page behind the menu bleed
 * through, so do not use it for these shots.
 */
import fs from 'node:fs'
import path from 'node:path'

const PW = process.env.PLAYWRIGHT_PATH ?? 'playwright'
const playwright = await import(PW)
// playwright-core is CommonJS: the named export lives on `default` there.
const chromium = playwright.chromium ?? playwright.default?.chromium
if (!chromium) {
  console.error(`no chromium in ${PW}; set PLAYWRIGHT_PATH to a playwright install`)
  process.exit(1)
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const URL = arg('url')
const OUT = path.resolve(arg('out', 'docs/images'))
const ONLY = arg('locale')
/** A query no skill name, alias or category contains, so the model is asked. */
const SEMANTIC_QUERY = '做个竞品对比表'

if (!URL) {
  console.error('usage: shoot.mjs --url <web url with token> [--out docs/images] [--locale zh|en]')
  process.exit(1)
}

const LOCALES = [
  { tag: 'zh', locale: 'zh-CN', category: '设计', section: '技能类别' },
  { tag: 'en', locale: 'en-US', category: 'Design', section: 'Categories' },
].filter((entry) => !ONLY || entry.tag === ONLY)

async function dismissDialogs(page) {
  for (let round = 0; round < 8; round++) {
    const dialogs = await page.locator('[role="dialog"]').all()
    if (!dialogs.length) return
    const buttons = await dialogs[0].locator('button').all()
    let clicked = false
    for (const button of buttons) {
      const text = ((await button.innerText()) || '').trim()
      if (/continue|继续|got it|知道了/i.test(text)) {
        await button.click()
        clicked = true
        break
      }
    }
    if (!clicked) await dialogs[0].locator('button').first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(800)
  }
}

/**
 * The floating slash menu: the absolutely positioned, shadow-casting ancestor
 * of a given row label. Anchoring on the text keeps working when the menu is
 * one row tall, which a size heuristic would miss.
 */
async function menuBox(page, needle) {
  return page.evaluate((text) => {
    const leaf = [...document.querySelectorAll('*')].find(
      (node) => node.children.length === 0 && (node.innerText || '').trim() === text,
    )
    if (!leaf) return null
    let node = leaf
    for (let i = 0; i < 10 && node; i++) {
      const style = getComputedStyle(node)
      const rect = node.getBoundingClientRect()
      if (style.position === 'absolute' && style.boxShadow !== 'none' && rect.width > 300) {
        return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
      }
      node = node.parentElement
    }
    return null
  }, needle)
}

/** The composer's own box, so a shot can show what the user typed. */
async function composerBox(page) {
  return page.evaluate(() => {
    const node = document.querySelector('[data-composer-input="true"]')
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  })
}

function union(a, b) {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

/** Scroll the menu so the category section starts at the top of the viewport. */
async function scrollToCategories(page, section, toEnd) {
  await page.evaluate(({ end, title }) => {
    const heading = [...document.querySelectorAll('*')].find(
      (node) => node.children.length === 0 && (node.innerText || '').trim() === title,
    )
    if (!heading) return
    let scroller = heading.parentElement
    while (
      scroller &&
      !(getComputedStyle(scroller).overflowY === 'auto' && scroller.scrollHeight > scroller.clientHeight + 4)
    ) scroller = scroller.parentElement
    if (!scroller) return
    if (end) heading.scrollIntoView({ block: 'start' })
    else scroller.scrollTop = 0
  }, { end: toEnd, title: section })
  await page.waitForTimeout(900)
}

async function crop(page, file, box, pad = 12, topPad = pad, bottomTrim = 0) {
  if (!box) {
    await page.screenshot({ path: file })
    return
  }
  await page.screenshot({
    path: file,
    clip: {
      x: Math.max(0, box.x - pad),
      y: Math.max(0, box.y - topPad),
      width: Math.min(1600, box.w + pad * 2),
      height: Math.min(1400, box.h + pad + topPad - bottomTrim),
    },
  })
}

/** The maintenance panel's own root, for a tight crop. */
async function panelBox(page) {
  return page.evaluate(() => {
    const node = document.querySelector('[class*="atlas-root"]')
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
  })
}

const browser = await chromium.launch({ channel: 'chrome' })
fs.mkdirSync(OUT, { recursive: true })

for (const entry of LOCALES) {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1400 },
    deviceScaleFactor: 2,
    locale: entry.locale,
    colorScheme: 'light',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 160)))

  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(6000)
  await dismissDialogs(page)
  await page.waitForTimeout(600)

  // The `/` menu: every skill, then the category layer.
  const composer = page.locator('[data-composer-input="true"]').first()
  await composer.click({ timeout: 15000 })
  await page.waitForTimeout(300)
  await page.keyboard.type('/')
  await page.waitForTimeout(3000)
  await crop(page, path.join(OUT, `menu-frequent.${entry.tag}.png`), await menuBox(page, entry.section), 12, 12, 28)

  await scrollToCategories(page, entry.section, true)
  await crop(page, path.join(OUT, `menu-categories.${entry.tag}.png`), await menuBox(page, entry.section), 12, 12, 28)
  await scrollToCategories(page, entry.section, false)

  // The semantic fallback. It only fires on a query that matches nothing
  // literally, and it asks a model — so stage the host's answer. The query is
  // chosen so the client's own prefilter would put the same skill in front of
  // the model: "对比" lands in vendor-scan's description, and no skill name,
  // alias or category contains the query.
  await page.route('**/api/skill-atlas/semantic', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matches: [
          {
            name: 'vendor-scan',
            confidence: 'high',
            // The host passes the locale to the model, so the model answers in
            // the interface's language.
            reason:
              entry.tag === 'zh'
                ? '横向对比几个供应商，给出可比较的结论'
                : 'Compare vendors side by side and reach a conclusion',
          },
        ],
      }),
    })
  })
  // The trigger stays as the first character, so the query is appended to it.
  // The client polls while you type and allows one model call every three
  // seconds, so the first keystroke would burn the window and every later
  // poll would come back empty. Type all but the last character, let the
  // window expire, then type the last one: the call that survives carries
  // the whole query.
  const head = SEMANTIC_QUERY.slice(0, -1)
  const tail = SEMANTIC_QUERY.slice(-1)
  await page.keyboard.type(head)
  await page.waitForTimeout(4200)
  await page.keyboard.type(tail)
  await page.waitForTimeout(3500)
  const semantic = await page.evaluate(() => {
    const text = document.body.innerText
    return text.includes('可能是在找') || text.includes('Maybe you mean')
  })
  if (!semantic) console.warn(`[${entry.tag}] the semantic row did not appear`)
  // Show the menu and the typed query together: the whole point is that the
  // user described the task in their own words.
  await crop(
    page,
    path.join(OUT, `menu-semantic.${entry.tag}.png`),
    union(await menuBox(page, 'vendor-scan'), await composerBox(page)),
    12,
    0,
  )
  await page.unroute('**/api/skill-atlas/semantic')

  // Clear the composer and open the menu again for the drill shot.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Meta+A')
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(800)
  await composer.click()
  await page.keyboard.type('/')
  await page.waitForTimeout(2500)

  // Drilled into one category. The row's trailing chevron is the drill
  // affordance; clicking the row text is a settling pick and raises no
  // breadcrumb, so click the chevron.
  const target = await page.evaluate((category) => {
    for (const row of document.querySelectorAll('[role="option"]')) {
      const text = (row.innerText || '').trim()
      if (!text.includes(category) || text.length > 40) continue
      const chevron = row.querySelector('[role="button"]')
      if (!chevron) return { found: true, chevron: false }
      const rect = chevron.getBoundingClientRect()
      return { found: true, chevron: true, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    }
    return { found: false }
  }, entry.category)
  if (target.found) {
    if (target.chevron) await page.mouse.click(target.x, target.y)
    else await page.getByText(entry.category, { exact: true }).first().click()
    await page.waitForTimeout(2400)
    await crop(page, path.join(OUT, `menu-drill.${entry.tag}.png`), await menuBox(page, entry.category), 12, 12, 28)
  } else {
    console.warn(`[${entry.tag}] category "${entry.category}" not found`)
  }

  // The maintenance panel.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Skill Atlas' }).first().click()
  await page.waitForTimeout(3500)
  const panel = await panelBox(page)
  if (panel) {
    await page.screenshot({
      path: path.join(OUT, `panel.${entry.tag}.png`),
      clip: { x: Math.max(0, panel.x - 8), y: 0, width: Math.min(1600, panel.w + 16), height: Math.min(1400, 800) },
    })
  }

  console.log(`[${entry.tag}] written to ${OUT}${errors.length ? ` (page errors: ${errors.join('; ')})` : ''}`)
  await context.close()
}

await browser.close()
