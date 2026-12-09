import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-atlas-host-'))
process.env.DSH_HOME = HOME
// Isolate ~/.agents too: the host scans it alongside $DSH_HOME/skills.
process.env.HOME = HOME

const { apply } = await import(pathToFileURL(path.join(repoRoot, 'index.js')).href)

const routes = new Map()
const tools = new Map()
let modelCalls = 0
let providerFactory = null

function reply(system) {
  if (system.includes('design the category taxonomy')) {
    return {
      proposals: [
        {
          label: 'Lab tools',
          description: 'experiments and data',
          parent: null,
          skills: ['paper-c', 'paper-d'],
          reason: 'shared experimental theme',
        },
      ],
    }
  }
  if (system.includes('分类体系设计者')) {
    return {
      proposals: [
        {
          label: '实验',
          description: '实验与数据',
          parent: null,
          skills: ['paper-a', 'paper-b'],
          reason: '两个都是实验产出',
        },
      ],
    }
  }
  if (system.includes('You classify skills for DeepSeek Harness')) {
    return {
      assignments: [
        { name: 'paper-c', cat: 'cat-9', aliases: ['lab run'], reason: 'lab' },
        { name: 'paper-d', cat: 'cat-9', aliases: ['lab data'], reason: 'lab' },
      ],
    }
  }
  if (system.includes('分类器')) {
    return {
      assignments: [
        { name: 'brand-new', cat: 'eng', aliases: ['新东西'], reason: '新' },
        { name: 'paper-c', cat: 'misc', aliases: ['实验'], reason: '实验' },
        { name: 'paper-d', cat: 'misc', aliases: ['数据'], reason: '数据' },
      ],
    }
  }
  if (system.includes('检索器')) {
    return {
      matches: [
        { name: 'office', confidence: 'high', reason: '文档' },
        { name: 'office-docx', confidence: 'medium', reason: 'Word' },
      ],
    }
  }
  if (system.includes('别名建议器')) return { suggestions: [] }
  if (system.includes('整理助手')) return { groups: [] }
  if (system.includes('盘点助手')) return { summary: 'ok', tips: [] }
  return {}
}

apply({
  effect(fn) {
    fn()
  },
  inject(_deps, cb) {
    return cb({
      connection: {
        fetch: {
          register(config) {
            routes.set(config.path, config)
            return () => {}
          },
        },
      },
      skills: {
        registerProvider(factory) {
          providerFactory = factory
          return () => {}
        },
      },
      tools: {
        register(tool) {
          tools.set(tool.name, tool)
          return () => {}
        },
      },
    })
  },
  get(name) {
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'm' }) }
    if (name === 'llm') {
      return {
        async *stream(request) {
          modelCalls += 1
          const system = request.system ?? ''
          yield { type: 'text-delta', text: JSON.stringify(reply(system)) }
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    }
    return undefined
  },
})

async function call(urlPath, init) {
  const config = routes.get(urlPath)
  assert.ok(config, `route registered: ${urlPath}`)
  const response = await config.fetch(new Request(`http://x${urlPath}`, init))
  return { status: response.status, body: await response.json() }
}

const post = (urlPath, body) => call(urlPath, { method: 'POST', body: JSON.stringify(body) })
let revision = ''

test('cold start seeds the packaged catalog', async () => {
  const { status, body } = await call('/api/skill-atlas/catalog')
  assert.equal(status, 200)
  assert.ok(Array.isArray(body.catalog.categories) && body.catalog.categories.length > 0)
  revision = body.revision
})

test('a stale baseRevision is rejected, a fresh one is accepted', async () => {
  const current = await call('/api/skill-atlas/catalog')
  const stale = await post('/api/skill-atlas/catalog', { catalog: current.body.catalog, baseRevision: 'bogus' })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error, 'stale')

  const fresh = await post('/api/skill-atlas/catalog', {
    catalog: current.body.catalog,
    baseRevision: current.body.revision,
  })
  assert.equal(fresh.status, 200)
  revision = fresh.body.revision
})

test('semantic answers are cached (one model call for two requests)', async () => {
  const payload = {
    query: '排版网页',
    candidates: [
      { name: 'office', description: 'docs' },
      { name: 'office-docx', description: 'word' },
    ],
  }
  const before = modelCalls
  const first = await post('/api/skill-atlas/semantic', payload)
  const second = await post('/api/skill-atlas/semantic', payload)
  assert.equal(first.body.match?.name, 'office')
  assert.equal(first.body.matches?.length, 2)
  assert.equal(second.body.cached, true)
  assert.equal(modelCalls - before, 1)
})

test('classify writes a missing skill once, then reports nothing to do', async () => {
  const first = await post('/api/skill-atlas/classify', { skills: [{ name: 'brand-new', description: 'x' }] })
  assert.equal(first.body.classified, 1)
  const second = await post('/api/skill-atlas/classify', { skills: [{ name: 'brand-new', description: 'x' }] })
  assert.equal(second.body.classified, 0)
})

