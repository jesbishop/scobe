import type { WebContents } from 'electron'

export async function reloadRepositoryPage(contents: WebContents, options: {attempts?: number; delayMs?: number; timeoutMs?: number} = {}) {
  const attempts = options.attempts ?? 5
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        let status = 0
        const navigate = (_event: unknown, _url: string, code: number) => { status = code }
        const finish = () => {
          cleanup()
          if (status >= 200 && status < 400) resolve()
          else reject(new Error(`The live page returned ${status || 'no successful response'}.`))
        }
        const fail = (_event: unknown, code: number, description: string, _url: string, mainFrame: boolean) => {
          if (!mainFrame || code === -3) return
          cleanup(); reject(new Error(description))
        }
        const timer = setTimeout(() => { cleanup(); reject(new Error('The live page reload timed out.')) }, options.timeoutMs ?? 15000)
        const cleanup = () => {
          clearTimeout(timer)
          contents.removeListener('did-navigate', navigate)
          contents.removeListener('did-finish-load', finish)
          contents.removeListener('did-fail-load', fail)
        }
        contents.on('did-navigate', navigate)
        contents.once('did-finish-load', finish)
        contents.on('did-fail-load', fail)
        try { contents.reloadIgnoringCache() } catch (error) { cleanup(); reject(error) }
      })
      return
    } catch (error) {
      lastError = error
      if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, options.delayMs ?? 1000))
    }
  }
  throw new Error(`Code was saved, but the live page could not reopen. ${lastError instanceof Error ? lastError.message : String(lastError)} Your design edits are preserved; retry Build when the preview is ready.`)
}
