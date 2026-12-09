#!/usr/bin/env node
/**
 * Update copied skills from their git sources, with a provenance baseline.
 *
 * Why a baseline: an installed skill is a plain copy. Comparing it to upstream
 * only tells you "different", never whether the difference is a stale copy or
 * your own edit. The baseline hash recorded at install/adopt time separates
 * those two cases.
 *
 * Modes:
 *   (default) --check   read-only report
 *   --pull              git pull --ff-only each source before checking
 *   --adopt             record a baseline for skills that already match
 *                       upstream exactly (safe; never overwrites)
 *   --apply             update only skills that are "updatable"; every write is
 *                       preceded by a full directory backup
 *
 * Common flags: --json, --only <name,name>, --force <name,name>, --sources-dir <dir>,
 *               --installed-dir <dir>, --backup-dir <dir>, --no-backup
 *
 * --force only accepts explicitly named skills whose status is unknown,
 * locally-modified or matching-no-baseline. It still backs up first.
 */

import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const DSH_HOME = process.env.DSH_HOME ?? path.join(homedir(), '.dsh')
const SKILLS_DIR = path.join(DSH_HOME, 'skills')
const PROVENANCE = path.join(DSH_HOME, 'skill-atlas', 'provenance.json')
const BACKUP_ROOT = path.join(DSH_HOME, 'skills-backup')

const DEFAULT_SOURCES = ['mattpocock-skills', 'ibelick-skills', 'ponytail', 'aico-ppt']
const MAX_DEPTH = 5
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.github', 'dist', 'build'])

function parseArgs(argv) {
  const args = { mode: 'check', json: false, only: null, pull: false, backup: true, force: new Set(), repo: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--check') args.mode = 'check'
    else if (arg === '--pull') { args.mode = 'check'; args.pull = true }
    else if (arg === '--adopt') args.mode = 'adopt'
    else if (arg === '--apply') args.mode = 'apply'
    else if (arg === '--json') args.json = true
    else if (arg === '--no-backup') args.backup = false
    else if (arg === '--force') { args.force = new Set((argv[++i] ?? '').split(',').filter(Boolean)) }
    else if (arg === '--only') { args.only = new Set((argv[++i] ?? '').split(',').filter(Boolean)) }
    else if (arg === '--repo') { args.repo = new Set((argv[++i] ?? '').split(',').filter(Boolean)) }
    else if (arg === '--sources-dir') args.sourcesDir = argv[++i]
    else if (arg === '--installed-dir') args.installedDir = argv[++i]
    else if (arg === '--backup-dir') args.backupDir = argv[++i]
    else if (arg === '--help' || arg === '-h') args.help = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  return args
}

function readJson(file, fallback) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    return value !== null && typeof value === 'object' ? value : fallback
  } catch {
    return fallback
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(temporary, file)
}

function readProvenance() {
  const raw = readJson(PROVENANCE, { version: 1, skills: {} })
  return { version: 1, skills: raw.skills ?? {} }
}

/** Hash every file in the skill directory, sorted, so content and layout both count. */
function hashSkill(dir) {
  const hash = crypto.createHash('sha256')
  const files = []
  const walk = (current, prefix) => {
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue
      const absolute = path.join(current, entry.name)
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      if (entry.isDirectory()) walk(absolute, relative)
      else if (entry.isFile()) files.push({ absolute, relative })
    }
  }
  walk(dir, '')
  for (const file of files) {
    hash.update(`${file.relative}\u0000`)
    hash.update(fs.readFileSync(file.absolute))
    hash.update('\u0000')
  }
  return hash.digest('hex')
}

/** Any directory holding a SKILL.md is one skill root (nested repos included). */
function discoverSkills(root) {
  const found = []
  const walk = (dir, relative, depth) => {
    if (depth > MAX_DEPTH) return
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    if (entries.some((entry) => entry.isFile() && entry.name === 'SKILL.md')) {
      found.push({ name: path.basename(dir), dir, relative })
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) continue
      if (entry.name.startsWith('.')) continue
      walk(path.join(dir, entry.name), relative === '' ? entry.name : `${relative}/${entry.name}`, depth + 1)
    }
  }
  walk(root, '', 0)
  return found
}