test('an English reader gets an English proposal label', async () => {
  await post('/api/skill-atlas/seen', {
    skills: [
      { name: 'paper-c', description: 'lab runs' },
      { name: 'paper-d', description: 'lab data' },
    ],
  })
  const generated = await post('/api/skill-atlas/proposals', {
    locale: 'en',
    skills: [
      { name: 'paper-c', description: 'lab runs' },
      { name: 'paper-d', description: 'lab data' },
    ],
  })
  const proposal = generated.body.proposals?.[0]
  assert.equal(proposal?.label, 'Lab tools')

  const accepted = await post('/api/skill-atlas/proposals/decide', {
    signature: proposal.signature,
    action: 'accept',
  })
  assert.equal(accepted.status, 200)
  const catalog = (await call('/api/skill-atlas/catalog')).body.catalog
  assert.ok(catalog.categories.some((category) => category.label === 'Lab tools'))

  // Aliases are backfilled in the background after the accept.
  await new Promise((resolve) => setTimeout(resolve, 150))
  const withAliases = (await call('/api/skill-atlas/catalog')).body.catalog
  assert.ok((withAliases.skills['paper-c']?.aliases ?? []).length > 0)
  assert.ok((withAliases.skills['paper-d']?.aliases ?? []).length > 0)
})

test('proposal accept creates the category and moves its skills', async () => {
  const generated = await post('/api/skill-atlas/proposals', {
    skills: [
      { name: 'paper-a', description: 'write papers' },
      { name: 'paper-b', description: 'plot figures' },
    ],
  })
  const proposal = generated.body.proposals?.[0]
  assert.ok(proposal, 'a proposal came back')

  const accepted = await post('/api/skill-atlas/proposals/decide', {
    signature: proposal.signature,
    action: 'accept',
  })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.body.accepted, true)

  const catalog = (await call('/api/skill-atlas/catalog')).body.catalog
  const created = catalog.categories.find((category) => category.label === proposal.label)
  assert.ok(created, 'category exists')
  assert.equal(catalog.skills['paper-a'].cat, created.id)
  assert.equal(catalog.skills['paper-b'].cat, created.id)
})

test('reset-stats clears find_skill telemetry but keeps the daily budget', async () => {
  const usageBefore = await call('/api/skill-atlas/usage')
  assert.ok(usageBefore.body.stats.calls > 0)

  const tool = tools.get('find_skill')
  assert.ok(tool, 'find_skill registered')
  const result = await tool.execute({ query: '排版' })
  assert.equal(typeof result.text, 'string')

  await post('/api/skill-atlas/reset-stats', {})
  const usageAfter = await call('/api/skill-atlas/usage')
  assert.equal(usageAfter.body.stats.calls, usageBefore.body.stats.calls)
})

test('misc is repaired to a fixed top-level bucket on write', async () => {
  const current = await call('/api/skill-atlas/catalog')
  const renamed = structuredClone(current.body.catalog)
  renamed.categories = renamed.categories.map((category) =>
    category.id === 'misc' ? { ...category, label: '杂项' } : category,
  )
  const rename = await post('/api/skill-atlas/catalog', { catalog: renamed, baseRevision: current.body.revision })
  assert.equal(rename.status, 200)

  const afterRename = await call('/api/skill-atlas/catalog')
  const misc = afterRename.body.catalog.categories.find((category) => category.id === 'misc')
  assert.equal(misc.label, '未分类')

  const nested = structuredClone(afterRename.body.catalog)
  nested.categories.push({ id: 'child', label: '子类', parent: 'misc' })
  const child = await post('/api/skill-atlas/catalog', { catalog: nested, baseRevision: afterRename.body.revision })
  assert.equal(child.status, 200)

  const afterChild = await call('/api/skill-atlas/catalog')
  assert.ok(afterChild.body.catalog.categories.every((category) => category.parent !== 'misc'))
})

test('seen skills are persisted for pending.mjs', async () => {
  await post('/api/skill-atlas/seen', { skills: [{ name: 'provider-skill', description: 'remote' }] })
  const state = JSON.parse(fs.readFileSync(path.join(HOME, 'skill-atlas', 'state.json'), 'utf8'))
  assert.ok(state.knownSkills.some((item) => item.name === 'provider-skill'))
})

test('bundled skills are registered with the package', async () => {
  assert.ok(providerFactory, 'a skill provider was registered')
  const provider = providerFactory()
  const list = await provider.list()
  assert.deepEqual(list.map((skill) => skill.name).sort(), ['skill-sync', 'skill-update'])
  assert.equal(list[0].source, 'bundled')
  assert.equal(list[0].invocation.modelInvocable, false)
  const detailed = await provider.get(list[0])
  assert.ok(detailed.content.includes('#'))
})

test('find_skill never returns a hidden skill', async () => {
  const current = await call('/api/skill-atlas/catalog')
  const catalog = structuredClone(current.body.catalog)
  catalog.skills.office = { cat: 'deliver', hidden: true }
  const saved = await post('/api/skill-atlas/catalog', { catalog, baseRevision: current.body.revision })
  assert.equal(saved.status, 200)

  const tool = tools.get('find_skill')
  const result = await tool.execute({ query: 'office', limit: 10 })
  const recommended = result.text
    .split('\n')
    .map((line) => /^\d+\. \/(\S+?)(?:（|$)/.exec(line)?.[1])
    .filter(Boolean)
  assert.ok(!recommended.includes('office'), 'hidden skill is not recommended')
})
