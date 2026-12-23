// Live browsers for the browser build: each canvas tab is an <iframe> laid over the canvas at the
// rectangle the renderer reports through syncLayout (the desktop app places a Chromium view there).
// Many sites refuse to be framed, so those show a note with a way out instead of an error page.
import type { LayoutSyncItem } from '../shared/types'
import { DESKTOP_DOWNLOAD_URL } from './desktopOnly'

/** Sites known to refuse framing (X-Frame-Options / frame-ancestors). */
const BLOCKS_FRAMING = /(^|\.)(google\.[a-z.]+|youtube\.com|github\.com|gitlab\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|linkedin\.com|amazon\.[a-z.]+|apple\.com|microsoft\.com|bing\.com|duckduckgo\.com|reddit\.com|netflix\.com|stripe\.com|figma\.com|notion\.so|vercel\.com|openai\.com|chatgpt\.com|anthropic\.com|claude\.ai|stackoverflow\.com|paypal\.com|dribbble\.com|behance\.net|medium\.com|tiktok\.com|pinterest\.com|yahoo\.com|ebay\.com|airbnb\.com|spotify\.com|slack\.com|discord\.com|whatsapp\.com|zoom\.us|dropbox\.com|framer\.com)$/i

type LivePage = {
  id: string
  host: HTMLDivElement
  frame: HTMLIFrameElement | null
  note: HTMLDivElement | null
  url: string
  onLoad: () => void
}

let layer: HTMLDivElement | null = null
const pages = new Map<string, LivePage>()
let clickThrough = false

function ensureLayer(): HTMLDivElement {
  if (layer?.isConnected) return layer
  layer = document.createElement('div')
  layer.className = 'scobe-web-live-layer'
  document.body.append(layer)
  return layer
}

export function framingBlocked(url: string): boolean {
  try {
    const parsed = new URL(url)
    return BLOCKS_FRAMING.test(parsed.hostname)
  } catch {
    return false
  }
}

/** YouTube's `t` / `start` values ("90", "1m30s", "1h2m3s") as seconds. */
function seconds(value: string | null): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  return match ? Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0) : 0
}

/**
 * Some sites that refuse framing offer an embeddable player for the same content. The tab keeps
 * the address the person typed; only the frame loads the embed. Returns null when there is none.
 */
export function embedUrl(url: string): string | null {
  let parsed: URL
  try { parsed = new URL(url) } catch { return null }
  const host = parsed.hostname.replace(/^(www|m|music)\./, '')
  const parts = parsed.pathname.split('/').filter(Boolean)

  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? parts[0]
      : parts[0] === 'watch' ? parsed.searchParams.get('v')
      : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) ? parts[1]
      : null
    const list = parsed.searchParams.get('list')
    if (id && /^[\w-]{6,}$/.test(id)) {
      const params = new URLSearchParams()
      const start = seconds(parsed.searchParams.get('t') || parsed.searchParams.get('start'))
      if (start) params.set('start', String(start))
      if (list) params.set('list', list)
      const query = params.toString()
      return `https://www.youtube-nocookie.com/embed/${id}${query ? `?${query}` : ''}`
    }
    if (list && /^[\w-]+$/.test(list)) return `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`
    return null
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = parts.find(part => /^\d+$/.test(part))
    if (!id) return null
    // Unlisted videos carry a hash as the next path segment (vimeo.com/123/abc123).
    const next = parts[parts.indexOf(id) + 1]
    const hash = parsed.searchParams.get('h') || (next && /^[0-9a-f]{6,}$/i.test(next) ? next : '')
    return `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ''}`
  }

  const isMaps = (/^google\.[a-z.]+$/.test(host) && parts[0] === 'maps') || /^maps\.google\.[a-z.]+$/.test(host)
  if (isMaps) {
    if (parsed.searchParams.get('output') === 'embed') return url
    const path = parsed.pathname
    const at = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/)
    const place = path.match(/\/maps\/(?:place|search)\/([^/]+)/)
    const query = parsed.searchParams.get('q') || parsed.searchParams.get('query')
      || (place ? decodeURIComponent(place[1].replace(/\+/g, ' ')) : '')
      || (at ? `${at[1]},${at[2]}` : '')
    const params = new URLSearchParams({ output: 'embed' })
    if (query) params.set('q', query)
    else if (at) params.set('ll', `${at[1]},${at[2]}`)
    if (at?.[3]) params.set('z', String(Math.round(Number(at[3]))))
    return `https://maps.google.com/maps?${params}`
  }
  return null
}

export function embeddable(url: string): boolean {
  return /^https?:\/\//i.test(url) && (!framingBlocked(url) || embedUrl(url) !== null)
}

