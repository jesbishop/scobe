// Snapshot for pasted HTML in the browser build: render the markup in an off-screen same-origin
// frame and run the same Snapshot script the desktop app injects into live pages. The frame
// inherits Scobe's Content-Security-Policy, so scripts in the pasted markup do not run.
import type { SnapshotNode } from '../shared/snapshot'

type SnapshotApi = { capturePage: () => void; consume: () => { status?: string; tree?: SnapshotNode; message?: string } | null }

const WIDTH = 1280

export function looksLikeHtml(text: string): boolean {
  const trimmed = text.trim()
  return trimmed.length > 6 && /^<(!doctype|html|head|body|[a-z][\w-]*)[\s>/]/i.test(trimmed) && /<\/[a-z][\w-]*>|\/>\s*$/i.test(trimmed)
}

export async function snapshotHtml(html: string): Promise<SnapshotNode> {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = `position:fixed;left:-${WIDTH * 4}px;top:0;width:${WIDTH}px;height:800px;border:0;visibility:visible;pointer-events:none;`
  const script = `<script src="${import.meta.env.BASE_URL}scobe-snapshot.js"></script>`
  const page = /<html[\s>]/i.test(html)
    ? (/<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${script}</body>`) : html + script)
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${html}${script}</body></html>`
  const loaded = new Promise<void>(resolve => frame.addEventListener('load', () => resolve(), { once: true }))
  frame.srcdoc = page
  document.body.append(frame)
  try {
    await loaded
    const win = frame.contentWindow as (Window & { __vantaSnapshot?: SnapshotApi }) | null
    const doc = frame.contentDocument
    if (!win || !doc) throw new Error('The pasted HTML could not be rendered.')
    await Promise.race([doc.fonts?.ready, new Promise(resolve => setTimeout(resolve, 1500))])
    const height = Math.min(8000, Math.max(200, doc.documentElement.scrollHeight))
    frame.style.height = `${height}px`
    const deadline = Date.now() + 5000
    while (!win.__vantaSnapshot && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50))
    if (!win.__vantaSnapshot) throw new Error('Snapshot could not start for the pasted HTML.')
    win.__vantaSnapshot.capturePage()
    const until = Date.now() + 60_000
    while (Date.now() < until) {
      const result = win.__vantaSnapshot.consume()
      if (result?.status && result.status !== 'pending') {
        if (result.status !== 'ready' || !result.tree) throw new Error(result.message || 'The pasted HTML had nothing to snapshot.')
        return result.tree
      }
      await new Promise(resolve => setTimeout(resolve, 120))
    }
    throw new Error('The snapshot did not finish.')
  } finally {
    frame.remove()
  }
}
