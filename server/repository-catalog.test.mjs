import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const output = await build({ stdin: { contents: "export * from './src/shared/repositoryBuild'; export * from './src/shared/repositoryCatalog'; export * from './src/shared/repositoryComponents'; export * from './src/renderer/repositoryCanvasVisibility'", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', write: false })
const module = { exports: {} }
new Function('module', 'exports', 'require', output.outputFiles[0].text)(module, module.exports, require)
const { prepareRepositoryBuild, streamRepositoryBuild, buildRepositoryCatalog, refreshRepositoryComponents, repositoryCategory, indexRepositoryCanvas, visibleRepositoryCanvas } = module.exports
const component = (key, name, extra = {}) => ({ key, name, tree: { kind: 'frame', tag: 'div', name, x: 0, y: 0, width: 200, height: 80, children: [] }, ...extra })

test('large imports form named categories with templates below and stable identities on refresh', () => {
  const items = Array.from({ length: 240 }, (_, i) => component('button-' + i, 'Button ' + i))
  items.push(component('avatar', 'User Avatar'), component('custom', 'Timeline Editor'))
  for (const viewport of ['Desktop', 'Tablet', 'Mobile']) items.push(component('template-' + viewport, 'Dashboard — ' + viewport, { kind: 'template', pageName: 'Dashboard', viewport }))
  const nodes = buildRepositoryCatalog(items, 'system', 'page')
  assert.equal(nodes.filter(n => n.componentDefinition).length, 242)
  const groups = nodes.filter(n => !n.parentId)
  assert.deepEqual(groups.map(n => n.name), ['Buttons', 'Avatars', 'Timeline Editor', 'Templates — Dashboard'])
  const templates = groups.at(-1)
  assert.ok(groups.slice(0, -1).every(n => n.y + n.height < templates.y))
  assert.equal(nodes.filter(n => n.parentId === templates.id && n.repositoryComponentPath).length, 3)
  for (const master of nodes.filter(n => n.componentDefinition)) {
    const group = nodes.find(n => n.id === master.parentId)
    assert.ok(group)
    assert.ok(master.x >= 0 && master.y >= 84)
    assert.ok(master.x + master.width <= group.width)
    assert.ok(master.y + master.height <= group.height)
  }
  const refreshed = refreshRepositoryComponents(nodes, buildRepositoryCatalog(items, 'system', 'page'), 'system')
  assert.equal(refreshed.length, nodes.length, 'refresh must not duplicate category frames or templates')
  const oldIds = new Map(nodes.filter(n => n.componentDefinition).map(n => [n.repositoryComponentPath, n.componentDefinition.id]))
  for (const node of refreshed.filter(n => n.componentDefinition)) assert.equal(node.componentDefinition.id, oldIds.get(node.repositoryComponentPath))
  const index = indexRepositoryCanvas(refreshed)
  const category = refreshed.find(n => n.name === 'Buttons' && !n.parentId)
  const itemsInCategory = refreshed.filter(n => n.parentId === category.id && n.componentDefinition)
  const first = itemsInCategory[0]
  const last = itemsInCategory.at(-1)
  const camera = { x: -category.x - first.x, y: -category.y - first.y, zoom: 1 }
  const size = { width: 800, height: 600 }
  const visible = visibleRepositoryCanvas(index, camera, size, [])
  assert.ok(visible.includes(category), 'visible components keep their category frame')
  assert.ok(visible.includes(first))
  assert.ok(!visible.includes(last), 'distant components in the same category are culled')
  assert.ok(visibleRepositoryCanvas(index, camera, size, [last.id]).includes(last))
  const withSelectedCategory = visibleRepositoryCanvas(index, camera, size, [category.id])
  assert.ok(itemsInCategory.every(node => withSelectedCategory.includes(node)))
})

test('unfamiliar components get their own named family', () => {
  assert.equal(repositoryCategory(component('x', 'Timeline Editor')), 'Timeline Editor')
  assert.equal(repositoryCategory(component('y', 'Navigation breadcrumb')), 'Breadcrumbs')
  assert.equal(repositoryCategory(component('z', 'Notification toast')), 'Alerts & Notifications')
})

test('icons use a compact unlabeled grid', () => {
  const nodes = buildRepositoryCatalog(Array.from({ length: 40 }, (_, i) => component('icon-' + i, 'Navigation icon ' + i,
    { tree: { kind: 'frame', tag: 'svg', name: 'Icon', width: 24, height: 24, x: 0, y: 0, children: [] } })), 'system', 'page')
  assert.equal(nodes.filter(n => !n.parentId)[0].name, 'Icons')
  assert.deepEqual(nodes.filter(n => n.type === 'text').map(n => n.text), ['Icons', 'Navigation'], 'only category and family headings are labeled')
  assert.ok(nodes.filter(n => n.componentDefinition)[1].x - nodes.filter(n => n.componentDefinition)[0].x < 100)
})

test('staged build adds real layers while retaining identities through refresh', async () => {
  const items = Array.from({ length: 80 }, (_, i) => component('button-' + i, 'Button ' + i))
  const baseline = buildRepositoryCatalog(items, 'system', 'page')
  const incoming = buildRepositoryCatalog(items, 'system', 'page')
  let current = baseline
  const apply = prepareRepositoryBuild(baseline, incoming, 'system')
  const sizes = []
  await streamRepositoryBuild(incoming, (nodes, done) => {
    const present = new Set(nodes.map(n => n.id))
    assert.ok(nodes.every(n => !n.parentId || present.has(n.parentId)), 'parents arrive before their children')
    current = apply(current, nodes)
    sizes.push(nodes.length)
  }, () => true, async () => {})
  assert.ok(sizes.length >= 3)
  assert.ok(sizes.slice(1).every((size, i) => size > sizes[i]))
  const old = new Map(baseline.filter(n => n.componentDefinition).map(n => [n.repositoryComponentPath, n.componentDefinition.id]))
  for (const node of current.filter(n => n.componentDefinition)) assert.equal(node.componentDefinition.id, old.get(node.repositoryComponentPath))
  let active = true, emissions = 0
  await streamRepositoryBuild(incoming, () => { emissions++ }, () => active, async () => { active = false })
  assert.equal(emissions, 1, 'superseded captures cannot continue writing stale layers')
})
