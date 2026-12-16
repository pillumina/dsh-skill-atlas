/**
 * Host half of dsh-skill-atlas.
 *
 * Two read-only routes for the browser-side `/` source:
 *   GET /api/skill-atlas/catalog  — categories + per-skill aliases/pins
 *   GET /api/skill-atlas/usage    — per-skill last-used timestamps
 *
 * The browser cannot read `~/.dsh`, so this half is the only file access.
 * Both files are data: a missing or malformed catalog answers 404 with a
 * diagnostic instead of failing the plugin, and a usage cache that is stale or
 * absent simply means "no recency ordering" — the `/` menu keeps working.
 *
 * Usage is mined from the newest session logs (zstd frames, one `tool/call`
 * per line, `name: "skill"`). Scanning never blocks a request: the route
 * serves the last snapshot and kicks a background refresh; only sessions whose
 * mtime/size changed are re-read, and only the newest {@link MAX_SESSIONS}
 * matter for "recent". Without a `zstd` binary the scan disables itself and the
 * feature degrades to name ordering.
 */

import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-skill-atlas'

const CATALOG_ROUTE = '/api/skill-atlas/catalog'
const USAGE_ROUTE = '/api/skill-atlas/usage'
const CONFIG_ROUTE = '/api/skill-atlas/config'
const SEMANTIC_ROUTE = '/api/skill-atlas/semantic'
const ASSIST_ROUTE = '/api/skill-atlas/assist'
const MISS_ROUTE = '/api/skill-atlas/miss'
const RESET_ROUTE = '/api/skill-atlas/reset-stats'
const CLASSIFY_ROUTE = '/api/skill-atlas/classify'
const SEEN_ROUTE = '/api/skill-atlas/seen'
const PROPOSALS_ROUTE = '/api/skill-atlas/proposals'
const PROPOSAL_DECIDE_ROUTE = '/api/skill-atlas/proposals/decide'
const NO_STORE = { 'cache-control': 'no-store' }

/** Set when the skills service is available; find_skill uses it to skip stubs. */
let skillRegistry = null

const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const CATALOG_PATH = join(DSH_HOME, 'skill-atlas', 'catalog.json')
const USAGE_PATH = join(DSH_HOME, 'skill-atlas', 'usage.json')
const CONFIG_PATH = join(DSH_HOME, 'skill-atlas', 'config.json')
const STATE_PATH = join(DSH_HOME, 'skill-atlas', 'state.json')
const SESSIONS_ROOT = join(DSH_HOME, 'sessions')

/**
 * Every model call is opt-out. `ai: false` kills all of them at once; the
 * per-feature flags let one enhancement be disabled without the others.
 * `model: "provider/model"` pins a cheaper model; null follows the deployment
 * default. `dailyLimit` caps semantic + assist + auto calls per day.
 */
const DEFAULT_CONFIG = {
  ai: true,
  autoClassify: true,
  semanticSearch: true,
  assist: true,
  model: null,
  dailyLimit: 200,
}

/** Newest sessions only: recency beyond this window cannot change an ordering. */
const MAX_SESSIONS = 50
/** A background refresh runs at most this often, and only when a route is hit. */
const SCAN_TTL_MS = 5 * 60_000
const ZSTD_TIMEOUT_MS = 20_000

function jsonResponse(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE },
  })
}

/** `ctx.inject` returns a fiber in current Cordis, a disposer in older shapes. */
function disposeFiber(fiber) {
  if (typeof fiber === 'function') fiber()
  else if (fiber !== null && typeof fiber === 'object' && typeof fiber.dispose === 'function') fiber.dispose()
}

/** Every session file under the sessions root, newest first, capped. */
async function newestSessionFiles(limit) {
  const rows = []
  let workspaces
  try {
    workspaces = await readdir(SESSIONS_ROOT, { withFileTypes: true })
  } catch {
    return rows
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue
    const workspaceDir = join(SESSIONS_ROOT, workspace.name)
    let sessions
    try {
      sessions = await readdir(workspaceDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue
      const file = join(workspaceDir, session.name, 'session.v4.jsonl.zstd')
      try {
        const info = await stat(file)
        rows.push({ path: file, mtimeMs: info.mtimeMs, size: info.size })
      } catch {
        /* not a session log */
      }
    }
  }
  rows.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return rows.slice(0, limit)
}

/**
 * One session log → { skillName: lastTimestampMs }.
 *
 * Resolves `{}` rather than rejecting on every failure mode: a damaged or
 * half-written session must never poison the usage cache.
 */
function scanSession(file) {
  return new Promise((resolve) => {
    const hits = {}
    let settled = false
    const done = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const child = spawn('zstd', ['-dc', file], { stdio: ['ignore', 'pipe', 'ignore'] })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      done(hits)
    }, ZSTD_TIMEOUT_MS)
    child.on('error', () => done(hits))
    child.on('close', () => done(hits))
    let rest = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      const text = rest + chunk
      const lines = text.split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) {
        // A skill reaches the model two ways: a model-invoked `skill` tool
        // call, and a user-invoked `/name` whose body lands in message text as
        // `<skill_content name="...">`. Both count as "used".
        const hasContent = line.includes('skill_content name=')
        const hasCall = line.includes('tool/call') && line.includes('skill')
        if (!hasContent && !hasCall) continue
        let at = 0
        const names = []
        try {
          const record = JSON.parse(line)
          at = typeof record.time === 'number' ? record.time : 0
          if (hasCall && record.type === 'tool/call' && record.data?.name === 'skill') {
            const args = typeof record.data.arguments === 'string'
              ? JSON.parse(record.data.arguments)
              : record.data.arguments
            if (typeof args?.name === 'string' && args.name !== '') names.push(args.name)
          }
        } catch {
          /* a truncated or non-JSON line: ignore it */
        }
        if (hasContent) {
          // The name is a skill id, never a sentence: cap the alphabet so a
          // pasted code sample mentioning the marker cannot invent an entry.
          for (const match of line.matchAll(/skill_content name=\\?"([A-Za-z0-9_.-]+)/g)) names.push(match[1])
        }
        for (const name of names) {
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(name)) continue
          if (at >= (hits[name] ?? 0)) hits[name] = at
        }
      }
    })
  })
}

/** Reject anything the `/` source could not render, before it touches disk. */
/** Repair catalogs written before misc was locked: hoist any child of misc. */
function repairCatalog(catalog) {
  if (catalog === null || typeof catalog !== 'object' || !Array.isArray(catalog.categories)) return catalog
  for (const category of catalog.categories) {
    if (category === null || typeof category !== 'object') continue
    if (category.id === 'misc') {
      delete category.parent
      category.label = '未分类'
    } else if (category.parent === 'misc') {
      delete category.parent
    }
    // Renamed defaults: adopt the new label only while it is still the old one.
    if (category.id === 'deliver' && category.label === '文档') category.label = '交付'
    if (category.id === 'meta' && category.label === '会话') category.label = '整理'
  }
  return catalog
}

