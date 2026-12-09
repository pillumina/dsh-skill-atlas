/**
 * Seed a disposable Skill Atlas profile with fictional skills.
 *
 * The screenshots in docs/images/ must never show the maintainer's own skill
 * inventory, so they are taken against a throwaway DSH_HOME whose catalog and
 * skills are invented here. Nothing in this script touches the real ~/.dsh.
 *
 *   node scripts/capture/seed.mjs /tmp/atlas-capture/.dsh
 */
import fs from 'node:fs'
import path from 'node:path'

const home = path.resolve(process.argv[2] ?? '/tmp/atlas-capture/.dsh')
/** The locale the capture runs in: the UI follows it, so do the fixtures. */
const locale = process.argv.includes('--locale')
  ? process.argv[process.argv.indexOf('--locale') + 1]
  : 'zh'
const skillsDir = path.join(home, 'skills')
const atlasDir = path.join(home, 'skill-atlas')

/**
 * The English locale shows the skill descriptions as they are: the plugin
 * translates its own copy, not the skills'. A capture for the English README
 * therefore needs skills with English descriptions, or the hero reads as a
 * half-translated page.
 */
const EN = {
  'ui-polish': 'Polish the details: spacing, hierarchy, type scale, shadows.',
  'palette-extract': 'Pull a primary and a secondary palette out of a screenshot.',
  'motion-spec': 'Write an interaction down as a motion spec: duration, easing, offset.',
  'wireframe-kit': 'Produce low-fidelity wireframes for early structure reviews.',
  'release-notes': 'Turn a pile of commits into release notes for users.',
  'blog-polish': "Edit an article: cut the filler, keep the author's voice.",
  'email-polish': 'Polish and answer an email without changing its intent.',
  'change-review': "Review a change against the repository's own conventions.",
  'debug-triage': 'Locate the cause of a failure and give the smallest repro.',
  'schema-design': 'Design a data model and its boundaries for a set of concepts.',
  'api-migration': 'Migrate between two versions of an interface; mark the breaking parts.',
  'deck-builder': 'Turn a document into a deck you can present.',
  'docx-formatter': 'Lay content out in a Word document: headings, tables, headers.',
  'landing-page': 'Generate a publishable landing page: copy and layout.',
  'vendor-scan': 'Compare several vendors side by side and reach a conclusion.',
  'paper-digest': 'Compress a paper into three sentences and one judgement.',
  'session-recap': 'Recap a session: what was done, where it stalled, what is next.',
  'inbox-zero': 'Clear the inbox into actionable and archivable.',
  'weekly-report': 'Turn a week of scattered notes into one report.',
  'decision-matrix': 'Compare options with a weighted matrix.',
  'scope-split': 'Break a vague goal into deliverable pieces.',
  'experiment-notes': 'Archive what an experiment did and concluded.',
  'legacy-notes': 'Migrate old notes into the current structure.',
  'old-drafts': 'Abandoned drafts. No longer maintained.',
}

/** [directory, description, { cat, aliases, pinned, hidden, userOnly }] */
const SKILLS = [
  ['ui-polish', 'UI 细节打磨：间距、层级、字号、阴影，一次做完。', { cat: 'design', aliases: ['界面打磨', 'ui 优化'] }],
  ['palette-extract', '从截图里提取主色与辅助色，输出可用的调色板。', { cat: 'design', aliases: ['取色', '配色提取'] }],
  ['motion-spec', '把一段交互写成动效规格：时长、缓动、位移。', { cat: 'design' }],
  ['wireframe-kit', '生成低保真线框图，用于早期结构讨论。', { cat: 'design' }],

  ['release-notes', '把一堆提交整理成给用户看的发布说明。', { cat: 'writing', aliases: ['更新日志'], pinned: true }],
  ['blog-polish', '润色文章，去掉空话，保留作者自己的语气。', { cat: 'writing' }],
  ['email-polish', '润色与回复邮件，保持原意和分寸。', { cat: 'writing', aliases: ['邮件润色', 'email polish'], userOnly: true }],

  ['change-review', '按仓库自己的编码规范和需求意图评审一次改动。', { cat: 'eng', pinned: true }],
  ['debug-triage', '把一个报错定位到具体成因，并给出最小复现。', { cat: 'eng' }],
  ['schema-design', '为一组业务概念设计数据模型与边界。', { cat: 'eng' }],
  ['api-migration', '在两个接口版本之间做迁移，标出破坏性改动。', { cat: 'eng' }],

  ['deck-builder', '把一份文档变成可放映的演示文稿。', { cat: 'deliver', aliases: ['做 ppt'], pinned: true }],
  ['docx-formatter', '把内容排进 Word 文档：标题层级、表格、页眉页脚。', { cat: 'deliver' }],
  ['landing-page', '生成一个可发布的落地页，含文案与版式。', { cat: 'deliver' }],

  ['vendor-scan', '横向对比几个供应商，给出可比较的结论。', { cat: 'research' }],
  ['paper-digest', '把一篇论文压成三句话和一个可执行的判断。', { cat: 'research' }],

  ['session-recap', '回顾一段会话：做了什么、卡在哪、下一步。', { cat: 'meta' }],
  ['inbox-zero', '把收件箱按可执行和可归档两类清一遍。', { cat: 'meta' }],
  ['weekly-report', '把一周的零散记录整理成一份周报。', { cat: 'meta', aliases: ['周报整理', 'weekly report'], userOnly: true }],

  ['decision-matrix', '用加权矩阵把几个选项摊开比较。', { cat: 'method' }],
  ['scope-split', '把一个笼统的目标拆成可交付的片段。', { cat: 'method' }],

  ['experiment-notes', '把实验过程和结论归档成可检索的记录。', { cat: 'misc' }],
  ['legacy-notes', '把旧版笔记迁移到当前的结构里。', { cat: 'misc' }],

  ['old-drafts', '已经废弃的草稿，不再维护。', { cat: 'misc', hidden: true }],
]

