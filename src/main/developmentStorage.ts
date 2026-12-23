import { BrowserWindow } from 'electron'
import { join } from 'node:path'

/** Move existing local-file preferences into a new local development origin once. */
export async function prepareDevelopmentStorage(url: string): Promise<void> {
  const parsed = new URL(url)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) return
  const bridge = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } })
  try {
    const storagePage = new URL('/scobe-storage.html', parsed).href
    await bridge.loadURL(storagePage)
    const imported = await bridge.webContents.executeJavaScript("localStorage.getItem('scobe:development-storage-imported') === '1'")
    if (imported) return
    // No preload is installed: the temporary pages cannot invoke Scobe IPC.
    await bridge.loadFile(join(__dirname, '../renderer/index.html'))
    const entries = await bridge.webContents.executeJavaScript('Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)]))') as Record<string, string>
    await bridge.loadURL(storagePage)
    await bridge.webContents.executeJavaScript(`(() => {
      const entries = ${JSON.stringify(entries)};
      if (localStorage.getItem('scobe:development-storage-imported')) return;
      for (const [key, value] of Object.entries(entries)) {
        if (localStorage.getItem(key) === null && typeof value === 'string') localStorage.setItem(key, value);
      }
      localStorage.setItem('scobe:development-storage-imported', '1');
    })()`)
  } finally { bridge.destroy() }
}
