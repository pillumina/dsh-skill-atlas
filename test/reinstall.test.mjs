import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-atlas-reinstall-'))
const atlasDir = path.join(HOME, 'skill-atlas')
fs.mkdirSync(atlasDir, { recursive: true })
// A catalog written by an older version: old labels, a child under misc, and
// one classified skill. Uninstalling the plugin must not wipe this.
fs.writeFileSync(
  path.join(atlasDir, 'catalog.json'),
  JSON.stringify({
    categories: [
      { id: 'design', label: '设计' },
      { id: 'deliver', label: '文档' },
      { id: 'misc', label: '未分类' },
      { id: 'legacy', label: '旧子类', parent: 'misc' },
    ],
    skills: { 'old-skill': { cat: 'deliver' } },
  }),
)
fs.writeFileSync(path.join(atlasDir, 'state.json'), JSON.stringify({ calls: 3, misses: ['x'] }))
fs.writeFileSync(path.join(atlasDir, 'config.json'), JSON.stringify({ ai: true, dailyLimit: 50 }))
process.env.DSH_HOME = HOME
process.env.HOME = HOME

const { apply } = await import(pathToFileURL(path.join(repoRoot, 'index.js')).href)
const routes = new Map()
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
    })
  },
  get() {
    return undefined
  },
})

test('an existing catalog survives uninstall/reinstall and is repaired', async () => {
  const response = await routes
    .get('/api/skill-atlas/catalog')
    .fetch(new Request('http://x/api/skill-atlas/catalog'))
  assert.equal(response.status, 200)
  const { catalog } = await response.json()

  assert.ok(catalog.skills['old-skill'], 'existing classifications are kept')
  assert.equal(catalog.categories.find((category) => category.id === 'deliver').label, '交付', 'the old default label is migrated')
  assert.equal(catalog.categories.find((category) => category.id === 'legacy').parent, undefined, 'a legacy child of misc is hoisted')
  assert.equal(catalog.categories.find((category) => category.id === 'misc').label, '未分类')
})
