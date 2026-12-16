import assert from 'node:assert/strict'
import test from 'node:test'
import { loadSource, request, sleep } from './helpers.mjs'

/** The client waits for the query to settle before it asks the model. */
const DEBOUNCE = 450

test('root rows: 常用, 收藏, top categories; hidden and children stay out', async () => {
  const { source } = await loadSource()
  const rows = await source.candidates({ sessionId: 's1' }, request(''))
  const names = rows.map((row) => row.name)

  assert.ok(names.includes('ui-skill'), 'pinned skill appears in 常用')
  assert.ok(names.includes('paper-write'), 'recently used skill appears')
  assert.ok(names.includes('收藏'), 'favorites pseudo-category exists')
  assert.ok(names.includes('设计'))
  assert.ok(names.includes('科研'))
  assert.ok(!names.includes('科研写作'), 'a child category is not a root row')
  assert.ok(!names.includes('hidden-skill'), 'hidden skills are filtered out')
  assert.ok(!names.includes('工程'), 'a category whose only skill is hidden disappears')
  assert.ok(names.includes('未分类'), 'unclassified skills are surfaced')
})

test('drill: parent shows children then its own skills; child shows skills', async () => {
  const { source } = await loadSource()
  const parent = await source.candidates({ sessionId: 's1' }, request('kexue'))
  assert.deepEqual(
    parent.map((row) => row.name),
    ['科研写作', 'paper-plot'],
    'child first, direct skills after',
  )

  const child = await source.candidates({ sessionId: 's1' }, request('kexue-writing'))
  assert.deepEqual(child.map((row) => row.name), ['paper-write'])
})

test('favorites pseudo-category lists every pinned skill', async () => {
  const { source } = await loadSource()
  const rows = await source.candidates({ sessionId: 's1' }, request('__fav__'))
  assert.deepEqual(rows.map((row) => row.name), ['ui-skill'])
  const crumbs = source.header({ sessionId: 's1' }, { query: '__fav__', drilled: true })
  assert.deepEqual(crumbs.map((crumb) => crumb.label), ['全部类别', '收藏'])
})

test('breadcrumb walks the full parent chain', async () => {
  const { source } = await loadSource()
  // The header reads the cached catalog, which the first candidate call fills.
  await source.candidates({ sessionId: 's1' }, request('kexue-writing'))
  const crumbs = source.header({ sessionId: 's1' }, { query: 'kexue-writing', drilled: true })
  assert.deepEqual(crumbs.map((crumb) => crumb.label), ['全部类别', '科研', '科研写作'])
})

test('alias hit finds a hidden skill names nothing', async () => {
  const { source } = await loadSource({ config: { ai: false, semanticSearch: false, autoClassify: false, assist: false } })
  const hidden = await source.candidates({ sessionId: 's1' }, request('藏起来'))
  assert.equal(hidden.length, 0)
  const alias = await source.candidates({ sessionId: 's1' }, request('界面'))
  assert.deepEqual(alias.map((row) => row.name), ['ui-skill'])
})

test('semantic fallback shows a placeholder until the answer lands', async () => {
  const { source, calls, refreshed } = await loadSource()
  // The menu must not sit empty while the model works.
  const rows = await source.candidates({ sessionId: 's1' }, request('做网页'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, '正在按意图查找…')
  assert.equal(rows[0].section, '可能是在找')
  assert.equal(calls.filter((call) => call.url.includes('/semantic')).length, 0, 'the model is not asked yet')

  await sleep(DEBOUNCE + 150)
  // The answer replaces the placeholder by re-polling the open menu.
  assert.equal(refreshed.length, 1, 'the open menu was re-polled once')

  const again = await source.candidates({ sessionId: 's1' }, request('做网页'))
  assert.equal(again.length, 1)
  assert.equal(again[0].name, 'ui-skill')
  assert.equal(again[0].section, '可能是在找')

  // The answer is cached: a second identical query does not call the model.
  const third = await source.candidates({ sessionId: 's1' }, request('做网页'))
  assert.equal(third.length, 1)
  assert.equal(calls.filter((call) => call.url.includes('/semantic')).length, 1)
})

test('a burst of typing asks the model once, about the settled query', async () => {
  const { source, calls } = await loadSource()
  await source.candidates({ sessionId: 's1' }, request('做网'))
  await source.candidates({ sessionId: 's1' }, request('做网页'))
  await sleep(DEBOUNCE + 150)
  const semantic = calls.filter((call) => call.url.includes('/semantic'))
  assert.equal(semantic.length, 1, 'one call for the whole burst')
  assert.equal(JSON.parse(semantic[0].body).query, '做网页')
})

test('a broken catalog shows a visible row instead of an empty group', async () => {
  const { source } = await loadSource({ catalogFails: true })
  const rows = await source.candidates({ sessionId: 's1' }, request(''))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, 'Skill Atlas 不可用')
})

