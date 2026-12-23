// The friendly "this needs the desktop app" prompt shown in the browser build in place of
// features that need Electron (live Chromium, local repositories, the MCP server, agents).
import '../renderer/inviteMembers.css'

export { DESKTOP_DOWNLOAD_URL } from '../renderer/platform'
import { DESKTOP_DOWNLOAD_URL } from '../renderer/platform'

/** Rejected by desktop-only calls. The prompt has already been shown, so callers need not alert. */
export class DesktopOnlyError extends Error {
  readonly desktopOnly = true
  constructor(message: string) {
    super(message)
    this.name = 'DesktopOnlyError'
  }
}

let open: HTMLElement | null = null
let lastMessage = ''
let lastShownAt = 0

/** Show the prompt (once at a time) and return the error a caller can reject with. */
export function desktopOnly(feature: string, detail?: string): DesktopOnlyError {
  const message = `${feature} needs the Scobe desktop app.`
  showPrompt(feature, detail || 'The browser version of Scobe can’t do this, because it needs your computer. Download the desktop app to use it.')
  lastMessage = message
  lastShownAt = Date.now()
  return new DesktopOnlyError(message)
}

function showPrompt(feature: string, detail: string): void {
  if (open) open.remove()
  const backdrop = document.createElement('div')
  backdrop.className = 'invite-backdrop'
  backdrop.setAttribute('data-chrome-overlay', '')
  const dialog = document.createElement('div')
  dialog.className = 'invite-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  const title = document.createElement('h2')
  title.id = 'scobe-desktop-only-title'
  title.textContent = `${feature} is in the desktop app`
  dialog.setAttribute('aria-labelledby', title.id)
  const body = document.createElement('p')
  body.className = 'invite-sub'
  body.textContent = detail
  const footer = document.createElement('footer')
  const later = document.createElement('button')
  later.type = 'button'
  later.className = 'invite-secondary'
  later.textContent = 'Not now'
  const download = document.createElement('button')
  download.type = 'button'
  download.className = 'invite-primary'
  download.textContent = 'Download Scobe'
  footer.append(later, download)
  dialog.append(title, body, footer)
  backdrop.append(dialog)
  const close = () => {
    backdrop.remove()
    window.removeEventListener('keydown', onKey, true)
    if (open === backdrop) open = null
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopImmediatePropagation()
    close()
  }
  later.onclick = close
  download.onclick = () => {
    window.open(DESKTOP_DOWNLOAD_URL, '_blank', 'noopener')
    close()
  }
  backdrop.addEventListener('pointerdown', event => { if (event.target === backdrop) close() })
  window.addEventListener('keydown', onKey, true)
  document.body.append(backdrop)
  open = backdrop
  download.focus()
}

/**
 * The renderer often alerts the error message of a failed call. The prompt already explained it,
 * so drop that duplicate alert, and keep desktop-only rejections out of the console as unhandled.
 */
export function installDesktopOnlyGuards(): void {
  const nativeAlert = window.alert.bind(window)
  window.alert = (message?: unknown) => {
    const text = String(message ?? '')
    if (Date.now() - lastShownAt < 4000 && (text === lastMessage || text.includes('needs the Scobe desktop app'))) return
    nativeAlert(text)
  }
  // The renderer asks for the prompt directly where a call alone can't tell (e.g. no MCP address).
  window.addEventListener('scobe:desktop-only', event => {
    const feature = (event as CustomEvent<unknown>).detail
    desktopOnly(typeof feature === 'string' && feature ? feature : 'This')
  })
  window.addEventListener('unhandledrejection', event => {
    if (event.reason instanceof DesktopOnlyError) event.preventDefault()
  })
}
