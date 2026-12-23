// The browser build's `window.vanta`: the same API the Electron preload exposes, implemented with
// browser storage and iframes. Desktop-only features answer with a friendly prompt instead.
import type { VantaApi } from '../preload/index'
import type { AgentEvent, BrowserFrame, BrowserTab, BuildUiEvent, Camera, ChromeStatus, DesignNode, DesignPage, InspectInfo, PageState, Workspace } from '../shared/types'
import { DEFAULT_PAGE, DEFAULT_URL, DEFAULT_VIEWPORT, NEW_TAB_URL } from '../shared/types'
import type { SnapshotEvent } from '../shared/snapshot'
import type { AgentMcpLinkStatus, McpAgentId } from '../shared/codingAgents'
import { syncComponentInstances } from '../shared/componentInstances'
import { reflowAutoLayout } from '../shared/layoutEngine'
import { DesktopOnlyError, desktopOnly, installDesktopOnlyGuards } from './desktopOnly'
import * as live from './livePages'
import { OpenFiles } from '../shared/openFiles'
import { listKeys, readValue, removeValue, writeValue } from './store'
import { importLocal, importRepository, listGitLabRepositories, listGithubRepositories } from './repoImport'
import { looksLikeHtml, snapshotHtml } from './htmlSnapshot'

// ---------- Events ----------

type Listener<T> = (value: T) => void
function channel<T>() {
  const listeners = new Set<Listener<T>>()
  return {
    on(handler: Listener<T>) {
      listeners.add(handler)
      return () => { listeners.delete(handler) }
    },
    emit(value: T) {
      for (const handler of [...listeners]) {
        try { handler(value) } catch (error) { console.error(error) }
      }
    }
  }
}

const events = {
  browsers: channel<BrowserFrame[]>(),
  status: channel<ChromeStatus>(),
  needLayout: channel<void>(),
  workspace: channel<Workspace>(),
  saveState: channel<string>(),
  inspect: channel<InspectInfo | null>(),
  snapshot: channel<SnapshotEvent>(),
  agent: channel<AgentEvent>(),
  design: channel<DesignNode[]>(),
  build: channel<BuildUiEvent>()
}

const noop = () => () => {}

// ---------- Workspace (saved in IndexedDB) ----------

const WORKSPACE_KEY = 'workspace'
/**
 * Live browsers on the canvas are off in the browser version: too many sites refuse to load in a
 * frame. The iframe support in livePages.ts stays, so turning this on brings them back.
 */
const LIVE_BROWSERS = false
let camera: Camera = { x: 0, y: 0, zoom: 1 }
let design: DesignNode[] = []
let pages: DesignPage[] = [{ ...DEFAULT_PAGE }]
let activePageId = DEFAULT_PAGE.id
const frames = new Map<string, BrowserFrame>()
/** Per-tab history, since a cross-origin frame's own history can't be read. */
const histories = new Map<string, { entries: string[]; index: number }>()
const sidebarPages = new Map<string, PageState>()
/** Each open file has a record of its own beside the workspace, as in the desktop app. */
const FILE_KEY = 'file:'
const openFiles = new OpenFiles(
  {
    read: id => readValue(FILE_KEY + id),
    write: (id, doc) => writeValue(FILE_KEY + id, doc),
    remove: id => removeValue(FILE_KEY + id),
    list: async () => (await listKeys(FILE_KEY)).map(key => key.slice(FILE_KEY.length))
  },
  {
    get: () => ({ design, pages, activePageId }),
    set: content => { design = content.design; pages = content.pages; activePageId = content.activePageId }
  }
)

function workspaceSnapshot(): Workspace {
  return {
    version: 2,
    camera,
    browsers: [...frames.values()].map(frame => ({
      liveRepository: frame.liveRepository,
      id: frame.id,
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: frame.height,
      activeTabId: frame.activeTabId,
      tabs: frame.tabs.map(tab => ({ id: tab.id, url: tab.url }))
    })),
    design,
    pages,
    activePageId,
    ...openFiles.snapshot()
  }
}