test('an English locale translates the menu, the crumbs and the sections', async () => {
  const { source } = await loadSource({ locale: 'en' })
  const rows = await source.candidates({ sessionId: 's1' }, request(''))
  const names = rows.map((row) => row.name)
  assert.ok(names.includes('Design'), 'category label in English')
  assert.ok(names.includes('Pinned'), 'pseudo-category in English')
  assert.ok(names.includes('Uncategorized'))
  assert.ok(!names.includes('设计'))

  // The whole description is translated, the trailing clause included.
  const uncategorized = rows.find((row) => row.name === 'Uncategorized')
  assert.equal(uncategorized?.description, '1 unclassified · Classifying')

  const section = rows.find((row) => row.name === 'Design')?.section
  assert.equal(section, 'Categories')

  // The placeholder row is translated like everything else.
  const pending = await source.candidates({ sessionId: 's1' }, request('做网页'))
  assert.equal(pending[0].name, 'Looking by intent…')

  // The last-used stamp is translated at the source: the rule table only
  // reaches a string that starts with the Chinese word, so a pinned row kept
  // its Chinese prefix in the English panel.
  const used = await loadSource({
    locale: 'en',
    usage: { skills: { 'ui-skill': Date.now() - 3_600_000 } },
  })
  const pinned = (await used.source.candidates({ sessionId: 's1' }, request(''))).find(
    (row) => row.name === 'ui-skill',
  )
  assert.ok(pinned.description.startsWith('★ · Last '), `expected an English stamp, got: ${pinned.description}`)

  await source.candidates({ sessionId: 's1' }, request('kexue-writing'))
  const crumbs = source.header({ sessionId: 's1' }, { query: 'kexue-writing', drilled: true })
  assert.deepEqual(crumbs.map((crumb) => crumb.label), ['All categories', '科研', '科研写作'])
})

test('semantic candidates include skills with no character overlap', async () => {
  const catalog = {
    version: 1,
    categories: [{ id: 'deliver', label: '文档' }, { id: 'misc', label: '未分类' }],
    skills: { 'web-skill': { cat: 'deliver', aliases: ['网页'] }, 'aaa-skill': { cat: 'deliver' } },
  }
  const skills = [
    { name: 'web-skill', description: 'render pages' },
    { name: 'aaa-skill', description: 'sorts first alphabetically' },
  ]
  const { source, calls } = await loadSource({
    catalog,
    skills,
    config: { ai: true, semanticSearch: true, autoClassify: false, assist: false },
  })
  await source.candidates({ sessionId: 's1' }, request('做网'))
  await sleep(DEBOUNCE + 150)
  const semantic = calls.find((call) => call.url.includes('/semantic'))
  assert.ok(semantic, 'a semantic request was sent')
  const body = JSON.parse(semantic.body)
  assert.ok(
    body.candidates.some((candidate) => candidate.name === 'web-skill'),
    'the candidate list contains the char-overlap skill',
  )
  assert.ok(
    body.candidates.some((candidate) => candidate.name === 'aaa-skill'),
    'a skill with zero overlap is still offered to the model',
  )
})

test('semantic candidates are not narrowed to skills that share wording with the query', async () => {
  const catalog = {
    version: 1,
    categories: [{ id: 'writing', label: '写作' }, { id: 'misc', label: '未分类' }],
    skills: {
      'humanizer-zh': { cat: 'writing', aliases: ['润色'] },
      'no-prose': { cat: 'writing' },
      'hidden-skill': { cat: 'writing', hidden: true },
    },
  }
  const skills = [
    { name: 'humanizer-zh', description: '编辑中文文章，让文字更自然，同时保留事实、确定程度和作者声音。' },
    {
      name: 'no-prose',
      description:
        'Audit unstructured agent-facing prose, replace enforceable rules with code, types, lints, and tests, and prune remaining text by blinded ablation. Use for /no-prose.',
    },
    { name: 'hidden-skill', description: '确定程度' },
  ]
  const { source, calls } = await loadSource({
    catalog,
    skills,
    config: { ai: true, semanticSearch: true, autoClassify: false, assist: false },
  })
  await source.candidates({ sessionId: 's1' }, request('往确定性'))
  await sleep(DEBOUNCE + 150)
  const semantic = calls.find((call) => call.url.includes('/semantic'))
  assert.ok(semantic, 'a semantic request was sent')
  const names = JSON.parse(semantic.body).candidates.map((candidate) => candidate.name)
  assert.ok(names.includes('humanizer-zh'), 'the lexically overlapping skill is present')
  assert.ok(names.includes('no-prose'), 'the semantically related skill is not filtered out')
  assert.ok(!names.includes('hidden-skill'), 'hidden skills never reach the model')
  assert.equal(
    JSON.parse(semantic.body).candidates.find((candidate) => candidate.name === 'no-prose').description,
    'Audit unstructured agent-facing prose, replace enforceable rules with code, types, lints, and tests, and prune remaining text by blinded ablation. Use for /no-prose.',
    'the whole description survives the prompt clamp',
  )
})

test('semantic fallback can surface several candidates, best first', async () => {
  const { source } = await loadSource({
    semantic: {
      enabled: true,
      matches: [
        { name: 'ui-skill', confidence: 'high', reason: '界面' },
        { name: 'paper-write', confidence: 'medium', reason: '文档' },
      ],
    },
  })
  await source.candidates({ sessionId: 's1' }, request('做网页'))
  await sleep(DEBOUNCE + 150)
  const rows = await source.candidates({ sessionId: 's1' }, request('做网页'))
  assert.deepEqual(rows.map((row) => row.name), ['ui-skill', 'paper-write'])
  assert.equal(rows[0].section, '可能是在找')
})
