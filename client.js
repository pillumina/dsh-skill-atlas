/**
 * Client half of dsh-skill-atlas — two surfaces over one data file.
 *
 * 1. The `/` source: one extra group at the very top of the slash menu, the
 *    skill categories. Picking a category drills (`{ text, continue: true }`)
 *    so the draft becomes `/design` and the same source re-lists that
 *    category's skills; picking a skill lands the literal `/name ` exactly
 *    like the built-in skill group, so host-side determinism (dsh-tool-skill's
 *    pre-step boundary) is unchanged.
 *
 * 2. The maintenance panel: a full page behind a sidebar icon, for the things
 *    that are not worth remembering JSON for — pin a skill, move it between
 *    categories, add an alias, create a category. Writes go through the host
 *    route, which validates and atomically replaces the catalog.
 *
 * The flat, name-ranked skill group stays exactly where it was. This is an
 * additive layer, never a replacement: a wrong category guess still leaves
 * every skill reachable from the original list.
 */

window.__ModuleLoader__.load({
  id: 'dsh-skill-atlas',
  factory(require) {
    const React = require('react')

    // ── Copy and locale ─────────────────────────────────────────────────────
    // The whole UI is written in Chinese. English is an overlay: the same
    // strings are translated at render time, so no call site needs a branch.
    // Dynamic sentences go through the pattern list below.
    const EN = {
      '技能类别': 'Categories',
      '常用': 'Frequent',
      '收藏': 'Pinned',
      '未分类': 'Uncategorized',
      '全部': 'All',
      '设计': 'Design',
      '交付': 'Deliver',
      '整理': 'Organize',
      '文档': 'Deliver',
      '会话': 'Organize',
      '写作': 'Writing',
      '工程': 'Engineering',
      '方法': 'Method',
      '调研': 'Research',
      '会话': 'Sessions',
      '可能是在找': 'Maybe you mean',
      '正在按意图查找…': 'Looking by intent…',
      '结果出来会自动替换这一行': 'This row will be replaced',
      '全部类别': 'All categories',
      '别名建议': 'Alias ideas',
      '重复检测': 'Duplicates',
      '技能摘要': 'Summary',
      'AI 整理': 'AI tools',
      '思考中，切走再回来进度不会丢…': 'Thinking. Leaving and coming back keeps progress.',
      '收起': 'Close',
      '收起结果': 'Close results',
      '建议新增类别': 'Suggested category',
      '现有类别装不下这些 skill': 'The current categories cannot hold these',
      '创建并归类': 'Create and file',
      '忽略': 'Ignore',
      'AI 增强': 'AI features',
      '已关闭自动归类、语义查找和整理建议。仍可输入 /skill-sync 手动整理，或到设置里打开。': 'Automatic classification, semantic lookup and suggestions are off. Use /skill-sync to file skills by hand, or enable them in Settings.',
      '搜名字、别名、描述…': 'Search name, alias, description…',
      '搜索技能': 'Search skills',
      '控制所有模型调用：自动归类、语义查找、整理建议': 'Controls every model call: classification, semantic lookup, suggestions',
      '切换排序：最近使用 / 名称': 'Sort: recent / name',
      '最近使用 ↓': 'Recent ↓',
      '名称 A-Z': 'Name A-Z',
      '筛选': 'Filters',
      '用过': 'Used',
      '未用过': 'Unused',
      '隐藏': 'Hide',
      '已隐藏': 'Hidden',
      '显示隐藏': 'Show hidden',
      '取消隐藏': 'Unhide',
      '隐藏后不出现在 / 菜单，文件保留': 'Hidden from the / menu; files stay',
      '取消收藏': 'Unpin',
      '收藏后排在类别最前': 'Pinned first in its category',
      '删除别名': 'Remove alias',
      '+ 别名': '+ alias',
      '模型自动归类，可随时改': 'Classified by the model; editable',
      '双击改名或加说明': 'Double-click to rename or describe',
      '加一句说明，可留空': 'Add a note, optional',
      '保存': 'Save',
      '取消': 'Cancel',
      '新类别名称': 'New category name',
      '创建': 'Create',
      '挂在哪个类别下': 'Parent category',
      '顶层': 'Top level',
      '+ 新建类别': '+ New category',
      '还没有收藏的 skill。点行首的星标收藏。': 'Nothing pinned yet. Use the star at the left of a row.',
      '还没有用过任何 skill。': 'No skill has been used yet.',
      '没有隐藏的 skill。': 'No hidden skills.',
      '没有符合条件的 skill。': 'No skills match.',
      '这个类别下还没有 skill。': 'This category is empty.',
      '清除筛选': 'Clear filters',
      '重新加载': 'Reload',
      '去「全部」里找': 'Browse all',
      '已开启': 'On',
      '已关闭': 'Off',
      '正在读取…': 'Loading…',
      '按类别浏览和整理已安装的 skill。这里控制 / 菜单的分类，以及所有会调用模型的功能。': 'Browse and organize installed skills by category. This page controls the / menu taxonomy and every model-backed feature.',
      '总开关。关闭后新 skill 不再自动归类，/ 里不再有语义猜测，整理建议也不可用。仍可用 /skill-sync 手动整理。': 'Master switch. When off, new skills are not classified, / has no semantic guesses, and suggestions are unavailable. /skill-sync still works.',
      '自动归类新 skill': 'Classify new skills',
      '新装的 skill 交给默认模型归类并生成中文别名。': 'New skills are classified and given aliases by the default model.',
      '语义兜底查找': 'Semantic lookup',
      '字面没命中时，让模型猜一个最可能的 skill。': 'When a query matches nothing literally, one model call guesses.',
      '整理建议': 'Suggestions',
      '别名建议、找重复、技能摘要。': 'Alias ideas, duplicates, summary.',
      '模型': 'Model',
      '留空跟随默认模型。填 provider/model 可以指定更便宜的模型。': 'Empty follows the default model. provider/model pins a cheaper one.',
      '每日调用上限': 'Daily call limit',
      '所有模型调用都计入。超出后静默退回字面匹配。': 'Every model call counts. Past the limit, matching falls back to literal.',
      '今日模型用量': 'Today\'s usage',
      '还没有记录。可能 AI 增强从未开启。': 'No records yet. AI features may never have been on.',
      '最近一次语义查找': 'Last semantic lookup',
      '还没有触发过。输入 / 后再打一个描述性的词（至少 2 个字）就会触发。': 'Not triggered yet. Type / followed by a descriptive query (2+ chars).',
      '还没有被模型调用过。它没有界面入口，只能用这里的计数判断它是否真的有用。': 'Never called by the model. It has no UI, so this counter is the only signal.',
      '清除统计': 'Reset stats',
      '未分类明细': 'Uncategorized details',
      '当前没有未分类的 skill。': 'Nothing is uncategorized.',
      '这些还没归类。下次打开 / 菜单会自动再试一次。也可以到面板下拉手动归类。': 'Still uncategorized. The next / menu open retries. You can also file them from the panel.',
      '界面、审美、截图与视频实拍、无障碍、动画': 'UI, taste, product shots, accessibility, motion',
      '网页、PPT、Office 文档、排版、向导脚本': 'Web pages, slides, Office docs, layout, wizards',
      '文案、润色、复述、技术写作、语气档案': 'Copy, editing, restating, technical writing, voice profile',
      '写码、评审、调试、测试、架构、验证': 'Code, review, debugging, tests, architecture, verification',
      '原则、领域建模、拷问、拆解、规划': 'Principles, domain modeling, grilling, planning',
      '调研、解释「为什么/怎么工作」、参考入库': 'Research, explanations, reference intake',
      '交接、补课、复盘、回忆、知识整理': 'Handoff, catch-up, retro, recall, knowledge grooming',
      '模型与人工都还没判断的': 'Neither the model nor a human decided',
      '正在自动归类': 'Classifying',
      '输入 /skill-sync': 'Run /skill-sync',
      '无': 'None',
      '没有结果': 'No result',
      '没有可用的别名建议': 'No alias ideas',
      '没有发现明显重复': 'No clear duplicates',
      '接受': 'Accept',
      '保存中…': 'Saving…',
      '已保存': 'Saved',
      '目录正在被其他写入更新，请重试': 'The catalog is being updated by another writer; try again',
      '今天的 AI 调用额度用完了': 'Today\'s model budget is used up',
      'AI 增强已关闭': 'AI features are off',
      '没有得到结果，稍后再试': 'No result; try again later',
      '没有读到技能目录': 'Could not read the catalog',
      '重试': 'Retry',
    }

    const RULES = [
      [/^(\d+) 个 · (\d+) 收藏 · (\d+) 用过$/, (m) => `${m[1]} skills · ${m[2]} pinned · ${m[3]} used`],
      [/^(\d+) 个 · \/(.+)$/, (m) => `${m[1]} skills · /${m[2]}`],
      [/^(\d+) 个待归类 · (.+)$/, (m) => `${m[1]} unclassified · ${tr(m[2])}`],
      [/^(\d+) 个$/, (m) => `${m[1]} skills`],
      [/^最近 (.+)$/, (m) => `Last ${m[1]}`],
      [/^读取失败：(.*)$/, (m) => `Failed to load: ${m[1]}`],
      [/^保存失败：(.*)$/, (m) => `Failed to save: ${m[1]}`],
      [/^设置失败：(.*)$/, (m) => `Failed to change setting: ${m[1]}`],
      [/^操作失败：(.*)$/, (m) => `Action failed: ${m[1]}`],
      [/^目录读取失败：(.*)$/, (m) => `Failed to read catalog: ${m[1]}`],
      [/^类别「(.*)」已存在$/, (m) => `Category "${m[1]}" already exists`],
      [/^「(.*)」没有匹配。模型原话：(.*)$/, (m) => `No match for "${m[1]}". Model said: ${m[2]}`],
      [/^「(.*)」→ (.*)$/, (m) => `"${m[1]}" → ${m[2]}`],
      [/^\+ 在「(.*)」下新建子类$/, (m) => `+ New subcategory under "${m[1]}"`],
      [/^\+ 在「(.*)」下新建$/, (m) => `+ New under "${m[1]}"`],
      [/^为 (.*) 添加别名$/, (m) => `Add alias for ${m[1]}`],
      [/^(.*) 的类别$/, (m) => `Category for ${m[1]}`],
      [/^取消收藏 (.*)$/, (m) => `Unpin ${m[1]}`],
      [/^收藏 (.*)$/, (m) => `Pin ${m[1]}`],
      [/^删除别名 (.*)$/, (m) => `Remove alias ${m[1]}`],
      [/^(.+) · 调用 (\d+) \/ (\d+) 次，剩 (\d+) 次$/, (m) => `${m[1]} · ${m[2]}/${m[3]} calls, ${m[4]} left`],
      [/^输入 (.*) \/ 输出 (.*) tokens$/, (m) => `in ${m[1]} / out ${m[2]} tokens`],
      [/^最近 (.*)：(.*) → (.*)$/, (m) => `Last ${m[1]}: ${m[2]} → ${m[3]}`],
      [/^最近 (.*)：(.*)$/, (m) => `Last ${m[1]}: ${m[2]}`],
      [/^可能是在找：(.*)$/, (m) => `Maybe you mean: ${tr(m[1])}`],
    ]

    let currentLang = 'zh'
    const CJK = /[\u4e00-\u9fa5]/

    function tr(text) {
      if (currentLang !== 'en' || typeof text !== 'string' || !CJK.test(text)) return text
      if (EN[text] !== undefined) return EN[text]
      for (const [pattern, render] of RULES) {
        const match = text.match(pattern)
        if (match !== null) return render(match)
      }
      return text
    }

    const TEXT_PROPS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label'])
    const translateNode = (node) => {
      if (typeof node === 'string') return tr(node)
      if (Array.isArray(node)) return node.map(translateNode)
      return node
    }
    const h = (type, props, ...children) => {
      let next = props
      if (props !== null && typeof props === 'object') {
        let changed = false
        const copy = { ...props }
        for (const key of Object.keys(props)) {
          if (TEXT_PROPS.has(key) && typeof props[key] === 'string') {
            const value = tr(props[key])
            if (value !== props[key]) {
              copy[key] = value
              changed = true
            }
          }
        }
        if (changed) next = copy
      }
      return React.createElement(type, next, ...children.map(translateNode))
    }

    const inject = ['inputTriggers', 'sessions', 'remote', 'remote.skills', 'slots']

    const CATALOG_ROUTE = '/api/skill-atlas/catalog'
    const USAGE_ROUTE = '/api/skill-atlas/usage'
    const SEEN_ROUTE = '/api/skill-atlas/seen'
    const CONFIG_ROUTE = '/api/skill-atlas/config'
    const SEMANTIC_ROUTE = '/api/skill-atlas/semantic'
    const ASSIST_ROUTE = '/api/skill-atlas/assist'
    const MISS_ROUTE = '/api/skill-atlas/miss'
    const RESET_ROUTE = '/api/skill-atlas/reset-stats'
    const CLASSIFY_ROUTE = '/api/skill-atlas/classify'
    const PROPOSALS_ROUTE = '/api/skill-atlas/proposals'
    const PROPOSAL_DECIDE_ROUTE = '/api/skill-atlas/proposals/decide'
    const GROUP_NAME = 'atlas'
    const PANEL_ID = 'dsh-skill-atlas-panel'
    const SECTION = '技能类别'
    const MISC = 'misc'
    const CATALOG_TTL_MS = 30_000
    const USAGE_TTL_MS = 60_000

    /** @type {{version:number, categories:Array<{id:string,label:string,aliases?:string[]}>, skills:Record<string,{cat:string,aliases?:string[],pinned?:boolean}>} | null} */
    let catalog = null
    let catalogAt = 0
    let catalogPending = null
    let catalogGeneration = 0
    let catalogRevision = ''
    /** Last-used timestamps by skill name; null means "no recency data". */
    let usage = null
    let usageAt = 0
    let usagePending = null
    /** @type {Map<string, {skills?: readonly any[], promise?: Promise<readonly any[]>}>} */
    const skillCache = new Map()
    /** The most recently settled catalog list, so the panel works before any `/`. */
    let lastSkills = null
    /** The Remote namespace, captured from the plugin root context in apply(). */
    let skillsRemote = null

    const normalize = (value) => String(value ?? '').trim().toLowerCase()
    const timeAgo = (at) => {
      const delta = Math.max(0, Date.now() - at)
      const minutes = Math.floor(delta / 60_000)
      if (currentLang === 'en') {
        if (minutes < 1) return 'just now'
        if (minutes < 60) return `${minutes}m ago`
        const hours = Math.floor(minutes / 60)
        if (hours < 24) return `${hours}h ago`
        const days = Math.floor(hours / 24)
        if (days < 30) return `${days}d ago`
        return `${Math.floor(days / 30)}mo ago`
      }
      if (minutes < 1) return '刚刚'
      if (minutes < 60) return `${minutes} 分钟前`
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return `${hours} 小时前`
      const days = Math.floor(hours / 24)
      if (days < 30) return `${days} 天前`
      return `${Math.floor(days / 30)} 个月前`
    }

    /**
     * The "last used" phrase, in the interface's language. The rule table can
     * only translate a string that starts with the Chinese word, so a row that
     * begins with a pin mark kept its Chinese prefix in the English panel.
     */
    const lastUsedAt = (at) => (currentLang === 'en' ? `Last ${timeAgo(at)}` : `最近 ${timeAgo(at)}`)

    const formatTokens = (value) => {
      const number = Number(value) || 0
      return number >= 1000 ? `${(number / 1000).toFixed(1)}k` : String(number)
    }
    const messageOf = (error) => (error instanceof Error ? error.message : String(error))

    function loadCatalog(force = false) {
      const fresh = !force && catalog !== null && Date.now() - catalogAt < CATALOG_TTL_MS
      if (fresh) return Promise.resolve(catalog)
      if (!force && catalogPending !== null) return catalogPending
      if (force) catalogGeneration += 1
      const generation = catalogGeneration
      catalogPending = fetch(CATALOG_ROUTE, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      })
        .then((response) => {
          if (!response.ok) throw new Error(`catalog ${response.status}`)
          return response.json()
        })
        .then((payload) => {
          if (generation === catalogGeneration) {
            catalog = payload?.catalog ?? payload
            catalogRevision = typeof payload?.revision === 'string' ? payload.revision : ''
            catalogAt = Date.now()
          }
          catalogPending = null
          return catalog
        })
        .catch((error) => {
          catalogPending = null
          throw error
        })
      return catalogPending
    }

    /** Replace the catalog through the host: validated, atomic, revision-checked. */
    async function postCatalog(next) {
      const response = await fetch(CATALOG_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ catalog: next, baseRevision: catalogRevision }),
      })
      const body = await response.json().catch(() => null)
      if (response.status === 409 && body?.catalog !== undefined) {
        return { conflict: true, catalog: body.catalog, revision: body.revision }
      }
      if (!response.ok) {
        throw new Error(body?.message ?? body?.error?.message ?? `HTTP ${response.status}`)
      }
      if (typeof body?.revision === 'string') catalogRevision = body.revision
      catalog = next
      catalogAt = Date.now()
      return { conflict: false }
    }

    function loadUsage() {
      const fresh = usage !== null && Date.now() - usageAt < USAGE_TTL_MS
      if (fresh) return Promise.resolve(usage)
      if (usagePending !== null) return usagePending
      usagePending = fetch(USAGE_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((value) => {
          usage = value
          usageAt = Date.now()
          usagePending = null
          return value
        })
        .catch(() => {
          usagePending = null
          return null
        })
      return usagePending
    }

    // ── Model-backed enhancements ───────────────────────────────────────────
    let atlasConfig = null
    let configAt = 0
    let configPending = null
    /** query → { at, match }; a repeated query never pays for a second call. */
    const semanticCache = new Map()
    /** Debounce before the model is asked, so a burst of typing asks once. */
    const SEMANTIC_DEBOUNCE_MS = 450
    /** Minimum gap between two model calls. */
    const SEMANTIC_MIN_GAP_MS = 3_000
    /** How long an answer stays usable. */
    const SEMANTIC_TTL_MS = 10 * 60_000
    /** How long a failed call is remembered before it is retried. */
    const SEMANTIC_FAIL_TTL_MS = 30_000
    let semanticDebounce = null
    let semanticPending = null
    let semanticAbort = null
    /** Counts schedules, so a late abort only cancels its own work. */
    let semanticSchedule = 0
    const missedQueries = new Set()
    /**
     * Re-poll the open menu. The trigger service owns the per-session
     * controller, which knows how to refresh the rows without touching the
     * hit; `apply` installs the real one.
     */
    let refreshOpenMenu = null
    /** @type {Map<string, Set<() => void>>} */
    const lexiconListeners = new Map()
    let lastSemanticAt = 0
    // IME composition: while pinyin is being composed the composer's value is
    // "zuo", not "做". Looking that up wastes a model call and caches a miss.
    let composing = false
    let lastSessionId = null

    function notifyLexicon(sessionId) {
      for (const listener of [...(lexiconListeners.get(sessionId) ?? [])]) {
        try {
          listener()
        } catch {
          /* one bad consumer must not starve the others */
        }
      }
    }

    function onLexicon(sessionId, listener) {
      const set = lexiconListeners.get(sessionId) ?? new Set()
      set.add(listener)
      lexiconListeners.set(sessionId, set)
      return () => {
        set.delete(listener)
        if (set.size === 0) lexiconListeners.delete(sessionId)
      }
    }

    function loadConfig(force = false) {
      const fresh = !force && atlasConfig !== null && Date.now() - configAt < CATALOG_TTL_MS
      if (fresh) return Promise.resolve(atlasConfig)
      if (!force && configPending !== null) return configPending
      configPending = fetch(CONFIG_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((value) => {
          atlasConfig = value
          configAt = Date.now()
          configPending = null
          return value
        })
        .catch(() => {
          configPending = null
          return null
        })
      return configPending
    }

    async function patchConfig(patch) {
      const response = await fetch(CONFIG_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      })
      if (!response.ok) throw new Error(`config ${response.status}`)
      atlasConfig = await response.json()
      configAt = Date.now()
      return atlasConfig
    }

    function semanticRow(match) {
      return {
        name: match.name,
        description: `可能是在找${match.reason === '' ? '' : `：${match.reason}`}`,
        section: '可能是在找',
        value: JSON.stringify({ kind: 'skill', name: match.name }),
      }
    }

    /** Cheap local narrowing: the model only sees what plausibly relates. */
    function prefilterSkills(file, all, query) {
      const q = normalize(query)
      const tokens = new Set([q])
      for (const token of q.split(/\s+/)) {
        if (token.length <= 2) continue
        for (let i = 0; i + 2 <= token.length; i += 1) tokens.add(token.slice(i, i + 2))
      }
      const scored = []
      for (const skill of all) {
        let score = 0
        const name = normalize(skill.name)
        const description = normalize(skill.description)
        const aliases = aliasesFor(file, skill.name)
        for (const token of tokens) {
          if (name.includes(token)) score += 4
          if (aliases.some((alias) => alias.includes(token))) score += 3
          if (description.includes(token)) score += 2
        }
        if (score > 0) scored.push({ skill, score })
      }
      if (scored.length > 0) {
        return scored
          .sort((a, b) => b.score - a.score)
          .slice(0, 15)
          .map((entry) => entry.skill)
      }
      // No lexical hit at all: fall back to character overlap before giving the
      // model an alphabetical slice, which is guaranteed to be irrelevant.
      const chars = [...new Set([...q].filter((char) => /[\u4e00-\u9fa5a-z0-9]/i.test(char)))]
      const weak = all
        .map((skill) => {
          const haystack = `${normalize(skill.name)} ${aliasesFor(file, skill.name).join(' ')} ${normalize(skill.description)}`
          return { skill, score: chars.filter((char) => haystack.includes(char)).length }
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20)
        .map((entry) => entry.skill)
      return weak.length > 0 ? weak : all.slice(0, 20)
    }

    const classifyAttempted = new Set()
    let classifyBusy = false

    /**
     * Ask the host to classify skills the host cannot see on disk (plugin and
     * workspace skills that still show as 未分类). One batch per open menu; a
     * name attempted in this session is not retried — the host stamps its own
     * 24h recheck window for "misc" answers.
     */
    function requestClassification(sessionId, skills, site) {
      if (site === null || site.ai !== true || site.autoClassify !== true) return
      if (classifyBusy) return
      const fresh = skills.filter((skill) => !classifyAttempted.has(skill.name)).slice(0, 40)
      if (fresh.length === 0) return
      classifyBusy = true
      for (const skill of fresh) classifyAttempted.add(skill.name)
      fetch(CLASSIFY_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          locale: currentLang,
          skills: fresh.map((skill) => ({
            name: skill.name,
            description: String(skill.description ?? '').slice(0, 160),
          })),
        }),
      })
        .then((response) => (response.ok ? response.json() : null))
        .then((value) => {
          if (value?.classified > 0) {
            catalogAt = 0
            notifyLexicon(sessionId)
          }
        })
        .catch(() => {})
        .finally(() => {
          classifyBusy = false
        })
    }

    let missTimer = null

    /** The user typing "cla" -> "clas" is one miss, not five; wait for a pause. */
    function logMiss(query) {
      if (composing) return
      const key = normalize(query)
      if (key.length < 2) return
      if (missTimer !== null) clearTimeout(missTimer)
      missTimer = setTimeout(() => {
        missTimer = null
        if (missedQueries.has(key)) return
        missedQueries.add(key)
        fetch(MISS_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query }),
        }).catch(() => {})
      }, 800)
    }

    /**
     * The row that stands in for the answer while the model works. It is
     * replaced by the answer when the answer lands, so the menu never sits
     * empty waiting for the model.
     */
    function semanticPendingRow() {
      return {
        name: '正在按意图查找…',
        description: '结果出来会自动替换这一行',
        section: '可能是在找',
        value: JSON.stringify({ kind: 'pending' }),
      }
    }

    /**
     * Ask the model once the query settles.
     *
     * The menu is not blocked: it shows the placeholder row, and the answer
     * replaces it when it lands. The old behaviour called the model on the
     * first keystroke and answered every later keystroke with an empty list
     * while the three second window was open, so the menu blanked out
     * mid-typing and the answer arrived seconds after the user stopped.
     */
    function scheduleSemantic(sessionId, file, all, query, signal) {
      if (semanticDebounce !== null) clearTimeout(semanticDebounce)
      if (semanticPending !== null) clearTimeout(semanticPending)
      if (semanticAbort !== null) semanticAbort.abort()
      const key = normalize(query)
      const mine = ++semanticSchedule
      // The controller aborts a candidates call when the menu closes or a new
      // keystroke supersedes it. An abandoned query must not reach the model.
      const cancel = () => {
        if (mine !== semanticSchedule) return
        if (semanticDebounce !== null) {
          clearTimeout(semanticDebounce)
          semanticDebounce = null
        }
        if (semanticPending !== null) {
          clearTimeout(semanticPending)
          semanticPending = null
        }
      }
      if (signal !== undefined) signal.addEventListener('abort', cancel, { once: true })
      semanticDebounce = setTimeout(() => {
        semanticDebounce = null
        const wait = Math.max(0, SEMANTIC_MIN_GAP_MS - (Date.now() - lastSemanticAt))
        semanticPending = setTimeout(() => {
          semanticPending = null
          void runSemantic(sessionId, file, all, query, key)
        }, wait)
      }, SEMANTIC_DEBOUNCE_MS)
    }

    /** One model call for a settled query; the answer is cached and published. */
    async function runSemantic(sessionId, file, all, query, key) {
      const cached = semanticCache.get(key)
      if (cached !== undefined && Date.now() - cached.at < (cached.ttl ?? SEMANTIC_TTL_MS)) return
      lastSemanticAt = Date.now()
      const controller = new AbortController()
      semanticAbort = controller
      try {
        const candidates = prefilterSkills(file, all, query).map((skill) => ({
          name: skill.name,
          cat: categoryOf(file, skill.name),
          description: String(skill.description ?? '').slice(0, 120),
        }))
        const response = await fetch(SEMANTIC_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query, candidates }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('semantic request failed')
        const value = await response.json()
        const matches = Array.isArray(value?.matches) ? value.matches : value?.match ? [value.match] : []
        // A miss is an answer too: cache it so retyping does not re-pay.
        semanticCache.set(key, { at: Date.now(), matches })
      } catch {
        // An aborted call was superseded by a newer query, not a miss.
        if (controller.signal.aborted) return
        // Remember the failure briefly, so the placeholder does not turn into
        // a loop of retries while the menu stays open.
        semanticCache.set(key, { at: Date.now(), matches: [], ttl: SEMANTIC_FAIL_TTL_MS })
      } finally {
        if (semanticAbort === controller) semanticAbort = null
      }
      // The menu re-polls, and the placeholder becomes the answer.
      if (refreshOpenMenu !== null) refreshOpenMenu(sessionId)
      else notifyLexicon(sessionId)
    }

    /**
     * Answer a zero-hit query. A cached answer is returned at once; otherwise
     * the model is scheduled and a placeholder row stands in until it lands.
     */
    function resolveSemantic(sessionId, file, all, query, signal) {
      const key = normalize(query)
      const cached = semanticCache.get(key)
      if (cached !== undefined && Date.now() - cached.at < (cached.ttl ?? SEMANTIC_TTL_MS)) {
        return cached.matches.length === 0 ? [] : cached.matches.map(semanticRow)
      }
      scheduleSemantic(sessionId, file, all, query, signal)
      return [semanticPendingRow()]
    }

    /** Pinned first, then most recently used, then name — a total order, never a partial one. */
    function compareEntries(file, order, a, b) {
      const pinnedA = file.skills?.[a.name]?.pinned === true ? 1 : 0
      const pinnedB = file.skills?.[b.name]?.pinned === true ? 1 : 0
      if (pinnedA !== pinnedB) return pinnedB - pinnedA
      const lastA = order?.skills?.[a.name] ?? 0
      const lastB = order?.skills?.[b.name] ?? 0
      if (lastA !== lastB) return lastB - lastA
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    }

    let seenSignature = ''
    let seenAt = 0

    /**
     * Tell the host what the menu can see. Provider and bundled skills have no
     * file on disk, so this is the only way pending.mjs and the background
     * classifier learn about them.
     */
    function reportSeen(skills) {
      const signature = skills.map((skill) => skill.name).sort().join(',')
      if (signature === seenSignature && Date.now() - seenAt < 5 * 60_000) return
      seenSignature = signature
      seenAt = Date.now()
      fetch(SEEN_ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          skills: skills.map((skill) => ({
            name: skill.name,
            description: String(skill.description ?? '').slice(0, 200),
          })),
        }),
      }).catch(() => {})
    }

    function loadSkills(sessionId, signal) {
      const cached = skillCache.get(sessionId)
      if (cached?.skills !== undefined && Date.now() - cached.at < 60_000) return Promise.resolve(cached.skills)
      if (cached?.promise !== undefined) return cached.promise
      const promise = skillsRemote
        .list({ sessionId }, signal)
        .then((result) => {
          if (!result || !result.ok) throw new Error('skills/list failed')
          const list = result.value.skills
          skillCache.set(sessionId, { skills: list, at: Date.now() })
          lastSkills = list
          reportSeen(list)
          return list
        })
        .catch((error) => {
          skillCache.delete(sessionId)
          throw error
        })
      skillCache.set(sessionId, { promise })
      return promise
    }

    /** The panel is not bound to a session; the newest open session is a fair stand-in. */
    function loadSkillsAny(ctx, force = false) {
      if (force) {
        lastSkills = null
        skillCache.clear()
      }
      if (lastSkills !== null) return Promise.resolve(lastSkills)
      const sessions = ctx.get('sessions')
      const snapshot = sessions?.list?.getSnapshot?.()
      const byId = snapshot?.byId ?? {}
      let best = null
      let bestAt = -1
      for (const [id, row] of Object.entries(byId)) {
        if (row?.origin === 'subagent') continue
        const at = typeof row.updatedAt === 'number' ? row.updatedAt : 0
        if (at >= bestAt) {
          bestAt = at
          best = id
        }
      }
      if (best === null) return Promise.resolve([])
      return loadSkills(best, new AbortController().signal).catch(() => [])
    }

    function categoryOf(file, name) {
      return file.skills?.[name]?.cat ?? MISC
    }

    function labelOf(file, id) {
      return file.categories.find((category) => category.id === id)?.label ?? '未分类'
    }

    /**
     * Resolve a query token to a category.
     *
     * A drill writes `/<id>` into the draft, so the exact id must win over
     * fuzzy matching, and a one-character query must never match half the
     * atlas just because it is a prefix of some alias.
     */
    function findCategory(file, query) {
      const q = normalize(query)
      if (q === '') return null
      const exact = file.categories.find(
        (category) => category.id === q || normalize(category.label) === q,
      )
      if (exact !== undefined) return exact
      if (q.length < 2) return null
      return (
        file.categories.find((category) => {
          const terms = [category.id, category.label, ...(category.aliases ?? [])].map(normalize)
          return terms.some((term) => term !== '' && (term.startsWith(q) || q.startsWith(term)))
        }) ?? null
      )
    }

    function aliasesFor(file, name) {
      return (file.skills?.[name]?.aliases ?? []).map(normalize)
    }

    function skillRow(file, skill, categoryId, order) {
      const description = String(skill.description ?? '').replace(/\s+/g, ' ').trim()
      const meta = []
      if (file.skills?.[skill.name]?.pinned === true) meta.push('★')
      const last = order?.skills?.[skill.name]
      if (typeof last === 'number' && last > 0) meta.push(lastUsedAt(last))
      const line = [...meta, description].filter((part) => part !== '').join(' · ').slice(0, 140)
      return {
        name: skill.name,
        ...(line === '' ? {} : { description: line }),
        section: labelOf(file, categoryId),
        value: JSON.stringify({ kind: 'skill', name: skill.name }),
      }
    }

    function skillsIn(file, all, categoryId) {
      return all.filter((skill) => categoryOf(file, skill.name) === categoryId)
    }

    /** One level only: a parent never has a parent. */
    function childrenOf(file, id) {
      return file.categories.filter((category) => category.parent === id)
    }

    /** A category's own skills plus those of its children. */
    function countIn(file, all, id) {
      const ids = new Set([id, ...childrenOf(file, id).map((category) => category.id)])
      return all.filter((skill) => ids.has(categoryOf(file, skill.name))).length
    }

    function categoryChain(file, category) {
      const chain = []
      let current = category
      while (current !== undefined && current !== null) {
        chain.unshift(current)
        current = typeof current.parent === 'string'
          ? file.categories.find((item) => item.id === current.parent)
          : undefined
      }
      return chain
    }

    /** Skills whose name or alias answers `query` — the "typed something" path. */
    function aliasHits(file, all, query, order) {
      const q = normalize(query)
      if (q === '') return []
      return all
        .filter((skill) => {
          const name = normalize(skill.name)
          return name.includes(q) || aliasesFor(file, skill.name).some((alias) => alias.includes(q))
        })
        .sort((a, b) => compareEntries(file, order, a, b))
        .map((skill) => skillRow(file, skill, categoryOf(file, skill.name), order))
    }

    const translateCandidate = (row) => ({
      ...row,
      name: tr(row.name),
      ...(row.description === undefined ? {} : { description: tr(row.description) }),
      ...(row.section === undefined ? {} : { section: tr(row.section) }),
    })

    async function candidatesRaw(session, request) {
      if (request.position !== 'leading') return []
      lastSessionId = session.sessionId
      // Never search, classify or log while an input method is composing.
      if (composing) return []
      let file
      let all
      let order = null
      let site = null
      try {
        const values = await Promise.all([
          loadCatalog(),
          loadSkills(session.sessionId, request.signal),
          loadUsage(),
          loadConfig().catch(() => null),
        ])
        file = values[0]
        // Hidden skills stay in the catalog (so they can come back) but leave
        // every menu surface: categories, counts, aliases, semantic hints.
        all = values[1].filter((skill) => file.skills?.[skill.name]?.hidden !== true)
        order = values[2]
        site = values[3]
      } catch (reason) {
        return [
          {
            name: 'Skill Atlas 不可用',
            description: `目录读取失败：${messageOf(reason)}。点一下重试。`,
            section: SECTION,
            value: JSON.stringify({ kind: 'noop' }),
          },
        ]
      }
      if (request.signal.aborted) return []

      const query = normalize(request.query)
      if (query === '__fav__') {
        return all
          .filter((skill) => file.skills?.[skill.name]?.pinned === true)
          .sort((a, b) => compareEntries(file, order, a, b))
          .map((skill) => skillRow(file, skill, categoryOf(file, skill.name), order))
      }
      const matched = findCategory(file, query)
      if (matched !== null) {
        const direct = skillsIn(file, all, matched.id)
          .sort((a, b) => compareEntries(file, order, a, b))
          .map((skill) => skillRow(file, skill, matched.id, order))
        const children = childrenOf(file, matched.id)
        if (children.length === 0) return direct
        return [
          ...children.map((child) => ({
            name: child.label,
            description: `${countIn(file, all, child.id)} 个 · /${child.id}`,
            icon: 'folder',
            drill: true,
            section: matched.label,
            value: JSON.stringify({ kind: 'cat', id: child.id }),
          })),
          ...direct,
        ]
      }
      if (query !== '') {
        const hits = aliasHits(file, all, query, order)
        if (hits.length > 0) return hits
        const key = normalize(query)
        // Log the miss so the alias-suggestion pass can learn this wording.
        logMiss(query)
        if (key.length >= 2 && site !== null && site.ai === true && site.semanticSearch === true) {
          return resolveSemantic(session.sessionId, file, all, query, request.signal)
        }
        return []
      }

      // The five you actually reach for, before the taxonomy: usage is
      // concentrated, so this row saves more keystrokes than any category.
      const recent = all
        .map((skill) => ({
          skill,
          pinned: file.skills?.[skill.name]?.pinned === true,
          last: order?.skills?.[skill.name] ?? 0,
        }))
        .filter((item) => item.pinned || item.last > 0)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.last - a.last || (a.skill.name < b.skill.name ? -1 : 1))
        .slice(0, 5)
        .map((item) => ({ ...skillRow(file, item.skill, categoryOf(file, item.skill.name), order), section: '常用' }))

      const pinnedCount = all.filter((skill) => file.skills?.[skill.name]?.pinned === true).length
      const favoriteRow =
        pinnedCount > 0
          ? [
              {
                name: '收藏',
                description: `${pinnedCount} 个`,
                icon: 'folder',
                drill: true,
                section: SECTION,
                value: JSON.stringify({ kind: 'cat', id: '__fav__' }),
              },
            ]
          : []
      const rows = [...recent, ...favoriteRow, ...file.categories
        .filter((category) => category.parent === undefined || category.parent === null)
        .filter((category) => category.id !== MISC)
        .map((category) => ({ category, count: countIn(file, all, category.id) }))
        // An empty category is a dead end: the same atlas in another workspace
        // may have skills for it, so it reappears on its own once it does.
        .filter(({ count }) => count > 0)
        .map(({ category, count }) => ({
          name: category.label,
          description: `${count} 个 · /${category.id}`,
          icon: 'folder',
          drill: true,
          section: SECTION,
          value: JSON.stringify({ kind: 'cat', id: category.id }),
        })),
      ]
      const uncategorized = skillsIn(file, all, MISC)
      if (uncategorized.length > 0) {
        rows.push({
          name: '未分类',
          description: `${uncategorized.length} 个待归类 · ${site !== null && site.ai === true && site.autoClassify !== false ? '正在自动归类' : '输入 /skill-sync'}`,
          icon: 'folder',
          drill: true,
          section: SECTION,
          value: JSON.stringify({ kind: 'cat', id: MISC }),
        })
        requestClassification(session.sessionId, uncategorized, site)
      }
      return rows
    }

    async function candidates(session, request) {
      const rows = await candidatesRaw(session, request)
      return rows.map(translateCandidate)
    }

    function header(session, request) {
      if (!request.drilled || catalog === null) return undefined
      if (normalize(request.query) === '__fav__') {
        return [
          { label: tr('全部类别'), value: JSON.stringify({ kind: 'cat', id: '__root__' }) },
          { label: tr('收藏'), value: JSON.stringify({ kind: 'cat', id: '__fav__' }), current: true },
        ]
      }
      const matched = findCategory(catalog, request.query)
      if (matched === null) return undefined
      const chain = categoryChain(catalog, matched)
      return [
        { label: tr('全部类别'), value: JSON.stringify({ kind: 'cat', id: '__root__' }) },
        ...chain.map((category, index) => ({
          label: tr(category.label),
          value: JSON.stringify({ kind: 'cat', id: category.id }),
          ...(index === chain.length - 1 ? { current: true } : {}),
        })),
      ]
    }

    function onPick({ candidate }) {
      let value
      try {
        value = JSON.parse(candidate.value ?? '')
      } catch {
        return undefined
      }
      if (value?.kind === 'cat') {
        return { text: `/${value.id === '__root__' ? '' : value.id}`, continue: true }
      }
      if (value?.kind === 'skill') return { text: `/${value.name} ` }
      if (value?.kind === 'noop') return { text: '/', continue: true }
      return undefined
    }

    function AtlasIcon({ size = 18 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.5 }),
        h('rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.5 }),
        h('rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.5 }),
        h('rect', { x: 13.5, y: 13.5, width: 7, height: 7, rx: 1.5 }),
      )
    }

    const KIND_LABEL = { suggest: '别名建议', duplicates: '重复检测', summary: '技能摘要' }

    const STYLES = `
.atlas-root{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.atlas-head{display:flex;align-items:center;gap:12px;padding:14px 18px 10px}
.atlas-title{display:flex;align-items:baseline;gap:8px;font-weight:600;font-size:13.5px;white-space:nowrap}
.atlas-title small{font-weight:400;color:var(--dsw-alias-label-tertiary);font-size:11.5px;font-variant-numeric:tabular-nums}
.atlas-search{flex:1;min-width:120px;max-width:360px;height:30px;padding:0 11px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);outline:none;font-size:12.5px}
.atlas-search:focus{border-color:var(--dsw-alias-brand-primary)}
.atlas-search:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.atlas-status{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:11.5px;white-space:nowrap}
.atlas-status.is-error{color:var(--dsw-alias-state-error-primary)}
.atlas-ai{position:relative;display:flex;align-items:center;gap:10px;padding:4px 18px 10px;flex-wrap:wrap;border-bottom:1px solid var(--dsw-alias-border-l1)}
.atlas-switch-line{display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 10px 0 5px;border-radius:999px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px}
.atlas-switch-line:hover{background:var(--dsw-alias-interactive-bg-hover)}
.atlas-switch-line:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.atlas-switch-line.is-on{color:var(--dsw-alias-label-primary)}
.atlas-switch-track{position:relative;width:32px;height:18px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);flex:none;transition:background .15s ease,border-color .15s ease}
.atlas-switch-line.is-on .atlas-switch-track{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.atlas-switch-knob{position:absolute;top:1px;left:1px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform .15s ease}
.atlas-switch-line.is-on .atlas-switch-knob{transform:translateX(14px)}
.atlas-ai-actions{display:flex;gap:2px;align-items:center}
.atlas-ai-btn{height:26px;padding:0 10px;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11.5px}
.atlas-ai-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.atlas-ai-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.atlas-ai-btn:disabled{opacity:.5;cursor:default}
.atlas-ai-btn.is-busy{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.atlas-ai-btn.is-primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
.atlas-ai-right{margin-left:auto;display:flex;gap:6px;align-items:center}
.atlas-ai-off{color:var(--dsw-alias-label-tertiary);font-size:11.5px;flex:1;min-width:200px}
.atlas-progress{position:absolute;left:0;right:0;bottom:-1px;height:2px;overflow:hidden;background:transparent}
.atlas-progress::after{content:'';display:block;height:2px;width:28%;background:var(--dsw-alias-brand-primary);animation:atlas-slide 1.1s ease-in-out infinite}
@keyframes atlas-slide{0%{transform:translateX(-100%)}100%{transform:translateX(360%)}}
.atlas-proposal{margin:12px 18px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;flex:none}
.atlas-proposal-head{display:flex;align-items:baseline;gap:8px;padding:9px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px}
.atlas-proposal-item{padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.atlas-proposal-item:last-child{border-bottom:0}
.atlas-proposal-title{font-size:13px;font-weight:600}
.atlas-proposal-desc{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:2px}
.atlas-proposal-actions{display:flex;gap:8px;margin-top:9px}
.atlas-assist{margin:12px 18px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;display:flex;flex-direction:column;flex:none}
.atlas-assist-head{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px}
.atlas-assist-title{font-weight:600}
.atlas-assist-state{color:var(--dsw-alias-label-tertiary);font-size:11.5px}
.atlas-assist-close{margin-left:auto;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:16px;line-height:1;padding:2px 4px;border-radius:6px}
.atlas-assist-close:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}
.atlas-assist-body{max-height:220px;overflow:auto;padding:10px 12px;line-height:1.6}
.atlas-assist-error{color:var(--dsw-alias-state-error-primary);font-size:12px}
.atlas-skeleton{height:12px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);margin:6px 0;animation:atlas-pulse 1.2s ease-in-out infinite}
@keyframes atlas-pulse{0%,100%{opacity:.5}50%{opacity:1}}
.atlas-body{display:flex;flex:1;min-height:0}
.atlas-cats{width:190px;flex:none;border-right:1px solid var(--dsw-alias-border-l1);overflow:auto;padding:10px 8px;display:flex;flex-direction:column;gap:1px}
.atlas-cat{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:7px 10px 7px 12px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;font-size:12.5px}
.atlas-cat:hover{background:var(--dsw-alias-interactive-bg-hover)}
.atlas-cat:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.atlas-cat.is-active{background:var(--dsw-alias-interactive-bg-active);font-weight:500}
.atlas-cat.is-active::before{content:'';position:absolute;left:2px;top:6px;bottom:6px;width:2px;border-radius:1px;background:var(--dsw-alias-brand-primary)}
.atlas-cat.is-child{padding-left:26px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.atlas-cat.is-misc{margin-top:6px;border:1px dashed var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary)}
.atlas-cat.is-misc .atlas-cat-label{opacity:.8}
.atlas-cat.is-misc .atlas-count{opacity:.7}
.atlas-cat-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atlas-count{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:11px}
.atlas-newcat{display:flex;gap:6px;align-items:center;padding:2px 2px}
.atlas-newcat-input{flex:1;min-width:0;height:26px;padding:0 8px;border-radius:6px;border:1px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12.5px;outline:none}
.atlas-newcat-parent{flex:none;max-width:88px;height:26px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:11.5px}
.atlas-newcat-ok{flex:none;height:26px;width:26px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
.atlas-newcat-ghost{width:100%;margin-top:6px;padding:7px 10px;border:1px dashed var(--dsw-alias-border-l1);border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;text-align:left;font-size:12.5px}
.atlas-newcat-ghost.is-sub{margin-top:4px;border-style:none;padding-left:22px;font-size:12px;opacity:.8}
.atlas-newcat-ghost:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-brand-primary)}
.atlas-list{flex:1;min-width:0;overflow:auto;padding:12px 18px 28px}
.atlas-filters{display:flex;flex-wrap:wrap;gap:6px;margin:0 2px 10px}
.atlas-filter{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:13px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:12px}
.atlas-filter:hover{background:var(--dsw-alias-interactive-bg-hover)}
.atlas-filter.is-on{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.atlas-filter-count{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:11px}
.atlas-list-head{display:flex;align-items:baseline;gap:8px;margin:0 2px 10px;color:var(--dsw-alias-label-secondary);font-size:12px}
.atlas-sort{margin-left:auto;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:11.5px}
.atlas-sort:hover{color:var(--dsw-alias-label-primary)}
.atlas-row{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;margin-bottom:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.atlas-row:hover{border-color:var(--dsw-alias-border-l2)}
.atlas-star{border:0;background:transparent;cursor:pointer;font-size:16px;line-height:1;color:var(--dsw-alias-label-tertiary);padding:2px;border-radius:6px;flex:none}
.atlas-star:hover{background:var(--dsw-alias-interactive-bg-hover)}
.atlas-star.is-on{color:var(--dsw-alias-state-warning-primary, var(--color-amber-500))}
.atlas-main{flex:1;min-width:0}
.atlas-name{display:flex;align-items:center;gap:6px;font-family:var(--dsw-font-family-mono, ui-monospace, monospace);font-size:12.5px}
.atlas-auto{font-size:10px;color:var(--dsw-alias-label-tertiary);border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 4px;font-family:var(--dsw-font-family, system-ui, sans-serif)}
.atlas-desc{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:3px;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.atlas-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center}
.atlas-chip{display:inline-flex;align-items:center;gap:2px;padding:1px 4px 1px 8px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);font-size:11.5px}
.atlas-chip-x{border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;padding:0 3px;border-radius:4px}
.atlas-chip-x:hover{color:var(--dsw-alias-label-primary)}
.atlas-alias{width:76px;height:22px;padding:0 7px;border-radius:10px;border:1px dashed var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font-size:11.5px;outline:none}
.atlas-alias:focus{border-color:var(--dsw-alias-brand-primary)}
.atlas-row-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}
.atlas-used{color:var(--dsw-alias-label-tertiary);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
.atlas-hide{height:22px;padding:0 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;font-size:11px;opacity:.55}
.atlas-row:hover .atlas-hide,.atlas-hide:focus-visible{opacity:1}
.atlas-hide:hover{color:var(--dsw-alias-label-primary)}
.atlas-hide.is-on{color:var(--dsw-alias-state-warning-primary, var(--color-amber-500));border-color:currentColor;opacity:1}
.atlas-select{height:26px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;padding:0 6px;max-width:118px}
.atlas-empty{display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--dsw-alias-label-tertiary);padding:48px 24px;text-align:center;font-size:12.5px}
.atlas-empty .atlas-ai-btn{border-color:var(--dsw-alias-border-l1)}
.atlas-suggest{display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.atlas-suggest:last-child{border-bottom:0}
.atlas-dupe{display:flex;gap:8px;align-items:baseline;padding:5px 0;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.atlas-dupe:last-child{border-bottom:0}
.atlas-hint-inline{color:var(--dsw-alias-label-tertiary);font-size:11.5px}
.atlas-summary{margin:0 0 8px;line-height:1.65}
.atlas-tip{color:var(--dsw-alias-label-secondary);line-height:1.65;font-size:12px}
.atlas-boundary{display:flex;flex-direction:column;gap:10px;padding:24px;color:var(--dsw-alias-label-primary);font-size:13px}
.atlas-boundary .atlas-ai-btn{align-self:flex-start;border-color:var(--dsw-alias-border-l1)}
.atlas-settings{display:flex;flex-direction:column;gap:2px;padding:20px 22px;max-width:640px}
.atlas-settings-title{margin:0 0 2px;font-size:15px;font-weight:600}
.atlas-settings-sub{margin:0 0 16px;color:var(--dsw-alias-label-tertiary);font-size:12px}
.atlas-setting{display:flex;align-items:flex-start;gap:16px;padding:13px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.atlas-setting:last-of-type{border-bottom:0}
.atlas-setting-main{flex:1;min-width:0}
.atlas-setting-label{font-size:13px}
.atlas-setting-desc{color:var(--dsw-alias-label-tertiary);font-size:11.5px;margin-top:3px;line-height:1.5}
.atlas-setting-control{flex:none;display:flex;align-items:center;gap:6px}
.atlas-switch{position:relative;width:38px;height:22px;border-radius:11px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);cursor:pointer;padding:0;transition:background .15s ease,border-color .15s ease}
.atlas-switch.is-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.atlas-switch::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base);transition:transform .15s ease}
.atlas-switch.is-on::after{transform:translateX(16px)}
.atlas-setting-input{height:28px;padding:0 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;outline:none;width:180px}
.atlas-setting-input:focus{border-color:var(--dsw-alias-brand-primary)}
.atlas-setting-input.is-narrow{width:90px}
.atlas-settings-error{color:var(--dsw-alias-state-error-primary);font-size:12px;margin-top:10px}
.atlas-catedit{display:flex;flex-direction:column;gap:4px;padding:4px 2px}
.atlas-catedit-input{height:24px;padding:0 7px;border-radius:6px;border:1px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;outline:none}
.atlas-catedit-input.is-desc{font-size:11.5px;border-color:var(--dsw-alias-border-l1)}
.atlas-catedit-actions{display:flex;gap:6px}
@media (max-width: 720px){
.atlas-cats{width:132px}
.atlas-head{flex-wrap:wrap;gap:8px}
.atlas-search{max-width:none;flex-basis:100%}
.atlas-title small{display:none}
.atlas-row{flex-wrap:wrap}
.atlas-row-side{flex-direction:row;width:100%;justify-content:flex-end}
.atlas-select{max-width:none}
.atlas-hide{opacity:1}
}
`

    class AtlasErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      render() {
        if (this.state.error !== null) {
          return h(
            'div',
            { className: 'atlas-boundary' },
            h('div', null, 'Skill Atlas 界面出错：', messageOf(this.state.error)),
            h('button', { className: 'atlas-ai-btn', onClick: () => this.setState({ error: null }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    /**
     * Panel store never lives inside the component: a running assist, its
     * result, and the current catalog all survive closing and reopening the
     * panel, so the work does not restart and the answer does not vanish.
     */
    function createPanel(ctx) {
      let state = {
        ready: false,
        file: null,
        skills: [],
        config: null,
        error: '',
        status: '',
        assist: { open: false, kind: null, busy: false, result: null, error: '' },
        proposals: [],
      }
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) listener()
      }
      const set = (patch) => {
        state = { ...state, ...patch }
        emit()
      }
      const setAssist = (patch) => set({ assist: { ...state.assist, ...patch } })
      const subscribe = (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
      const snapshot = () => state

      const refresh = async (force = false) => {
        try {
          const [file, skills, config, proposalState, usageState] = await Promise.all([
            loadCatalog(force),
            loadSkillsAny(ctx, force),
            loadConfig(force),
            fetch(PROPOSALS_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
              .then((response) => (response.ok ? response.json() : null))
              .catch(() => null),
            fetch(USAGE_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
              .then((response) => (response.ok ? response.json() : null))
              .catch(() => null),
          ])
          set({
            ready: true,
            file,
            skills,
            config,
            proposals: proposalState?.proposals ?? [],
            usage: usageState,
            error: '',
          })
        } catch (reason) {
          set({ ready: true, error: `读取失败：${messageOf(reason)}` })
        }
      }

      const flash = (value) => {
        set({ status: value })
        if (value !== '已保存') return
        setTimeout(() => {
          if (state.status === '已保存') set({ status: '' })
        }, 1500)
      }

      let commitChain = Promise.resolve()

      /**
       * One save at a time, each applied to the latest catalog: two quick
       * edits queue instead of racing, and a failed save never eats the next.
       */
      const commit = (mutate) => {
        commitChain = commitChain
          .then(async () => {
            if (state.file === null) return
            const next = JSON.parse(JSON.stringify(state.file))
            mutate(next)
            flash('保存中…')
            try {
              const first = await postCatalog(next)
              if (first.conflict) {
                // Another writer (auto-classify, another window) landed first.
                // Rebase this edit onto their catalog and retry once.
                const rebased = JSON.parse(JSON.stringify(first.catalog))
                mutate(rebased)
                const second = await postCatalog(rebased)
                if (second.conflict) throw new Error('目录正在被其他写入更新，请重试')
                set({ file: rebased, error: '' })
              } else {
                set({ file: next, error: '' })
              }
              flash('已保存')
            } catch (reason) {
              set({ status: '' })
              set({ error: `保存失败：${messageOf(reason)}` })
            }
          })
          .catch(() => {})
        return commitChain
      }

      const runAssist = async (kind) => {
        if (state.assist.busy) return
        setAssist({ open: true, kind, busy: true, result: null, error: '' })
        try {
          const file = state.file
          const skills = state.skills.map((skill) => ({
            name: skill.name,
            description: String(skill.description ?? ''),
            cat: file === null ? 'misc' : categoryOf(file, skill.name),
            aliases: file?.skills?.[skill.name]?.aliases ?? [],
          }))
          const response = await fetch(ASSIST_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kind, locale: currentLang, skills }),
          })
          const value = await response.json()
          if (value?.enabled === false) {
            setAssist({ busy: false, error: value.budget ? '今天的 AI 调用额度用完了' : 'AI 增强已关闭' })
            return
          }
          if (!value?.result) {
            setAssist({ busy: false, error: '没有得到结果，稍后再试' })
            return
          }
          setAssist({ busy: false, result: value.result })
        } catch (reason) {
          setAssist({ busy: false, error: messageOf(reason) })
        }
      }

      const proposalAttempted = new Set()

      /** Ask the host for a taxonomy proposal once per unclassifiable set. */
      const requestProposal = (miscSkills) => {
        if (state.proposals.length > 0) return
        const signature = miscSkills.map((skill) => skill.name).sort().join('|')
        if (proposalAttempted.has(signature)) return
        proposalAttempted.add(signature)
        fetch(PROPOSALS_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            locale: currentLang,
            skills: miscSkills.map((skill) => ({ name: skill.name, description: skill.description })),
          }),
        })
          .then((response) => (response.ok ? response.json() : null))
          .then((value) => {
            if (Array.isArray(value?.proposals) && value.proposals.length > 0) set({ proposals: value.proposals })
          })
          .catch(() => {})
      }

      const decideProposal = async (proposal, action) => {
        try {
          const response = await fetch(PROPOSAL_DECIDE_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ signature: proposal.signature, action }),
          })
          if (!response.ok) throw new Error(`decide ${response.status}`)
          if (action === 'accept') {
            await refresh(true)
          } else {
            set({ proposals: state.proposals.filter((item) => item.signature !== proposal.signature) })
          }
        } catch (reason) {
          set({ error: `操作失败：${messageOf(reason)}` })
        }
      }

      const toggleAi = async () => {
        try {
          const next = await patchConfig({ ai: state.config === null ? true : !state.config.ai })
          set({ config: next, error: '' })
          if (next.ai === false) setAssist({ open: false, busy: false, result: null })
        } catch (reason) {
          set({ error: `设置失败：${messageOf(reason)}` })
        }
      }

      const acceptSuggestion = async (skill, alias) => {
        await commit((next) => {
          const current = next.skills[skill] ?? { cat: 'misc' }
          const aliases = current.aliases ?? []
          if (!aliases.includes(alias)) next.skills[skill] = { ...current, aliases: [...aliases, alias] }
        })
        const suggestions = state.assist.result?.suggestions
        if (suggestions !== undefined) {
          setAssist({
            result: { suggestions: suggestions.filter((item) => !(item.skill === skill && item.alias === alias)) },
          })
        }
      }

      return function AtlasPanel() {
        const view = React.useSyncExternalStore(subscribe, snapshot, snapshot)
        const [active, setActive] = React.useState('all')
        const [query, setQuery] = React.useState('')
        const [aliasDraft, setAliasDraft] = React.useState({})
        const [creating, setCreating] = React.useState(false)
        const [newLabel, setNewLabel] = React.useState('')
        const [editingCat, setEditingCat] = React.useState(null)
        const [catDraft, setCatDraft] = React.useState({ label: '', description: '' })
        const catEditRef = React.useRef(null)
        const [newParent, setNewParent] = React.useState(null)
        const [filter, setFilter] = React.useState('all')
        const searchRef = React.useRef(null)
        const [sortMode, setSortMode] = React.useState('recent')
        const creatorRef = React.useRef(null)

        React.useEffect(() => {
          void refresh(true)
        }, [])

        React.useEffect(() => {
          const onFocus = () => {
            void refresh(false)
          }
          window.addEventListener('focus', onFocus)
          return () => window.removeEventListener('focus', onFocus)
        }, [])

        React.useEffect(() => {
          if (editingCat === null) return undefined
          const onPointerDown = (event) => {
            if (catEditRef.current !== null && catEditRef.current.contains(event.target)) return
            setEditingCat(null)
          }
          document.addEventListener('mousedown', onPointerDown)
          return () => document.removeEventListener('mousedown', onPointerDown)
        }, [editingCat])

        React.useEffect(() => {
          const onKey = (event) => {
            if (event.key === 'Escape') setAssist({ open: false })
          }
          window.addEventListener('keydown', onKey)
          return () => window.removeEventListener('keydown', onKey)
        }, [])

        const file = view.file
        const entries = React.useMemo(() => {
          if (file === null) return []
          return view.skills.map((skill) => {
            const entry = file.skills?.[skill.name] ?? {}
            return {
              name: skill.name,
              description: String(skill.description ?? '').replace(/\s+/g, ' ').trim(),
              cat: entry.cat ?? 'misc',
              pinned: entry.pinned === true,
              aliases: entry.aliases ?? [],
              source: entry.source ?? 'manual',
              reason: typeof entry.reason === 'string' ? entry.reason : '',
              hidden: entry.hidden === true,
              lastUsed: typeof view.usage?.skills?.[skill.name] === 'number' ? view.usage.skills[skill.name] : 0,
            }
          })
        }, [file, view.skills, view.usage])

        const counts = React.useMemo(() => {
          const map = new Map()
          for (const entry of entries) map.set(entry.cat, (map.get(entry.cat) ?? 0) + 1)
          return map
        }, [entries])

        /** Parent rows show their children's skills too. */
        const totals = React.useMemo(() => {
          const map = new Map(counts)
          for (const category of file?.categories ?? []) {
            if (typeof category.parent !== 'string') continue
            map.set(category.parent, (map.get(category.parent) ?? 0) + (counts.get(category.id) ?? 0))
          }
          return map
        }, [counts, file])

        const scoped = React.useMemo(() => {
          const q = normalize(query)
          const tokens = q === '' ? [] : q.split(/\s+/).filter((token) => token !== '')
          const matches = (entry) => {
            if (tokens.length === 0) return true
            const haystack = `${entry.name} ${entry.aliases.join(' ')} ${entry.description}`.toLowerCase()
            return tokens.every((token) => haystack.includes(token))
          }
          return entries
            .filter((entry) => active === 'all' || entry.cat === active)
            .filter(matches)
        }, [entries, active, query])

        const filterCounts = React.useMemo(
          () => ({
            all: scoped.filter((entry) => !entry.hidden).length,
            pinned: scoped.filter((entry) => !entry.hidden && entry.pinned).length,
            used: scoped.filter((entry) => !entry.hidden && entry.lastUsed > 0).length,
            unused: scoped.filter((entry) => !entry.hidden && entry.lastUsed === 0).length,
            hidden: scoped.filter((entry) => entry.hidden).length,
          }),
          [scoped],
        )

        const visible = React.useMemo(
          () =>
            scoped
              .filter((entry) => {
                if (filter === 'hidden') return entry.hidden
                if (entry.hidden) return false
                if (filter === 'pinned') return entry.pinned
                if (filter === 'used') return entry.lastUsed > 0
                if (filter === 'unused') return entry.lastUsed === 0
                return true
              })
              .sort((a, b) => {
                if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
                if (sortMode === 'recent' && a.lastUsed !== b.lastUsed) return b.lastUsed - a.lastUsed
                return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
              }),
          [scoped, filter, sortMode],
        )

        React.useEffect(() => {
          const onKey = (event) => {
            const tag = event.target?.tagName
            const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
            if (event.key === '/' && !typing) {
              event.preventDefault()
              searchRef.current?.focus()
            }
            if (event.key === 'Escape' && query !== '') setQuery('')
          }
          window.addEventListener('keydown', onKey)
          return () => window.removeEventListener('keydown', onKey)
        }, [query])

        React.useEffect(() => {
          const ai = view.config?.ai === true && view.config?.assist === true
          if (!ai || view.proposals.length > 0 || view.file === null) return
          const misc = entries.filter((entry) => entry.cat === 'misc')
          if (misc.length < 2) return
          requestProposal(misc)
        }, [view.config, view.proposals, view.file, entries])


        if (!view.ready) {
          return h(
            'div',
            { className: 'atlas-root' },
            h(
              'div',
              { className: 'atlas-head' },
              h('div', { className: 'atlas-title' }, 'Skill Atlas'),
            ),
            h(
              'div',
              { className: 'atlas-list' },
              h('div', { className: 'atlas-skeleton', style: { width: '40%' } }),
              h('div', { className: 'atlas-skeleton', style: { width: '62%' } }),
              h('div', { className: 'atlas-skeleton', style: { width: '52%' } }),
            ),
          )
        }

        if (file === null) {
          return h(
            'div',
            { className: 'atlas-root' },
            h(
              'div',
              { className: 'atlas-empty' },
              view.error === '' ? '没有读到技能目录' : view.error,
              h(
                'div',
                { style: { marginTop: '12px' } },
                h('button', { className: 'atlas-ai-btn', onClick: () => refresh(true) }, '重试'),
              ),
            ),
          )
        }

        const ai = view.config !== null && view.config.ai === true
        const setCat = (name, cat) => {
          void commit((next) => {
            const current = next.skills[name] ?? { cat }
            next.skills[name] = {
              ...current,
              cat,
              source: 'manual',
              reason: undefined,
              autoCheckedAt: undefined,
            }
          })
        }
        const togglePin = (name) => {
          void commit((next) => {
            const current = next.skills[name] ?? { cat: 'misc' }
            next.skills[name] = { ...current, pinned: current.pinned !== true }
          })
        }
        const toggleHidden = (name) => {
          void commit((next) => {
            const current = next.skills[name] ?? { cat: 'misc' }
            next.skills[name] = { ...current, hidden: current.hidden !== true }
          })
        }

        const removeAlias = (name, alias) => {
          void commit((next) => {
            const current = next.skills[name] ?? { cat: 'misc' }
            next.skills[name] = { ...current, aliases: (current.aliases ?? []).filter((item) => item !== alias) }
          })
        }
        const addAlias = (name, alias) => {
          const trimmed = alias.trim()
          if (trimmed === '') return
          setAliasDraft({ ...aliasDraft, [name]: '' })
          void commit((next) => {
            const current = next.skills[name] ?? { cat: 'misc' }
            const aliases = current.aliases ?? []
            if (aliases.includes(trimmed)) return
            next.skills[name] = { ...current, aliases: [...aliases, trimmed] }
          })
        }
        const beginEditCat = (category) => {
          setEditingCat(category.id)
          setCatDraft({ label: category.label, description: category.description ?? '' })
        }
        const saveCat = (id) => {
          const label = catDraft.label.trim()
          if (label === '') return
          if (file.categories.some((category) => category.id !== id && category.label === label)) {
            set({ error: `类别「${label}」已存在` })
            return
          }
          const description = catDraft.description.trim()
          setEditingCat(null)
          set({ error: '' })
          void commit((next) => {
            next.categories = next.categories.map((category) =>
              category.id === id
                ? { ...category, label, ...(description === '' ? { description: undefined } : { description }) }
                : category,
            )
          })
        }
        const cancelCreating = () => {
          setCreating(false)
          setNewLabel('')
        }
        const createCategory = () => {
          const label = newLabel.trim()
          if (label === '') return
          if (file.categories.some((category) => category.label === label)) {
            set({ error: `类别「${label}」已存在` })
            return
          }
          const ascii = label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
          let id = ascii
          if (id === '' || file.categories.some((category) => category.id === id)) {
            let n = file.categories.length + 1
            id = `cat-${n}`
            while (file.categories.some((category) => category.id === id)) {
              n += 1
              id = `cat-${n}`
            }
          }
          cancelCreating()
          set({ error: '' })
          setActive(id)
          const parent = newParent
          void commit((next) => {
            next.categories.push({ id, label, aliases: [], ...(parent === null ? {} : { parent }) })
          })
        }

        const categoryRow = (category, count, depth = 0) => {
          const { id, label } = category
          if (editingCat === id) {
            return h(
              'div',
              { key: id, className: 'atlas-catedit', ref: catEditRef },
              h('input', {
                autoFocus: true,
                className: 'atlas-catedit-input',
                value: catDraft.label,
                onChange: (event) => setCatDraft({ ...catDraft, label: event.target.value }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' && !event.nativeEvent?.isComposing) saveCat(id)
                  if (event.key === 'Escape') setEditingCat(null)
                },
              }),
              h('input', {
                className: 'atlas-catedit-input is-desc',
                placeholder: '加一句说明，可留空',
                value: catDraft.description,
                onChange: (event) => setCatDraft({ ...catDraft, description: event.target.value }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') saveCat(id)
                  if (event.key === 'Escape') setEditingCat(null)
                },
              }),
              h(
                'div',
                { className: 'atlas-catedit-actions' },
                h('button', { className: 'atlas-ai-btn', onClick: () => saveCat(id) }, '保存'),
                h('button', { className: 'atlas-ai-btn', onClick: () => setEditingCat(null) }, '取消'),
              ),
            )
          }
          return h(
            'button',
            {
              key: id,
              className: `atlas-cat${active === id ? ' is-active' : ''}${id === 'misc' ? ' is-misc' : ''}${depth > 0 ? ' is-child' : ''}`,
              title: id === 'misc' ? '未分类是固定类别，只能往里收 skill' : category.description ?? '双击改名或加说明',
              onClick: () => {
                setActive(id)
                if (view.assist.open) setAssist({ open: false })
              },
              onDoubleClick: () => {
                if (id !== 'misc') beginEditCat(category)
              },
            },
            h('span', { className: 'atlas-cat-label' }, label),
            h('span', { className: 'atlas-count' }, String(count)),
          )
        }

        const skillRow = (entry) =>
          h(
            'div',
            { key: entry.name, className: 'atlas-row' },
            h(
              'button',
              {
                className: `atlas-star${entry.pinned ? ' is-on' : ''}`,
                title: entry.pinned ? '取消收藏' : '收藏后排在类别最前',
                'aria-label': entry.pinned ? `取消收藏 ${entry.name}` : `收藏 ${entry.name}`,
                'aria-pressed': entry.pinned,
                onClick: () => togglePin(entry.name),
              },
              entry.pinned ? '★' : '☆',
            ),
            h(
              'div',
              { className: 'atlas-main' },
              h(
                'div',
                { className: 'atlas-name' },
                entry.name,
                entry.source === 'auto'
                  ? h(
                      'span',
                      { className: 'atlas-auto', title: entry.reason === '' ? '模型自动归类，可随时改' : entry.reason },
                      'auto',
                    )
                  : null,
              ),
              entry.description === '' ? null : h('div', { className: 'atlas-desc' }, entry.description),
              h(
                'div',
                { className: 'atlas-chips' },
                entry.aliases
                  .filter((alias) => currentLang !== 'en' || !CJK.test(alias))
                  .map((alias, index) =>
                  h(
                    'span',
                    { key: `${alias}-${index}`, className: 'atlas-chip' },
                    alias,
                    h(
                      'button',
                      {
                        className: 'atlas-chip-x',
                        title: '删除别名',
                        'aria-label': `删除别名 ${alias}`,
                        onClick: () => removeAlias(entry.name, alias),
                      },
                      '×',
                    ),
                  ),
                ),
                h('input', {
                  className: 'atlas-alias',
                  placeholder: '+ 别名',
                  'aria-label': `为 ${entry.name} 添加别名`,
                  value: aliasDraft[entry.name] ?? '',
                  onChange: (event) => setAliasDraft({ ...aliasDraft, [entry.name]: event.target.value }),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' && !event.nativeEvent?.isComposing) {
                      event.preventDefault()
                      addAlias(entry.name, event.target.value)
                    }
                  },
                }),
              ),
            ),
            h(
              'div',
              { className: 'atlas-row-side' },
              h('span', { className: 'atlas-used' }, entry.lastUsed > 0 ? lastUsedAt(entry.lastUsed) : '未用过'),
              h(
                'select',
                {
                  className: 'atlas-select',
                  'aria-label': `${entry.name} 的类别`,
                  value: entry.cat,
                  onChange: (event) => setCat(entry.name, event.target.value),
                },
                file.categories
                  .filter((category) => category.id !== 'misc')
                  .map((category) => h('option', { key: category.id, value: category.id }, category.label)),
              ),
              h(
                'button',
                {
                  className: `atlas-hide${entry.hidden ? ' is-on' : ''}`,
                  title: entry.hidden ? '取消隐藏' : '隐藏后不出现在 / 菜单，文件保留',
                  'aria-label': entry.hidden ? '取消隐藏' : '隐藏',
                  'aria-pressed': entry.hidden,
                  onClick: () => toggleHidden(entry.name),
                },
                entry.hidden ? '已隐藏' : '隐藏',
              ),
            ),
          )

        const assistContent = () => {
          if (view.assist.busy) {
            return h(
              'div',
              null,
              h('div', { className: 'atlas-skeleton', style: { width: '70%' } }),
              h('div', { className: 'atlas-skeleton', style: { width: '52%' } }),
              h('div', { className: 'atlas-skeleton', style: { width: '61%' } }),
            )
          }
          if (view.assist.error !== '') return h('div', { className: 'atlas-assist-error' }, view.assist.error)
          const result = view.assist.result
          if (result === null) return h('div', { className: 'atlas-hint-inline' }, '没有结果')
          if (view.assist.kind === 'summary') {
            return h(
              'div',
              null,
              h('p', { className: 'atlas-summary' }, result.summary),
              ...(result.tips ?? []).map((tip, index) => h('div', { key: index, className: 'atlas-tip' }, `· ${tip}`)),
            )
          }
          if (view.assist.kind === 'suggest') {
            if (result.suggestions.length === 0) return h('div', { className: 'atlas-hint-inline' }, '没有可用的别名建议')
            return h(
              'div',
              null,
              result.suggestions.map((item, index) =>
                h(
                  'div',
                  { key: index, className: 'atlas-suggest' },
                  h('span', { className: 'atlas-name' }, item.skill),
                  h('span', { className: 'atlas-hint-inline' }, ` + ${item.alias}`),
                  item.reason === '' ? null : h('span', { className: 'atlas-hint-inline' }, ` · ${item.reason}`),
                  h('button', { className: 'atlas-ai-btn', onClick: () => acceptSuggestion(item.skill, item.alias) }, '接受'),
                ),
              ),
            )
          }
          if (result.groups.length === 0) return h('div', { className: 'atlas-hint-inline' }, '没有发现明显重复')
          return h(
            'div',
            null,
            result.groups.map((group, index) =>
              h(
                'div',
                { key: index, className: 'atlas-dupe' },
                h('span', { className: 'atlas-name' }, group.skills.join(' · ')),
                h('span', { className: 'atlas-hint-inline' }, group.reason),
              ),
            ),
          )
        }

        const activeCategory = active === 'all' ? null : file.categories.find((category) => category.id === active) ?? null
        const activeLabel = active === 'all' ? '全部' : activeCategory?.label ?? '未分类'

        return h(
          'div',
          { className: 'atlas-root' },
          h(
            'div',
            { className: 'atlas-head' },
            h(
              'div',
              { className: 'atlas-title' },
              'Skill Atlas',
              h(
                'small',
                null,
                `${entries.filter((entry) => !entry.hidden).length} 个 · ${entries.filter((entry) => entry.pinned).length} 收藏 · ${entries.filter((entry) => entry.lastUsed > 0).length} 用过`,
              ),
            ),
            h('input', {
              ref: searchRef,
              className: 'atlas-search',
              placeholder: '搜名字、别名、描述…',
              'aria-label': '搜索技能',
              value: query,
              onChange: (event) => setQuery(event.target.value),
            }),
            h(
              'div',
              {
                className: `atlas-status${view.error === '' ? '' : ' is-error'}`,
                role: view.error === '' ? 'status' : 'alert',
                'aria-live': 'polite',
              },
              view.error === '' ? view.status : view.error,
            ),
          ),
          h(
            'div',
            { className: 'atlas-ai' },
            h(
              'button',
              {
                className: `atlas-switch-line${ai ? ' is-on' : ''}`,
                role: 'switch',
                'aria-checked': ai,
                title: '控制所有模型调用：自动归类、语义查找、整理建议',
                onClick: toggleAi,
              },
              h('span', { className: 'atlas-switch-track' }, h('span', { className: 'atlas-switch-knob' })),
              h('span', { className: 'atlas-switch-label' }, 'AI 增强'),
            ),
            ai
              ? h(
                  'div',
                  { className: 'atlas-ai-actions' },
                  ['suggest', 'duplicates', 'summary'].map((kind) =>
                    h(
                      'button',
                      {
                        key: kind,
                        className: `atlas-ai-btn${view.assist.busy && view.assist.kind === kind ? ' is-busy' : ''}`,
                        disabled: view.assist.busy,
                        onClick: () => runAssist(kind),
                      },
                      view.assist.busy && view.assist.kind === kind ? `${KIND_LABEL[kind]}…` : KIND_LABEL[kind],
                    ),
                  ),
                )
              : h(
                  'span',
                  { className: 'atlas-ai-off' },
                  '已关闭自动归类、语义查找和整理建议。仍可输入 /skill-sync 手动整理，或到设置里打开。',
                ),
            view.assist.busy ? h('div', { className: 'atlas-progress' }) : null,
          ),
          ai && view.proposals.length > 0
            ? h(
                'div',
                { className: 'atlas-proposal' },
                h(
                  'div',
                  { className: 'atlas-proposal-head' },
                  h('span', { className: 'atlas-assist-title' }, '建议新增类别'),
                  h('span', { className: 'atlas-hint-inline' }, '现有类别装不下这些 skill'),
                ),
                view.proposals.map((proposal) =>
                  h(
                    'div',
                    { key: proposal.signature, className: 'atlas-proposal-item' },
                    h(
                      'div',
                      { className: 'atlas-proposal-title' },
                      proposal.label,
                      typeof proposal.parent === 'string'
                        ? h('span', { className: 'atlas-hint-inline' }, ` · 挂在 ${proposal.parent} 下`)
                        : null,
                    ),
                    proposal.description === '' ? null : h('div', { className: 'atlas-proposal-desc' }, proposal.description),
                    h(
                      'div',
                      { className: 'atlas-chips' },
                      proposal.skills.map((name) => h('span', { key: name, className: 'atlas-chip' }, name)),
                    ),
                    proposal.reason === '' ? null : h('div', { className: 'atlas-hint-inline' }, proposal.reason),
                    h(
                      'div',
                      { className: 'atlas-proposal-actions' },
                      h('button', { className: 'atlas-ai-btn is-primary', onClick: () => decideProposal(proposal, 'accept') }, '创建并归类'),
                      h('button', { className: 'atlas-ai-btn', onClick: () => decideProposal(proposal, 'decline') }, '忽略'),
                    ),
                  ),
                ),
              )
            : null,
          view.assist.open
            ? h(
                'div',
                {
                  className: 'atlas-assist',
                  onClick: (event) => event.stopPropagation(),
                },
                h(
                  'div',
                  { className: 'atlas-assist-head' },
                  h('span', { className: 'atlas-assist-title' }, KIND_LABEL[view.assist.kind] ?? 'AI 整理'),
                  view.assist.busy ? h('span', { className: 'atlas-assist-state' }, '思考中，切走再回来进度不会丢…') : null,
                  h('button', { className: 'atlas-assist-close', title: '收起', 'aria-label': '收起结果', onClick: () => setAssist({ open: false }) }, '×'),
                ),
                h('div', { className: 'atlas-assist-body' }, assistContent()),
              )
            : null,
          h(
            'div',
            {
              className: 'atlas-body',
              onClick: () => {
                if (view.assist.open) setAssist({ open: false })
              },
            },
            h(
              'div',
              { className: 'atlas-cats' },
              categoryRow({ id: 'all', label: '全部' }, entries.length),
              ...file.categories
                .filter((category) => category.parent === undefined || category.parent === null)
                .filter((category) => category.id !== 'misc' || (counts.get('misc') ?? 0) > 0)
                .flatMap((root) => [
                  categoryRow(root, totals.get(root.id) ?? 0, 0),
                  ...file.categories
                    .filter((child) => child.parent === root.id)
                    .map((child) => categoryRow(child, counts.get(child.id) ?? 0, 1)),
                ]),
              creating
                ? h(
                    'div',
                    { className: 'atlas-newcat', ref: creatorRef },
                    h('input', {
                      autoFocus: true,
                      className: 'atlas-newcat-input',
                      placeholder: '新类别名称',
                      value: newLabel,
                      onChange: (event) => setNewLabel(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' && !event.nativeEvent?.isComposing) {
                          event.preventDefault()
                          createCategory()
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          cancelCreating()
                        }
                      },
                      onBlur: (event) => {
                        if (event.relatedTarget !== null && creatorRef.current?.contains(event.relatedTarget)) return
                        cancelCreating()
                      },
                    }),
                    h(
                      'button',
                      {
                        className: 'atlas-newcat-ok',
                        title: '创建',
                        onMouseDown: (event) => event.preventDefault(),
                        onClick: createCategory,
                      },
                      '↵',
                    ),
                    h(
                      'select',
                      {
                        className: 'atlas-newcat-parent',
                        title: '挂在哪个类别下',
                        value: newParent ?? '',
                        onChange: (event) => setNewParent(event.target.value === '' ? null : event.target.value),
                      },
                      h('option', { value: '' }, '顶层'),
                      ...file.categories
                        .filter((category) => (category.parent === undefined || category.parent === null) && category.id !== 'misc')
                        .map((category) => h('option', { key: category.id, value: category.id }, category.label)),
                    ),
                  )
                : [
                    h(
                      'button',
                      {
                        key: 'new-top',
                        className: 'atlas-newcat-ghost',
                        onClick: () => {
                          setNewParent(null)
                          setCreating(true)
                        },
                      },
                      '+ 新建类别',
                    ),
                    activeCategory !== null
                    && activeCategory.id !== 'misc'
                    && typeof activeCategory.parent !== 'string'
                      ? h(
                          'button',
                          {
                            key: 'new-child',
                            className: 'atlas-newcat-ghost is-sub',
                            onClick: () => {
                              setNewParent(activeCategory.id)
                              setCreating(true)
                            },
                          },
                          `+ 在「${activeCategory.label}」下新建子类`,
                        )
                      : null,
                  ],
            ),
            h(
              'div',
              { className: 'atlas-list' },
              h(
                'div',
                { className: 'atlas-filters', role: 'group', 'aria-label': '筛选' },
                ...[
                  ['all', '全部', filterCounts.all],
                  ['pinned', '收藏', filterCounts.pinned],
                  ['used', '用过', filterCounts.used],
                  ['unused', '未用过', filterCounts.unused],
                  ['hidden', '隐藏', filterCounts.hidden],
                ]
                  .filter(([id, , count]) => id !== 'hidden' || count > 0)
                  .map(([id, label, count]) =>
                    h(
                      'button',
                      {
                        key: id,
                        className: `atlas-filter${filter === id ? ' is-on' : ''}`,
                        'aria-pressed': filter === id,
                        onClick: () => setFilter(id),
                      },
                      label,
                      h('span', { className: 'atlas-filter-count' }, String(count)),
                    ),
                  ),
              ),
              h(
                'div',
                { className: 'atlas-list-head' },
                h('span', null, activeLabel),
                h('span', { className: 'atlas-hint-inline' }, `${visible.length} 个`),
                activeCategory?.description ? h('span', { className: 'atlas-hint-inline' }, `· ${activeCategory.description}`) : null,
                h(
                  'button',
                  {
                    className: 'atlas-sort',
                    title: '切换排序：最近使用 / 名称',
                    onClick: () => setSortMode(sortMode === 'recent' ? 'name' : 'recent'),
                  },
                  sortMode === 'recent' ? '最近使用 ↓' : '名称 A-Z',
                ),
              ),
              visible.length === 0
                ? h(
                    'div',
                    { className: 'atlas-empty' },
                    h(
                      'span',
                      null,
                      filter === 'pinned'
                        ? '还没有收藏的 skill。点行首的星标收藏。'
                        : filter === 'used'
                          ? '还没有用过任何 skill。'
                          : filter === 'hidden'
                            ? '没有隐藏的 skill。'
                            : active === 'all'
                              ? '没有符合条件的 skill。'
                              : '这个类别下还没有 skill。',
                    ),
                    h(
                      'button',
                      {
                        className: 'atlas-ai-btn',
                        onClick: () => {
                          if (query !== '') {
                            setQuery('')
                            return
                          }
                          if (filter !== 'all') {
                            setFilter('all')
                          } else if (active !== 'all') {
                            setActive('all')
                          } else {
                            refresh(true)
                          }
                        },
                      },
                      filter !== 'all' ? '清除筛选' : active === 'all' ? '重新加载' : '去「全部」里找',
                    ),
                  )
                : visible.map(skillRow),
            ),
          ),
        )
      }
    }

    /** Settings page: one place for every user-facing knob of this plugin. */
    function createSettings(ctx) {
      return function AtlasSettings() {
        const [config, setConfig] = React.useState(null)
        const [model, setModel] = React.useState('')
        const [limit, setLimit] = React.useState('')
        const [error, setError] = React.useState('')
        const [catalogFile, setCatalogFile] = React.useState(null)
        const [allSkills, setAllSkills] = React.useState([])
        const [stats, setStats] = React.useState(null)

        React.useEffect(() => {
          Promise.all([loadCatalog(true), loadSkillsAny(ctx)])
            .then(([file, list]) => {
              setCatalogFile(file)
              setAllSkills(list)
            })
            .catch(() => {})
          fetch(USAGE_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .then((value) => setStats(value?.stats ?? null))
            .catch(() => {})
        }, [])

        React.useEffect(() => {
          loadConfig(true)
            .then((value) => {
              if (value === null) return
              setConfig(value)
              setModel(value.model ?? '')
              setLimit(String(value.dailyLimit))
            })
            .catch((reason) => setError(messageOf(reason)))
        }, [])

        const resetStats = () => {
          fetch(RESET_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
            .then(() => fetch(USAGE_ROUTE, { headers: { accept: 'application/json' }, cache: 'no-store' }))
            .then((response) => (response.ok ? response.json() : null))
            .then((value) => setStats(value?.stats ?? null))
            .catch(() => {})
        }

        const save = (patch) => {
          patchConfig(patch)
            .then((next) => {
              setConfig(next)
              if (patch.model !== undefined) setModel(next.model ?? '')
              if (patch.dailyLimit !== undefined) setLimit(String(next.dailyLimit))
              setError('')
            })
            .catch((reason) => setError(messageOf(reason)))
        }

        const row = (title, description, control) =>
          h(
            'div',
            { className: 'atlas-setting' },
            h('div', { className: 'atlas-setting-main' }, h('div', { className: 'atlas-setting-label' }, title), description === '' ? null : h('div', { className: 'atlas-setting-desc' }, description)),
            h('div', { className: 'atlas-setting-control' }, control),
          )

        const switchControl = (value, onChange) =>
          h('button', {
            className: `atlas-switch${value ? ' is-on' : ''}`,
            role: 'switch',
            'aria-checked': value,
            title: value ? '已开启' : '已关闭',
            onClick: () => onChange(!value),
          })

        const semanticDescription = () => {
          const last = stats?.lastSemantic
          if (!last || typeof last.query !== 'string' || last.query === '') {
            return '还没有触发过。输入 / 后再打一个描述性的词（至少 2 个字）就会触发。'
          }
          if (last.match === '') return `「${last.query}」没有匹配。模型原话：${last.raw || '（空）'}`
          return `「${last.query}」→ ${last.match}`
        }

        if (config === null) {
          return h('div', { className: 'atlas-settings' }, h('div', { className: 'atlas-hint-inline' }, error === '' ? '正在读取…' : error))
        }

        return h(
          'div',
          { className: 'atlas-settings' },
          h('h2', { className: 'atlas-settings-title' }, 'Skill Atlas'),
          h('p', { className: 'atlas-settings-sub' }, '按类别浏览和整理已安装的 skill。这里控制 / 菜单的分类，以及所有会调用模型的功能。'),
          row('AI 增强', '总开关。关闭后新 skill 不再自动归类，/ 里不再有语义猜测，整理建议也不可用。仍可用 /skill-sync 手动整理。', switchControl(config.ai, (value) => save({ ai: value }))),
          row('自动归类新 skill', '新装的 skill 交给默认模型归类并生成中文别名。', switchControl(config.autoClassify, (value) => save({ autoClassify: value }))),
          row('语义兜底查找', '字面没命中时，让模型猜一个最可能的 skill。', switchControl(config.semanticSearch, (value) => save({ semanticSearch: value }))),
          row('整理建议', '别名建议、找重复、技能摘要。', switchControl(config.assist, (value) => save({ assist: value }))),
          row(
            '模型',
            '留空跟随默认模型。填 provider/model 可以指定更便宜的模型。',
            h('input', {
              className: 'atlas-setting-input',
              placeholder: '例如 deepseek-account/deepseek-chat',
              value: model,
              onChange: (event) => setModel(event.target.value),
              onBlur: () => save({ model: model.trim() === '' ? null : model.trim() }),
              onKeyDown: (event) => {
                if (event.key === 'Enter') save({ model: model.trim() === '' ? null : model.trim() })
              },
            }),
          ),
          row(
            '每日调用上限',
            '所有模型调用都计入。超出后静默退回字面匹配。',
            h('input', {
              className: 'atlas-setting-input is-narrow',
              type: 'number',
              min: 1,
              max: 2000,
              value: limit,
              onChange: (event) => setLimit(event.target.value),
              onBlur: () => {
                const value = Number(limit)
                if (Number.isFinite(value) && value > 0) save({ dailyLimit: Math.floor(value) })
              },
            }),
          ),
          row(
            '今日模型用量',
            stats === null
              ? '还没有记录。可能 AI 增强从未开启。'
              : `${stats.day} · 调用 ${stats.calls} / ${config.dailyLimit} 次，剩 ${Math.max(0, config.dailyLimit - stats.calls)} 次`,
            h(
              'div',
              { className: 'atlas-setting-desc', style: { textAlign: 'right' } },
              stats === null
                ? '—'
                : `输入 ${formatTokens(stats.inputTokens)} / 输出 ${formatTokens(stats.outputTokens)} tokens`,
            ),
          ),
          row('最近一次语义查找', semanticDescription(), null),
          row(
            'find_skill 调用',
            stats?.skillTool?.calls > 0
              ? `${lastUsedAt(stats.skillTool.lastAt)}${currentLang === 'en' ? ': ' : '：'}${stats.skillTool.lastQuery || (currentLang === 'en' ? 'no query' : '没有查询词')} → ${(stats.skillTool.lastResults ?? []).join('、') || (currentLang === 'en' ? 'no result' : '无结果')}`
              : '还没有被模型调用过。它没有界面入口，只能用这里的计数判断它是否真的有用。',
            h('button', { className: 'atlas-ai-btn', onClick: resetStats }, '清除统计'),
          ),
          (() => {
            const misc = catalogFile === null
              ? []
              : allSkills
                  .filter((skill) => (catalogFile.skills?.[skill.name]?.cat ?? 'misc') === 'misc')
                  .map((skill) => skill.name)
            return row(
              '未分类明细',
              misc.length === 0 ? '当前没有未分类的 skill。' : '这些还没归类。下次打开 / 菜单会自动再试一次。也可以到面板下拉手动归类。',
              h(
                'div',
                { className: 'atlas-setting-desc', style: { maxWidth: '260px', wordBreak: 'break-all' } },
                misc.length === 0 ? '无' : misc.join('、'),
              ),
            )
          })(),
          error === '' ? null : h('div', { className: 'atlas-settings-error' }, error),
        )
      }
    }

    function apply(ctx) {
      if (typeof document !== 'undefined') {
        const onCompositionStart = () => {
          composing = true
        }
        const onCompositionEnd = () => {
          composing = false
          // The committed characters replace the pinyin in the draft; re-poll
          // so the open menu sees the real query instead of "zuo".
          const sessionId = lastSessionId
          if (sessionId !== null) setTimeout(() => notifyLexicon(sessionId), 0)
        }
        document.addEventListener('compositionstart', onCompositionStart, true)
        document.addEventListener('compositionend', onCompositionEnd, true)
        ctx.effect(
          () => () => {
            document.removeEventListener('compositionstart', onCompositionStart, true)
            document.removeEventListener('compositionend', onCompositionEnd, true)
          },
          'dsh-skill-atlas: composition guard',
        )
      }
      const sessions = ctx.get('sessions') ?? null
      const localeService = ctx.get('locale') ?? null
      const syncLocale = () => {
        const active = localeService?.getSnapshot?.().active
        currentLang = typeof active === 'string' && !active.startsWith('zh') ? 'en' : 'zh'
      }
      syncLocale()
      localeService?.subscribe?.(syncLocale)
      const remote = ctx.get('remote') ?? null
      const inputTriggers = ctx.get('inputTriggers') ?? null
      const slots = ctx.get('slots') ?? null
      if (remote?.skills === undefined || inputTriggers === null) return
      skillsRemote = remote.skills

      // The trigger service resolves the per-session controller, and the
      // controller can re-poll the open menu: that is how a late answer
      // replaces the placeholder row.
      refreshOpenMenu = (sessionId) => {
        if (sessions !== null && inputTriggers !== null && typeof sessions.binding === 'function') {
          const binding = sessions.binding(sessionId)
          if (binding !== undefined && binding !== null) {
            try {
              const controller = inputTriggers.sessionOf(binding.ctx)
              if (typeof controller?.refreshOpenMenu === 'function') {
                controller.refreshOpenMenu()
                return
              }
            } catch {
              /* the session went away; there is no menu to refresh */
            }
          }
        }
        // A host without the refresh falls back to the lexicon channel.
        notifyLexicon(sessionId)
      }

      const source = {
        trigger: '/',
        name: GROUP_NAME,
        order: -1,
        showGroupTitle: false,
        candidates,
        header,
        onPick,
        // The trigger controller wires subscribeLexicon only for sources that
        // also expose lexicon(); [] keeps us out of chip decoration while still
        // letting a late semantic answer re-poll the open menu.
        lexicon() {
          return []
        },
        subscribeLexicon(session, listener) {
          return onLexicon(session.sessionId, listener)
        },
        warm(session) {
          loadCatalog().catch(() => {})
          loadUsage().catch(() => {})
          const controller = new AbortController()
          loadSkills(session.sessionId, controller.signal).catch(() => {})
        },
      }
      ctx.effect(() => inputTriggers.registerSource(source), 'dsh-skill-atlas: / source')

      if (slots === null) return
      const AtlasPanel = createPanel(ctx)
      const AtlasSettings = createSettings(ctx)
      const AtlasPanelSafe = () => h(AtlasErrorBoundary, null, h(AtlasPanel))
      const AtlasSettingsSafe = () => h(AtlasErrorBoundary, null, h(AtlasSettings))
      ctx.effect(() => {
        const element = document.createElement('style')
        element.dataset.plugin = 'dsh-skill-atlas'
        element.textContent = STYLES
        document.head.append(element)
        return () => element.remove()
      }, 'dsh-skill-atlas: styles')
      ctx.effect(() => {
        const disposePanel = slots.inject('main', () =>
          slots.register({ name: 'main', key: PANEL_ID }, AtlasPanelSafe),
        )
        const disposeEntry = slots.inject('sidebar.panellist', () =>
          slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 6, label: () => 'Skill Atlas' },
            AtlasIcon,
          ),
        )
        return () => {
          disposeEntry()
          disposePanel()
        }
      }, 'dsh-skill-atlas: panel')
      ctx.effect(
        () =>
          slots.inject('settings.section', () =>
            slots.register(
              { name: 'settings.section', id: PANEL_ID, order: 60, label: () => 'Skill Atlas' },
              AtlasSettingsSafe,
            ),
          ),
        'dsh-skill-atlas: settings',
      )
    }

    return { inject, apply }
  },
})
