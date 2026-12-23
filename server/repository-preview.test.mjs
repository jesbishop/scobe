import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')

test('captures more than 24 components and named responsive templates across safe routes', { timeout: 90000 }, async () => {
  const visited = []
  const server = createServer((req, res) => {
    visited.push(req.url)
    res.setHeader('content-type', 'text/html')
    const title = ({ '/': 'Dashboard', '/settings': 'Settings', '/team': 'Team', '/projects': 'Projects', '/extra': 'Extra' })[req.url] || 'Details'
    res.end(`<html><head><title>${title}</title><style>
      body{margin:0;font:16px Arial;background:#fff}nav{padding:20px;background:#eee}main{padding:24px}
      .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.card{padding:20px;background:#eef;border-radius:12px}
      button{background:#6554c0;color:white;padding:10px;border:0;border-radius:6px}@media(max-width:800px){.cards{grid-template-columns:repeat(2,1fr)}}@media(max-width:450px){.cards{grid-template-columns:1fr}}
      </style></head><body><div class='app'><nav><a href='/'>Dashboard</a> <a href='/settings'>Settings</a> <a href='/team'>Team</a> <a href='/projects'>Projects</a> <a href='/extra'>Extra</a> <a href='/logout'>Log out</a></nav>
      <main><h1>${title}</h1><div class='cards'>${Array.from({ length: 32 }, (_, i) => `<article class='card'><h2>Card ${i}</h2><button>Action ${i}</button></article>`).join('')}</div></main><div class='world'>Do not recursively import the user canvas</div></div></body></html>`)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ headless: true, channel: process.env.SCOBE_TEST_BROWSER_CHANNEL || undefined })
    // Without this, a missing test browser leaves the server open and the run never ends.
    .catch(error => { server.close(); throw error })
  const windows = []
  globalThis.__previewBrowserWindow = class {
    constructor() {
      this.ready = browser.newPage({ viewport: { width: 1440, height: 1000 } })
      this.webContents = {
        executeJavaScriptInIsolatedWorld: async (_world, scripts) => (await this.ready).evaluate(code => (0, eval)(code), scripts[0].code),
        getURL: () => this.url, setWindowOpenHandler() {}, on() {}, isDestroyed: () => this.closed,
        session: { on() {}, setPermissionRequestHandler() {} }
      }
      windows.push(this)
    }
    async loadURL(url) { const page = await this.ready; await page.goto(url); this.url = page.url() }
    setContentSize(width, height) { this.ready = this.ready.then(async page => { await page.setViewportSize({ width, height }); return page }) }
    isDestroyed() { return Boolean(this.closed) }
    destroy() { this.closed = true }
  }
  try {
    const output = await build({ stdin: { contents: "export * from './src/main/repositoryPreview'; export * from './src/shared/repositoryCatalog'; export * from './src/renderer/exportNode'", loader: 'ts', resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', write: false,
      plugins: [{ name: 'browser-adapter', setup(api) {
        api.onResolve({ filter: /^(electron|\.\/chrome)$/ }, args => ({ path: args.path, namespace: 'adapter' }))
        api.onLoad({ filter: /.*/, namespace: 'adapter' }, args => ({ contents: args.path === 'electron'
          ? 'export const BrowserWindow = globalThis.__previewBrowserWindow'
          : 'export const chromeHost = { resolveSnapshotAssets: async () => {} }' }))
      } }] })
    const module = { exports: {} }
    new Function('module', 'exports', 'require', output.outputFiles[0].text)(module, module.exports, require)
    const { captureRepositoryPreview, buildRepositoryCatalog, nodeToSvg } = module.exports
    const batches = []
    const result = await captureRepositoryPreview({}, `http://127.0.0.1:${server.address().port}/`, items => batches.push(items.length))
    assert.ok(result.filter(c => c.kind !== 'template').length > 24)
    const templates = result.filter(c => c.kind === 'template')
    assert.equal(templates.length, 12)
    assert.deepEqual([...new Set(templates.map(t => t.pageName))].sort(), ['Dashboard', 'Projects', 'Settings', 'Team'])
    assert.deepEqual(templates.slice(0, 3).map(t => t.tree.width), [1440, 768, 390])
    assert.ok(batches.length > 1)
    assert.ok(!visited.includes('/logout'))
    assert.ok(!visited.includes('/extra'), 'only four primary pages are captured')
    const flatten = tree => [tree, ...(tree.children || []).flatMap(flatten)]
    for (const template of templates) {
      assert.equal(template.tree.kind, 'frame')
      assert.ok(flatten(template.tree).filter(n => n.kind === 'text').length > 20, 'pages contain editable text layers')
    }
    const editor = new globalThis.__previewBrowserWindow()
    await editor.loadURL(`http://127.0.0.1:${server.address().port}/`)
    const local = await captureRepositoryPreview(editor.webContents)
    const editorTemplate = local.find(c => c.kind === 'template')
    assert.ok(editorTemplate)
    assert.equal(editorTemplate.tree.kind, 'frame', 'local editor template is no longer a screenshot')
    assert.ok(flatten(editorTemplate.tree).some(n => n.kind === 'text' && n.text === 'Dashboard'))
    assert.ok(!flatten(editorTemplate.tree).some(n => n.text?.includes('Do not recursively import'))) 
    assert.equal(new Set(result.map(c => c.key)).size, result.length)
    const editable = buildRepositoryCatalog(result, 'editable-check', 'page')
    const pageRoot = editable.find(n => n.repositoryComponentPath?.startsWith('rendered:template:'))
    const belongsToPage = node => {
      const byId = new Map(editable.map(n => [n.id, n]))
      while (node?.parentId) { if (node.parentId === pageRoot.id) return true; node = byId.get(node.parentId) }
      return false
    }
    const heading = editable.find(n => n.type === 'text' && n.text === 'Dashboard' && belongsToPage(n))
    assert.ok(heading, 'imported page has an individually editable title')
    heading.text = 'Edited page title'
    assert.match(nodeToSvg(pageRoot, editable), /Edited page title/, 'editing a page layer changes the rendered template')
    if (process.env.SCOBE_CAPTURE_TEST_SCREENSHOT) {
      const nodes = buildRepositoryCatalog(result, 'fixture', 'page')
      const roots = nodes.filter(n => !n.parentId)
      const width = Math.max(...roots.map(n => n.x + n.width))
      const height = Math.max(...roots.map(n => n.y + n.height))
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
      await page.setContent(`<body style='margin:0;background:#f4f4f6'><div style='position:relative;transform:scale(${1500 / width});transform-origin:top left;width:${width}px;height:${height}px'>${roots.map(root => `<div style='position:absolute;left:${root.x}px;top:${root.y}px'>${nodeToSvg(root, nodes)}</div>`).join('')}</div></body>`)
      await page.screenshot({ path: process.env.SCOBE_CAPTURE_TEST_SCREENSHOT })
      const templates = roots.filter(n => n.name.startsWith('Templates —'))
      const firstY = Math.min(...templates.map(n => n.y))
      await page.setContent(`<body style='margin:0;background:#f4f4f6'><div style='position:relative;transform:scale(0.35);transform-origin:top left'>${templates.map(root => `<div style='position:absolute;left:${root.x}px;top:${root.y - firstY}px'>${nodeToSvg(root, nodes)}</div>`).join('')}</div></body>`)
      await page.screenshot({ path: process.env.SCOBE_CAPTURE_TEST_SCREENSHOT.replace('.png', '-templates.png') })
    }
  } finally {
    delete globalThis.__previewBrowserWindow
    await browser.close()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})