// DSH ships these itself, so every install has them; the classifier files them
// the same way. They live inside the app bundle, not under DSH_HOME, so they
// only need a catalog entry.
const BUILTIN = [
  ['dsh-doc', 'research'],
  ['office', 'deliver'],
  ['office-docx', 'deliver'],
  ['office-pptx', 'deliver'],
  ['office-xlsx', 'deliver'],
  ['skill-sync', 'meta'],
  ['skill-update', 'meta'],
]

function write(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

fs.mkdirSync(skillsDir, { recursive: true })
fs.mkdirSync(atlasDir, { recursive: true })

for (const [name, description, extra] of SKILLS) {
  const dir = path.join(skillsDir, name)
  fs.mkdirSync(dir, { recursive: true })
  const text = locale === 'en' ? (EN[name] ?? description) : description
  const frontmatter = ['---', `name: ${name}`, `description: ${text}`]
  if (extra.userOnly) frontmatter.push('disable-model-invocation: true')
  frontmatter.push('---')
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    `${frontmatter.join('\n')}\n\n# ${name}\n\n${text}\n\n> 虚构技能，只用于截图。\n`,
    'utf8',
  )
}

const catalog = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../../catalog.json'), 'utf8'),
)
catalog.skills = {}
for (const [name, , extra] of SKILLS) {
  const entry = { cat: extra.cat }
  if (extra.aliases) entry.aliases = extra.aliases
  if (extra.pinned) entry.pinned = true
  if (extra.hidden) entry.hidden = true
  catalog.skills[name] = entry
}
for (const [name, cat] of BUILTIN) {
  if (catalog.skills[name] === undefined) catalog.skills[name] = { cat }
}
write(path.join(atlasDir, 'catalog.json'), catalog)

const now = Date.now()
const HOUR = 3600 * 1000
const DAY = 24 * HOUR
write(path.join(atlasDir, 'usage.json'), {
  version: 1,
  sessions: {},
  skills: {
    'deck-builder': now - 2 * HOUR,
    'change-review': now - 1 * DAY,
    'release-notes': now - 3 * DAY,
    'blog-polish': now - 6 * DAY,
    'vendor-scan': now - 12 * DAY,
    'session-recap': now - 21 * DAY,
  },
})

// AI on, but the profile has no model and no credentials: every model call
// fails silently, so the catalog stays exactly as seeded above.
write(path.join(atlasDir, 'config.json'), {
  ai: true,
  autoClassify: true,
  semanticSearch: true,
  assist: true,
  model: null,
  dailyLimit: 200,
})

// One pending category proposal over the two unfiled skills, so the panel
// screenshot shows the proposal card without needing a model.
const proposalSkills = ['experiment-notes', 'legacy-notes']
write(path.join(atlasDir, 'state.json'), {
  day: new Date().toISOString().slice(0, 10),
  calls: 6,
  tokens: { input: 12480, output: 2130 },
  misses: ['简历模板', '客户跟进邮件', 'ppt 母版', '竞品对比表'],
  proposals: [
    {
      label: locale === 'en' ? 'Library' : '资料库',
      description:
        locale === 'en'
          ? 'One searchable place for experiment logs and old notes'
          : '把实验记录和历史笔记收成一处可检索的资料库',
      parent: null,
      skills: proposalSkills,
      signature: [...proposalSkills].sort().join('|'),
      reason:
        locale === 'en'
          ? 'Both are archival; no category fits'
          : '两个都以归档为目的，现有类别都不贴切',
    },
  ],
  taxonomyChecked: [...proposalSkills].sort().join('|'),
  lastLocale: 'zh',
  knownSkills: [],
  semanticCache: [],
  skillTool: {
    calls: 2,
    lastAt: now - 5 * HOUR,
    lastQuery: '做一个竞品对比',
    lastResults: ['vendor-scan', 'paper-digest', 'decision-matrix'],
  },
  lastSemantic: { query: '客户跟进邮件', at: now - 3 * HOUR, match: '邮件润色', raw: '邮件润色' },
})

console.log(`seeded ${home} (${locale})`)
console.log(`  skills:  ${SKILLS.length} fictional + ${BUILTIN.length} built-in entries`)
console.log(`  pinned:  ${SKILLS.filter((s) => s[2].pinned).map((s) => s[0]).join(', ')}`)
console.log(`  unfiled: ${SKILLS.filter((s) => s[2].cat === 'misc' && !s[2].hidden).map((s) => s[0]).join(', ')}`)
