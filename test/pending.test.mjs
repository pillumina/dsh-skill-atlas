import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')

test('pending lists disk skills, parked misc entries and menu-reported skills', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-pending-'))
  const atlasDir = path.join(home, 'skill-atlas')
  fs.mkdirSync(path.join(home, 'skills', 'disk-skill'), { recursive: true })
  fs.writeFileSync(path.join(home, 'skills', 'disk-skill', 'SKILL.md'), '---\nname: disk-skill\ndescription: on disk\n---\n')
  fs.mkdirSync(atlasDir, { recursive: true })
  fs.writeFileSync(
    path.join(atlasDir, 'catalog.json'),
    JSON.stringify({
      categories: [
        { id: 'design', label: '设计' },
        { id: 'misc', label: '未分类' },
      ],
      skills: { alpha: { cat: 'design' }, parked: { cat: 'misc' } },
    }),
  )
  fs.writeFileSync(
    path.join(atlasDir, 'state.json'),
    JSON.stringify({ knownSkills: [{ name: 'provider-skill', description: 'from a plugin' }] }),
  )

  const output = execFileSync(process.execPath, [path.join(repoRoot, 'tools', 'pending.mjs'), '--json'], {
    env: { ...process.env, DSH_HOME: home, HOME: home },
    encoding: 'utf8',
  })
  const report = JSON.parse(output)
  assert.ok(report.pending.includes('disk-skill'), 'a skill on disk is pending')
  assert.ok(report.pending.includes('parked'), 'a catalog entry parked in misc is pending')
  assert.ok(report.pending.includes('provider-skill'), 'a menu-reported skill is pending')
  assert.equal(report.descriptions['provider-skill'], 'from a plugin')
})
