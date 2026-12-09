#!/usr/bin/env node
/**
 * Diff the installed skills against the atlas catalog.
 *
 * Prints the skills the `/` menu can see but `catalog.json` does not classify,
 * so the `skill-atlas-sync` skill (or a human) knows exactly what to add.
 * Read-only: it never writes the catalog.
 *
 * Usage: node tools/pending.mjs [--json]
 */

import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const DSH_HOME = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const CATALOG = join(DSH_HOME, 'skill-atlas', 'catalog.json')

async function skillNamesIn(root) {
  const names = []
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return names
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    try {
      await stat(join(root, entry.name, 'SKILL.md'))
      names.push(entry.name)
    } catch {
      /* not a skill directory */
    }
  }
  return names
}

async function main() {
  const catalog = JSON.parse(await readFile(CATALOG, 'utf8'))
  const classified = new Set(Object.keys(catalog.skills ?? {}))
  const roots = [
    join(DSH_HOME, 'skills'),
    join(homedir(), '.agents', 'skills'),
    join(DSH_HOME, 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills'),
    join(DSH_HOME, 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'own-skills'),
  ]
  const found = new Set()
  for (const root of roots) {
    for (const name of await skillNamesIn(root)) found.add(name)
  }
  const pending = [...found].filter((name) => !classified.has(name)).sort()
  const stale = [...classified].filter((name) => !found.has(name)).sort()

  // The live category list travels with the diff: the user may have created
  // categories from the panel since the skill's baseline was written, and a
  // classifier reading a stale list would file new skills into the wrong place.
  const categories = (catalog.categories ?? []).map((category) => ({
    id: category.id,
    label: category.label,
    ...(category.aliases?.length ? { aliases: category.aliases } : {}),
  }))

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ catalog: CATALOG, categories, pending, stale }, null, 2))
    return
  }
  console.log(`catalog: ${CATALOG}`)
  console.log('categories:')
  for (const category of categories) console.log(`  ${category.id} · ${category.label}`)
  console.log(`classified: ${classified.size} · on disk: ${found.size}`)

  console.log(`\npending (${pending.length}):`)
  for (const name of pending) console.log(`  ${name}`)
  if (stale.length > 0) {
    console.log(`\nstale entries (${stale.length}, kept on purpose; delete if the skill is gone):`)
    for (const name of stale) console.log(`  ${name}`)
  }
}

await main()