function validateCatalog(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return 'catalog must be an object'
  if (!Array.isArray(value.categories) || value.categories.length === 0) return 'categories must be a non-empty array'
  const ids = new Set()
  for (const category of value.categories) {
    if (typeof category?.id !== 'string' || !/^[a-z0-9-]+$/.test(category.id)) {
      return `bad category id: ${JSON.stringify(category?.id)}`
    }
    if (ids.has(category.id)) return `duplicate category id: ${category.id}`
    if (typeof category.label !== 'string' || category.label === '') return `category ${category.id} needs a label`
    ids.add(category.id)
  }
  for (const category of value.categories) {
    if (category.parent === undefined) {
      if (typeof category.description !== 'undefined' && typeof category.description !== 'string') {
        return `category ${category.id} description must be a string`
      }
      continue
    }
    if (typeof category.parent !== 'string' || !ids.has(category.parent)) {
      return `category ${category.id} has unknown parent ${JSON.stringify(category.parent)}`
    }
    if (category.parent === category.id) return `category ${category.id} cannot be its own parent`
    const parent = value.categories.find((item) => item.id === category.parent)
    if (parent !== undefined && parent.parent !== undefined) return `category ${category.id} is nested deeper than two levels`
    if (typeof category.description !== 'undefined' && typeof category.description !== 'string') {
      return `category ${category.id} description must be a string`
    }
  }
  const misc = value.categories.find((category) => category.id === 'misc')
  if (misc === undefined) return 'catalog must keep a misc category'
  if (misc.parent !== undefined) return 'misc must stay top-level'
  if (misc.label !== '未分类') return 'misc label is fixed'
  if (value.categories.some((category) => category.parent === 'misc')) return 'misc cannot have children'
  if (value.skills === null || typeof value.skills !== 'object' || Array.isArray(value.skills)) {
    return 'skills must be an object'
  }
  for (const [name, entry] of Object.entries(value.skills)) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return `skill ${name} must be an object`
    if (!ids.has(entry.cat)) return `skill ${name} has unknown category ${JSON.stringify(entry.cat)}`
    if (entry.aliases !== undefined) {
      if (!Array.isArray(entry.aliases) || entry.aliases.some((alias) => typeof alias !== 'string')) {
        return `skill ${name} aliases must be an array of strings`
      }
    }
    if (entry.pinned !== undefined && typeof entry.pinned !== 'boolean') return `skill ${name} pinned must be a boolean`
    if (entry.hidden !== undefined && typeof entry.hidden !== 'boolean') return `skill ${name} hidden must be a boolean`
  }
  return null
}

const MAX_CATALOG_BYTES = 2 * 1024 * 1024

