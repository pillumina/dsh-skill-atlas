/**
 * Record a real interaction with the plugin, for the README video.
 *
 *   node scripts/capture/flow.mjs --url 'http://127.0.0.1:55415/?token=...' \
 *     --out scripts/capture/remotion/out
 *
 * Nothing here is a mock: Playwright drives the actual UI, the page is
 * recorded as video, and a fake cursor plus the on-screen labels are injected
 * into the page itself so that they are frame-accurate with the interaction.
 */
import fs from 'node:fs'
import path from 'node:path'

const PW = process.env.PLAYWRIGHT_PATH ?? 'playwright'
const playwright = await import(PW)
const chromium = playwright.chromium ?? playwright.default?.chromium

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const URL = arg('url')
const OUT = path.resolve(arg('out', 'scripts/capture/remotion/out'))
if (!URL) {
  console.error('usage: flow.mjs --url <web url with token> [--out dir] [--mode film|loop]')
  process.exit(1)
}
const MODE = arg('mode', 'film')
const LOCALE = arg('locale', 'zh')
const TAG = LOCALE === 'zh' ? 'zh' : 'en'

/** The captions are timed by the recording and drawn by Remotion. */
const CAPTIONS = {
  zh: {
    loop: ['在 `/` 菜单中按类别查找技能'],
    film: [
      '`/` 菜单新增一组技能类别',
      '八个固定类别，每项显示技能数量',
      '选中类别后，菜单内直接列出该类别的技能',
      '字面匹配无结果时，由模型给出候选',
      '类别、别名、收藏与隐藏均在面板内编辑',
    ],
  },
  en: {
    loop: ['Finding a skill by category in the `/` menu'],
    film: [
      'The `/` menu gains a group of skill categories',
      'Eight fixed categories, each with a skill count',
      'Picking a category lists its skills in place',
      'When nothing matches literally, the model proposes one',
      'Categories, aliases, pins and hidden skills are edited in the panel',
    ],
  },
}
const LINES = CAPTIONS[TAG][MODE]
/**
 * The labels the recording points at, in the interface's language. The plugin
 * translates its own copy at render time, so an English capture shows English
 * labels even though the catalog behind it is Chinese.
 */
const LABELS = {
  zh: {
    section: '技能类别',
    category: '设计',
    back: '全部类别',
    proposal: '资料库',
    pending: '正在按意图查找',
  },
  en: {
    section: 'Categories',
    category: 'Design',
    back: 'All categories',
    proposal: 'Library',
    pending: 'Looking by intent',
  },
}[TAG]
const { section: SECTION_LABEL, category: CATEGORY_LABEL, back: BACK_LABEL, proposal: PROPOSAL_LABEL, pending: PENDING_LABEL } = LABELS

fs.mkdirSync(OUT, { recursive: true })

/**
 * Injected into the page: a cursor that follows the pointer, a click ripple,
 * a highlight ring over the element under discussion, and a caption strip.
 */