let saveTimer: number | undefined
let saveWaitingSince = 0
let saveFailed = false
let saveChain: Promise<void> = Promise.resolve()
/** False until the saved work has been read, and for good if it can't be: saving then would wipe it. */
let canSave = false
function flushSave(): Promise<void> {
  if (saveTimer !== undefined) window.clearTimeout(saveTimer)
  saveTimer = undefined
  if (!canSave) return Promise.resolve()
  const snapshot = workspaceSnapshot(), files = openFiles.flush()
  files.catch(() => {}) // reported below
  const run = async () => {
    const results = await Promise.allSettled([files, writeValue(WORKSPACE_KEY, snapshot)])
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (failed) {
      console.error('[scobe web] save failed', failed.reason)
      const full = (failed.reason as DOMException | undefined)?.name === 'QuotaExceededError'
      events.saveState.emit(full ? 'Your browser’s storage is full, so Scobe can’t save your latest changes.' : 'Scobe can’t save your latest changes.')
      window.setTimeout(scheduleSave, 5000)
    } else if (saveFailed) events.saveState.emit('')
    saveFailed = Boolean(failed)
  }
  saveChain = saveChain.then(run, run)
  return saveChain
}
function scheduleSave(): void {
  if (saveTimer !== undefined) window.clearTimeout(saveTimer)
  else saveWaitingSince = Date.now()
  // The page is going away: there may be no later.
  if (document.visibilityState === 'hidden') { void flushSave(); return }
  saveTimer = window.setTimeout(() => void flushSave(), Math.max(0, Math.min(400, saveWaitingSince + 3000 - Date.now())))
}
window.addEventListener('pagehide', () => { if (saveTimer !== undefined) void flushSave() })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer !== undefined) void flushSave() })

const loaded: Promise<void> = (async () => {
  try {
    const saved = await readValue<Workspace>(WORKSPACE_KEY)
    await openFiles.restore(saved?.camera ? saved : null)
    canSave = true
    if (!saved?.camera) return
    camera = saved.camera
    // Browser frames saved before live browsers were turned off are dropped on the next save.
    for (const browser of LIVE_BROWSERS ? saved.browsers || [] : []) {
      const tabs = browser.tabs?.length ? browser.tabs : [{ id: browser.activeTabId || crypto.randomUUID(), url: DEFAULT_URL }]
      const frame: BrowserFrame = {
        liveRepository: browser.liveRepository,
        id: browser.id,
        x: browser.x,
        y: browser.y,
        width: browser.width,
        height: browser.height,
        activeTabId: browser.activeTabId || tabs[0].id,
        tabs: tabs.map(tab => emptyTab(tab.id, tab.url))
      }
      frames.set(frame.id, frame)
      for (const tab of frame.tabs) openTabPage(tab)
    }
  } catch (error) {
    console.error('[scobe web] could not load the saved workspace', error)
    if (!canSave) window.setTimeout(() => events.saveState.emit('Scobe couldn’t read your saved work, so it isn’t saving. Reload the page to try again.'), 1000)
  }
})()

// ---------- Live browsers (iframes) ----------

