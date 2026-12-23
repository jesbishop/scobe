import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { build } = require('esbuild')

function pending() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

// The build is paced so people can watch it (streamRepositoryBuild), so wait for a result, not a fixed time.
async function until(find, what) {
  const deadline = Date.now() + 5000
  for (;;) {
    const found = find()
    if (found) return found
    if (Date.now() > deadline) assert.fail('Timed out waiting for ' + what)
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

test('preview reaches the canvas before the repository download and survives an archive failure', async () => {
  const compiled = await build({
    stdin: {
      contents: "export * from './src/renderer/repositoryDesignSystem'; export * from './src/shared/repositoryComponents'; export { readImport } from './src/renderer/importProgress'",
      resolveDir: root, loader: 'ts'
    },
    bundle: true, format: 'cjs', platform: 'node', write: false,
    plugins: [{
      name: 'stub-storage',
      setup(api) {
        api.onResolve({ filter: /^\.\/(designSystems|styleStore|variableStore)$/ }, (args) => ({ path: args.path, namespace: 'storage' }))
        api.onLoad({ filter: /.*/, namespace: 'storage' }, () => ({
          loader: 'js',
          contents: `
            export const readSystemMeta = () => ({});
            export const readVariables = () => ({version: 1, collections: [], variables: []});
            export const readFileStyles = () => [];
            export const markImportedSystem = () => {};
            export const selectSystem = () => {};
            export const writeVariables = () => {};
            export const writeFileStyles = () => {};
          `
        }))
      }
    }]
  })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(module, module.exports, require)
  const { importRepositoryProgressively, refreshRepositoryComponents, readImport } = module.exports
  const archive = pending()
  const capture = pending()
  const events = []
  const statuses = []
  const placed = []
  const app = new EventTarget()
  app.setInterval = (...args) => setInterval(...args).unref()
  app.clearInterval = clearInterval
  const component = (name) => ({
    key: name, name, tree: { kind: 'frame', tag: 'div', name, width: 200, height: 40, x: 0, y: 0 }
  })
  let publishFirst
  app.vanta = {
    importDesignSystemGithub: () => archive.promise,
    repositoryPages: async () => ({
      pages: [{ path: '/', name: 'Home', category: 'Home', thumbnail: '', links: [] }], skipped: [], limited: false
    }),
    captureRepositoryPreview: (_url, first) => {
      publishFirst = first
      return capture.promise
    }
  }
  app.addEventListener('scobe:design-system-components', (event) => events.push(event.detail))
  app.addEventListener('scobe:repository-import-status', (event) => statuses.push(event.detail.text))

  app.addEventListener('scobe:place-repository-pages', (event) => placed.push(event.detail))

  const originalWindow = globalThis.window
  globalThis.window = app
  try {
    let openedCanvas = false
    const completion = importRepositoryProgressively('fixture', 'page1', { provider: 'github', repo: 'jesbishop/scobe' },
      undefined, () => { openedCanvas = true })
    assert.equal(openedCanvas, true)
    assert.equal(events.length, 0, 'canvas opens before capture has returned anything')
    publishFirst([component('Toolbar')])
    assert.equal(events[0].partial, true)
    assert.equal(events[0].nodes.filter(n => n.componentDefinition).length, 0, 'category frames arrive before components')
    const firstBuilt = await until(() => events.find(e => e.nodes.some(n => n.componentDefinition)), 'the first component')
    assert.equal(firstBuilt.nodes.find(n => n.componentDefinition).name, 'Toolbar')

    capture.resolve([component('Toolbar'), component('Sidebar')])
    const finished = await until(() => events.find(e => !e.partial), 'the finished build')
    assert.deepEqual(placed.map(p => p.pages.map(page => page.path)), [['/']], 'the start page is placed once')
    assert.equal(finished.nodes.filter(n => n.componentDefinition).length, 2)
    const refreshed = refreshRepositoryComponents(firstBuilt.nodes, finished.nodes, finished.systemId)
    assert.equal(refreshed.find(n => n.name === 'Toolbar' && n.componentDefinition).componentDefinition.id, firstBuilt.nodes.find(n => n.componentDefinition).componentDefinition.id)

    archive.reject(new Error('The archive timed out'))
    await completion
    // The sidebar chat narrates the import, and the canvas banner stays empty while it does.
    const kept = readImport('fixture')
    assert.equal(kept.status, 'done', 'captured components are kept when the download fails')
    assert.match(kept.error, /timed out/)
    assert.match(kept.messages.at(-1).text, /timed out/i)
    assert.equal(kept.built, 2)
    assert.ok(statuses.every(text => text === ''))
    let foundations = 0
    app.addEventListener('scobe:repository-foundations', () => foundations++)
    app.vanta.importDesignSystemGithub = async () => ({
      name: 'Example', target: 'github:example/app@main', files: [
        { path: 'styles.css', content: ':root { --color-primary: #123456; }' }
      ]
    })
    app.vanta.captureRepositoryPreview = async (_url, _first, repository) => {
      assert.equal(repository.repo, 'example/app')
      return [component('Built application')]
    }
    await importRepositoryProgressively('fixture-2', 'page1', { provider: 'github', repo: 'example/app' },
      undefined, () => {})
    assert.ok(foundations >= 2, 'foundations publish at start and after repository styles arrive')
    const complete = readImport('fixture-2')
    assert.equal(complete.status, 'done')
    assert.equal(complete.error, undefined)
    assert.match(complete.messages.at(-1).text, /All done\. .* has 1 component\./)
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

