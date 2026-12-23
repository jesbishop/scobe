import { readdir, readFile, rm, writeFile, access } from 'node:fs/promises'
import path from 'node:path'

/**
 * Previews for Electron apps (electron-vite). An Electron app's screens (its renderer) are a web app, but they expect
 * the desktop side: the APIs its preload script exposes on `window` (`window.electron`, `window.api`, …). Here we start
 * only the renderer with the repository's own Vite settings (aliases, plugins, public folder) and add a small stand-in
 * script that defines those preload APIs, so the screens can load in a browser:
 * - every call resolves to a forgiving empty value (any field reads as another empty value, lists are empty, text is ''),
 *   so the usual ways apps read results keep working without desktop data;
 * - calls that take a callback (`onUpdate(cb)`, `ipcRenderer.on(…, cb)`) return a no-op "unsubscribe".
 * Screens that read files, talk to native modules, or use Node directly in the renderer will show empty or partial.
 */
export const ELECTRON_PREVIEW_CONFIG = 'scobe-electron-preview.config.mjs'
const SHIM_PATH = '/__scobe-electron-preview.js'
const CONFIG_NAMES = ['electron.vite.config.ts', 'electron.vite.config.mts', 'electron.vite.config.js', 'electron.vite.config.mjs', 'electron.vite.config.cjs', 'electron.vite.config.cts']
const exists = (file: string) => access(file).then(() => true, () => false)

/** The globals a repository's preload scripts expose with contextBridge.exposeInMainWorld('name', …). */
export async function preloadGlobalNames(root: string): Promise<string[]> {
  const names = new Set<string>()
  const scan = async (folder: string, depth: number) => {
    if (depth > 4) return
    for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) { await scan(full, depth + 1); continue }
      if (!/\.(c|m)?(t|j)sx?$/.test(entry.name)) continue
      const text = await readFile(full, 'utf8').catch(() => '')
      for (const match of text.matchAll(/exposeInMainWorld\(\s*['"`]([A-Za-z_$][\w$]*)['"`]/g)) names.add(match[1])
    }
  }
  for (const folder of ['src/preload', 'preload', 'src/main', 'electron']) await scan(path.join(root, folder), 0)
  // @electron-toolkit/preload exposes these two by convention.
  if (!names.size) { names.add('electron'); names.add('api') }
  return [...names]
}

/**
 * Runs in the previewed page (serialized with toString, so it must not reference anything outside itself).
 * - Each preload global is a callable stand-in: reading a member gives another stand-in; listener-style calls
 *   (`onX(cb)`, `ipcRenderer.on(…, cb)`) return an unsubscribe; any other call returns a promise of an empty value.
 * - An empty value is an empty list that also answers any field: `value.items` is another empty value. So results
 *   read as lists (`.length`, `.find`, `.map`, spread) or as records (`value.camera.zoom`, destructuring) without
 *   crashing. Empty values convert to '' or 0.
 */
function installPreviewGlobals(names: string[]) {
  const noop = () => {}
  const listener = /^(on|once|off|subscribe|listen|watch|add[A-Z].*Listener|remove[A-Z].*Listener)/
  const skip = (key: PropertyKey) => key === 'then' || key === 'toJSON' || key === '$$typeof' || key === 'nodeType' || key === 'constructor'
  const empty = (): unknown => new Proxy([] as unknown[], {
    get(target, key, receiver) {
      if (skip(key)) return key === 'constructor' ? Array : undefined
      if (key === Symbol.toPrimitive) return (hint: string) => (hint === 'number' ? 0 : '')
      if (typeof key === 'symbol' || key in target) return Reflect.get(target, key, receiver)
      if (/^\d+$/.test(key)) return undefined
      return empty()
    }
  })
  const api = (name: string): unknown => new Proxy(function () {}, {
    get(_target, key) {
      if (skip(key)) return undefined
      if (key === Symbol.toPrimitive) return () => ''
      if (typeof key === 'symbol') return undefined
      return api(String(key))
    },
    apply(_target, _self, args: unknown[]) {
      if (listener.test(name) || args.some(value => typeof value === 'function')) return noop
      return Promise.resolve(empty())
    }
  })
  const target = window as unknown as Record<string, unknown>
  for (const name of names) if (!(name in target)) target[name] = api(name)
  // Empty values can't be structured-cloned; when a copy of loaded data fails, copy it as plain JSON instead.
  const clone = window.structuredClone.bind(window)
  window.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
    try { return clone(value, options) } catch (error) {
      try { return JSON.parse(JSON.stringify(value)) } catch { throw error }
    }
  }) as typeof window.structuredClone
  target.__SCOBE_ELECTRON_PREVIEW__ = true
}

/** The stand-in script: defines each preload global as a forgiving empty value. Runs before the app's own scripts. */
export function electronPreviewShim(names: string[]): string {
  // `__name` covers bundlers that wrap functions with a name helper (esbuild's keepNames).
  return `var __name = (fn) => fn;\n(${installPreviewGlobals.toString()})(${JSON.stringify(names)});\n`
}

/** Writes the Vite config that serves an electron-vite repository's renderer with the stand-in script. Returns a cleanup. */
export async function prepareElectronPreview(root: string): Promise<() => Promise<void>> {
  const configName = (await Promise.all(CONFIG_NAMES.map(async name => (await exists(path.join(root, name))) ? name : null))).find(Boolean)
  const shim = electronPreviewShim(await preloadGlobalNames(root))
  const file = path.join(root, ELECTRON_PREVIEW_CONFIG)
  await writeFile(file, `// Written by Scobe to preview this Electron app's screens in a browser. Safe to delete.
import { resolve } from 'node:path'
${configName ? `import * as repository from './${configName}'` : 'const repository = {}'}
const SHIM = ${JSON.stringify(shim)}
const shimPlugin = {
  name: 'scobe-electron-preview',
  configureServer(server) {
    server.middlewares.use(${JSON.stringify(SHIM_PATH)}, (_request, response) => {
      response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
      response.setHeader('Cache-Control', 'no-store')
      response.end(SHIM)
    })
  },
  transformIndexHtml: { order: 'pre', handler: () => [{ tag: 'script', attrs: { src: ${JSON.stringify(SHIM_PATH)} }, injectTo: 'head-prepend' }] }
}
export default async (env) => {
  let config = repository.default ?? repository
  if (typeof config === 'function') config = await config({ ...env, command: 'serve' })
  config = (await config) || {}
  let renderer = config.renderer || {}
  if (typeof renderer === 'function') renderer = await renderer({ ...env, command: 'serve' })
  renderer = (await renderer) || {}
  const { server = {}, build, ...rest } = renderer
  return {
    ...rest,
    root: renderer.root ? resolve(renderer.root) : resolve('src/renderer'),
    clearScreen: false,
    // Warm up from the entry page so the first visit doesn't wait on every module being prepared.
    server: { ...server, host: '127.0.0.1', strictPort: true, open: false, hmr: false, warmup: { ...server.warmup, clientFiles: ['./index.html', ...(server.warmup?.clientFiles || [])] } },
    plugins: [...(renderer.plugins || []), shimPlugin]
  }
}
`)
  return async () => { await rm(file, { force: true }) }
}