async function readBody(request) {
  try {
    const text = await request.text()
    if (Buffer.byteLength(text, 'utf8') > MAX_CATALOG_BYTES) return null
    const value = JSON.parse(text)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

/** Atomic replace: a failed write must never leave a half-valid catalog. */
async function persistJson(file, value) {
  const temporary = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`
  await mkdir(join(DSH_HOME, 'skill-atlas'), { recursive: true })
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
}

let catalogChain = Promise.resolve()

/** Serialize catalog read-modify-write across panel saves, auto-classify, and proposals. */
function withCatalogLock(task) {
  const run = catalogChain.then(task, task)
  catalogChain = run.catch(() => {})
  return run
}

async function persistCatalog(value) {
  await persistJson(CATALOG_PATH, value)
}

/** Atomic replace: a failed write must never leave a half-valid catalog. */
async function writeCatalog(request) {
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_CATALOG_BYTES) {
    return jsonResponse(413, { error: 'too-large', message: 'catalog is larger than 2 MiB' })
  }
  let body
  try {
    body = JSON.parse(text)
  } catch {
    return jsonResponse(400, { error: 'invalid-json', message: 'request body is not JSON' })
  }
  const value = repairCatalog(body?.catalog ?? body)
  const problem = validateCatalog(value)
  if (problem !== null) return jsonResponse(400, { error: 'invalid-catalog', message: problem })
  try {
    const current = await catalogRevision()
    if (typeof body?.baseRevision === 'string' && body.baseRevision !== current) {
      const latest = await readJson(CATALOG_PATH)
      return jsonResponse(409, {
        error: 'stale',
        message: '目录已被其他写入更新，请基于最新版本重试',
        catalog: latest,
        revision: current,
      })
    }
    await withCatalogLock(() => persistCatalog(value))
    return jsonResponse(200, { ok: true, skills: Object.keys(value.skills).length, revision: await catalogRevision() })
  } catch (error) {
    return jsonResponse(500, {
      error: 'write-failed',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/** Chinese has no spaces: bigrams of a long token are what actually match. */
function expandTokens(query) {
  const base = query.toLowerCase().split(/[\s,，、/]+/).filter((token) => token !== '')
  const tokens = new Set(base)
  for (const token of base) {
    if (token.length <= 2) continue
    for (let i = 0; i + 2 <= token.length; i += 1) tokens.add(token.slice(i, i + 2))
  }
  return [...tokens]
}

function scoreSkill(tokens, entry) {
  const name = entry.name.toLowerCase()
  const description = String(entry.description ?? '').toLowerCase()
  const aliases = (entry.aliases ?? []).map((alias) => String(alias).toLowerCase())
  let score = 0
  for (const token of tokens) {
    if (name.includes(token)) score += 4
    if (aliases.some((alias) => alias.includes(token))) score += 3
    if (description.includes(token)) score += 2
  }
  return score
}

/** The agent's only way to see user-only skills; it may suggest, never invoke them. */
function buildFindSkillTool() {
  return {
    name: 'find_skill',
    description:
      '按用户想做的事，在已安装的 skill 里查找候选（包含模型通常看不到的 user-only skill）。返回名字、类别、说明和可直接输入的 / 命令。只做推荐，不执行 skill。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '用户想做的事，用中文口语描述即可' },
        limit: { type: 'number', description: '最多返回几条，默认 5' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: { text: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    timeoutMs: 5000,
    async execute(args) {
      const query = typeof args?.query === 'string' ? args.query.trim() : ''
      if (query === '') return { text: 'query 不能为空' }
      const limit = Math.max(1, Math.min(10, Number(args?.limit) || 5))
      const catalog = await readJson(CATALOG_PATH)
      const local = await localSkillEntries()
      const descriptions = new Map(local.map((skill) => [skill.name, skill.description]))
      // A catalog entry can outlive the skill after an uninstall; the registry
      // is the authoritative list of what is installed right now.
      let installed = null
      try {
        const list = await skillRegistry?.list?.({})
        if (Array.isArray(list)) installed = new Set(list.map((skill) => skill.name))
      } catch {
        installed = null
      }
      const entries = []
      for (const [name, entry] of Object.entries(catalog?.skills ?? {})) {
        if (entry.hidden === true) continue
        if (installed !== null && !installed.has(name) && !descriptions.has(name)) continue
        entries.push({
          name,
          description: descriptions.get(name) ?? '',
          cat: entry.cat,
          aliases: entry.aliases ?? [],
        })
      }
      const known = new Set(entries.map((entry) => entry.name))
      // Names the catalog hides must not sneak back in through the disk scan.
      const hidden = new Set(
        Object.entries(catalog?.skills ?? {})
          .filter(([, entry]) => entry.hidden === true)
          .map(([name]) => name),
      )
      for (const skill of local) {
        if (known.has(skill.name) || hidden.has(skill.name)) continue
        entries.push({ name: skill.name, description: skill.description, cat: 'misc', aliases: [] })
      }
      const tokens = expandTokens(query)
      const hits = entries
        .map((entry) => ({ entry, score: scoreSkill(tokens, entry) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score || (a.entry.name < b.entry.name ? -1 : 1))
        .slice(0, limit)
      if (hits.length === 0) {
        void recordFindSkill(query, [])
        return { text: `没有找到和「${query}」相关的 skill。可以建议用户在 / 菜单里按类别浏览。` }
      }
      void recordFindSkill(query, hits.map((item) => item.entry.name))
      const labels = new Map((catalog?.categories ?? []).map((category) => [category.id, category.label]))
      const lines = hits.map(({ entry }, index) => {
        const description = entry.description === '' ? '' : `：${entry.description.slice(0, 60)}`
        return `${index + 1}. /${entry.name}（${labels.get(entry.cat) ?? '未分类'}）${description}`
      })
      return { text: `${lines.join('\n')}\n\n这些是用户可直接输入的命令；user-only skill 模型不能替他调用。` }
    },
  }
}

let seedPromise = null

/** First install has no data dir yet; copy the packaged catalog once. */
function seedCatalog() {
  if (seedPromise !== null) return seedPromise
  seedPromise = (async () => {
    try {
      await readFile(CATALOG_PATH, 'utf8')
    } catch {
      try {
        const bundled = await readFile(new URL('./catalog.json', import.meta.url), 'utf8')
        await persistCatalog(JSON.parse(bundled))
      } catch {
        /* no packaged copy either: the routes surface it */
      }
    }
  })()
  return seedPromise
}

/** Content-free revision: the client uses it to detect a stale snapshot. */
async function catalogRevision() {
  try {
    const info = await stat(CATALOG_PATH)
    return `${info.mtimeMs}:${info.size}`
  } catch {
    return '0:0'
  }
}

const BUNDLED_SKILLS_ROOT = fileURLToPath(new URL('./skills/', import.meta.url))

function parseBundledSkill(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  if (match === null) return null
  const field = (key) => {
    const line = new RegExp('^' + key + ':\\s*(.+)$', 'm').exec(match[1])
    return line === null ? '' : line[1].trim().replace(/^["']|["']$/g, '')
  }
  const name = field('name')
  const description = field('description')
  if (name === '' || description === '') return null
  return {
    name,
    description,
    modelInvocable: field('disable-model-invocation') !== 'true',
    body: text.slice(match[0].length),
  }
}

/** List the skills shipped inside this package (skills/<name>/SKILL.md). */
async function listBundledSkills() {
  const skills = []
  let entries
  try {
    entries = await readdir(BUNDLED_SKILLS_ROOT, { withFileTypes: true })
  } catch {
    return skills
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(BUNDLED_SKILLS_ROOT, entry.name)
    try {
      const parsed = parseBundledSkill(await readFile(join(dir, 'SKILL.md'), 'utf8'))
      if (parsed !== null) skills.push({ ...parsed, dir, file: join(dir, 'SKILL.md') })
    } catch {
      /* a directory without a readable SKILL.md is not a skill */
    }
  }
  return skills
}

/** Register the bundled skills so installing the plugin is enough. */
function createBundledSkillProvider() {
  return {
    name: 'skill-atlas',
    async list() {
      return (await listBundledSkills()).map((skill) => ({
        name: skill.name,
        description: skill.description,
        path: skill.file,
        invocation: { modelInvocable: skill.modelInvocable, userInvocable: true },
        source: 'bundled',
        provider: 'skill-atlas',
        rank: 600,
        locator: skill.dir,
        resourceBase: { kind: 'directory', path: skill.dir },
      }))
    },
    async get(candidate) {
      const skill = (await listBundledSkills()).find(
        (item) => item.dir === candidate.locator && item.name === candidate.name,
      )
      if (skill === undefined) return undefined
      const { rank, locator, ...summary } = candidate
      return { ...summary, content: skill.body }
    },
  }
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

// ── Zero-perception classification ──────────────────────────────────────────

const AUTO_BATCH = 40
const AUTO_TIMEOUT_MS = 60_000
/** A second automatic pass runs at most this often, and only when a route is hit. */
const AUTO_TTL_MS = 10 * 60_000

const AUTO_SYSTEM_PROMPT = [
  '你是 DeepSeek Harness 的技能分类器。',
  '给定类别列表和一批新装的 skill，为每个 skill 选一个类别，并写 2-3 个中文别名。',
  '规则：',
  '1. cat 必须来自给定类别 id；拿不准就用 misc，不要硬塞。',
  '2. 类别标签由系统维护：禁止新建类别、禁止改名、禁止在输出里建议类别名称。',
  '3. 别名是用户会怎么叫它（中文口语、2-6 字、场景词），不是 description 的翻译，不要照抄名字，不要用「·」并列近义词。',
  '4. reason 不超过 20 字，说明归类依据。',
  '5. 只输出 JSON，不要解释，不要代码围栏。',
  '输出格式：{"assignments":[{"name":"skill名","cat":"类别id","aliases":["别名1","别名2"],"reason":"依据"}]}',
].join('\n')

/** Frontmatter description only: the classifier never needs the skill body. */
function parseDescription(text) {
  const match = /^---\n([\s\S]*?)\n---/.exec(text)
  if (match === null) return ''
  for (const line of match[1].split('\n')) {
    const field = /^description:\s*(.+)$/.exec(line)
    if (field !== null) return field[1].replace(/^["']|["']$/g, '').slice(0, 200)
  }
  return ''
}

/** The same roots `tools/pending.mjs` scans, so auto and manual agree on the set. */
async function localSkillEntries() {
  const roots = [
    join(DSH_HOME, 'skills'),
    join(homedir(), '.agents', 'skills'),
  ]
  const entries = []
  for (const root of roots) {
    let children
    try {
      children = await readdir(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const child of children) {
      if (!child.isDirectory()) continue
      try {
        const text = await readFile(join(root, child.name, 'SKILL.md'), 'utf8')
        entries.push({ name: child.name, description: parseDescription(text) })
      } catch {
        /* not a skill directory */
      }
    }
  }
  return entries
}

/** The model writes aliases and labels in the reader's language. */
function localeHint(body) {
  return body?.locale === 'en' ? '\n\nWrite every output string in English.' : ''
}

function rememberLocale(body) {
  const locale = body?.locale === 'en' ? 'en' : 'zh'
  void mutateState((state) => {
    state.lastLocale = locale
  }).catch(() => {})
}

function buildAutoMessage(catalog, pending) {
  const categories = catalog.categories
    .map((category) => {
      const hints = [category.description, category.aliases?.length ? `别名：${category.aliases.join('、')}` : '']
        .filter((value) => typeof value === 'string' && value !== '')
        .join('；')
      return `- ${category.id}：${category.label}${hints === '' ? '' : `（${hints}）`}`
    })
    .join('\n')
  const examples = Object.entries(catalog.skills ?? {})
    .filter(([, entry]) => entry.aliases?.length)
    .slice(0, 24)
    .map(([name, entry]) => `- ${name} → ${entry.cat}；别名：${entry.aliases.join('、')}`)
    .join('\n')
  const items = pending.map((skill) => `- ${skill.name}：${skill.description === '' ? '（无描述）' : skill.description}`).join('\n')
  return `类别：\n${categories}\n\n已归类样例（学习风格，不要改动它们）：\n${examples}\n\n待归类 skill：\n${items}`
}

/** Validate the model's answer against the exact batch and category set. */
function parseAssignments(text, names, categoryIds) {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  let value
  try {
    value = JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return []
  }
  const allowedNames = new Set(names)
  const allowedCategories = new Set(categoryIds)
  const assignments = []
  for (const item of Array.isArray(value?.assignments) ? value.assignments : []) {
    if (item === null || typeof item !== 'object') continue
    if (typeof item.name !== 'string' || !allowedNames.has(item.name)) continue
    const cat = typeof item.cat === 'string' && allowedCategories.has(item.cat) ? item.cat : 'misc'
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.filter((alias) => typeof alias === 'string' && alias.trim() !== '').map((alias) => alias.trim()).slice(0, 3)
      : []
    const reason = typeof item.reason === 'string' ? item.reason.slice(0, 40) : ''
    assignments.push({ name: item.name, cat, aliases, reason })
  }
  return assignments
}

/**
 * After a proposal is accepted, the moved skills have a category but no
 * aliases. Ask the classifier for them in the background; failure is silent
 * and leaves the entries as they were.
 */
async function fillAliasesForNewCategory(ctx, config, names, categoryId, locale) {
  if (names.length === 0 || config.ai !== true) return
  try {
    const catalog = await readJson(CATALOG_PATH)
    if (catalog === null) return
    const local = await localSkillEntries()
    const known = new Map((await readState()).knownSkills.map((skill) => [skill.name, skill.description]))
    const descriptions = new Map(local.map((skill) => [skill.name, skill.description]))
    const skills = names.map((name) => ({
      name,
      description: descriptions.get(name) ?? known.get(name) ?? '',
    }))
    if (skills.every((skill) => skill.description === '')) return
    if (!(await spendCall(config))) return
    const system = locale === 'en' ? AUTO_SYSTEM_PROMPT_EN : AUTO_SYSTEM_PROMPT
    const answer = await callAtlasModel(ctx, config, system, buildAutoMessage(catalog, skills))
    if (answer === null) return
    void recordUsage(answer.usage)
    const assignments = parseAssignments(answer.text, names, catalog.categories.map((category) => category.id))
    if (assignments.length === 0) return
    await withCatalogLock(async () => {
      const fresh = await readJson(CATALOG_PATH)
      if (fresh === null || typeof fresh !== 'object') return
      let changed = 0
      for (const assignment of assignments) {
        const entry = fresh.skills[assignment.name]
        if (entry === undefined || entry.cat !== categoryId) continue
        if (Array.isArray(entry.aliases) && entry.aliases.length > 0) continue
        if (assignment.aliases.length === 0) continue
        entry.aliases = assignment.aliases
        changed += 1
      }
      if (changed > 0) await persistCatalog(fresh)
    })
  } catch {
    /* aliases are a bonus; never fail the accept because of them */
  }
}

// ── Config, budget, and the one model call path ─────────────────────────────

/** A "misc" answer is a deferral, not a life sentence: retry it once a day. */
const AUTO_RECHECK_MS = 24 * 60 * 60_000

function needsClassification(catalog, name) {
  const entry = catalog.skills?.[name]
  if (entry === undefined) return true
  if (entry.cat !== 'misc') return false
  // A human said "leave it in misc": stop asking the model about it.
  if (entry.source === 'manual') return false
  const checked = typeof entry.autoCheckedAt === 'number' ? entry.autoCheckedAt : 0
  return Date.now() - checked > AUTO_RECHECK_MS
}

function pendingForAuto(catalog, skills) {
  return skills.filter((skill) => needsClassification(catalog, skill.name))
}

/** Merge rules: never overwrite a non-misc choice, always stamp the check time. */
function mergeAssignments(catalog, assignments) {
  let changed = 0
  const now = Date.now()
  for (const assignment of assignments) {
    const existing = catalog.skills?.[assignment.name]
    if (existing !== undefined && (existing.cat !== 'misc' || existing.source === 'manual')) continue
    const aliases = [...new Set([...(existing?.aliases ?? []), ...assignment.aliases])].slice(0, 4)
    catalog.skills[assignment.name] = {
      ...(existing ?? {}),
      cat: assignment.cat,
      ...(aliases.length > 0 ? { aliases } : {}),
      source: 'auto',
      autoCheckedAt: now,
      ...(assignment.reason === '' ? {} : { reason: assignment.reason }),
    }
    changed += 1
  }
  return changed
}

async function readConfig() {
  const value = await readJson(CONFIG_PATH)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_CONFIG }
  const merged = { ...DEFAULT_CONFIG }
  for (const key of ['ai', 'autoClassify', 'semanticSearch', 'assist']) {
    if (typeof value[key] === 'boolean') merged[key] = value[key]
  }
  if (typeof value.model === 'string' && value.model !== '') merged.model = value.model
  if (typeof value.dailyLimit === 'number' && Number.isFinite(value.dailyLimit) && value.dailyLimit > 0) {
    merged.dailyLimit = Math.min(2000, Math.floor(value.dailyLimit))
  }
  return merged
}

function today() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

async function readState() {
  const value = await readJson(STATE_PATH)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {
      day: today(),
      calls: 0,
      tokens: { input: 0, output: 0 },
      misses: [],
      proposals: [],
      taxonomyChecked: '',
      semanticCache: [],
      lastLocale: 'zh',
      knownSkills: [],
      skillTool: { calls: 0, lastAt: 0, lastQuery: '', lastResults: [] },
      lastSemantic: { query: '', at: 0, match: '', raw: '' },
    }
  }
  const misses = Array.isArray(value.misses) ? value.misses.filter((entry) => typeof entry === 'string') : []
  const proposals = Array.isArray(value.proposals)
    ? value.proposals.filter((item) => item !== null && typeof item === 'object' && typeof item.signature === 'string')
    : []
  const tokens = value.tokens !== null && typeof value.tokens === 'object' ? value.tokens : {}
  const state = {
    day: typeof value.day === 'string' ? value.day : today(),
    calls: Number.isFinite(value.calls) ? value.calls : 0,
    tokens: {
      input: Number.isFinite(tokens.input) ? tokens.input : 0,
      output: Number.isFinite(tokens.output) ? tokens.output : 0,
    },
    misses: misses.slice(-200),
    proposals,
    taxonomyChecked: typeof value.taxonomyChecked === 'string' ? value.taxonomyChecked : '',
    lastLocale: value.lastLocale === 'en' ? 'en' : 'zh',
    knownSkills: Array.isArray(value.knownSkills)
      ? value.knownSkills
          .filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string')
          .map((item) => ({ name: item.name, description: typeof item.description === 'string' ? item.description : '' }))
          .slice(-500)
      : [],
    semanticCache: Array.isArray(value.semanticCache)
      ? value.semanticCache
          .filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.q === 'string')
          .slice(-100)
      : [],
    lastSemantic: {
      query: typeof value.lastSemantic?.query === 'string' ? value.lastSemantic.query : '',
      at: Number.isFinite(value.lastSemantic?.at) ? value.lastSemantic.at : 0,
      match: typeof value.lastSemantic?.match === 'string' ? value.lastSemantic.match : '',
      raw: typeof value.lastSemantic?.raw === 'string' ? value.lastSemantic.raw.slice(0, 400) : '',
    },
    skillTool: {
      calls: Number.isFinite(value.skillTool?.calls) ? value.skillTool.calls : 0,
      lastAt: Number.isFinite(value.skillTool?.lastAt) ? value.skillTool.lastAt : 0,
      lastQuery: typeof value.skillTool?.lastQuery === 'string' ? value.skillTool.lastQuery : '',
      lastResults: Array.isArray(value.skillTool?.lastResults)
        ? value.skillTool.lastResults.filter((name) => typeof name === 'string').slice(0, 3)
        : [],
    },
  }
  if (state.day !== today()) {
    state.day = today()
    state.calls = 0
    state.tokens = { input: 0, output: 0 }
  }
  return state
}

/** A pinned `provider/model` wins; otherwise the deployment's default model. */
function resolveAtlasModel(ctx, config) {
  if (typeof config.model === 'string' && config.model.includes('/')) {
    const cut = config.model.indexOf('/')
    return { provider: config.model.slice(0, cut), model: config.model.slice(cut + 1) }
  }
  const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
  if (selection === null || typeof selection !== 'object') return null
  if (typeof selection.provider !== 'string' || typeof selection.model !== 'string') return null
  return { provider: selection.provider, model: selection.model }
}

/** One place that talks to the model: pinned reasoning off, one retry without it. */
async function callAtlasModel(ctx, config, system, user) {
  const selection = resolveAtlasModel(ctx, config)
  if (selection === null) return null
  const llm = ctx.get('llm')
  if (llm === undefined || typeof llm.stream !== 'function') return null
  const run = async (withEffort) => {
    const request = {
      provider: selection.provider,
      model: selection.model,
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
      signal: AbortSignal.timeout(45_000),
    }
    if (withEffort) request.reasoningEffort = 'none'
    let output = ''
    let usage = null
    for await (const chunk of llm.stream(request)) {
      if (chunk.type === 'text-delta') output += chunk.text
      else if (chunk.type === 'usage' && chunk.usage !== null && typeof chunk.usage === 'object') usage = chunk.usage
      else if (chunk.type === 'finish' && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) {
        throw new Error('model-failed')
      }
    }
    return { text: output, usage }
  }
  try {
    return await run(true)
  } catch {
    try {
      return await run(false)
    } catch {
      return null
    }
  }
}



/** Append one call's tokens to the day's tally (never blocks the caller). */
function recordUsage(usage) {
  if (usage === null || typeof usage !== 'object') return stateChain
  const input = Number(usage.inputTokens)
  const output = Number(usage.outputTokens)
  // Same chain as spendCall: two writers of state.json must not clobber.
  return mutateState((state) => {
    if (Number.isFinite(input)) state.tokens.input += input
    if (Number.isFinite(output)) state.tokens.output += output
  }).catch(() => {})
}

function recordFindSkill(query, names) {
  return mutateState((state) => {
    state.skillTool.calls += 1
    state.skillTool.lastAt = Date.now()
    state.skillTool.lastQuery = query.slice(0, 80)
    state.skillTool.lastResults = names.slice(0, 3)
  }).catch(() => {})
}

function extractJson(text) {
  if (typeof text !== 'string') return null
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    return null
  }
}

let stateChain = Promise.resolve()

/** Every state.json mutation goes through one queue: spend, tokens, misses. */
function mutateState(mutator) {
  const task = stateChain.then(async () => {
    const state = await readState()
    const result = await mutator(state)
    await persistJson(STATE_PATH, state)
    return result
  })
  stateChain = task.catch(() => {})
  return task
}

/** Budget guard: every model call spends one unit unless the day's cap is hit. */
function spendCall(config) {
  return mutateState((state) => {
    if (state.calls >= config.dailyLimit) return false
    state.calls += 1
    return true
  }).catch(() => false)
}

function recordMiss(query) {
  const q = String(query ?? '').trim().slice(0, 80)
  if (q === '') return Promise.resolve()
  return mutateState((state) => {
    // "做网" then "做网页" is one intent: keep only the longer form.
    state.misses = state.misses.filter((old) => !q.startsWith(old) && !old.startsWith(q))
    state.misses.push(q)
    if (state.misses.length > 200) state.misses = state.misses.slice(-200)
  }).catch(() => {})
}

const SEMANTIC_SYSTEM = [
  '你是 DeepSeek Harness 的技能检索器。用户忘了 skill 的名字，只描述了想做的事。',
  '下面是全部可见的 skill，没有按字面筛选。请按用户意图判断，不要只因为描述里出现了查询中的某个词就选它。',
  '候选里只要有沾边的，就按相关度从高到低列出最多 3 个；完全无关才返回空数组。',
  '只输出 JSON：{"matches":[{"name":"候选名","confidence":"high|medium|low","reason":"不超过 20 字"}]}',
].join('\n')

const ASSIST_SYSTEM = {
  suggest: [
    '你是 DeepSeek Harness 的技能别名建议器。',
    '下面是用户搜索过但没命中的词，以及现有 skill 列表。',
    '只有当某个未命中词确实是某个 skill 的常见说法时才建议别名；不要为了凑数。',
    '别名必须是 2-6 字中文口语，不要用「·」并列近义词，不要照抄 skill 名。',
    '只输出 JSON：{"suggestions":[{"skill":"skill名","alias":"别名","reason":"不超过 20 字"}]}，没有就返回空数组。',
  ].join('\n'),
  duplicates: [
    '你是 DeepSeek Harness 的技能整理助手。',
    '找出功能重叠、可以合并或归档的 skill 组。没有把握的不要列。',
    '只输出 JSON：{"groups":[{"skills":["a","b"],"reason":"不超过 30 字"}]}，没有就返回空数组。',
  ].join('\n'),
  summary: [
    '你是 DeepSeek Harness 的能力盘点助手。',
    '用 3-5 句话告诉用户他现在装了哪些能力、最值得知道的是什么；再给最多 3 条整理建议。',
    '只输出 JSON：{"summary":"...","tips":["..."]}。',
  ].join('\n'),
}

const AUTO_SYSTEM_PROMPT_EN = [
  'You classify skills for DeepSeek Harness.',
  'Given the category list and a batch of newly installed skills, pick one category per skill and write 2-3 short English aliases.',
  'Rules:',
  '1. cat must be one of the given ids; use misc when unsure, never force a fit.',
  '2. Category labels are system-owned: never create, rename, or suggest a category.',
  '3. An alias is how a user would refer to the skill in English (2-3 everyday words), not a translation of the description; never copy the name.',
  '4. reason: at most 10 words explaining the choice.',
  '5. Output JSON only, no prose, no code fences.',
  'Format: {"assignments":[{"name":"skill","cat":"category-id","aliases":["Alias one","Alias two"],"reason":"why"}]}',
].join('\n')

const ASSIST_SYSTEM_EN = {
  suggest: [
    'You suggest aliases for DeepSeek Harness skills.',
    'Below are searches that matched nothing, and the installed skills.',
    'Suggest an alias only when a query is a common way to refer to a skill; never pad the list.',
    'Aliases are 2-3 word English phrases; do not copy the skill name.',
    'Output JSON only: {"suggestions":[{"skill":"name","alias":"alias","reason":"at most 10 words"}]}; an empty array when none.',
  ].join('\n'),
  duplicates: [
    'You tidy DeepSeek Harness skills.',
    'Find groups of skills that overlap and could be merged or archived. Do not list uncertain ones.',
    'Output JSON only: {"groups":[{"skills":["a","b"],"reason":"at most 15 words"}]}; an empty array when none.',
  ].join('\n'),
  summary: [
    'You inventory DeepSeek Harness skills.',
    'In 3-5 sentences tell the user what capabilities they have and what matters most; then at most 3 tidy-up tips.',
    'Output JSON only: {"summary":"...","tips":["..."]}.',
  ].join('\n'),
}

const TAXONOMY_SYSTEM = [
  '你是 DeepSeek Harness 的分类体系设计者。',
  '给定现有类别，以及一批归不进任何类别的 skill，判断是否值得新增类别。',
  '规则：',
  '1. 至少 2 个 skill 共享同一主题、且现有类别都明显不合适时才提案；否则返回空数组。',
  '2. 标签必须是 2-6 个字的名词，单概念；不要用「·」并列近义词，不要带引号、书名号或括号。',
  '3. parent 必须是给定类别 id 或 null；不能创造新层级，也不能挂在子类下。',
  '4. skills 只能来自给定列表，且至少 2 个。',
  '5. 只输出 JSON：{"proposals":[{"label":"科研","description":"一句说明","parent":null,"skills":["a","b"],"reason":"不超过 20 字"}]}',
].join('\n')

const TAXONOMY_SYSTEM_EN = [
  'You design the category taxonomy for DeepSeek Harness.',
  'Given the existing categories and a set of skills that fit none of them, decide whether a new category is warranted.',
  'Rules:',
  '1. Propose only when at least 2 skills share a theme and the existing categories clearly do not fit; otherwise return an empty array.',
  '2. The label is 2-3 English words, one concept; no punctuation, quotes, or parentheticals.',
  '3. parent must be a given category id or null; no new levels, never under a child.',
  '4. skills must come from the given list and contain at least 2 entries.',
  '5. Output JSON only: {"proposals":[{"label":"Lab tools","description":"one sentence","parent":null,"skills":["a","b"],"reason":"at most 10 words"}]}',
].join('\n')

function isProfessionalLabel(label) {
  if (typeof label !== 'string') return false
  const trimmed = label.trim()
  if (/^[A-Za-z]/.test(trimmed)) {
    if (trimmed.length > 32) return false
    if (trimmed.split(/\s+/).length > 4) return false
    return !/[「」『』《》"'“”()（）·]/.test(trimmed)
  }
  if (trimmed.length < 2 || trimmed.length > 8) return false
  if (trimmed.includes('·')) return false
  return !/[「」『』《》"'“”()（）]/.test(trimmed)
}

function parseProposals(text, categories, miscNames) {
  const value = extractJson(text)
  const list = Array.isArray(value?.proposals) ? value.proposals : []
  const out = []
  for (const item of list) {
    if (item === null || typeof item !== 'object' || typeof item.label !== 'string') continue
    const label = item.label.trim()
    if (!isProfessionalLabel(label)) continue
    if (categories.some((category) => category.label === label)) continue
    const parent = typeof item.parent === 'string' && categories.some((category) => category.id === item.parent && category.parent === undefined)
      ? item.parent
      : null
    const skills = Array.isArray(item.skills)
      ? [...new Set(item.skills.filter((name) => typeof name === 'string' && miscNames.has(name)))]
      : []
    if (skills.length < 2) continue
    out.push({
      label,
      description: typeof item.description === 'string' ? item.description.slice(0, 80) : '',
      parent,
      skills,
      signature: signatureOf(skills),
      reason: typeof item.reason === 'string' ? item.reason.slice(0, 60) : '',
    })
  }
  return out.slice(0, 2)
}

function signatureOf(names) {
  return [...names].sort().join('|')
}

function skillLines(skills) {
  return skills
    .map((skill) => `- ${skill.name}${skill.cat ? `（${skill.cat}）` : ''}：${String(skill.description ?? '').slice(0, 120)}`)
    .join('\n')
}

function buildSemanticMessage(query, candidates) {
  return `用户想做的事：${query}\n\n候选 skill：\n${skillLines(candidates)}`
}

function buildTaxonomyCategories(catalog) {
  const roots = catalog.categories
    .filter((category) => category.parent === undefined)
    .map((category) => `- ${category.id}：${category.label}${category.description === undefined ? '' : `（${category.description}）`}`)
    .join('\n')
  const children = catalog.categories
    .filter((category) => category.parent !== undefined)
    .map((category) => `- ${category.id}（父：${category.parent}）`)
    .join('\n')
  return `现有类别：\n${roots}\n\n现有子类（可作 parent）：\n${children === '' ? '（无）' : children}`
}

function buildAssistMessage(kind, payload) {
  if (kind === 'suggest') {
    return `未命中的搜索词：\n${payload.misses.map((word) => `- ${word}`).join('\n')}\n\n现有 skill：\n${skillLines(payload.skills)}`
  }
  if (kind === 'duplicates') {
    return `现有 skill（名字 + 一句描述）：\n${skillLines(payload.skills)}`
  }
  return `现有 skill：\n${skillLines(payload.skills)}`
}

function parseSemantics(text, names) {
  const value = extractJson(text)
  const allowed = new Set(names)
  const rows = []
  for (const item of Array.isArray(value?.matches) ? value.matches : []) {
    if (item === null || typeof item !== 'object' || typeof item.name !== 'string') continue
    if (!allowed.has(item.name) || rows.some((row) => row.name === item.name)) continue
    rows.push({
      name: item.name,
      confidence: item.confidence === 'high' || item.confidence === 'low' ? item.confidence : 'medium',
      reason: typeof item.reason === 'string' ? item.reason.slice(0, 60) : '',
    })
  }
  if (rows.length > 0) return rows.slice(0, 3)
  // Backward-compatible single answer, and a prose fallback: a candidate name
  // that actually appears in the text is still a useful guess.
  if (value !== null && typeof value.name === 'string' && allowed.has(value.name)) {
    return [
      {
        name: value.name,
        confidence: value.confidence === 'high' || value.confidence === 'low' ? value.confidence : 'medium',
        reason: typeof value.reason === 'string' ? value.reason.slice(0, 60) : '',
      },
    ]
  }
  const found = names.filter((name) => name.length >= 4 && typeof text === 'string' && text.includes(name))
  if (found.length === 1) return [{ name: found[0], confidence: 'low', reason: '按回答文本匹配' }]
  return []
}

function parseAssist(kind, text, skills) {
  if (kind === 'summary') {
    const value = extractJson(text)
    if (value === null || typeof value.summary !== 'string') return null
    return {
      summary: value.summary.slice(0, 800),
      tips: Array.isArray(value.tips) ? value.tips.filter((tip) => typeof tip === 'string').slice(0, 3) : [],
    }
  }
  const value = extractJson(text)
  if (value === null) return null
  const known = new Set(skills.map((skill) => skill.name))
  if (kind === 'suggest') {
    const suggestions = (Array.isArray(value.suggestions) ? value.suggestions : [])
      .filter((item) => item !== null && typeof item === 'object')
      .filter((item) => typeof item.skill === 'string' && known.has(item.skill))
      .filter((item) => typeof item.alias === 'string' && item.alias.trim() !== '')
      .map((item) => ({ skill: item.skill, alias: item.alias.trim().slice(0, 20), reason: typeof item.reason === 'string' ? item.reason.slice(0, 60) : '' }))
      .slice(0, 12)
    return { suggestions }
  }
  const groups = (Array.isArray(value.groups) ? value.groups : [])
    .filter((group) => group !== null && typeof group === 'object' && Array.isArray(group.skills))
    .map((group) => ({
      skills: group.skills.filter((name) => typeof name === 'string' && known.has(name)),
      reason: typeof group.reason === 'string' ? group.reason.slice(0, 80) : '',
    }))
    .filter((group) => group.skills.length >= 2)
    .slice(0, 8)
  return { groups }
}

export function apply(ctx) {
  /** @type {{version:number, sessions:Record<string,{mtimeMs:number,size:number}>, skills:Record<string,number>}} */
  let usage = { version: 1, sessions: {}, skills: {} }
  let usageLoaded = false
  let zstdMissing = false
  let scanning = false
  let lastScanAt = 0
  let autoBusy = false
  let lastAutoAt = 0

  const persist = async () => {
    try {
      await persistJson(USAGE_PATH, usage)
    } catch {
      /* a cache that cannot be written is still a valid in-memory answer */
    }
  }

  const scanNow = async () => {
    if (scanning || zstdMissing) return
    scanning = true
    try {
      if (!usageLoaded) {
        const cached = await readJson(USAGE_PATH)
        if (cached !== null && typeof cached === 'object') usage = { version: 1, sessions: {}, skills: {}, ...cached }
        usageLoaded = true
      }
      const files = await newestSessionFiles(MAX_SESSIONS)
      let changed = false
      for (const file of files) {
        const known = usage.sessions[file.path]
        if (known !== undefined && known.mtimeMs === file.mtimeMs && known.size === file.size) continue
        const hits = await scanSession(file.path)
        usage.sessions[file.path] = { mtimeMs: file.mtimeMs, size: file.size }
        for (const [skill, at] of Object.entries(hits)) {
          if (at > (usage.skills[skill] ?? 0)) usage.skills[skill] = at
        }
        changed = true
      }
      // Forget sessions that aged out of the window so the cache stays bounded.
      const live = new Set(files.map((file) => file.path))
      for (const key of Object.keys(usage.sessions)) if (!live.has(key)) delete usage.sessions[key]
      if (changed) await persist()
      lastScanAt = Date.now()
    } finally {
      scanning = false
    }
  }

  /**
   * Classify every skill the catalog does not know yet, in background.
   *
   * Only adds entries: an existing name is never touched, so a manual choice
   * always wins. Any failure (no model, timeout, malformed answer) is silent —
   * the skill simply stays in "未分类" and `/skill-sync` remains the fallback.
   */
  const autoClassify = async () => {
    if (autoBusy) return
    autoBusy = true
    lastAutoAt = Date.now()
    try {
      const config = await readConfig()
      if (!config.ai || !config.autoClassify) return
      for (let round = 0; round < 3; round += 1) {
        const current = await readJson(CATALOG_PATH)
        if (current === null || typeof current !== 'object') return
        const local = await localSkillEntries()
        const state = await readState()
        // Provider and bundled skills have no file on disk, so the client
        // reports what the menu can see; without this they stay uncategorized.
        for (const seen of state.knownSkills) {
          if (!local.some((entry) => entry.name === seen.name)) {
            local.push({ name: seen.name, description: seen.description })
          }
        }
        const pending = pendingForAuto(current, local)
        if (pending.length === 0) return
        const batch = pending.slice(0, AUTO_BATCH)
        if (!(await spendCall(config))) return
        const backgroundLocale = state.lastLocale
        const answer = await callAtlasModel(
          ctx,
          config,
          backgroundLocale === 'en' ? AUTO_SYSTEM_PROMPT_EN : AUTO_SYSTEM_PROMPT,
          buildAutoMessage(current, batch),
        )
        if (answer === null) return
        void recordUsage(answer.usage)
        const assignments = parseAssignments(
          answer.text,
          batch.map((skill) => skill.name),
          current.categories.map((category) => category.id),
        )
        if (assignments.length === 0) return
        // Re-read right before writing: a panel edit may have landed mid-call.
        await withCatalogLock(async () => {
          const fresh = await readJson(CATALOG_PATH)
          if (fresh === null || typeof fresh !== 'object') return
          const changed = mergeAssignments(fresh, assignments)
          if (changed === 0) return
          await persistCatalog(fresh)
        })
        if (pending.length <= batch.length) return
      }
    } catch {
      /* zero-perception means zero failure surface: retry next window */
    } finally {
      autoBusy = false
    }
  }

  ctx.effect(() => {
    const fiber = ctx.inject(['connection'], (scope) => {
      const register = (path, methods, handler) =>
        scope.connection.fetch.register({
          path,
          methods,
          requestBody: 'buffered',
          fetch: handler,
        })
      const disposers = [
        register(CATALOG_ROUTE, ['GET', 'POST'], async (request) => {
          await seedCatalog()
          if (request.method === 'POST') return writeCatalog(request)
          try {
            const text = await readFile(CATALOG_PATH, 'utf8')
            // Validate once here so a typo surfaces as a 404 diagnostic the
            // client can report, never as a half-parsed catalog in the menu.
            const rawCatalog = JSON.parse(text)
            const catalog = repairCatalog(rawCatalog)
            if (JSON.stringify(catalog) !== JSON.stringify(rawCatalog)) {
              await withCatalogLock(() => persistCatalog(catalog)).catch(() => {})
            }
            // Opening the menu is the natural moment to notice new skills.
            if (!autoBusy && Date.now() - lastAutoAt > AUTO_TTL_MS) void autoClassify()
            return jsonResponse(200, { catalog, revision: await catalogRevision() })
          } catch (error) {
            return jsonResponse(404, {
              error: 'no-catalog',
              path: CATALOG_PATH,
              message: error instanceof Error ? error.message : String(error),
            })
          }
        }),
        register(USAGE_ROUTE, ['GET'], async () => {
          // Never wait on a scan: answer with the last snapshot, refresh behind it.
          if (Date.now() - lastScanAt > SCAN_TTL_MS) void scanNow()
          const persisted = await readState()
          return jsonResponse(200, {
            skills: usage.skills,
            stats: {
              day: persisted.day,
              calls: persisted.calls,
              inputTokens: persisted.tokens.input,
              outputTokens: persisted.tokens.output,
              skillTool: persisted.skillTool,
              lastSemantic: persisted.lastSemantic,
            },
          })
        }),
        register(CONFIG_ROUTE, ['GET', 'POST'], async (request) => {
          if (request.method === 'GET') return jsonResponse(200, await readConfig())
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request', message: 'body must be a JSON object' })
          const next = await readConfig()
          for (const key of ['ai', 'autoClassify', 'semanticSearch', 'assist']) {
            if (typeof body[key] === 'boolean') next[key] = body[key]
          }
          if (body.model === null) next.model = null
          else if (typeof body.model === 'string') next.model = body.model.trim() === '' ? null : body.model.trim()
          if (typeof body.dailyLimit === 'number' && body.dailyLimit > 0) next.dailyLimit = Math.min(2000, Math.floor(body.dailyLimit))
          try {
            await persistJson(CONFIG_PATH, next)
          } catch (error) {
            return jsonResponse(500, { error: 'write-failed', message: error instanceof Error ? error.message : String(error) })
          }
          return jsonResponse(200, next)
        }),
        register(SEMANTIC_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          const query = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : ''
          if (query === '') return jsonResponse(400, { error: 'bad-request', message: 'query is required' })
          const config = await readConfig()
          if (!config.ai || !config.semanticSearch) return jsonResponse(200, { enabled: false, match: null, matches: [] })
          const candidates = Array.isArray(body.candidates) ? body.candidates.filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string') : []
          if (candidates.length === 0) return jsonResponse(200, { enabled: true, match: null, matches: [] })
          const state = await readState()
          const key = `${query.toLowerCase()}|${candidates.map((item) => item.name).sort().join(',')}`
          const cached = state.semanticCache.find((entry) => entry.q === key && Date.now() - entry.at < 24 * 60 * 60_000)
          const cachedMatches = cached === undefined
            ? null
            : Array.isArray(cached.matches)
              ? cached.matches
              : cached.match === null || cached.match === undefined
                ? []
                : [cached.match]
          const names = new Set(candidates.map((item) => item.name))
          const cacheUsable = cachedMatches !== null && cachedMatches.every((item) => names.has(item.name))
          if (cacheUsable) {
            return jsonResponse(200, { enabled: true, match: cachedMatches[0] ?? null, matches: cachedMatches, cached: true })
          }
          if (!(await spendCall(config))) return jsonResponse(200, { enabled: true, budget: true, match: null, matches: [] })
          const answer = await callAtlasModel(ctx, config, SEMANTIC_SYSTEM, buildSemanticMessage(query, candidates))
          if (answer !== null) void recordUsage(answer.usage)
          const matches = answer === null ? [] : parseSemantics(answer.text, candidates.map((item) => item.name))
          const match = matches[0] ?? null
          await mutateState((state) => {
            state.lastSemantic = {
              query,
              at: Date.now(),
              match: match === null ? '' : match.name,
              matches: matches.map((item) => item.name),
              raw: answer === null ? '' : answer.text.slice(0, 400),
            }
            // A miss is an answer too: caching it stops the same question from
            // being paid for again after a reload or in another window.
            state.semanticCache = state.semanticCache.filter((entry) => entry.q !== key)
            state.semanticCache.push({ q: key, at: Date.now(), matches })
            if (state.semanticCache.length > 100) state.semanticCache = state.semanticCache.slice(-100)
          }).catch(() => {})
          return jsonResponse(200, { enabled: true, match, matches })
        }),
        register(ASSIST_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          const kind = body.kind
          if (kind !== 'suggest' && kind !== 'duplicates' && kind !== 'summary') {
            return jsonResponse(400, { error: 'bad-request', message: 'kind must be suggest, duplicates, or summary' })
          }
          rememberLocale(body)
          const config = await readConfig()
          if (!config.ai || !config.assist) return jsonResponse(200, { enabled: false, result: null })
          const skills = Array.isArray(body.skills) ? body.skills.filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string') : []
          if (skills.length === 0) return jsonResponse(200, { enabled: true, result: null })
          const state = await readState()
          const payload = { skills, misses: state.misses }
          if (!(await spendCall(config))) return jsonResponse(200, { enabled: true, budget: true, result: null })
          const system = body?.locale === 'en' ? ASSIST_SYSTEM_EN[kind] : ASSIST_SYSTEM[kind]
          const answer = await callAtlasModel(ctx, config, system, buildAssistMessage(kind, payload) + localeHint(body))
          if (answer !== null) void recordUsage(answer.usage)
          const result = answer === null ? null : parseAssist(kind, answer.text, skills)
          return jsonResponse(200, { enabled: true, result })
        }),
        register(SEEN_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null || !Array.isArray(body.skills)) return jsonResponse(400, { error: 'bad-request' })
          const rows = body.skills
            .filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string')
            .slice(0, 500)
          await mutateState((state) => {
            const known = new Map(state.knownSkills.map((item) => [item.name, item]))
            for (const row of rows) {
              known.set(row.name, {
                name: row.name,
                description: String(row.description ?? '').slice(0, 200),
              })
            }
            state.knownSkills = [...known.values()].slice(-500)
          })
          return jsonResponse(200, { ok: true, seen: rows.length })
        }),
        register(CLASSIFY_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          rememberLocale(body)
          const config = await readConfig()
          if (!config.ai || !config.autoClassify) return jsonResponse(200, { enabled: false, classified: 0 })
          const skills = Array.isArray(body.skills)
            ? body.skills.filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string')
            : []
          const catalog = await readJson(CATALOG_PATH)
          if (catalog === null || typeof catalog !== 'object') return jsonResponse(400, { error: 'no-catalog' })
          const pending = pendingForAuto(catalog, skills).slice(0, AUTO_BATCH)
          if (pending.length === 0) return jsonResponse(200, { enabled: true, classified: 0 })
          if (!(await spendCall(config))) return jsonResponse(200, { enabled: true, budget: true, classified: 0 })
          const system = body?.locale === 'en' ? AUTO_SYSTEM_PROMPT_EN : AUTO_SYSTEM_PROMPT
          const answer = await callAtlasModel(ctx, config, system, buildAutoMessage(catalog, pending) + localeHint(body))
          if (answer !== null) void recordUsage(answer.usage)
          const assignments = answer === null
            ? []
            : parseAssignments(answer.text, pending.map((item) => item.name), catalog.categories.map((category) => category.id))
          if (assignments.length === 0) return jsonResponse(200, { enabled: true, classified: 0 })
          return withCatalogLock(async () => {
            const fresh = await readJson(CATALOG_PATH)
            if (fresh === null || typeof fresh !== 'object') return jsonResponse(200, { enabled: true, classified: 0 })
            const changed = mergeAssignments(fresh, assignments)
            if (changed > 0) await persistCatalog(fresh)
            return jsonResponse(200, { enabled: true, classified: changed })
          })
        }),
        register(PROPOSALS_ROUTE, ['GET', 'POST'], async (request) => {
          if (request.method === 'GET') {
            const state = await readState()
            return jsonResponse(200, { proposals: state.proposals })
          }
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          const config = await readConfig()
          if (!config.ai || !config.assist) return jsonResponse(200, { enabled: false, proposals: [] })
          const catalog = await readJson(CATALOG_PATH)
          if (catalog === null || typeof catalog !== 'object') return jsonResponse(400, { error: 'no-catalog' })
          const provided = Array.isArray(body.skills)
            ? body.skills.filter((item) => item !== null && typeof item === 'object' && typeof item.name === 'string')
            : []
          const miscNames = new Set(
            provided.filter((item) => needsClassification(catalog, item.name)).map((item) => item.name),
          )
          const skills = provided.filter((item) => miscNames.has(item.name))
          if (skills.length < 2) return jsonResponse(200, { enabled: true, proposals: [] })
          const signature = signatureOf([...miscNames])
          const state = await readState()
          // The same unclassifiable set is only worth one model call.
          if (state.taxonomyChecked === signature) {
            return jsonResponse(200, { enabled: true, proposals: state.proposals.filter((item) => item.signature === signature) })
          }
          if (!(await spendCall(config))) return jsonResponse(200, { enabled: true, budget: true, proposals: [] })
          const user = `${buildTaxonomyCategories(catalog)}\n\n归不进任何类别的 skill：\n${skillLines(skills)}`
          const system = body?.locale === 'en' ? TAXONOMY_SYSTEM_EN : TAXONOMY_SYSTEM
          const answer = await callAtlasModel(ctx, config, system, user + localeHint(body))
          if (answer === null) return jsonResponse(200, { enabled: true, proposals: [] })
          void recordUsage(answer.usage)
          const proposals = parseProposals(answer.text, catalog.categories, miscNames)
          await mutateState((fresh) => {
            fresh.taxonomyChecked = signature
            fresh.proposals = proposals
          })
          return jsonResponse(200, { enabled: true, proposals })
        }),
        register(PROPOSAL_DECIDE_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          const signature = typeof body.signature === 'string' ? body.signature : ''
          const action = body.action
          if (signature === '' || (action !== 'accept' && action !== 'decline')) {
            return jsonResponse(400, { error: 'bad-request', message: 'signature and action are required' })
          }
          const state = await readState()
          const proposal = state.proposals.find((item) => item.signature === signature)
          if (proposal === undefined) return jsonResponse(404, { error: 'no-proposal' })
          if (action === 'decline') {
            await mutateState((fresh) => {
              fresh.proposals = fresh.proposals.filter((item) => item.signature !== signature)
            })
            return jsonResponse(200, { ok: true, accepted: false })
          }
          return withCatalogLock(async () => {
          const catalog = await readJson(CATALOG_PATH)
          if (catalog === null || typeof catalog !== 'object') return jsonResponse(400, { error: 'no-catalog' })
          if (catalog.categories.some((category) => category.label === proposal.label)) {
            return jsonResponse(409, { error: 'duplicate-label', message: `类别「${proposal.label}」已存在` })
          }
          const movable = proposal.skills.filter((name) => {
            const existing = catalog.skills[name]
            return existing === undefined || existing.cat === 'misc'
          })
          if (movable.length === 0) {
            await mutateState((fresh) => {
              fresh.proposals = fresh.proposals.filter((item) => item.signature !== signature)
            })
            return jsonResponse(200, { ok: true, accepted: false, moved: 0 })
          }
          const ascii = proposal.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
          let id = ascii
          if (id === '' || catalog.categories.some((category) => category.id === id)) {
            let n = catalog.categories.length + 1
            id = `cat-${n}`
            while (catalog.categories.some((category) => category.id === id)) {
              n += 1
              id = `cat-${n}`
            }
          }
          const parent = typeof proposal.parent === 'string'
            && proposal.parent !== 'misc'
            && catalog.categories.some((category) => category.id === proposal.parent && category.parent === undefined)
            ? proposal.parent
            : undefined
          catalog.categories.push({
            id,
            label: proposal.label,
            ...(proposal.description === '' ? {} : { description: proposal.description }),
            aliases: [],
            ...(parent === undefined ? {} : { parent }),
          })
          for (const name of movable) {
            const existing = catalog.skills[name]
            catalog.skills[name] = { ...(existing ?? {}), cat: id, source: 'auto' }
          }
          const problem = validateCatalog(catalog)
          if (problem !== null) return jsonResponse(400, { error: 'invalid-catalog', message: problem })
          await persistCatalog(catalog)
          await mutateState((fresh) => {
            fresh.proposals = fresh.proposals.filter((item) => item.signature !== signature)
          })
          const config = await readConfig()
          void fillAliasesForNewCategory(ctx, config, movable, id, state.lastLocale)
          return jsonResponse(200, { ok: true, accepted: true, categoryId: id })
          })
        }),
        register(RESET_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          await mutateState((state) => {
            state.skillTool = { calls: 0, lastAt: 0, lastQuery: '', lastResults: [] }
          }).catch(() => {})
          return jsonResponse(200, { ok: true })
        }),
        register(MISS_ROUTE, ['POST'], async (request) => {
          const body = await readBody(request)
          if (body === null) return jsonResponse(400, { error: 'bad-request' })
          await recordMiss(body.query)
          return jsonResponse(200, { ok: true })
        }),
      ]
      return () => {
        for (const dispose of disposers) void dispose()
      }
    })
    return () => disposeFiber(fiber)
  }, 'dsh-skill-atlas: routes')

  ctx.effect(() => {
    const fiber = ctx.inject(['tools'], (scope) => {
      if (scope.tools === undefined || typeof scope.tools.register !== 'function') return () => {}
      try {
        const dispose = scope.tools.register(buildFindSkillTool())
        return typeof dispose === 'function' ? dispose : () => {}
      } catch {
        return () => {}
      }
    })
    return () => disposeFiber(fiber)
  }, 'dsh-skill-atlas: find_skill tool')

  ctx.effect(() => {
    const fiber = ctx.inject(['skills'], (scope) => {
      skillRegistry = scope.skills ?? null
      if (typeof scope.skills?.registerProvider !== 'function') return () => {}
      return scope.skills.registerProvider(() => createBundledSkillProvider())
    })
    return () => disposeFiber(fiber)
  }, 'dsh-skill-atlas: bundled skills')

  // First passes run off the apply path, so plugin start stays cheap.
  const bootTimers = [
    setTimeout(() => {
      void scanNow()
    }, 1500),
    setTimeout(() => {
      void autoClassify()
    }, 6000),
  ]
  for (const timer of bootTimers) timer.unref?.()
  ctx.effect(() => () => {
    for (const timer of bootTimers) clearTimeout(timer)
  }, 'dsh-skill-atlas: boot timers')
}