const OVERLAY = `
(() => {
  const layer = document.createElement('div')
  layer.id = 'atlas-film-layer'
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB",sans-serif;'
  document.body.appendChild(layer)

  const cursor = document.createElement('div')
  cursor.style.cssText = 'position:fixed;left:0;top:0;width:20px;height:20px;margin:-2px 0 0 -2px;will-change:transform;transition:transform .18s cubic-bezier(.2,.8,.2,1);'
  cursor.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 2 L3 16.5 L7.2 12.6 L10 18 L12.4 16.9 L9.6 11.7 L15 11.3 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>'
  layer.appendChild(cursor)

  const ripple = document.createElement('div')
  ripple.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid rgba(61,110,245,.9);opacity:0;'
  layer.appendChild(ripple)

  const caption = document.createElement('div')
  caption.style.cssText = 'position:fixed;left:50%;bottom:350px;transform:translateX(-50%) translateY(6px);opacity:0;transition:opacity .3s ease, transform .3s ease;background:rgba(20,24,30,.92);color:#fff;font-size:34px;line-height:1.35;padding:16px 28px;border-radius:12px;max-width:80vw;box-shadow:0 14px 40px rgba(0,0,0,.3);letter-spacing:.01em;'
  layer.appendChild(caption)

  const ring = document.createElement('div')
  ring.style.cssText = 'position:fixed;border:2px solid rgba(61,110,245,.95);border-radius:10px;box-shadow:0 0 0 4px rgba(61,110,245,.14);opacity:0;transition:opacity .2s ease;'
  layer.appendChild(ring)

  let rippleTimer = null

  // The ring belongs to an element, not to a position: it rides along while
  // the element lives (menu scrolling, drill re-renders) and fades the moment
  // the element leaves the DOM, so a scene change never leaves a box floating
  // over blank space.
  let ringTarget = null
  const placeRing = () => {
    const r = ringTarget.getBoundingClientRect()
    ring.style.left = (r.left - 5) + 'px'
    ring.style.top = (r.top - 5) + 'px'
    ring.style.width = (r.width + 10) + 'px'
    ring.style.height = (r.height + 10) + 'px'
  }
  const followRing = () => {
    if (ringTarget && !ringTarget.isConnected) {
      ringTarget = null
      ring.style.opacity = '0'
    } else if (ringTarget) {
      placeRing()
    }
    requestAnimationFrame(followRing)
  }
  requestAnimationFrame(followRing)

  window.__film = {
    move(x, y) {
      cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)'
      ripple.style.left = x + 'px'
      ripple.style.top = y + 'px'
    },
    click() {
      ripple.style.transition = 'none'
      ripple.style.opacity = '1'
      ripple.style.transform = 'scale(0.4)'
      requestAnimationFrame(() => {
        ripple.style.transition = 'opacity .45s ease, transform .45s ease'
        ripple.style.opacity = '0'
        ripple.style.transform = 'scale(1.6)'
      })
      clearTimeout(rippleTimer)
      rippleTimer = setTimeout(() => { ripple.style.transition = 'none' }, 500)
    },
    highlight(el) {
      ringTarget = el || null
      if (!ringTarget) { ring.style.opacity = '0'; return }
      placeRing()
      ring.style.opacity = '1'
    },
    clearHighlight() {
      ringTarget = null
      ring.style.opacity = '0'
    },
    say(text) {
      caption.textContent = text
      caption.style.opacity = '1'
      caption.style.transform = 'translateX(-50%) translateY(0)'
    },
    hush() {
      caption.style.opacity = '0'
      caption.style.transform = 'translateX(-50%) translateY(6px)'
    },
  }

  document.addEventListener('mousemove', (event) => {
    window.__film.move(event.clientX, event.clientY)
  }, true)
})()
`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    locale: LOCALE === 'zh' ? 'zh-CN' : 'en-US',
    colorScheme: 'light',
    recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  })
  const page = await context.newPage()
  const video = page.video()
  // Playwright starts recording when the context opens, so the page load and
  // the first-run dialogs end up as dead time at the head of the file. Note
  // where the action actually starts so the render step can trim it.
  const recordedAt = Date.now()

  await page.goto(URL, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(4000)

  // Dismiss the first-run dialogs, then install the overlay.
  for (let i = 0; i < 6; i++) {
    const dialogs = await page.locator('[role="dialog"]').all()
    if (!dialogs.length) break
    const buttons = await dialogs[0].locator('button').all()
    let clicked = false
    for (const button of buttons) {
      const text = ((await button.innerText()) || '').trim()
      if (/continue|继续|got it|知道了/i.test(text)) { await button.click(); clicked = true; break }
    }
    if (!clicked) await dialogs[0].locator('button').first().click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(700)
  }
  await page.addScriptTag({ content: OVERLAY })
  await page.waitForTimeout(600)

  // The caption is drawn in the page, so it shares the clock with the pixels
  // it describes and cannot drift from them.
  let line = 0
  const film = async () => {
    const text = LINES[line++]
    if (text === undefined) return
    await page.evaluate((t) => window.__film.say(t), text)
  }
  const hush = async () => {
    await page.evaluate(() => window.__film.hush())
  }
  const highlight = (text) =>
    page.evaluate((t) => {
      const el = t
        ? [...document.querySelectorAll('*')].find(
            (n) => n.children.length === 0 && (n.innerText || '').trim().startsWith(t),
          )
        : null
      window.__film.highlight(el)
    }, text)
  const clearHighlight = () => page.evaluate(() => window.__film.clearHighlight())

  const composer = page.locator('[data-composer-input="true"]').first()
  const box = await composer.boundingBox()
  await page.mouse.move(box.x + 40, box.y + 20)
  const offset = (Date.now() - recordedAt) / 1000
  const actionStart = Date.now()
  console.log('action starts at', offset.toFixed(2), 's')
  await sleep(500)

  if (MODE === 'loop') {
    // One repeatable interaction: type, pick a category, come back.
    await film()
    await composer.click()
    await page.keyboard.type('/')
    await page.waitForTimeout(1100)
    await highlight(SECTION_LABEL)
    await sleep(1200)
    const chevron = await page.evaluate((label) => {
      for (const row of document.querySelectorAll('[role="option"]')) {
        const text = (row.innerText || '').trim()
        if (!text.includes(label) || text.length > 40) continue
        const chev = row.querySelector('[role="button"]')
        if (!chev) return null
        const r = chev.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      return null
    }, CATEGORY_LABEL)
    if (chevron) {
      await page.mouse.move(chevron.x, chevron.y)
      await sleep(400)
      await page.mouse.click(chevron.x, chevron.y)
      await page.evaluate(() => window.__film.click())
      await page.waitForTimeout(1100)
      await highlight(CATEGORY_LABEL)
      await sleep(1200)
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(900)
    await clearHighlight()
    await hush()
    await page.keyboard.press('Meta+A')
    await page.keyboard.press('Backspace')
    // Park the cursor where the loop started, so the seam is invisible.
    await page.mouse.move(box.x + 40, box.y + 20)
    await page.waitForTimeout(1300)
  } else {
    // The full walkthrough.
    await film()
    await composer.click()
    await page.keyboard.type('/')
    await page.waitForTimeout(1500)
    await highlight(SECTION_LABEL)
    await sleep(1700)
    await clearHighlight()

    await film()
    await page.evaluate((title) => {
      for (const node of document.querySelectorAll('*')) {
        if (node.children.length !== 0) continue
        if ((node.innerText || '').trim() !== title) continue
        let scroller = node.parentElement
        while (scroller && !(getComputedStyle(scroller).overflowY === 'auto' && scroller.scrollHeight > scroller.clientHeight + 4)) {
          scroller = scroller.parentElement
        }
        if (!scroller) return
        node.scrollIntoView({ block: 'start' })
      }
    }, SECTION_LABEL)
    await page.waitForTimeout(900)
    // The ring follows its element, so it rides along with the scroll.
    await sleep(1600)
    await clearHighlight()

    await film()
    const chevron = await page.evaluate((label) => {
      for (const row of document.querySelectorAll('[role="option"]')) {
        const text = (row.innerText || '').trim()
        if (!text.includes(label) || text.length > 40) continue
        const chev = row.querySelector('[role="button"]')
        if (!chev) return null
        const r = chev.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }
      return null
    }, CATEGORY_LABEL)
    if (chevron) {
      await page.mouse.move(chevron.x, chevron.y)
      await sleep(450)
      await page.mouse.click(chevron.x, chevron.y)
      await page.evaluate(() => window.__film.click())
      await page.waitForTimeout(1100)
      await highlight(BACK_LABEL)
      await sleep(1500)
      await clearHighlight()
    }

    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+A')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(700)
    await page.route('**/api/skill-atlas/semantic', async (route) => {
      // The model takes a moment; the menu shows a placeholder meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 800))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          matches: [
            {
              name: 'vendor-scan',
              confidence: 'high',
              reason:
                TAG === 'zh'
                  ? '横向对比几个供应商，给出可比较的结论'
                  : 'Compare several vendors side by side and reach a conclusion',
            },
          ],
        }),
      })
    })
    await composer.click()
    // A brisk typing pace: the waiting state should read as a pause, not as
    // the thing the shot is about.
    await page.keyboard.type('/做个竞品对比', { delay: 40 })
    await page.keyboard.type('表')
    // The caption arrives with the keystrokes, not before them.
    await film()
    // Wait for what is actually on screen: the placeholder goes up first, and
    // the answer replaces it a moment later. Sleeping on guessed timings made
    // the placeholder linger and the answer flash past.
    await page.waitForFunction(
      (label) => document.body.innerText.includes(label),
      PENDING_LABEL,
      { timeout: 8000 },
    )
    await highlight(PENDING_LABEL)
    await page.waitForFunction(
      () => document.body.innerText.includes('vendor-scan'),
      null,
      { timeout: 12000 },
    )
    await clearHighlight()
    await highlight('vendor-scan')
    // The answer is the payoff: let it sit.
    await sleep(2600)
    await clearHighlight()

    await film()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+A')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(900)
    const atlas = page.getByRole('button', { name: 'Skill Atlas' }).first()
    const abox = await atlas.boundingBox()
    await page.mouse.move(abox.x + abox.width / 2, abox.y + abox.height / 2)
    await sleep(500)
    await atlas.click()
    await page.evaluate(() => window.__film.click())
    await page.waitForTimeout(1500)
    await highlight(PROPOSAL_LABEL)
    await sleep(1700)
    await clearHighlight()
    await hush()
    await sleep(1200)
  }

  await page.waitForTimeout(800)
  const suffix = TAG === 'zh' ? '' : `-${TAG}`
  const file = path.join(OUT, `flow-${MODE}${suffix}.webm`)
  await context.close()
  await video.saveAs(file)
  await browser.close()
  fs.writeFileSync(`${file}.offset`, String(offset))
  console.log(`wrote ${file} (action starts at ${offset.toFixed(2)}s)`)
}

main().catch((error) => {
  console.error('FATAL', error.message.slice(0, 400))
  process.exit(1)
})
