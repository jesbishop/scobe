import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')

const load = async (entry) => {
  const result = await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', write: false })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require)
  return module.exports
}
const { repositoryEdits, repositoryPatches, builtRepositoryBaseline } = await load('src/renderer/repositoryPatches.ts')
const { buildRepositoryDesign, validateRepositoryPatches } = await load('src/main/repositoryDesignBuild.ts')

const paint = (color, opacity = 1) => [{ type: 'solid', color, opacity, visible: true }]
const layer = (id, type, parentId, selector, extra = {}) => ({ id, type, name: id, parentId, liveSourceFrame: 'f', sourceSelector: selector, sourcePathname: '/', x: 10, y: 10, sourcePosition: { x: 10, y: 10 }, width: 100, height: 20, ...extra })
const H1 = 'body > h1', P = 'body > p', BUTTON = 'body > button'
const page = () => [
  { ...layer('view', 'frame', undefined, undefined), repositoryViewport: true },
  layer('root', 'frame', 'view', 'body'),
  layer('h1', 'frame', 'root', H1), layer('h1-text', 'text', 'h1', H1, { text: 'Title', fills: paint('#111111'), fontSize: 32 }),
  layer('p', 'frame', 'root', P), layer('p-text', 'text', 'p', P, { text: 'Words', fills: paint('#111111') }),
  layer('button', 'frame', 'root', BUTTON, { fills: paint('#1F6F54') }), layer('button-text', 'text', 'button', BUTTON, { text: 'Add', fills: paint('#FFFFFF') })
]
const change = (nodes, id, extra) => nodes.map((node) => node.id === id ? { ...node, ...extra } : node)

test('text, color, size, position and deleted layers become patches for their own element', () => {
  const before = page()
  let now = change(page(), 'h1-text', { text: 'New title', width: 180, fills: paint('#FF0000') })
  now = change(now, 'button', { width: 160, x: 30, fills: paint('#0000FF', 0.5) })
  now = now.filter((node) => node.id !== 'p' && node.id !== 'p-text')
  const { patches, unsupported } = repositoryPatches(now, before, 'f')
  assert.deepEqual(unsupported, [])
  const css = (selector) => Object.assign({}, ...patches.filter((patch) => patch.selector === selector).map((patch) => patch.css))
  assert.equal(patches.find((patch) => patch.selector === H1).text, 'New title')
  assert.deepEqual(css(H1), { color: '#FF0000' }, 'refitting text is not a new size')
  assert.deepEqual(css(BUTTON), { 'background-color': 'rgb(0 0 255 / 0.5)', width: '160px', translate: '20px 0px' })
  assert.deepEqual(css(P), { display: 'none' })
  assert.doesNotThrow(() => validateRepositoryPatches(patches))
})

test('an unchanged page has no edits, and scrolling its frame is not one', () => {
  assert.deepEqual(repositoryEdits(change(page(), 'root', { y: -300 }), page(), 'f'), { changed: [], removed: [] })
  assert.deepEqual(repositoryEdits(change(page(), 'p-text', { editing: false, name: 'Renamed' }), page(), 'f'), { changed: [], removed: [] })
})

test('an added layer never overwrites the element it sits on, and stays pending after Build', () => {
  const before = page()
  const added = { id: 'new', type: 'text', name: 'new', parentId: 'h1', liveSourceFrame: 'f', x: 0, y: 0, width: 40, height: 20, text: 'Sticker', fills: paint('#00FF00') }
  const now = [...change(page(), 'p-text', { text: 'Changed' }), added]
  const { patches, unsupported } = repositoryPatches(now, before, 'f')
  assert.deepEqual(patches.map((patch) => patch.selector), [P])
  assert.deepEqual(unsupported.map((node) => node.id), ['new'])
  const next = builtRepositoryBaseline(now, before, 'f', unsupported)
  assert.deepEqual(repositoryEdits(now, next, 'f').changed.map((node) => node.id), ['new'])
})

test('built edits show on the page, survive a second Build, and a restored layer comes back', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'scobe-patches-'))
  const entry = path.join(root, 'index.html')
  await writeFile(entry, '<html><head></head><body>\n<h1>\n  Title\n</h1>\n<p>Words</p>\n<button>Add</button>\n</body></html>')
  const browser = await chromium.launch({ channel: process.env.SCOBE_TEST_BROWSER_CHANNEL || 'chrome', headless: true })
  try {
    const tab = await browser.newPage()
    await tab.route('http://scobe.test/', async (route) => route.fulfill({ contentType: 'text/html', body: await readFile(entry, 'utf8') }))
    const show = () => tab.goto('http://scobe.test/')
    const read = (selector, key) => tab.locator(selector).evaluate((el, name) => getComputedStyle(el)[name], key)
    let baseline = page()
    const run = async (now) => {
      const { patches, unsupported } = repositoryPatches(now, baseline, 'f')
      await buildRepositoryDesign(root, patches)
      baseline = builtRepositoryBaseline(now, baseline, 'f', unsupported)
      await show()
    }
    const first = change(page(), 'h1-text', { text: 'New title' }).filter((node) => node.id !== 'p' && node.id !== 'p-text')
    await run(first)
    assert.equal((await tab.locator('h1').textContent()).trim(), 'New title')
    assert.equal(await read('p', 'display'), 'none')
    await run(change(first, 'button', { fills: paint('#0000FF') }))
    assert.equal((await tab.locator('h1').textContent()).trim(), 'New title')
    assert.equal(await read('button', 'backgroundColor'), 'rgb(0, 0, 255)')
    await run(change(change(page(), 'h1-text', { text: 'New title' }), 'button', { fills: paint('#0000FF') }))
    assert.equal(await read('p', 'display'), 'block')
  } finally {
    await browser.close()
    await rm(root, { recursive: true, force: true })
  }
})