function blockedNote(url: string): HTMLDivElement {
  const note = document.createElement('div')
  note.className = 'scobe-web-live-note'
  let host = url
  try { host = new URL(url).hostname.replace(/^www\./, '') } catch { /* keep the raw text */ }
  const blank = !url || url === 'about:blank'
  const title = document.createElement('strong')
  title.textContent = blank ? 'Type an address to open a site' : `${host} can’t open inside another site`
  const body = document.createElement('p')
  const hint = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/i.test(host) ? ' A link to a single video does play here.'
    : /^google\./i.test(host) ? ' A Google Maps link does open here.' : ''
  body.textContent = blank
    ? 'Sites that allow embedding load right here. Others need the Scobe desktop app, which runs a real browser on the canvas.'
    : `This site blocks embedding, so the browser version of Scobe can’t show it live.${hint} Open it in a new tab, or use the Scobe desktop app for a real browser on the canvas.`
  const actions = document.createElement('div')
  if (!blank) {
    const visit = document.createElement('a')
    visit.href = url
    visit.target = '_blank'
    visit.rel = 'noopener noreferrer'
    visit.textContent = 'Open in new tab'
    actions.append(visit)
  }
  const desktop = document.createElement('a')
  desktop.href = DESKTOP_DOWNLOAD_URL
  desktop.target = '_blank'
  desktop.rel = 'noopener'
  desktop.textContent = 'Get the desktop app'
  actions.append(desktop)
  note.append(title, body, actions)
  return note
}

/** Create or reuse the live page for a tab and point it at a URL. */
export function showPage(id: string, url: string, onLoad: () => void): void {
  let page = pages.get(id)
  if (!page) {
    const host = document.createElement('div')
    host.className = 'scobe-web-live-page'
    host.dataset.pageId = id
    host.style.display = 'none'
    ensureLayer().append(host)
    page = { id, host, frame: null, note: null, url: '', onLoad }
    pages.set(id, page)
  }
  page.onLoad = onLoad
  if (page.url === url && (page.frame || page.note)) return
  page.url = url
  page.frame?.remove()
  page.note?.remove()
  page.frame = null
  page.note = null
  if (embeddable(url)) {
    const frame = document.createElement('iframe')
    frame.className = 'scobe-web-live-frame'
    // Framed sites stay on their own origin; they cannot reach Scobe's storage.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads')
    frame.setAttribute('allow', 'clipboard-write; fullscreen')
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.addEventListener('load', () => page!.onLoad())
    frame.src = embedUrl(url) || url
    frame.style.pointerEvents = clickThrough ? 'none' : 'auto'
    page.host.append(frame)
    page.frame = frame
  } else {
    page.note = blockedNote(url)
    page.host.append(page.note)
    queueMicrotask(() => page!.onLoad())
  }
}

export function reloadPage(id: string): void {
  const page = pages.get(id)
  if (!page?.frame) return
  const src = page.frame.src
  page.frame.src = 'about:blank'
  page.frame.src = src
}

export function removePage(id: string): void {
  const page = pages.get(id)
  if (!page) return
  page.host.remove()
  pages.delete(id)
}

export function hasPage(id: string): boolean {
  return pages.has(id)
}

export function focusPage(id: string): void {
  pages.get(id)?.frame?.focus()
}

export function setClickThrough(enabled: boolean): void {
  clickThrough = enabled
  for (const page of pages.values()) {
    if (page.frame) page.frame.style.pointerEvents = enabled ? 'none' : 'auto'
  }
}

/** Place each page where the renderer cut its hole: crop to `clip`, scale the viewport into `hole`. */
export function syncLayout(items: LayoutSyncItem[]): void {
  const seen = new Set<string>()
  for (const item of items) {
    const page = pages.get(item.id)
    if (!page) continue
    seen.add(item.id)
    const { hole, clip } = item
    const show = item.visible && clip.width > 2 && clip.height > 2 && hole.width > 2 && hole.height > 2
    if (!show) {
      page.host.style.display = 'none'
      continue
    }
    const scale = hole.width / Math.max(1, item.viewport.width)
    const style = page.host.style
    style.display = 'block'
    style.left = `${Math.round(clip.x)}px`
    style.top = `${Math.round(clip.y)}px`
    style.width = `${Math.max(1, Math.round(clip.width))}px`
    style.height = `${Math.max(1, Math.round(clip.height))}px`
    style.zIndex = String(Math.round(item.z) || 0)
    const inner = page.frame || page.note
    if (!inner) continue
    const innerStyle = inner.style
    innerStyle.left = `${Math.round(hole.x - clip.x)}px`
    innerStyle.top = `${Math.round(hole.y - clip.y)}px`
    innerStyle.width = `${Math.max(1, item.viewport.width)}px`
    innerStyle.height = `${Math.max(1, hole.height / Math.max(0.0001, scale))}px`
    innerStyle.transform = `scale(${scale})`
  }
  // Pages the renderer no longer lays out (another file, a closed panel) are hidden, as on desktop.
  for (const page of pages.values()) if (!seen.has(page.id)) page.host.style.display = 'none'
}
