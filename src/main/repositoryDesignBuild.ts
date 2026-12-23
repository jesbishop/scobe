import { readFile, writeFile, mkdir, rename, copyFile, access } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import type { RepositoryShaderSpec } from '../shared/repositoryShader'

const moduleDir = typeof __dirname === 'string' ? __dirname : process.cwd()
const nodeRequire = createRequire(path.join(process.cwd(), 'package.json'))

export type RepositoryPatch = {
  selector: string
  pathname?: string
  css: Record<string, string>
  text?: string
  /** Paper shader fill applied to matching elements. `null` clears a previous shader. */
  shader?: RepositoryShaderSpec | null
}
export type RepositoryVersion = { id: string; label: string; createdAt: string; patches: RepositoryPatch[] }
const locks = new Map<string, Promise<unknown>>()
const properties = new Set(['background-color', 'color', 'border-radius', 'opacity', 'font-size', 'font-family', 'font-weight', 'letter-spacing', 'width', 'height', 'translate', 'display', 'flex-direction', 'gap', 'padding', 'align-items', 'justify-content', 'flex-wrap', 'border-width', 'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-style', 'rotate', 'overflow', 'line-height', 'text-align'])
let shaderRuntimeSource: string | null = null

function shaderCacheDir() {
  try {
    const electron = nodeRequire('electron') as { app?: { getPath?: (name: string) => string } }
    if (electron?.app?.getPath) return path.join(electron.app.getPath('userData'), 'shader-runtime')
  } catch {
    /* tests / non-electron */
  }
  return path.join(os.tmpdir(), 'scobe-shader-runtime')
}