function titleFor(url: string): string {
  if (!url || url === NEW_TAB_URL) return 'New Tab'
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

function faviconFor(url: string): string {
  try {
    const parsed = new URL(url)
    return /^https?:$/.test(parsed.protocol) ? `${parsed.origin}/favicon.ico` : ''
  } catch {
    return ''
  }
}

function emptyTab(id: string, url: string): BrowserTab {
  return { id, url, title: titleFor(url), favicon: faviconFor(url), canGoBack: false, canGoForward: false, loading: live.embeddable(url) }
}

function findTab(id: string): { frame: BrowserFrame; tab: BrowserTab } | null {
  for (const frame of frames.values()) {
    const tab = frame.tabs.find(item => item.id === id)
    if (tab) return { frame, tab }
  }
  return null
}

function broadcastFrames(): void {
  events.browsers.emit([...frames.values()].map(frame => ({ ...frame, tabs: frame.tabs.map(tab => ({ ...tab })) })))
}

function needLayout(): void {
  requestAnimationFrame(() => events.needLayout.emit())
}

function updateTab(id: string, patch: Partial<BrowserTab>): void {
  const found = findTab(id)
  if (found) {
    Object.assign(found.tab, patch)
    broadcastFrames()
    return
  }
  const side = sidebarPages.get(id)
  if (side) Object.assign(side, patch)
}

function openTabPage(tab: { id: string; url: string }): void {
  if (!histories.has(tab.id)) histories.set(tab.id, { entries: [tab.url], index: 0 })
  live.showPage(tab.id, tab.url, () => updateTab(tab.id, { loading: false }))
}

function goTo(id: string, url: string, record: boolean): void {
  const history = histories.get(id) || { entries: [], index: -1 }
  if (record) {
    history.entries = [...history.entries.slice(0, history.index + 1), url]
    history.index = history.entries.length - 1
  }
  histories.set(id, history)
  updateTab(id, {
    url,
    title: titleFor(url),
    favicon: faviconFor(url),
    loading: live.embeddable(url),
    canGoBack: history.index > 0,
    canGoForward: history.index < history.entries.length - 1
  })
  live.showPage(id, url, () => updateTab(id, { loading: false }))
  scheduleSave()
}

function step(id: string, delta: number): void {
  const history = histories.get(id)
  if (!history) return
  const index = history.index + delta
  if (index < 0 || index >= history.entries.length) return
  history.index = index
  goTo(id, history.entries[index], false)
}

function createBrowser(input?: { url?: string; x?: number; y?: number; width?: number; height?: number }): BrowserFrame {
  const id = crypto.randomUUID()
  const tab = emptyTab(crypto.randomUUID(), input?.url || DEFAULT_URL)
  const frame: BrowserFrame = {
    id,
    x: input?.x ?? 80,
    y: input?.y ?? 80,
    width: input?.width ?? DEFAULT_VIEWPORT.width,
    height: input?.height ?? DEFAULT_VIEWPORT.height,
    activeTabId: tab.id,
    tabs: [tab]
  }
  frames.set(id, frame)
  openTabPage(tab)
  broadcastFrames()
  scheduleSave()
  needLayout()
  return frame
}

function closeWindow(id: string): void {
  const frame = frames.get(id)
  if (frame) {
    frames.delete(id)
    for (const tab of frame.tabs) {
      live.removePage(tab.id)
      histories.delete(tab.id)
    }
    broadcastFrames()
    scheduleSave()
  } else {
    live.removePage(id)
    sidebarPages.delete(id)
  }
  needLayout()
}

/** Things a live page can do in the desktop app that a cross-origin iframe can't. */
const liveOnly = (feature: string) => desktopOnly(feature, 'This needs a real browser on the canvas, which the Scobe desktop app has. In the browser version, sites load in a frame Scobe can’t look inside.')

// ---------- Pasted HTML → Snapshot ----------

function editableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  return !!element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName))
}

document.addEventListener('paste', event => {
  if (event.defaultPrevented || editableTarget(event.target) || editableTarget(document.activeElement)) return
  const text = event.clipboardData?.getData('text/plain') || ''
  if (!looksLikeHtml(text)) return
  event.preventDefault()
  const tabId = `web-html-${crypto.randomUUID()}`
  snapshotHtml(text).then(
    tree => events.snapshot.emit({ tabId, tree }),
    error => events.snapshot.emit({ tabId, error: error instanceof Error ? error.message : 'Snapshot failed' })
  )
})

// ---------- The API ----------

const mcpLink = (agentId: McpAgentId): AgentMcpLinkStatus => ({
  agentId,
  state: 'needs-setup',
  detail: 'Coding agents connect to Scobe through its MCP server, which runs in the Scobe desktop app.'
})

const desktopError = (feature: string, detail?: string) => Promise.reject(desktopOnly(feature, detail))