/** Short hash plus the commit date, the two things a reader needs to judge staleness. */
function gitHead(repoDir) {
  try {
    const output = execFileSync('git', ['-C', repoDir, 'log', '-1', '--format=%h|%cs'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const [hash, date] = output.split('|')
    return { hash: hash ?? '', date: date ?? '' }
  } catch {
    return { hash: '', date: '' }
  }
}

function gitCommitDate(repoDir, hash) {
  if (!hash) return ''
  try {
    return execFileSync('git', ['-C', repoDir, 'show', '-s', '--format=%cs', hash], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function gitPull(repoDir) {
  try {
    const output = execFileSync('git', ['-C', repoDir, 'pull', '--ff-only'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, output: output.trim() }
  } catch (error) {
    return { ok: false, error: String(error.stderr ?? error.message).trim() }
  }
}

function isSymlink(target) {
  try {
    return fs.lstatSync(target).isSymbolicLink()
  } catch {
    return false
  }
}

function insideDirectory(root, target) {
  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(target)
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${path.sep}`)
}

function copyDirectory(from, to) {
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true })
}

function collect(args) {
  const sourcesDir = args.sourcesDir ?? path.join(DSH_HOME, 'skill-sources')
  const installedDir = args.installedDir ?? SKILLS_DIR
  const provenance = readProvenance()
  const report = { sources: [], skills: [], errors: [] }

  for (const source of DEFAULT_SOURCES) {
    if (args.repo !== null && !args.repo.has(source)) continue
    const repoDir = path.join(sourcesDir, source)
    if (!fs.existsSync(repoDir)) {
      report.sources.push({ source, present: false })
      continue
    }
    let pulled = null
    if (args.pull) {
      pulled = gitPull(repoDir)
      if (!pulled.ok) report.errors.push({ source, error: `git pull 失败：${pulled.error}` })
    }
    const discovered = discoverSkills(repoDir)
    const head = gitHead(repoDir)
    report.sources.push({ source, present: true, commit: head.hash, commitDate: head.date, skills: discovered.length, pulled })
    for (const skill of discovered) {
      if (args.only !== null && !args.only.has(skill.name)) continue
      report.skills.push({ source, commit: head.hash, commitDate: head.date, ...skill })
    }
  }

  const seen = new Map()
  for (const skill of report.skills) {
    if (seen.has(skill.name)) {
      report.errors.push({ name: skill.name, error: `同名 skill 出现在多个来源：${seen.get(skill.name).source} / ${skill.source}` })
      continue
    }
    seen.set(skill.name, skill)
  }

  const byName = new Map()
  for (const skill of seen.values()) {
    const installed = path.join(installedDir, skill.name)
    const base = provenance.skills[skill.name]
    const upstreamHash = hashSkill(skill.dir)
    let status = 'upstream-only'
    let installedHash = null
    if (fs.existsSync(installed)) {
      if (isSymlink(installed)) status = 'symlink'
      else {
        installedHash = hashSkill(installed)
        if (base === undefined) status = installedHash === upstreamHash ? 'matching-no-baseline' : 'unknown'
        else if (installedHash !== base.hash) status = 'locally-modified'
        else if (upstreamHash === base.hash) status = 'up-to-date'
        else status = 'updatable'
      }
    }
    const baselineDate = base === undefined ? '' : base.commitDate ?? gitCommitDate(path.join(sourcesDir, skill.source), base.commit)
    byName.set(skill.name, {
      ...skill,
      installed,
      upstreamHash,
      installedHash,
      status,
      baseline: base ?? null,
      baselineDate,
    })
  }

  // A source skill that disappeared upstream is reported, never deleted locally.
  for (const [name, entry] of Object.entries(provenance.skills)) {
    if (byName.has(name)) continue
    if (args.only !== null && !args.only.has(name)) continue
    if (args.repo !== null && !args.repo.has(entry.source)) continue
    if (!fs.existsSync(path.join(installedDir, name))) continue
    byName.set(name, {
      name,
      source: entry.source,
      status: 'upstream-missing',
      installed: path.join(installedDir, name),
      baseline: entry,
      upstreamHash: null,
      installedHash: null,
    })
  }

  report.skills = [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : 1))
  report.provenancePath = PROVENANCE
  report.installedDir = installedDir
  report.backupRoot = args.backupDir ?? BACKUP_ROOT
  return { report, provenance }
}

function applyUpdates(report, provenance, args) {
  const installedRoot = report.installedDir
  const backupRoot = path.join(report.backupRoot, new Date().toISOString().replace(/[:.]/g, '-'))
  const updated = []
  const forceable = new Set(['unknown', 'locally-modified', 'matching-no-baseline'])
  for (const skill of report.skills) {
    const forced = args.force.has(skill.name) && forceable.has(skill.status)
    if (skill.status !== 'updatable' && !forced) continue
    const target = path.join(installedRoot, skill.name)
    if (!insideDirectory(installedRoot, target)) {
      report.errors.push({ name: skill.name, error: '安装路径越界，已跳过' })
      continue
    }
    try {
      if (args.backup !== false) {
        const backup = path.join(backupRoot, skill.name)
        fs.mkdirSync(path.dirname(backup), { recursive: true })
        copyDirectory(target, backup)
      }
      const staging = `${target}.atlas-staging-${process.pid}`
      fs.rmSync(staging, { recursive: true, force: true })
      copyDirectory(skill.dir, staging)
      fs.rmSync(target, { recursive: true, force: true })
      fs.renameSync(staging, target)
      provenance.skills[skill.name] = {
        source: skill.source,
        path: skill.relative,
        commit: skill.commit,
        commitDate: skill.commitDate,
        hash: skill.upstreamHash,
        updatedAt: new Date().toISOString(),
      }
      updated.push(skill.name)
      skill.status = 'updated'
    } catch (error) {
      report.errors.push({ name: skill.name, error: `更新失败：${error instanceof Error ? error.message : String(error)}` })
    }
  }
  if (updated.length > 0) writeJsonAtomic(PROVENANCE, provenance)
  return updated
}

function adoptMatching(report, provenance, args) {
  const adopted = []
  for (const skill of report.skills) {
    if (skill.status !== 'matching-no-baseline') continue
    provenance.skills[skill.name] = {
      source: skill.source,
      path: skill.relative,
      commit: skill.commit,
      commitDate: skill.commitDate,
      hash: skill.upstreamHash,
      adoptedAt: new Date().toISOString(),
    }
    adopted.push(skill.name)
    skill.status = 'adopted'
  }
  if (adopted.length > 0) writeJsonAtomic(PROVENANCE, provenance)
  return adopted
}

function printReport(report) {
  const order = ['updatable', 'updated', 'locally-modified', 'unknown', 'matching-no-baseline', 'adopted', 'up-to-date', 'upstream-only', 'upstream-missing', 'symlink']
  const labels = {
    updatable: '可更新',
    updated: '已更新',
    'locally-modified': '本地有改动（跳过）',
    unknown: '无基线（跳过）',
    'matching-no-baseline': '与上游一致（可 --adopt 建立基线）',
    adopted: '已建立基线',
    'up-to-date': '已最新',
    'upstream-only': '上游有、未安装',
    'upstream-missing': '上游已删除（本地保留）',
    symlink: '符号链接（跳过）',
  }
  console.log(`skills: ${report.installedDir}`)
  console.log(`provenance: ${report.provenancePath}\n`)
  for (const source of report.sources) {
    if (!source.present) {
      console.log(`  ${source.source}  来源缺失`)
      continue
    }
    console.log(`  ${source.source}  ${source.commit} ${source.commitDate}  (${source.skills} 个 skill)`)
  }
  console.log('')
  for (const key of order) {
    const rows = report.skills.filter((skill) => skill.status === key)
    if (rows.length === 0) continue
    console.log(`${labels[key]} (${rows.length}):`)
    for (const row of rows) {
      const detail = []
      if (row.commit && row.commitDate) detail.push(`上游 ${row.commit} ${row.commitDate}`)
      if (row.baseline?.commit && row.baselineDate) detail.push(`本地基线 ${row.baseline.commit} ${row.baselineDate}`)
      if (row.baselineDate && row.commitDate) {
        const days = Math.round((Date.parse(row.commitDate) - Date.parse(row.baselineDate)) / 86_400_000)
        if (days > 0) detail.push(`落后 ${days} 天`)
      }
      console.log(`  ${row.name}${row.source ? `  ← ${row.source}` : ''}${detail.length === 0 ? '' : `  · ${detail.join(' · ')}`}`)
    }
  }
  for (const source of report.sources) {
    if (!source.present) console.log(`\n[缺失来源] ${source.source}`)
    else if (source.pulled && !source.pulled.ok) console.log(`\n[拉取失败] ${source.source}: ${source.pulled.error}`)
  }
  if (report.errors.length > 0) {
    console.log('\n错误:')
    for (const error of report.errors) console.log(`  ${error.name ?? error.source ?? ''}: ${error.error}`)
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0])
    return
  }
  const { report, provenance } = collect(args)
  let changed = []
  if (args.mode === 'adopt') changed = adoptMatching(report, provenance, args)
  if (args.mode === 'apply') changed = applyUpdates(report, provenance, args)
  if (args.json) {
    console.log(JSON.stringify({ mode: args.mode, changed, report }, null, 2))
  } else {
    printReport(report)
    if (changed.length > 0) console.log(`\n${args.mode === 'apply' ? '已更新' : '已建立基线'}: ${changed.length} 个`)
    if (args.mode === 'check' && report.skills.some((skill) => skill.status === 'updatable')) {
      console.log('\n加 --apply 执行更新（会先备份到 skills-backup）')
    }
  }
  if (report.errors.length > 0) process.exitCode = 1
}

main()
