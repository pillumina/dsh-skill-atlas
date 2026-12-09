import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const repoRoot = path.resolve(here, '..')
export const clientPath = path.join(repoRoot, 'client.js')

export const REACT_STUB = {
  Component: class {
    constructor(props) {
      this.props = props
      this.state = {}
    }
    setState() {}
    static getDerivedStateFromError() {
      return {}
    }
  },
  createElement: () => null,
  useState: () => null,
  useMemo: () => null,
  useEffect: () => {},
  useCallback: (fn) => fn,
}

export function readCatalog() {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, 'catalog.json'), 'utf8'))
}

export function makeCatalog() {
  return {
    version: 1,
    categories: [
      { id: 'design', label: '设计', aliases: ['设计'] },
      { id: 'kexue', label: '科研', aliases: [] },
      { id: 'kexue-writing', label: '科研写作', aliases: [], parent: 'kexue' },
      { id: 'eng', label: '工程', aliases: [] },
      { id: 'misc', label: '未分类', aliases: [] },
    ],
    skills: {
      'ui-skill': { cat: 'design', pinned: true, aliases: ['界面'] },
      'paper-write': { cat: 'kexue-writing' },
      'paper-plot': { cat: 'kexue' },
      'hidden-skill': { cat: 'eng', hidden: true, aliases: ['藏起来'] },
    },
  }
}

export function makeSkills() {
  return [
    { name: 'ui-skill', description: 'ui polish' },
    { name: 'paper-write', description: 'write papers' },
    { name: 'paper-plot', description: 'plot figures' },
    { name: 'hidden-skill', description: 'hidden' },
    { name: 'unclassified', description: 'not in catalog' },
  ]
}

/**
 * Fresh client module per call: the plugin keeps module-level caches, and a
 * cached import would leak state between tests.
 */
/**
 * Each loaded client keeps timers of its own, and a pending one can fire after
 * the test that made it has moved on — into the next test's fetch mock. The
 * generation counter keeps that late call out of the newer test's record.
 */
let generation = 0
/**
 * The controller behind every request helper. Loading a new client aborts the
 * previous one's work, so a pending call cannot outlive its test.
 */
let active = new AbortController()

export async function loadSource(options = {}) {
  const {
    catalog = makeCatalog(),
    skills = makeSkills(),
    config = { ai: true, semanticSearch: true, autoClassify: true, assist: true },
    usage = { skills: { 'paper-write': Date.now() - 60_000 } },
    semantic = { enabled: true, match: { name: 'ui-skill', confidence: 'high', reason: '界面' } },
    catalogFails = false,
    locale = 'zh',
    calls = [],
    refreshed = [],
  } = options

  const mine = ++generation
  active.abort()
  active = new AbortController()

  globalThis.window = { __ModuleLoader__: { load: () => {} } }
  const loads = []
  globalThis.window.__ModuleLoader__.load = (cfg) => loads.push(cfg)

  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (mine === generation) calls.push({ url: target, body: init?.body ?? null })
    const json = (value) => ({ ok: true, json: async () => value })
    if (target.includes('/config')) return json(config)
    if (target.includes('/usage')) return json(usage)
    if (target.includes('/semantic')) return json(semantic)
    if (target.includes('/catalog')) {
      if (catalogFails) return { ok: false, status: 404, json: async () => ({ message: 'catalog missing' }) }
      return json(catalog)
    }
    return json({ ok: true })
  }

  const url = `${pathToFileURL(clientPath).href}?t=${Math.random().toString(36).slice(2)}`
  await import(url)
  const factory = loads[0].factory
  const mod = factory(() => REACT_STUB)
  let source = null
  mod.apply({
    get(name) {
      if (name === 'remote') return { skills: { list: async () => ({ ok: true, value: { skills } }) } }
      if (name === 'inputTriggers') {
        return {
          registerSource(candidate) {
            source = candidate
            return () => {}
          },
          // The controller that can re-poll the open menu.
          sessionOf: () => ({
            refreshOpenMenu: () => refreshed.push(Date.now()),
          }),
        }
      }
      if (name === 'sessions') {
        return {
          list: { getSnapshot: () => ({ byId: {} }) },
          // The plugin re-polls the open menu through the trigger controller,
          // which it reaches through the session binding.
          binding: (id) => ({ sessionId: id, ctx: {} }),
        }
      }
      if (name === 'locale') {
        return { getSnapshot: () => ({ active: locale }), subscribe: () => () => {} }
      }
      return null
    },
    effect(fn) {
      fn()
    },
  })
  return { source, calls, refreshed }
}

export function request(query) {
  return {
    query,
    position: 'leading',
    drilled: query !== '',
    signal: active.signal,
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