const api: VantaApi = {
  // Repositories run locally (npm install, a dev server) in the desktop app.
  repositoryPages: () => desktopError('Repository pages', 'Scobe runs your repository locally to find its pages, which needs the desktop app. You can still import a repository’s design system here.'),
  onRepositoryPage: noop,
  addRepositoryPage: () => desktopError('Repository pages'),
  onFlowStep: noop,
  flowRecording: () => desktopError('Flow recording'),
  forkRepositoryFrame: () => desktopError('Design branches'),
  captureColorSampler: () => desktopError('Color sampling'),
  applyRepositoryDesign: () => desktopError('Applying designs to a repository'),
  repositoryVersions: async () => [],
  restoreRepositoryVersion: () => desktopError('Repository versions'),
  openBranchFolder: () => desktopError('Opening a branch folder'),
  openRepositoryFrame: async () => {
    desktopOnly('Running a repository', 'Scobe installs and runs your repository on your computer to show it live on the canvas. Download the desktop app for that. You can still import a repository’s design system here.')
    return null
  },
  onLiveStatus: noop,
  getStatus: async () => ({ state: 'ready' }),
  getWorkspace: async () => {
    await loaded
    return workspaceSnapshot()
  },
  getBrowsers: async () => {
    await loaded
    return [...frames.values()]
  },
  createBrowser: async input => {
    if (!LIVE_BROWSERS) throw desktopOnly('Live browsers', 'Scobe’s desktop app opens real, live websites on the canvas, ready for Snapshot, inspect and measure. Download it to bring any site in.')
    return createBrowser(input)
  },
  createTab: async (windowId, url) => {
    const frame = frames.get(windowId)
    if (!frame) throw new Error('Window is not available')
    const tab = emptyTab(crypto.randomUUID(), url || NEW_TAB_URL)
    frame.tabs = [...frame.tabs, tab]
    frame.activeTabId = tab.id
    openTabPage(tab)
    broadcastFrames()
    scheduleSave()
    needLayout()
    return frame
  },
  activateTab: async (windowId, tabId) => {
    const frame = frames.get(windowId)
    if (!frame?.tabs.some(tab => tab.id === tabId)) return
    frame.activeTabId = tabId
    broadcastFrames()
    scheduleSave()
    needLayout()
  },
  closeTab: async (windowId, tabId) => {
    const frame = frames.get(windowId)
    if (!frame) return
    if (frame.tabs.length <= 1) return closeWindow(windowId)
    frame.tabs = frame.tabs.filter(tab => tab.id !== tabId)
    if (frame.activeTabId === tabId) frame.activeTabId = frame.tabs[frame.tabs.length - 1].id
    live.removePage(tabId)
    histories.delete(tabId)
    broadcastFrames()
    scheduleSave()
    needLayout()
  },
  closeBrowser: async id => closeWindow(id),
  navigate: async (id, url) => goTo(id, url, true),
  back: async id => step(id, -1),
  forward: async id => step(id, 1),
  reload: async id => {
    updateTab(id, { loading: live.embeddable(findTab(id)?.tab.url || '') })
    live.reloadPage(id)
  },
  focus: async id => live.focusPage(id),
  focusShell: async () => { window.focus() },
  setCamera: async next => {
    camera = next
    scheduleSave()
  },
  updateFrame: async patch => {
    const current = frames.get(patch.id)
    if (!current) return
    frames.set(patch.id, { ...current, ...patch, tabs: patch.tabs || current.tabs })
    scheduleSave()
  },
  setClickThrough: async enabled => live.setClickThrough(enabled),
  setTheme: async () => {},
  getChatBrowserStates: async () => [...sidebarPages.values()].filter(page => page.id.startsWith('vanta-chat-browser-')),
  openSidebarBrowser: async (id, url) => {
    if (!LIVE_BROWSERS) return
    sidebarPages.set(id, { id, windowId: id, url, title: titleFor(url), favicon: faviconFor(url), canGoBack: false, canGoForward: false, loading: live.embeddable(url), width: 0, height: 0 })
    if (!histories.has(id)) histories.set(id, { entries: [url], index: 0 })
    live.showPage(id, url, () => updateTab(id, { loading: false }))
    needLayout()
  },
  syncLayout: async items => live.syncLayout(items),
  setInspect: async id => {
    if (id) liveOnly('Inspecting a live site')
    events.inspect.emit(null)
  },
  setMesurer: async (id, mode) => {
    if (id && mode) liveOnly('Measuring a live site')
    events.inspect.emit(null)
  },
  setSnapshot: async id => {
    if (!id) return
    // An error (rather than a cancel) also clears the renderer's "Snapshotting page…" state; its
    // alert of the same message is dropped because the prompt already explained it.
    events.snapshot.emit({ tabId: id, error: liveOnly('Snapshot of a live site').message })
  },
  snapshotPage: async id => {
    events.snapshot.emit({ tabId: id, error: liveOnly('Snapshot of a live site').message })
  },
  extractStyleGuide: () => Promise.reject(liveOnly('Style guides from a live site')),
  getDesign: async () => {
    await loaded
    return design
  },
  setDesign: async (nodes, fileId) => {
    if (fileId && fileId !== openFiles.activeId) return design
    // Like the desktop app, the renderer's layout is kept as is (it already flowed these layers).
    design = Array.isArray(nodes) ? nodes : []
    scheduleSave()
    return design
  },
  addDesign: async node => {
    design = reflowAutoLayout(syncComponentInstances(design, [...design, node]))
    events.design.emit(design)
    scheduleSave()
    return design
  },
  activateFile: async (meta, content) => {
    await loaded
    openFiles.activate(meta, content).catch(() => {}) // flushSave reports it and tries again
    void flushSave()
  },
  saveFile: async (meta, content) => {
    await loaded
    openFiles.save(meta, content).catch(() => {})
    scheduleSave()
  },
  loadFile: id => openFiles.load(id),
  closeFile: async id => {
    await openFiles.close(id)
    scheduleSave()
  },
  setOpenFiles: async files => {
    await loaded
    openFiles.setFiles(files)
    scheduleSave()
  },
  onFlush: handler => {
    // Runs before the save listeners above, so an edit made a moment ago is included.
    const leaving = () => { if (document.visibilityState === 'hidden') handler() }
    window.addEventListener('pagehide', handler, true)
    document.addEventListener('visibilitychange', leaving, true)
    return () => {
      window.removeEventListener('pagehide', handler, true)
      document.removeEventListener('visibilitychange', leaving, true)
    }
  },
  onSaveState: handler => events.saveState.on(handler),
  screenshotBrowser: () => Promise.reject(liveOnly('Capturing a live site')),
  setPages: async (next, nextActive, fileId) => {
    if (fileId && fileId !== openFiles.activeId) return
    pages = Array.isArray(next) && next.length ? next : [{ ...DEFAULT_PAGE }]
    activePageId = pages.some(page => page.id === nextActive) ? nextActive : pages[0].id
    scheduleSave()
  },
  pickChatAttachments: async () => [],
  runAgent: async () => {
    desktopOnly('Chat with Scobe', 'The Scobe agent runs through the desktop app. Download it to chat, build and edit with AI.')
    events.agent.emit({ type: 'error', message: 'Chat with Scobe needs the Scobe desktop app.' })
  },
  cloudStatus: async () => ({ enabled: false, signedIn: false, email: '' }),
  cloudSendCode: () => desktopError('Scobe accounts'),
  cloudVerifyCode: () => desktopError('Scobe accounts'),
  cloudSignOut: async () => ({ enabled: false, signedIn: false, email: '' }),
  openInAgent: async (_target, prompt) => {
    try {
      await navigator.clipboard.writeText(prompt)
      return { opened: false, copied: 'prompt', message: 'Copied the prompt. Paste it into your coding agent.' }
    } catch {
      return { opened: false, copied: null, message: 'Opening coding agents needs the Scobe desktop app.' }
    }
  },
  sendTeamInvites: async emails => {
    desktopOnly('Team invites')
    return emails.map(email => ({ email, status: 'failed' as const }))
  },
  speechRealtimeToken: () => desktopError('Voice'),
  speechStatus: async () => ({ configured: false, managed: false }),
  speechKey: () => desktopError('Voice'),
  speechVoices: async () => [],
  speechCreate: () => desktopError('Voice'),
  agentStatus: async () => ({ configured: false }),
  onRpc: noop,
  agentSetKey: () => desktopError('Chat with Scobe'),
  getMcpStatus: async () => ({ running: false, url: '', port: 0 }),
  importDesignSystem: mode => importLocal(mode),
  // The import chat already says why it stopped, so this one rejects without the prompt.
  captureRepositoryPreview: () => Promise.reject(new DesktopOnlyError('Rendering your components needs the Scobe desktop app, which runs the repository. Your colors, type and spacing imported here.')),
  listGitLabRepositories: token => listGitLabRepositories(token),
  listGithubRepositories: token => listGithubRepositories(token),
  importDesignSystemGithub: input => importRepository(input),
  getAgentMcpLink: async agentId => mcpLink(agentId),
  connectAgentMcp: () => desktopError('Connecting coding agents', 'Coding agents work on your canvas through Scobe’s MCP server, which runs in the desktop app.'),
  disconnectAgentMcp: async agentId => ({ agentId, state: 'off' }),
  confirmCloudAgentMcp: async agentId => mcpLink(agentId),
  openRepositorySetupPopup: async provider => {
    const url = provider === 'github' ? 'https://github.com/settings/personal-access-tokens/new'
      : provider === 'gitlab' ? 'https://gitlab.com/-/user_settings/personal_access_tokens' : null
    if (!url) throw new Error('Unknown repository provider.')
    window.open(url, '_blank', 'noopener')
  },
  openExternal: async url => {
    if (/^(https?:|mailto:)/i.test(url)) window.open(url, '_blank', 'noopener')
  },
  jevStatus: async () => ({ configured: false, host: null }),
  jevSetKey: () => desktopError('Quick edits'),
  jevAsk: () => desktopError('Quick edits'),
  quiverStatus: async () => ({ configured: false }),
  quiverSetKey: () => desktopError('Create SVG'),
  quiverGenerateSvg: async () => ({ ok: false, error: 'Create SVG needs the Scobe desktop app.' }),
  quiverVectorizeSvg: async () => ({ ok: false, error: 'Vectorizing needs the Scobe desktop app.' }),
  quiverAbort: () => {},
  onQuiver: noop,
  transcriberStatus: async () => ({ state: 'error', model: '', error: 'Voice needs the Scobe desktop app.' }),
  warmTranscriber: async () => ({ state: 'error', model: '', error: 'Voice needs the Scobe desktop app.' }),
  transcribe: () => desktopError('Voice'),
  dictationStart: async () => ({ ok: false, error: 'Dictation needs the Scobe desktop app.' }),
  dictationStop: async () => {},
  onDictation: noop,
  onTranscriber: noop,
  removeBackgroundStatus: async () => ({ state: 'error', error: 'Removing backgrounds needs the Scobe desktop app.' }),
  warmRemoveBackground: async () => ({ state: 'error', error: 'Removing backgrounds needs the Scobe desktop app.' }),
  removeBackground: async () => {
    desktopOnly('Remove background')
    return { ok: false, error: 'Removing backgrounds needs the Scobe desktop app.' }
  },
  onRemoveBackgroundProgress: noop,
  onRemoveBackgroundStatus: noop,
  onBrowsers: handler => events.browsers.on(handler),
  onStatus: handler => events.status.on(handler),
  onNeedLayout: handler => events.needLayout.on(handler),
  onWorkspace: handler => events.workspace.on(handler),
  onInspect: handler => events.inspect.on(handler),
  onSnapshot: handler => events.snapshot.on(handler),
  onAgent: handler => events.agent.on(handler),
  onDesign: handler => events.design.on(handler),
  onBuild: handler => events.build.on(handler),
  onCanvasWheel: noop,
  onCanvasZoomKey: noop
}

// Without a desktop capture, the color sampler falls back to the browser's own EyeDropper.
delete (api as Partial<VantaApi>).captureColorSampler

export function installWebVanta(): void {
  installDesktopOnlyGuards()
  document.documentElement.dataset.scobeWeb = ''
  ;(window as Window & { vanta: VantaApi }).vanta = api
}

export { DesktopOnlyError }
