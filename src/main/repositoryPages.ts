import { BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { pagePath, type RepositoryPage, type RepositoryPageCatalog } from '../shared/repositoryPages'

/** Read navigation links only; never click controls or submit forms. */
export async function discoverRepositoryPages(base: string, onPage?: (page: RepositoryPage) => void): Promise<RepositoryPageCatalog> {
  const origin = new URL(base).origin
  const view = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `repo-pages-${randomUUID()}` } })
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.webContents.session.setPermissionRequestHandler((_wc, _permission, answer) => answer(false))
  view.webContents.session.on('will-download', event => event.preventDefault())
  const guard = (event: Electron.Event, url: string) => { if (new URL(url).origin !== origin) event.preventDefault() }
  view.webContents.on('will-navigate', guard)
  view.webContents.on('will-redirect', guard)
  const result: RepositoryPageCatalog = { pages: [], skipped: [], limited: false }
  const queue = [pagePath(base, base) || '/'], seen = new Set(queue)
  const started = Date.now()
  try {
    while (queue.length && result.pages.length < 200 && Date.now() - started < 180000) {
      const path = queue.shift()!
      // The first page can take a while on a cold dev server (it bundles dependencies on first load).
      const first = !result.pages.length && !result.skipped.length
      let timeout: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([view.loadURL(origin + path), new Promise<never>((_, reject) => { timeout = setTimeout(() => { view.webContents.stop(); reject(new Error('Timed out')) }, first ? 60000 : 12000) })])
        clearTimeout(timeout)
        await new Promise(resolve => setTimeout(resolve, 250))
        if (pagePath(view.webContents.getURL(), base) !== path) { result.skipped.push(path); continue }
        const info = await view.webContents.executeJavaScript(`({name:(document.querySelector('h1')?.textContent?.trim()||document.title||location.pathname).slice(0,100),links:[...document.querySelectorAll('a[href]')].map(a=>a.href)})`) as { name: string; links: string[] }
        const links = [...new Set(info.links.map(href => pagePath(href, base)).filter((value): value is string => !!value))]
        const thumbnail = (await view.webContents.capturePage()).resize({ width: 400 }).toDataURL()
        const segment = path.split('/').filter(Boolean)[0]
        result.pages.push({ path, name: info.name, category: segment ? segment.replace(/[-_]/g, ' ') : 'Home', thumbnail, links })
        onPage?.(result.pages.at(-1)!)
        for (const link of links) if (!seen.has(link)) { seen.add(link); queue.push(link) }
      } catch (error) { result.skipped.push(`${path}: ${error instanceof Error ? error.message : 'Capture failed'}`) } finally { clearTimeout(timeout) }
    }
    result.limited = queue.length > 0
    return result
  } finally { view.destroy() }
}
