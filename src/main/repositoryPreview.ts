import { BrowserWindow, type WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { chromeHost } from './chrome'
import { SNAPSHOT_SCRIPT } from './snapshotScript'
import type { RenderedRepositoryComponent, SnapshotNode } from '../shared/snapshot'

const captureWorld = 1102
const componentLimit = 180
const captureTimeout = 55_000

const discover = String.raw`(function (scobe) {
  const found = [];
  const seen = new Set();
  const signatures = new Set();
  const mark = (node, name, key) => {
    if (!node || seen.has(node) || node.closest('.dsi-overlay,[data-vanta-snapshot]')) return;
    const box = node.getBoundingClientRect(), css = getComputedStyle(node);
    if (box.width < 8 || box.height < 8 || css.display === 'none' || css.visibility !== 'visible') return;
    if (scobe && (box.right <= 0 || box.bottom <= 0 || box.left >= innerWidth || box.top >= innerHeight)) return;
    if (found.length >= 180) return;
    const attr = 'data-scobe-import-' + found.length;
    node.setAttribute(attr, '');
    seen.add(node);
    found.push({ selector: '[' + attr + ']', attr, name, key, x: Math.max(0, box.left), y: Math.max(0, box.top), width: Math.min(innerWidth, box.right) - Math.max(0, box.left), height: Math.min(innerHeight, box.bottom) - Math.max(0, box.top) });
  };
  if (scobe) {
    for (const [selector, name, key] of [
      ['.canvas-toolbar', 'Canvas Toolbar', 'canvas-toolbar'],
      ['.leftbar-rail', 'Sidebar Navigation', 'sidebar-navigation'],
      ['.leftbar-panel-inner', 'Left Sidebar', 'left-sidebar'],
      ['.rightbar-inner', 'Right Sidebar', 'right-sidebar'],
      ['.file-tabs', 'File Tabs', 'file-tabs']
    ]) mark(document.querySelector(selector), name, key);
  }
  const area = scobe ? document.querySelector('.canvas-toolbar-shell') || document.querySelector('.canvas-toolbar') : document;
  const selectors = scobe ? 'button,svg' : '[data-component],[data-testid],[role=toolbar],[role=menubar],[role=menu],[role=tablist],header,nav,aside,dialog,[class*=card],[class*=toolbar],[class*=sidebar],[class*=avatar],[class*=badge],[class*=chip],[class*=alert],[class*=toast],[class*=accordion],[class*=pagination],[class*=tooltip],[role=checkbox],[role=radio],[role=switch],[role=progressbar],form,table,ul,details,button,input,select,textarea,svg';
  for (const node of area?.querySelectorAll(selectors) || []) {
    const tag = node.tagName.toLowerCase();
    if (!node.hasAttribute('data-component') && !node.hasAttribute('data-testid') &&
        /^(cards|card-grid|card-list|cards-grid|cards-list)$/.test([...node.classList].join(' '))) continue;
    const role = node.getAttribute('role');
    const marker = node.getAttribute('data-component') || node.getAttribute('data-testid');
    const classes = [...node.classList].filter((value) => /card|sidebar|toolbar|menu|button|avatar|badge|chip|alert|toast|accordion|pagination|tooltip|icon|input|radio|checkbox|switch/i.test(value)).slice(0, 3).join(' ');
    
    const label = node.getAttribute('aria-label') || node.getAttribute('title') || node.getAttribute('placeholder') ||
      (tag === 'svg' ? node.closest('button')?.getAttribute('aria-label') || node.closest('button')?.getAttribute('title') || [...node.classList].find(c => /^(lucide|icon|heroicon)-/.test(c)) : '') ||
      (/^(button|input|select)$/.test(tag) ? node.textContent.trim() : '');
    const css = getComputedStyle(node);
    const signature = [tag, marker, role, classes, label, node.getAttribute('type'), node.getAttribute('aria-checked'), node.hasAttribute('disabled'), css.backgroundColor, css.color, css.borderRadius, Math.round(node.getBoundingClientRect().width), tag === 'svg' ? node.innerHTML.slice(0, 1800) : ''].join(':');
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    const name = (label || marker || role || classes.split(' ')[0] || tag).replace(/[-_]+/g, ' ').slice(0, 64);
    mark(node, name, signature);
  }
  return found;
})`

type Candidate = { selector: string; attr: string; name: string; key: string; x: number; y: number; width: number; height: number }

async function capture(wc: WebContents, scobe: boolean, onFirst?: (components: RenderedRepositoryComponent[]) => void): Promise<RenderedRepositoryComponent[]> {
  const run = <T>(code: string) => wc.executeJavaScriptInIsolatedWorld(captureWorld, [{ code }]) as Promise<T>
  const candidates = await run<Candidate[]>(`${discover}(${scobe})`)
  const result: RenderedRepositoryComponent[] = []
  const started = Date.now()
  try {
    if (!candidates.length) return result
    await run(SNAPSHOT_SCRIPT)
    const captureBatch = (selection: Candidate[]) => run<{ components: RenderedRepositoryComponent[]; cssWidth: number; cssHeight: number }>(`(async () => {
      const components = [];
      for (const candidate of ${JSON.stringify(selection)}) {
        if (Date.now() - ${started} > ${captureTimeout}) break;
        const captured = await window.__vantaSnapshot.captureSelector(candidate.selector, false, true);
        if (captured.status === 'ready' && captured.tree) {
          components.push({ key: candidate.key, name: candidate.name, tree: captured.tree });
        }
      }
      return { components, cssWidth: innerWidth, cssHeight: innerHeight };
    })()`)
    const first = await captureBatch(candidates.slice(0, 2))
    if (first.components.length) onFirst?.(first.components)
    const batch = { ...first, components: [...first.components] }
    for (let offset = 2; offset < Math.min(candidates.length, componentLimit); offset += 8) {
      if (Date.now() - started > captureTimeout) break
      const next = await captureBatch(candidates.slice(offset, offset + 8))
      batch.components.push(...next.components)
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    if (batch.components.length) {
      const tree: SnapshotNode = {
        kind: 'frame', tag: 'div', name: 'Repository capture', x: 0, y: 0,
        width: batch.cssWidth, height: batch.cssHeight,
        children: batch.components.map((component) => component.tree)
      }
      await chromeHost.resolveSnapshotAssets(wc, tree, batch.cssWidth, batch.cssHeight)
    }
    return batch.components
  } finally {
    if (!wc.isDestroyed()) await run(`for (const attr of ${JSON.stringify(candidates.map((c) => c.attr))}) {
      document.querySelector('[' + attr + ']')?.removeAttribute(attr);
    }`).catch(() => undefined)
  }
}

const isWebUrl = (url: string) => {
  try {
    const parsed = new URL(url)
    return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch { return false }
}

export async function captureRepositoryPreview(sender: WebContents, previewUrl?: string, onFirst?: (components: RenderedRepositoryComponent[]) => void) {
  if (!previewUrl) {
    const components = await capture(sender, true, onFirst)
    await sender.executeJavaScriptInIsolatedWorld(captureWorld, [{ code: SNAPSHOT_SCRIPT }])
    const page = await sender.executeJavaScriptInIsolatedWorld(captureWorld, [{ code:
      "window.__vantaSnapshot.captureSelector('.app', false, true, '.world,[data-node-id]')" }]) as { tree?: SnapshotNode; cssWidth: number; cssHeight: number }
    if (page.tree) {
      await chromeHost.resolveSnapshotAssets(sender, page.tree, page.cssWidth, page.cssHeight)
      components.push({ key: 'template:scobe-editor:Desktop', name: 'Editor — Desktop', kind: 'template',
        pageName: 'Editor', viewport: 'Desktop', tree: page.tree })
    }
    return components
  }
  if (!isWebUrl(previewUrl)) throw new Error('Enter an HTTP or HTTPS URL for the running application.')
  const preview = new BrowserWindow({
    show: false, width: 1440, height: 1000,
    webPreferences: {
      partition: `scobe-repository-preview-${randomUUID()}`, sandbox: true,
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  })
  preview.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (event: Electron.Event, target: string) => { if (!isWebUrl(target)) event.preventDefault() }
  preview.webContents.on('will-redirect', guard)
  preview.webContents.on('will-navigate', guard)
  preview.webContents.session.on('will-download', (event) => event.preventDefault())
  preview.webContents.session.setPermissionRequestHandler((_wc, _permission, answer) => answer(false))
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const all: RenderedRepositoryComponent[] = []
    const seen = new Set<string>()
    let capturedNodes = 0
    const nodeCount = (root: SnapshotNode) => { let count = 0; const pending = [root]; while (pending.length) { const n = pending.pop()!; count++; pending.push(...(n.children || [])) }; return count }
    const run = <T>(code: string) => preview.webContents.executeJavaScriptInIsolatedWorld(captureWorld, [{ code }]) as Promise<T>
    const loadAndCapture = async () => {
      let origin = new URL(previewUrl).origin
      await preview.loadURL(previewUrl)
      await new Promise(resolve => setTimeout(resolve, 500))
      // A dev server often redirects between loopback names or ports (127.0.0.1 → localhost:3000,
      // say, from an auth library's configured URL). That is still the same app, so follow it.
      const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)
      const landed = new URL(preview.webContents.getURL() || previewUrl)
      if (landed.origin !== origin && loopback(landed.hostname) && loopback(new URL(previewUrl).hostname)) origin = landed.origin
      const routes = await run<string[]>(`[...new Set([...document.querySelectorAll(document.querySelector('nav a[href],header a[href],aside a[href]') ? 'nav a[href],header a[href],aside a[href]' : 'main a[href]')].map(a => a.href).filter(href => {
        try {
          const url = new URL(href);
          return url.origin === location.origin && !url.search && !url.hash &&
            !/logout|signout|delete|remove|checkout|download|unsubscribe|\\.(pdf|zip|png|jpg|svg)$/i.test(url.pathname);
        } catch { return false; }
      }))].sort((a,b) => new URL(a).pathname.split('/').filter(Boolean).length - new URL(b).pathname.split('/').filter(Boolean).length).slice(0, 4)`)
      const pages = [...new Set([previewUrl, ...routes])].slice(0, 4)
      const started = Date.now()
      for (const [pageIndex, url] of pages.entries()) {
        if (Date.now() - started > 180_000 || capturedNodes >= 60000) break
        try {
          preview.setContentSize(1440, 1000)
          if (pageIndex) await preview.loadURL(url)
          const at = new URL(preview.webContents.getURL())
          if (at.origin !== origin) throw new Error(`The app sent the preview to ${at.host} instead of showing its own page, so there was nothing to capture. This usually means it needs a sign-in or an environment setting (like an auth URL) to run locally.`)
          await new Promise(resolve => setTimeout(resolve, 400))
          const pageName = await run<string>(`(document.querySelector('h1')?.textContent?.trim() || document.title || location.pathname).slice(0, 80)`)
          for (const viewport of [{ name: 'Desktop' as const, width: 1440, height: 1000 },
            { name: 'Tablet' as const, width: 768, height: 1024 }, { name: 'Mobile' as const, width: 390, height: 844 }]) {
            if (Date.now() - started > 180_000 || all.filter(c => c.kind !== 'template').length >= 600) break
            preview.setContentSize(viewport.width, viewport.height)
            await new Promise(resolve => setTimeout(resolve, 250))
            const fits = await run<boolean>('document.documentElement.scrollWidth <= innerWidth + 24')
            if (viewport.name !== 'Desktop' && !fits) continue
            const components = await capture(preview.webContents, false,
              !all.length ? first => onFirst?.(first.map(c => ({ ...c, key: c.key + ':Desktop', viewport: 'Desktop' }))) : undefined)
            for (const component of components) {
              const key = component.key + ':' + viewport.name
              if (seen.has(key)) continue
              const size = nodeCount(component.tree)
              if (capturedNodes + size > 60000) continue
              capturedNodes += size
              seen.add(key)
              all.push({ ...component, key, name: component.name + ' — ' + viewport.name, viewport: viewport.name, pageName })
              if (all.filter(c => c.kind !== 'template').length >= 600) break
            }
            await run(SNAPSHOT_SCRIPT)
            const page = await run<{ tree?: SnapshotNode }>(`window.__vantaSnapshot.captureSelector('body', false, true)`)
            if (page.tree && capturedNodes + nodeCount(page.tree) <= 60000) {
              capturedNodes += nodeCount(page.tree)
              const size = await run<{ width: number; height: number }>('({width:innerWidth,height:Math.min(12000,Math.max(innerHeight,document.documentElement.scrollHeight))})')
              page.tree.width = size.width
              page.tree.height = size.height
              await chromeHost.resolveSnapshotAssets(preview.webContents, page.tree, viewport.width, viewport.height)
              all.push({ key: 'template:' + new URL(url).pathname + ':' + viewport.name, name: pageName + ' — ' + viewport.name,
                kind: 'template', pageName, viewport: viewport.name, tree: page.tree })
            }
            onFirst?.([...all])
          }
        } catch (error) {
          if (!all.length && pageIndex === 0) throw error
          // A broken route must not discard components captured on earlier pages.
        }
      }
      return all
    }
    return await Promise.race([
      loadAndCapture(),
      new Promise<RenderedRepositoryComponent[]>((resolve, reject) => { timer = setTimeout(() => all.length ? resolve(all) : reject(new Error('Timed out capturing the application preview.')), 200_000) })
    ])
  } finally {
    if (timer) clearTimeout(timer)
    if (!preview.isDestroyed()) preview.destroy()
  }
}

