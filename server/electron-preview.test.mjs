import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')

const load = async (entry) => {
  const result = await build({ entryPoints: [path.resolve(entry)], bundle: true, platform: 'node', format: 'cjs', write: false, keepNames: true,
    plugins: [{ name: 'stub-download', setup(api) {
      api.onResolve({ filter: /^\.\/designSystemGithub$/ }, () => ({ path: 'download', namespace: 'stub' }))
      api.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const downloadGithubRepo=async()=>{};export const downloadGitLabRepo=downloadGithubRepo;export const githubSessionToken=async()=>undefined;export const cleanupGithubTemp=async()=>{}' }))
    } }] })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require)
  return module.exports
}

test('electron-vite repositories preview their renderer with Vite instead of being refused', async () => {
  const { previewCommand } = await load('src/main/repositoryRunner.ts')
  const command = previewCommand({ devDependencies: { 'electron-vite': '4', vite: '6' } }, 4321)
  assert.equal(command.bin, 'vite/bin/vite.js')
  assert.equal(command.electron, true)
  assert.deepEqual(command.args.slice(0, 2), ['--config', 'scobe-electron-preview.config.mjs'])
  assert.ok(command.args.includes('4321'))
})

test('the stand-in finds preload globals, writes a removable config, and keeps app code from crashing', async () => {
  const { preloadGlobalNames, prepareElectronPreview, electronPreviewShim, ELECTRON_PREVIEW_CONFIG } = await load('src/main/electronPreview.ts')
  const root = await mkdtemp(path.join(os.tmpdir(), 'scobe-electron-preview-'))
  try {
    await mkdir(path.join(root, 'src/preload'), { recursive: true })
    await writeFile(path.join(root, 'src/preload/index.ts'), "contextBridge.exposeInMainWorld('api', api)\ncontextBridge.exposeInMainWorld(\"electron\", electronAPI)")
    await writeFile(path.join(root, 'electron.vite.config.ts'), 'export default { renderer: {} }')
    assert.deepEqual((await preloadGlobalNames(root)).sort(), ['api', 'electron'])

    const cleanup = await prepareElectronPreview(root)
    const config = await readFile(path.join(root, ELECTRON_PREVIEW_CONFIG), 'utf8')
    assert.match(config, /import \* as repository from '\.\/electron\.vite\.config\.ts'/)
    assert.match(config, /__scobe-electron-preview\.js/)
    await cleanup()
    await assert.rejects(access(path.join(root, ELECTRON_PREVIEW_CONFIG)))

    // Run the stand-in the way a page would, then use it the way app code does.
    const window = { structuredClone: (value) => globalThis.structuredClone(value) }
    const context = vm.createContext({ window, Proxy, Promise, Array, Object, Reflect, JSON, Symbol })
    vm.runInContext(electronPreviewShim(['api', 'electron']), context)
    assert.equal(window.__SCOBE_ELECTRON_PREVIEW__, true)
    const workspace = await window.api.loadWorkspace()
    assert.equal(workspace.browsers.find(() => true), undefined)
    const mapped = workspace.files.map(file => file)
    assert.ok(Array.isArray(mapped) && mapped.length === 0)
    assert.equal(workspace.files.length, 0)
    assert.equal(`${workspace.camera.zoom}`, '')
    assert.equal(+workspace.camera.zoom, 0)
    const { url } = await window.api.getStatus()
    assert.equal(url.length, 0)
    const unsubscribe = window.electron.ipcRenderer.on('update', () => {})
    assert.equal(typeof unsubscribe, 'function')
    assert.equal(typeof window.api.onChange(() => {}), 'function')
    assert.equal(JSON.stringify({ workspace }), '{"workspace":[]}')
    // A copy of loaded data falls back to plain JSON when the stand-in can't be cloned.
    assert.equal(JSON.stringify(window.structuredClone({ workspace })), '{"workspace":[]}')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