function assertShaderSpec(shader: RepositoryShaderSpec | null | undefined) {
  if (shader == null) return
  if (!shader || typeof shader !== 'object') throw new Error('Invalid shader fill.')
  if (typeof shader.shader !== 'string' || !/^[a-z0-9-]{2,40}$/i.test(shader.shader)) throw new Error('Invalid shader kind.')
  if (!Array.isArray(shader.colors) || shader.colors.length > 20) throw new Error('Invalid shader colors.')
  for (const color of shader.colors) {
    if (typeof color !== 'string' || color.length > 64 || /[{}<>;\\]/.test(color)) throw new Error('Invalid shader color.')
  }
  if (typeof shader.opacity !== 'number' || !Number.isFinite(shader.opacity)) throw new Error('Invalid shader opacity.')
  if (shader.speed != null && (typeof shader.speed !== 'number' || !Number.isFinite(shader.speed))) throw new Error('Invalid shader speed.')
  if (!shader.params || typeof shader.params !== 'object') throw new Error('Invalid shader params.')
  for (const [key, value] of Object.entries(shader.params)) {
    if (!/^[a-z0-9_]{1,40}$/i.test(key) || typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Invalid shader param.')
  }
  if (shader.options) {
    for (const [key, value] of Object.entries(shader.options)) {
      if (!/^[a-z0-9_]{1,40}$/i.test(key) || typeof value !== 'string' || value.length > 64 || /[{}<>;\\]/.test(value)) {
        throw new Error('Invalid shader option.')
      }
    }
  }
  for (const key of ['colorBack', 'colorFront', 'colorMid', 'colorInner', 'colorGlow', 'colorGap', 'colorFill', 'colorStroke'] as const) {
    const value = shader[key]
    if (value != null && (typeof value !== 'string' || value.length > 64 || /[{}<>;\\]/.test(value))) throw new Error('Invalid shader color.')
  }
  if (shader.image != null) {
    if (typeof shader.image !== 'string' || shader.image.length > 2_000_000) throw new Error('Invalid shader image.')
    if (!(shader.image.startsWith('data:image/') || shader.image.startsWith('http://') || shader.image.startsWith('https://') || shader.image.startsWith('/'))) {
      throw new Error('Invalid shader image.')
    }
  }
}

export function validateRepositoryPatches(patches: RepositoryPatch[]) {
  if (!Array.isArray(patches) || patches.length > 10000) throw new Error('Invalid design changes.')
  for (const patch of patches) {
    if (!patch || typeof patch.selector !== 'string' || !/^[a-z0-9 >:().#_-]+$/i.test(patch.selector)) throw new Error('Invalid source element.')
    if (patch.text != null && (typeof patch.text !== 'string' || patch.text.length > 100000)) throw new Error('Invalid text change.')
    if (patch.pathname != null && (typeof patch.pathname !== 'string' || !patch.pathname.startsWith('/') || patch.pathname.length > 10000)) throw new Error('Invalid page path.')
    for (const [key, value] of Object.entries(patch.css || {})) {
      if (!properties.has(key) || typeof value !== 'string' || /[{}<>;\\]/.test(value)) throw new Error('Unsupported style value.')
    }
    if ('shader' in patch) assertShaderSpec(patch.shader)
  }
}

async function ensureShaderRuntimeBundle(): Promise<string> {
  if (shaderRuntimeSource) return shaderRuntimeSource
  const cacheDir = shaderCacheDir()
  const cacheFile = path.join(cacheDir, 'scobe-shader-runtime.js')
  try {
    shaderRuntimeSource = await readFile(cacheFile, 'utf8')
    if (shaderRuntimeSource.includes('ScobeShaderRuntime')) return shaderRuntimeSource
  } catch {
    /* build below */
  }
  const { build } = nodeRequire('esbuild') as typeof import('esbuild')
  const compiled = path.join(moduleDir, 'shaderRuntimeBrowser.js')
  const tsEntry = path.join(process.cwd(), 'src', 'main', 'shaderRuntimeBrowser.ts')
  let entryPoints = [compiled]
  try {
    await access(compiled)
  } catch {
    entryPoints = [tsEntry]
  }
  const result = await build({
    entryPoints,
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: ['chrome120'],
    logLevel: 'silent'
  })
  const code = result.outputFiles?.[0]?.text
  if (!code) throw new Error('Could not bundle the shader runtime.')
  shaderRuntimeSource = code
  await mkdir(cacheDir, { recursive: true })
  await writeFile(cacheFile, shaderRuntimeSource, 'utf8')
  return shaderRuntimeSource
}

async function writeShaderRuntime(root: string) {
  const source = await ensureShaderRuntimeBundle()
  const directory = path.join(root, '.scobe')
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, 'shader-runtime.js'), source, 'utf8')
  return path.join(directory, 'shader-runtime.js')
}

function patchesNeedShaders(patches: RepositoryPatch[]) {
  return patches.some((patch) => patch.shader)
}

export function repositoryRuntime(patches: RepositoryPatch[]) {
  const data = JSON.stringify(patches).replace(/</g, '\\u003c')
  return `(() => {
    window.__scobeDesignCleanup?.();
    window.__scobeDesignObserver?.disconnect();
    const changes = ${data};
    let style = document.getElementById('scobe-design-styles');
    if (!style) { style = document.createElement('style'); style.id = 'scobe-design-styles'; document.head.append(style); }
    const originals = new Map();
    const applyShaders = () => {
      const runtime = window.ScobeShaderRuntime;
      if (!runtime || typeof runtime.apply !== 'function') return;
      runtime.apply(changes);
    };
    const ensureShaderRuntime = () => {
      if (window.ScobeShaderRuntime) { applyShaders(); return Promise.resolve(); }
      if (!changes.some(p => p.shader)) return Promise.resolve();
      const existing = document.querySelector('script[data-scobe-shader-runtime]');
      if (existing) {
        return new Promise(resolve => {
          existing.addEventListener('load', () => { applyShaders(); resolve(); }, { once: true });
          existing.addEventListener('error', () => resolve(), { once: true });
        });
      }
      return Promise.resolve();
    };
    const apply = () => {
      const active = changes.filter(p => p.pathname === undefined || p.pathname === location.pathname);
      const css = active.map(p => {
        const entries = Object.entries(p.css || {});
        if (!entries.length) return '';
        return p.selector + '{' + entries.map(([k,v]) => k + ':' + v + ' !important').join(';') + '}';
      }).filter(Boolean).join('\\n');
      if (style.textContent !== css) style.textContent = css;
      const touched = new Set();
      for (const p of active) {
        if (p.text === undefined) continue;
        for (const el of document.querySelectorAll(p.selector)) {
          // Indentation in plain HTML also makes text nodes; only the one with words is the element's text.
          const text = [...el.childNodes].filter(n => n.nodeType === 3 && (n.textContent.trim() || originals.has(n)));
          if (text.length !== 1) continue;
          const target = text[0]; touched.add(target);
          if (!originals.has(target)) originals.set(target, {original:target.textContent, applied:p.text});
          originals.get(target).applied = p.text;
          if (target.textContent !== p.text) target.textContent = p.text;
        }
      }
      for (const [target, value] of originals) if (!touched.has(target)) {
        if (target.isConnected && target.textContent === value.applied) target.textContent = value.original;
        originals.delete(target);
      }
      void ensureShaderRuntime().then(applyShaders);
    };
    apply();
    const observer = new MutationObserver(apply); observer.observe(document.documentElement, {childList:true, subtree:true, characterData:true}); window.__scobeDesignObserver = observer;
    const push = history.pushState, replace = history.replaceState;
    const wrap = original => function(...args) { const result = original.apply(this,args); apply(); return result; };
    const wrappedPush = wrap(push), wrappedReplace = wrap(replace);
    history.pushState = wrappedPush; history.replaceState = wrappedReplace;
    window.addEventListener('popstate', apply);
    window.__scobeDesignCleanup = () => {
      observer.disconnect(); window.removeEventListener('popstate',apply);
      if (history.pushState === wrappedPush) history.pushState = push;
      if (history.replaceState === wrappedReplace) history.replaceState = replace;
      for (const [target, value] of originals) if (target.isConnected && target.textContent === value.applied) target.textContent = value.original;
      window.ScobeShaderRuntime?.dispose?.();
    };
  })();`
}

async function readVersions(root: string): Promise<RepositoryVersion[]> {
  try { return JSON.parse(await readFile(path.join(root, '.scobe', 'versions.json'), 'utf8')) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
}
export const repositoryVersions = readVersions

function shaderScriptTag(relativeSrc: string) {
  return `<!-- scobe-shader --><script data-scobe-shader-runtime src="${relativeSrc}"></script><!-- /scobe-shader -->`
}

export async function buildRepositoryDesign(root: string, patches: RepositoryPatch[], restoreId?: string): Promise<RepositoryVersion> {
  const previous = locks.get(root) || Promise.resolve()
  const operation = previous.catch(() => {}).then(async () => {
    validateRepositoryPatches(patches)
    const versions = await readVersions(root)
    if (!versions.length) versions.push({ id: 'baseline', label: 'Imported repository', createdAt: new Date().toISOString(), patches: [] })
    const restored = restoreId ? versions.find(version => version.id === restoreId) : undefined
    if (restoreId && !restored) throw new Error('That version is unavailable.')
    const key = (patch: RepositoryPatch) => JSON.stringify([patch.pathname ?? null, patch.selector])
    const merged = new Map((restored?.patches || versions.at(-1)?.patches || []).map(patch => [key(patch), patch]))
    if (!restoreId) for (const patch of patches) {
      const old = merged.get(key(patch))
      const next: RepositoryPatch = {
        selector: patch.selector,
        pathname: patch.pathname ?? old?.pathname,
        // An empty value takes an earlier style back off (a deleted layer that was restored).
        css: Object.fromEntries(Object.entries({ ...old?.css, ...patch.css }).filter(([, value]) => value !== '')),
        text: patch.text ?? old?.text,
        shader: ('shader' in patch) ? patch.shader : old?.shader
      }
      if (next.shader === undefined) delete next.shader
      merged.set(key(patch), next)
    }
    const version = { id: randomUUID(), label: restoreId ? `Restored ${restored!.label}` : `Built ${patches.length} design changes`, createdAt: new Date().toISOString(), patches: [...merged.values()] }
    const candidates = ['index.html', 'public/index.html', 'src/main.tsx', 'src/main.jsx', 'src/main.ts', 'src/main.js', 'src/index.tsx', 'src/index.jsx', 'src/index.js', 'app/layout.tsx', 'src/app/layout.tsx', 'pages/_app.tsx', 'src/pages/_app.tsx',
      // Electron apps (electron-vite): the renderer's script entry. Its index.html usually has a CSP that blocks inline scripts.
      ...['src/renderer/src', 'src/renderer'].flatMap(folder => ['main.tsx', 'main.jsx', 'main.ts', 'main.js', 'index.tsx', 'index.jsx'].map(name => folder + '/' + name))]
    let entry = '', original = ''
    for (const candidate of candidates) {
      try { original = await readFile(path.join(root, candidate), 'utf8'); entry = candidate; break } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    }
    if (!entry) throw new Error('Could not find the application entry for this repository. Your design changes are preserved.')
    const directory = path.join(root, '.scobe')
    await mkdir(directory, { recursive: true })
    const needsShaders = patchesNeedShaders(version.patches)
    if (needsShaders) await writeShaderRuntime(root)
    const runtime = repositoryRuntime(version.patches)
    let updated = original
    if (entry.endsWith('.html')) {
      updated = original
        .replace(/<!-- scobe-design -->[\s\S]*?<!-- \/scobe-design -->/g, '')
        .replace(/<!-- scobe-shader -->[\s\S]*?<!-- \/scobe-shader -->/g, '')
      const shaderTag = needsShaders ? shaderScriptTag('.scobe/shader-runtime.js') : ''
      const script = `${shaderTag}<!-- scobe-design --><script>${runtime}</script><!-- /scobe-design -->`
      updated = updated.includes('</body>') ? updated.replace('</body>', script + '</body>') : updated + script
    } else if (/layout\.tsx$/.test(entry) && !original.includes('use client')) {
      if (!original.includes('</body>')) throw new Error('The root layout has no body element for the design runtime.')
      const markerStart = '{/* scobe-design */}'
      const markerEnd = '{/* /scobe-design */}'
      const shaderStart = '{/* scobe-shader */}'
      const shaderEnd = '{/* /scobe-shader */}'
      updated = original
        .replace(/\{\/\* scobe-design \*\/\}[\s\S]*?\{\/\* \/scobe-design \*\/\}/g, '')
        .replace(/\{\/\* scobe-shader \*\/\}[\s\S]*?\{\/\* \/scobe-shader \*\/\}/g, '')
      // Keep the route layout stable across builds. Public asset updates do not
      // invalidate Next's route tree while the live preview is reloading.
      if (needsShaders) {
        await mkdir(path.join(root, 'public'), { recursive: true })
        await copyFile(path.join(directory, 'shader-runtime.js'), path.join(root, 'public', '__scobe-shader-runtime.js'))
      }
      const shaderTag = needsShaders ? `${shaderStart}<script data-scobe-shader-runtime src="/__scobe-shader-runtime.js" defer />${shaderEnd}` : ''
      const script = `${shaderTag}${markerStart}<script src="/__scobe-design.js" defer />${markerEnd}`
      updated = updated.replace('</body>', script + '</body>')
    } else {
      // Client entry imports preserve the application's original components and event handlers.
      const relative = path.relative(path.dirname(path.join(root, entry)), path.join(directory, 'design.js')).replace(/\\/g, '/')
      const importPath = relative.startsWith('.') ? relative : './' + relative
      const statement = `import '${importPath}'`
      if (!original.includes(statement)) {
        const directive = original.match(/^(['"]use client['"];?\s*)/)
        updated = directive ? original.replace(directive[0], directive[0] + '\n' + statement + '\n') : statement + '\n' + original
      }
    }
    const runtimeFile = path.join(directory, 'design.js')
    let oldRuntime: string | undefined
    try { oldRuntime = await readFile(runtimeFile, 'utf8') } catch {}
    const publicRuntimeFile = /layout\.tsx$/.test(entry) && !original.includes('use client') ? path.join(root, 'public', '__scobe-design.js') : undefined
    let oldPublicRuntime: string | undefined
    if (publicRuntimeFile) {
      await mkdir(path.dirname(publicRuntimeFile), {recursive: true})
      try { oldPublicRuntime = await readFile(publicRuntimeFile, 'utf8') } catch {}
    }
    try {
      const boot = needsShaders
        ? `if (typeof document !== 'undefined' && !window.ScobeShaderRuntime) {\n  const s = document.createElement('script');\n  s.dataset.scobeShaderRuntime = '1';\n  s.src = ${JSON.stringify(entry.endsWith('.html') ? '.scobe/shader-runtime.js' : '/.scobe/shader-runtime.js')};\n  document.head.appendChild(s);\n}\n`
        : ''
      await writeFile(runtimeFile, `${boot}if (typeof document !== 'undefined') { ${runtime} }\n`, 'utf8')
      if (publicRuntimeFile) {
        const temporaryRuntime = publicRuntimeFile + '.' + version.id + '.tmp'
        await writeFile(temporaryRuntime, runtime, 'utf8')
        await rename(temporaryRuntime, publicRuntimeFile)
      }
      if (updated !== original) await writeFile(path.join(root, entry), updated, 'utf8')
      const temporary = path.join(directory, 'versions.' + version.id + '.tmp')
      await writeFile(temporary, JSON.stringify([...versions, version], null, 2), 'utf8')
      await rename(temporary, path.join(directory, 'versions.json'))
    } catch (error) {
      await writeFile(path.join(root, entry), original, 'utf8')
      if (oldRuntime != null) await writeFile(runtimeFile, oldRuntime, 'utf8')
      if (publicRuntimeFile && oldPublicRuntime != null) await writeFile(publicRuntimeFile, oldPublicRuntime, 'utf8')
      throw error
    }
    return version
  })
  locks.set(root, operation)
  try { return await operation } finally { if (locks.get(root) === operation) locks.delete(root) }
}
