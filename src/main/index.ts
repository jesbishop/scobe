import {startFlow,stopFlow} from './flowRecording'
import { discoverRepositoryPages } from './repositoryPages'
import { copyRepositoryForDesign } from './repositoryDesignCopy'
import { buildRepositoryDesign, repositoryVersions, repositoryRuntime, type RepositoryPatch } from './repositoryDesignBuild'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile, cp, rm } from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { savedDependencyCache, withLocalPreview, withRepositoryDesignCopy, withRepositoryPreview, stopRepositoryPreviews, type RepositoryInput } from './repositoryRunner'
import { captureRepositoryPreview } from './repositoryPreview'
import { startPrototypeServer, prototypeIdFromUrl, prototypeRoot } from './prototypes'
import { openInAgent } from './agentLaunch'
import { prepareDevelopmentStorage } from './developmentStorage'
import { cloudStatus, sendSignInCode, verifySignInCode, signOutCloud, sendTeamInvites } from './cloudAi'
import { speechStatus, saveSpeechKey, speechVoices, createSpeech, speechRealtimeToken } from './chatSpeech'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, session, shell, systemPreferences } from 'electron'
import { collectDesignSystemFiles } from './designSystemScan'
import { cleanupGithubTemp, downloadGithubRepo, downloadGitLabRepo, githubSessionToken, listGithubRepositories, listGitLabRepositories } from './designSystemGithub'
import { join, relative, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromeHost } from './chrome'
import { addDesign, getDesign, onDesignChange, setDesign, storeRendererDesign } from './designStore'
import { fileStorage, loadWorkspace, saveWorkspace } from './workspace'
import { OpenFiles, type FileContent } from '../shared/openFiles'
import { loadEnv } from './env'
import { agentStatus, runAgent, setAgentKey } from './agent'
import { pickChatAttachments } from './chatAttachments'
import { askJev, jevStatus, setJevKey } from './jev'
import {
  generateSvgStream,
  quiverStatus,
  setQuiverKey,
  vectorizeSvgStream,
  type QuiverGenerateInput,
  type QuiverVectorizeInput
} from './quiver'
import { onDictation, startDictation, stopDictation } from './dictation'
import { onTranscriberStatus, transcribe, transcriberStatus, warmTranscriber } from './transcriber'
import {
  onRemoveBackgroundStatus,
  removeBackgroundStatus,
  removeImageBackground,
  warmRemoveBackground
} from './removeBackground'
import type { JevQuestions } from '../shared/jev'
import { emitBuild, onBuildEvent, type BuildEvent } from './buildBus'
import { startVantaMcp, stopVantaMcp, isVantaMcpRunning, VANTA_MCP_URL, VANTA_MCP_PORT } from './mcpServer'
import {
  confirmCloudAgentMcp,
  connectAgentMcp,
  disconnectAgentMcp,
  getAgentMcpLinkStatus
} from './mcpClientInstall'
import { ensureMcpTunnel, getTunnelError, hasNamedTunnel, stopMcpTunnel } from './mcpTunnel'
import { installScobeCli } from './mcpCli'
import type { CanvasToolContext, RenderedNode } from './canvasTools'
import { callRenderer, initRendererRpc } from './rendererRpc'
import { startAutoUpdates } from './updater'
import type { McpAgentId } from '../shared/codingAgents'
import {
  DEFAULT_PAGE,
  DEFAULT_URL,
  DEFAULT_VIEWPORT,
  NEW_TAB_URL,
  type AgentEvent,
  type BrowserFrame,
  type BrowserTab,
  type Camera,
  type DesignNode,
  type DesignPage,
  type InspectInfo,
  type LayoutSyncItem,
  type McpStatus,
  type OpenFileMeta,
  type Workspace
} from '../shared/types'
import type { SnapshotEvent } from '../shared/snapshot'

app.setName('Scobe')
// Windows stops painting a window that other apps cover. Agents photograph the canvas to review
// their designs while Scobe sits behind their editor, so keep painting it.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

const isPrimary = app.requestSingleInstanceLock()
if (!isPrimary) {
  app.quit()
}

const frames = new Map<string, BrowserFrame>()
let camera: Camera = { x: 80, y: 80, zoom: 1 }
let pages: DesignPage[] = [{ ...DEFAULT_PAGE }]
let activePageId = DEFAULT_PAGE.id
let mainWindow: BrowserWindow | null = null
let workspaceFile = ''
let saveTimer: NodeJS.Timeout | null = null
let quitting = false
/** Everything is saved (or you chose to leave anyway), so nothing should hold the app open any more. */
let readyToLeave = false
let saveWaitingSince = 0
let retryTimer: NodeJS.Timeout | null = null
let saveFailed = false
const openFiles = new OpenFiles(
  {
    read: (id) => fileStorage(filesFolder()).read(id),
    write: (id, doc) => fileStorage(filesFolder()).write(id, doc),
    remove: (id) => fileStorage(filesFolder()).remove(id),
    list: () => fileStorage(filesFolder()).list()
  },
  {
    get: () => ({ design: getDesign(), pages, activePageId }),
    set: (content) => {
      pages = content.pages
      activePageId = content.activePageId
      storeRendererDesign(content.design)
    }
  }
)
const filesFolder = () => join(app.getPath('userData'), 'files')
let agentRunning = false

function emptyTab(id: string, url: string): BrowserTab {
  return {
    id,
    url,
    title: '',
    favicon: '',
    canGoBack: false,
    canGoForward: false,
    loading: true
  }
}

function workspaceSnapshot(): Workspace {
  return {
    version: 2,
    camera,
    browsers: [...frames.values()].map((frame) => ({
      liveRepository: frame.liveRepository,
      repositoryFolder: branchFolders.get(frame.id),
      id: frame.id,
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: frame.height,
      activeTabId: frame.activeTabId,
      tabs: frame.tabs.map((tab) => ({ id: tab.id, url: tab.url }))
    })),
    design: getDesign(),
    pages,
    activePageId,
    ...openFiles.snapshot()
  }
}

function scheduleSave(): void {
  if (quitting) return
  if (saveTimer) clearTimeout(saveTimer)
  else saveWaitingSince = Date.now()
  // Wait for a pause, but never longer than 3 seconds: a crash in the middle of steady work should lose very little.
  const wait = Math.max(0, Math.min(400, saveWaitingSince + 3000 - Date.now()))
  saveTimer = setTimeout(() => void saveNow(), wait)
}

/** Save every open file. Resolves to an error message if something couldn't be saved (the last good save is kept). */
async function saveNow(): Promise<string> {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  const results = await Promise.allSettled([openFiles.flush(), saveWorkspace(workspaceFile, workspaceSnapshot())])
  const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
  const code = (failed?.reason as NodeJS.ErrnoException | undefined)?.code
  const message = !failed ? ''
    : code === 'ENOSPC' ? 'Your disk is full, so Scobe can’t save your latest changes.'
    : 'Scobe can’t save your latest changes.'
  if (failed) console.warn('[scobe] save failed', failed.reason)
  if (message || saveFailed) sendToWindow('vanta:save-state', message)
  saveFailed = Boolean(message)
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = message && !quitting ? setTimeout(() => void saveNow(), 5000) : null
  return message
}

function sendToWindow(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args)
}

/** The canvas hands over edits after a short pause; ask for the last ones before closing. */
function collectLastEdits(): Promise<void> {
  const contents = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null
  if (!contents || contents.isCrashed() || contents.isLoadingMainFrame()) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      ipcMain.removeListener('vanta:flushed', done)
      resolve()
    }
    const timer = setTimeout(done, 3000)
    ipcMain.once('vanta:flushed', done)
    contents.send('vanta:flush')
  })
}

function mergeChromeState(): BrowserFrame[] {
  const live = new Map(chromeHost.list().map((item) => [item.id, item]))
  const next: BrowserFrame[] = []
  for (const frame of frames.values()) {
    const tabs = frame.tabs.map((tab) => {
      const page = live.get(tab.id)
      return page
        ? {
            ...tab,
            url: page.url || tab.url,
            title: page.title || tab.title,
            favicon: page.favicon || tab.favicon,
            canGoBack: page.canGoBack,
            canGoForward: page.canGoForward,
            loading: page.loading
          }
        : tab
    })
    const merged: BrowserFrame = { ...frame, tabs }
    frames.set(frame.id, merged)
    next.push(merged)
  }
  return next
}

function broadcastFrames(): void {
  mainWindow?.webContents.send('vanta:browsers', mergeChromeState())
}

function requireFrame(id: string): BrowserFrame {
  const frame = frames.get(id)
  if (!frame) throw new Error('Window is not available')
  return frame
}

function findFrameByBrowserId(browserId: string): BrowserFrame | null {
  for (const frame of frames.values()) {
    if (
      frame.id === browserId ||
      frame.activeTabId === browserId ||
      frame.tabs.some((tab) => tab.id === browserId)
    ) {
      return frame
    }
  }
  return null
}

function moveBrowserFrame(browserId: string, x: number, y: number) {
  const frame = findFrameByBrowserId(browserId)
  if (!frame) return null
  const next = { ...frame, x: Math.round(x), y: Math.round(y) }
  frames.set(frame.id, next)
  broadcastFrames()
  emitBuild({ type: 'ui:browser-geometry', frameId: frame.id, x: next.x, y: next.y, width: next.width, height: next.height })
  scheduleSave()
  return { id: frame.id, x: next.x, y: next.y }
}

function layoutBrowserFlowFrames(args: {
  sourceBrowserId: string
  stepBrowserIds: string[]
  labels?: string[]
  gap?: number
}) {
  const source = findFrameByBrowserId(args.sourceBrowserId)
  if (!source || !args.stepBrowserIds.length) return null
  const gap = Math.max(64, Math.round(args.gap ?? 160))
  const y = Math.round(source.y)
  const steps: Array<{ id: string; x: number; y: number; label?: string }> = []
  args.stepBrowserIds.forEach((stepId, index) => {
    const frame = findFrameByBrowserId(stepId)
    if (!frame) return
    const stepWidth = frame.width || source.width
    const x = Math.round(source.x + source.width + gap + index * (stepWidth + gap))
    const label =
      args.labels?.[index] ||
      args.labels?.[index - 1] ||
      frame.liveRepository?.name ||
      frame.tabs.find((tab) => tab.id === frame.activeTabId)?.title ||
      `Step ${index + 1}`
    const next = {
      ...frame,
      x,
      y,
      liveRepository: frame.liveRepository
        ? { ...frame.liveRepository, name: label, flowDesign: false }
        : { name: label, local: true, flowDesign: false }
    }
    frames.set(frame.id, next)
    steps.push({ id: frame.id, x, y, label })
  })
  broadcastFrames()
  for (const step of steps) {
    const frame = frames.get(step.id)
    if (frame) emitBuild({ type: 'ui:browser-geometry', frameId: frame.id, x: frame.x, y: frame.y, width: frame.width, height: frame.height })
  }
  scheduleSave()
  return { sourceId: source.id, steps, arrowIds: [] as string[] }
}

async function createPage(frame: BrowserFrame, tab: BrowserTab): Promise<void> {
  await chromeHost.createCanvasBrowser({
    id: tab.id,
    windowId: frame.id,
    url: tab.url,
    viewport: { width: frame.width, height: frame.height },
    bounds: { x: 48, y: 88, width: Math.min(960, frame.width), height: Math.min(640, frame.height) }
  })
}

/** A prototype frame goes to the right of everything on the canvas, at its requested size. */
async function openPrototypeFrame(url: string, size: { name: string; width: number; height: number }): Promise<string> {
  const all = [...frames.values()]
  const x = all.length ? Math.max(...all.map(frame => frame.x + frame.width)) + 160 : 0
  const y = all.length ? Math.min(...all.map(frame => frame.y)) : 0
  const frame = await createBrowser({ url, x: Math.round(x), y: Math.round(y), width: size.width, height: size.height })
  // Prototypes use the same page toolbar as imported repositories (live/design, snapshot,
  // device sizes, compare, flow record, open in agent) so agent-built pages feel like repo pages.
  frame.liveRepository = { name: size.name || 'Prototype', local: true }
  attachPrototypeBranch(frame, url)
  frames.set(frame.id, frame)
  broadcastFrames()
  scheduleSave()
  return frame.activeTabId
}

async function createBrowser(input?: {
  id?: string
  url?: string
  x?: number
  y?: number
  width?: number
  height?: number
  activeTabId?: string
  tabs?: Array<{ id: string; url: string }>
  liveRepository?: BrowserFrame['liveRepository']
  repositoryFolder?: string
}): Promise<BrowserFrame> {
  if (!mainWindow) throw new Error('Window is not ready')
  const id = input?.id || randomUUID()
  const tabs = (input?.tabs?.length ? input.tabs : [{ id: input?.activeTabId || randomUUID(), url: input?.url || DEFAULT_URL }]).map(
    (tab) => emptyTab(tab.id, tab.url)
  )
  const frame: BrowserFrame = {
    id,
    x: input?.x ?? 80,
    y: input?.y ?? 80,
    width: input?.width ?? DEFAULT_VIEWPORT.width,
    height: input?.height ?? DEFAULT_VIEWPORT.height,
    activeTabId: input?.activeTabId || tabs[0].id,
    tabs,
    liveRepository: input?.liveRepository,
    repositoryFolder: input?.repositoryFolder
  }
  frames.set(id, frame)
  for (const tab of tabs) {
    try {
      await createPage(frame, tab)
    } catch (error) {
      console.error('[window] create tab failed', error)
    }
  }
  broadcastFrames()
  scheduleSave()
  mainWindow.webContents.send('vanta:need-layout')
  return frame
}

async function createTab(windowId: string, url?: string): Promise<BrowserFrame> {
  const frame = requireFrame(windowId)
  const tab = emptyTab(randomUUID(), url || NEW_TAB_URL)
  frame.tabs = [...frame.tabs, tab]
  frame.activeTabId = tab.id
  frames.set(windowId, frame)
  await createPage(frame, tab)
  broadcastFrames()
  scheduleSave()
  mainWindow?.webContents.send('vanta:need-layout')
  return frame
}

async function activateTab(windowId: string, tabId: string): Promise<void> {
  const frame = requireFrame(windowId)
  if (!frame.tabs.some((tab) => tab.id === tabId)) return
  frame.activeTabId = tabId
  frames.set(windowId, frame)
  await chromeHost.focus(tabId)
  broadcastFrames()
  scheduleSave()
  mainWindow?.webContents.send('vanta:need-layout')
}

async function closeTab(windowId: string, tabId: string): Promise<void> {
  const frame = frames.get(windowId)
  if (!frame) return
  if (frame.tabs.length <= 1) {
    await closeWindow(windowId)
    return
  }
  frame.tabs = frame.tabs.filter((tab) => tab.id !== tabId)
  if (frame.activeTabId === tabId) {
    frame.activeTabId = frame.tabs[frame.tabs.length - 1].id
  }
  frames.set(windowId, frame)
  await chromeHost.closeBrowser(tabId)
  await chromeHost.focus(frame.activeTabId)
  broadcastFrames()
  scheduleSave()
  mainWindow?.webContents.send('vanta:need-layout')
}

const branchFolders = new Map<string, string>()
const liveFrameStops = new Map<string, () => void>()

/** Bind a prototype frame to its on-disk folder so Build can write patches like a repository page. */
function attachPrototypeBranch(frame: BrowserFrame, url?: string): void {
  const id = prototypeIdFromUrl(url || frame.tabs.find((tab) => tab.id === frame.activeTabId)?.url || '')
  if (!id) return
  const root = prototypeRoot(id)
  branchFolders.set(frame.id, root)
  frame.repositoryFolder = root
}

async function closeWindow(id: string): Promise<void> {
  const folder = branchFolders.get(id)
  const sibling = folder && [...branchFolders].find(([other, value]) => other !== id && value === folder && frames.has(other))
  const stop = liveFrameStops.get(id)
  if (stop && sibling) liveFrameStops.set(sibling[0], stop)
  else stop?.()
  branchFolders.delete(id)
  liveFrameStops.delete(id)
  const frame = frames.get(id)
  if (frame) {
    frames.delete(id)
    for (const tab of frame.tabs) {
      await chromeHost.closeBrowser(tab.id)
    }
    broadcastFrames()
    scheduleSave()
    mainWindow?.webContents.send('vanta:need-layout')
    return
  }
  // Sidebar / chat / agent side browsers are not canvas frames.
  await chromeHost.closeBrowser(id)
  mainWindow?.webContents.send('vanta:need-layout')
}

function rebindPrototypeBranch(frame: BrowserFrame, savedFolder?: string): void {
  const prototypesParent = join(app.getPath('userData'), 'prototypes')
  if (savedFolder) {
    const location = relative(prototypesParent, savedFolder)
    if (!location.startsWith('..') && !isAbsolute(location) && existsSync(savedFolder)) {
      branchFolders.set(frame.id, savedFolder)
      frame.repositoryFolder = savedFolder
      return
    }
  }
  attachPrototypeBranch(frame)
}

async function restoreWorkspaceBrowsers(saved: Workspace | null): Promise<void> {
  // Pages of one repository share a project copy, so they share its running app too.
  const running = new Map<string, string>()
  for (const browser of saved?.browsers || []) {
    try {
      if (browser.liveRepository && browser.repositoryFolder) {
        const folder = browser.repositoryFolder
        const parent = join(app.getPath('userData'), 'repository-worktrees')
        const location = relative(parent, folder)
        const isRepoWorktree = !location.startsWith('..') && !isAbsolute(location)
        const reopen = async (url: string) => {
          const tabs = browser.tabs.map(tab => {
            let route = '/'
            try { const previous = new URL(tab.url); route = previous.pathname + previous.search + previous.hash } catch {}
            return {...tab, url: url + route}
          })
          const frame = await createBrowser({...browser, tabs})
          frame.liveRepository = browser.liveRepository
          branchFolders.set(frame.id, folder)
          frames.set(frame.id, frame)
          broadcastFrames()
          return frame
        }
        if (isRepoWorktree && existsSync(folder)) {
          const address = running.get(folder)
          if (address) { await reopen(address); continue }
          const dependencyCache = await savedDependencyCache(browser.liveRepository.name)
          await new Promise<void>((resolve, reject) => {
            void withLocalPreview(folder, () => {}, async url => {
              const frame = await reopen(url)
              running.set(folder, url)
              await new Promise<void>(stop => { liveFrameStops.set(frame.id, stop); resolve() })
            }, { dependencyCache }).catch(reject)
          })
          continue
        }
        // Prototype design copies (or missing worktrees): restore the frame and re-bind Build.
        const frame = await createBrowser(browser)
        rebindPrototypeBranch(frame, folder)
        frames.set(frame.id, frame)
        broadcastFrames()
        scheduleSave()
      } else {
        const frame = await createBrowser(browser)
        if (frame.liveRepository) rebindPrototypeBranch(frame, browser.repositoryFolder)
      }
    } catch (error) {
      console.error('[workspace] restore browser failed', error)
    }
  }
}

/** Electron denies getUserMedia unless the session explicitly allows the microphone. */
function allowMicrophone(): void {
  if (process.platform === 'darwin') {
    void systemPreferences.askForMediaAccess('microphone').catch(() => undefined)
  }
  const trusted = new Set<string>(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock'])
  const ses = session.defaultSession
  ses.setPermissionCheckHandler((_webContents, permission, _origin, details) => {
    if (permission === 'media') return details.mediaType !== 'video'
    if (permission === 'deprecated-sync-clipboard-read') return true
    return trusted.has(permission)
  })
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    if (permission === 'media') {
      const kinds = 'mediaTypes' in details ? details.mediaTypes : undefined
      callback(!kinds?.length || kinds.includes('audio'))
      return
    }
    callback(trusted.has(permission))
  })
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Scobe',
    icon: join(__dirname, '../../resources/icon.png'),
    backgroundColor: '#e8e8e8',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#8f8f8f',
      height: 47
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  if (process.env.ELECTRON_RENDERER_URL) {
    const developmentUrl = process.env.ELECTRON_RENDERER_URL
    void (async () => {
      if (!app.isPackaged) {
        try { await prepareDevelopmentStorage(developmentUrl) }
        catch { console.warn('[development] Could not import local preferences; the original saved data is unchanged.') }
      }
      await win.loadURL(developmentUrl)
    })()
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  win.on('move', () => win.webContents.send('vanta:need-layout'))
  win.on('resize', () => win.webContents.send('vanta:need-layout'))
  win.on('minimize', () => {
    void chromeHost.hideAll()
  })
  win.on('restore', () => {
    win.webContents.send('vanta:need-layout')
  })
  win.on('close', (event) => {
    // Closing the window goes through the same careful save as quitting.
    if (readyToLeave) return
    event.preventDefault()
    if (process.platform !== 'darwin') app.quit()
    else void collectLastEdits().then(saveNow).then((problem) => { if (!problem || confirmUnsaved(problem) === 'leave') win.destroy() })
  })
  win.on('show', () => win.webContents.send('vanta:need-layout'))
  win.on('hide', () => {
    void chromeHost.hideAll()
  })
  return win
}

function tabOf(id: string): { frame: BrowserFrame; tab: BrowserTab } | null {
  for (const frame of frames.values()) {
    const tab = frame.tabs.find((item) => item.id === id)
    if (tab) return { frame, tab }
  }
  return null
}

/** Things only the canvas window can do, for agent tools (render a layer to see it, read tokens). */
const canvasBridge: Pick<CanvasToolContext, 'renderNode' | 'getTokens' | 'placeDesignSystem' | 'layerAction' | 'buildStyleGuide'> = {
  buildStyleGuide: (args) => callRenderer('buildStyleGuide', args, 20000),
  placeDesignSystem: (system) => callRenderer('placeDesignSystem', system ? { system } : undefined, 20000),
  layerAction: (args) => callRenderer('layerAction', { ...args, design: getDesign() }, 20000),
  renderNode: async (id, maxEdge) => {
    const photo = await photographNode(id, maxEdge).catch((error) => {
      console.warn('[render_node] canvas photo unavailable, using vector export:', error instanceof Error ? error.message : error)
      return null
    })
    // Layer on another page, window minimized, etc.: fall back to the vector export.
    return photo || callRenderer<RenderedNode>('renderNode', { id, maxEdge }, 30000)
  },
  getTokens: () => callRenderer('getTokens', undefined, 5000)
}

/** Exactly what Scobe draws: fit the layer in view, hide chrome, capture that part of the window. */
async function photographNode(id: string | undefined, maxEdge?: number): Promise<RenderedNode | null> {
  const win = mainWindow
  if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) throw new Error('window not visible')
  type Plan = { id: string; name: string; width: number; height: number; rect: { x: number; y: number; width: number; height: number } }
  const plan = await callRenderer<Plan>('beginCapture', { id }, 10000)
  try {
    const rect = {
      x: Math.max(0, Math.floor(plan.rect.x)),
      y: Math.max(0, Math.floor(plan.rect.y)),
      width: Math.max(1, Math.ceil(plan.rect.width)),
      height: Math.max(1, Math.ceil(plan.rect.height))
    }
    let image = await win.webContents.capturePage(rect)
    if (image.isEmpty()) throw new Error('capture was empty')
    const size = image.getSize()
    const cap = maxEdge || 1568
    const longest = Math.max(size.width, size.height)
    if (longest > cap) image = image.resize({ width: Math.round((size.width * cap) / longest), quality: 'best' })
    return {
      id: plan.id,
      name: plan.name,
      base64: image.toPNG().toString('base64'),
      width: plan.width,
      height: plan.height,
      scale: Math.round((image.getSize().width / Math.max(1, plan.width)) * 100) / 100
    }
  } finally {
    await callRenderer('endCapture', undefined, 5000).catch(() => undefined)
  }
}

function registerIpc(): void {
  initRendererRpc(() => mainWindow)
  ipcMain.handle('vanta:captureColorSampler', async (event) => {
    if(!mainWindow||event.sender!==mainWindow.webContents)throw new Error('Color sampling is only available in the Scobe canvas.')
    const image=await mainWindow.webContents.capturePage();if(image.isEmpty())throw new Error('Could not capture the canvas color.');const size=image.getSize();return{dataUrl:image.toDataURL(),width:size.width,height:size.height}
  })
  ipcMain.handle('vanta:getStatus', () => chromeHost.getStatus())
  ipcMain.handle('vanta:getWorkspace', () => workspaceSnapshot())
  ipcMain.handle('vanta:getBrowsers', () => mergeChromeState())
  ipcMain.handle('vanta:repositoryPages', async (event, repo: RepositoryInput | null, previewUrl?: string, requestId?: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Open from Scobe.')
    const capture = (url: string) => discoverRepositoryPages(url, page => { if (!event.sender.isDestroyed()) event.sender.send('vanta:repositoryPage', { requestId, page }) })
    // Prefer the app an import just started over older frames of the same repository.
    const existing = [...frames.values()].filter(frame => repo && frame.liveRepository?.name === repo.repo)
      .sort((a, b) => Number(!!b.liveRepository?.importPreview) - Number(!!a.liveRepository?.importPreview))[0]
    const running = existing && chromeHost.contentsOf(existing.activeTabId).getURL()
    if (running || previewUrl) {
      const catalog = await capture(running || previewUrl!)
      if (catalog.pages.length || !repo) return catalog
    }
    if (!repo) throw new Error('Connect a repository or running application first.')
    return withRepositoryPreview(repo, message => event.sender.send('vanta:liveStatus', message), capture)
  })
  ipcMain.handle('vanta:addRepositoryPage', async (event, sourceId: string, path: string, position: { x: number; y: number }) => {
    const source = frames.get(sourceId)
    if (event.sender !== mainWindow?.webContents || !source?.liveRepository) throw new Error('Select a live repository.')
    const base = chromeHost.contentsOf(source.activeTabId).getURL(), url = new URL(path, base)
    if (url.origin !== new URL(base).origin) throw new Error('Page must belong to this repository.')
    const frame = await createBrowser({ url: url.href, ...position, width: source.width, height: source.height })
    frame.liveRepository = { ...source.liveRepository, flowDesign: false }
    const folder = branchFolders.get(sourceId); if (folder) branchFolders.set(frame.id, folder)
    frames.set(frame.id, frame); broadcastFrames(); scheduleSave()
    return frame
  })
  ipcMain.handle('vanta:repositoryVersions', async (event, id: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Select a repository page.')
    const folder = branchFolders.get(id)
    // Prototype / local pages without a design-copy folder still use the repo toolbar; no versions yet.
    if (!folder) return []
    return repositoryVersions(folder)
  })
  ipcMain.handle('vanta:restoreRepositoryVersion', async (event, id: string, versionId: string) => {
    const folder = branchFolders.get(id), frame = frames.get(id)
    if (event.sender !== mainWindow?.webContents || !folder || !frame) throw new Error('Select a repository page.')
    const version = await buildRepositoryDesign(folder, [], versionId)
    await chromeHost.reloadAndWait(frame.activeTabId)
    return version
  })
  ipcMain.handle('vanta:applyRepositoryDesign', async (event, id: string, patches: RepositoryPatch[]) => {
    const folder = branchFolders.get(id), frame = frames.get(id)
    if (event.sender !== mainWindow?.webContents || !frame) throw new Error('Select a repository preview.')
    if (!folder) throw new Error('This page has no project copy, so Build can’t save to it. Import the repository again to get one. Your design edits are kept.')
    const version = await buildRepositoryDesign(folder, patches)
    await chromeHost.reloadAndWait(frame.activeTabId)
    const contents = chromeHost.contentsOf(frame.activeTabId)
    if (version.patches.some((patch) => patch.shader)) {
      try {
        const shaderRuntime = await readFile(join(folder, '.scobe', 'shader-runtime.js'), 'utf8')
        await contents.executeJavaScript(shaderRuntime)
      } catch {
        /* HTML script tag may still load it after reload */
      }
    }
    await contents.executeJavaScript(repositoryRuntime(version.patches))
    return version
  })
  ipcMain.handle('vanta:flowRecording', async(event,id:string,record:boolean)=>{
    if(event.sender!==mainWindow?.webContents)throw new Error('Open from Scobe')
    const source=frames.get(id);if(!source)throw new Error('Select a page')
    const contents=chromeHost.contentsOf(source.activeTabId)
    if(record)return startFlow(contents,step=>{if(!event.sender.isDestroyed())event.sender.send('vanta:flowStep',{id,step})},async()=> (await chromeHost.captureSnapshot(source.activeTabId,{selector:'body'})).tree)
    const steps=await stopFlow(contents)
    const gap=160
    for(const [index,step] of steps.entries()){
      if(!step.tree)throw new Error('A recorded step could not be captured as editable layers.')
      const x=Math.round(source.x+source.width+gap+index*(source.width+gap))
      const frame=await createBrowser({url:step.url||contents.getURL(),x,y:source.y,width:source.width,height:source.height})
      // Live clickable screens in a row — same as Expand flow map (not design-only flowDesign).
      frame.liveRepository={...source.liveRepository!,name:step.label,flowDesign:false,local:!!branchFolders.get(source.id)}
      const folder=branchFolders.get(source.id);if(folder)branchFolders.set(frame.id,folder)
      frames.set(frame.id,frame);step.frame=frame
    }
    broadcastFrames();scheduleSave();return steps
  })
  ipcMain.handle('vanta:forkRepositoryFrame', async (event, id: string) => {
    const source = branchFolders.get(id), original = frames.get(id)
    if (event.sender !== mainWindow?.webContents || !source || !original) throw new Error('Select a repository branch.')
    const folder = join(app.getPath('userData'), 'repository-worktrees', randomUUID())
    await copyRepositoryForDesign(source, folder)
    return new Promise<BrowserFrame>((resolve, reject) => {
      void withLocalPreview(folder, () => {}, async url => {
        const frame = await createBrowser({url, x:original.x + original.width + 64, y:original.y, width:original.width, height:original.height})
        frame.liveRepository = {...original.liveRepository!, branch: undefined, local:true}
        branchFolders.set(frame.id, folder); frames.set(frame.id, frame); broadcastFrames()
        await new Promise<void>(stop => { liveFrameStops.set(frame.id, stop); resolve(frame) })
      }).catch(reject)
    })
  })
  ipcMain.handle('vanta:openBranchFolder', async (event, id: string) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Select a live design branch first.')
    const frame = frames.get(id)
    const folder = branchFolders.get(id) || frame?.repositoryFolder
    if (folder && frame?.repositoryFolder && !branchFolders.has(id)) branchFolders.set(id, folder)
    if (!folder) throw new Error('Select a live design branch first.')
    const error = await shell.openPath(folder)
    if (error) throw new Error(error)
  })
  ipcMain.handle('vanta:openRepositoryFrame', async (event, repo: RepositoryInput | null, position: { x: number; y: number }) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Open this from the Scobe editor.')
    let folder: string | undefined
    if (!repo) {
      const picked = await dialog.showOpenDialog(mainWindow, { title: 'Choose a codebase for a Scobe design copy', properties: ['openDirectory'] })
      if (picked.canceled) return null
      const parent = join(app.getPath('userData'), 'repository-worktrees')
      await mkdir(parent, { recursive: true })
      const id = randomUUID()
      folder = join(parent, id)
      await copyRepositoryForDesign(picked.filePaths[0], folder)
    } else {
      if (!['github', 'gitlab'].includes(repo.provider) || typeof repo.repo !== 'string') throw new Error('Invalid repository.')
      const downloaded = repo.provider === 'gitlab' ? await downloadGitLabRepo(repo) : await downloadGithubRepo({...repo, token: await githubSessionToken()})
      folder = join(app.getPath('userData'), 'repository-worktrees', randomUUID())
      try { await cp(downloaded.scanRoot, folder, {recursive:true}) }
      finally { await cleanupGithubTemp(downloaded.extractRoot) }

    }
    const status = (message: string) => { if (!event.sender.isDestroyed()) event.sender.send('vanta:liveStatus', message) }
    return new Promise<BrowserFrame>((resolve, reject) => {
      const show = async (url: string) => {
        const frame = await createBrowser({ x: position.x, y: position.y, width: 1280, height: 800, url })
        frame.liveRepository = { name: repo?.repo || 'Local design copy', branch: repo?.branch, local: !!folder }
        frames.set(frame.id, frame)
        if (folder) branchFolders.set(frame.id, folder)
        broadcastFrames()
        scheduleSave()
        await new Promise<void>(stop => { liveFrameStops.set(frame.id, stop); resolve(frame) })
      }
      const run = folder ? withLocalPreview(folder, status, show) : withRepositoryPreview(repo!, status, show)
      void run.catch(reject)
    })
  })
  ipcMain.handle('vanta:createBrowser', async (_event, input?: { url?: string; x?: number; y?: number; width?: number; height?: number }) => {
    return createBrowser(input)
  })
  ipcMain.handle('vanta:createTab', async (_event, windowId: string, url?: string) => createTab(windowId, url))
  ipcMain.handle('vanta:activateTab', async (_event, windowId: string, tabId: string) => activateTab(windowId, tabId))
  ipcMain.handle('vanta:closeTab', async (_event, windowId: string, tabId: string) => closeTab(windowId, tabId))
  ipcMain.handle('vanta:closeBrowser', async (_event, id: string) => closeWindow(id))
  ipcMain.handle('vanta:navigate', async (_event, id: string, url: string) => {
    const found = tabOf(id)
    if (found) {
      found.tab.url = url
      frames.set(found.frame.id, found.frame)
    }
    await chromeHost.navigate(id, url)
    scheduleSave()
  })
  ipcMain.handle('vanta:back', async (_event, id: string) => chromeHost.back(id))
  ipcMain.handle('vanta:forward', async (_event, id: string) => chromeHost.forward(id))
  ipcMain.handle('vanta:reload', async (_event, id: string) => chromeHost.reload(id))
  ipcMain.handle('vanta:focus', async (_event, id: string) => chromeHost.focus(id))
  ipcMain.handle('vanta:focusShell', () => {
    mainWindow?.webContents.focus()
  })
  ipcMain.handle('vanta:setCamera', (_event, next: Camera) => {
    camera = next
    scheduleSave()
  })
  ipcMain.handle('vanta:getDesign', () => getDesign())
  ipcMain.handle('vanta:setDesign', (_event, next: DesignNode[], fileId?: string) => {
    // A late save from a file that has since left the canvas must not land in the one that replaced it.
    if (fileId && fileId !== openFiles.activeId) return getDesign()
    storeRendererDesign(Array.isArray(next) ? next : [])
    scheduleSave()
    return getDesign()
  })
  ipcMain.handle('vanta:activateFile', (_event, meta: OpenFileMeta, content: FileContent) => {
    const saved = openFiles.activate(meta, content)
    saved.catch(() => {}) // saveNow reports it and tries again
    void saveNow()
  })
  ipcMain.handle('vanta:saveFile', (_event, meta: OpenFileMeta, content: Partial<FileContent>) => {
    openFiles.save(meta, content).catch(() => {})
    scheduleSave()
  })
  ipcMain.handle('vanta:loadFile', (_event, id: string) => openFiles.load(id))
  ipcMain.handle('vanta:closeFile', async (_event, id: string) => {
    await openFiles.close(id)
    scheduleSave()
  })
  ipcMain.handle('vanta:setOpenFiles', (_event, files: OpenFileMeta[]) => {
    openFiles.setFiles(Array.isArray(files) ? files : [])
    scheduleSave()
  })
  ipcMain.handle('vanta:addDesign', (_event, node: DesignNode) => {
    addDesign(node)
    scheduleSave()
    return getDesign()
  })
  ipcMain.handle('vanta:screenshotBrowser', async (_event, tabOrWindowId: string) => {
    const id = String(tabOrWindowId || '')
    const resolveTabId = (): string | null => {
      if (!id) return null
      if (chromeHost.list().some((page) => page.id === id)) return id
      const byWindow = frames.get(id)
      if (byWindow?.activeTabId) return byWindow.activeTabId
      for (const frame of frames.values()) {
        if (frame.tabs.some((tab) => tab.id === id)) return id
        if (frame.id === id && frame.activeTabId) return frame.activeTabId
      }
      return null
    }
    const tabId = resolveTabId()
    if (!tabId) throw new Error(`Browser tab not found: ${id || '(empty)'}`)
    return chromeHost.screenshot(tabId, { skipIdle: true })
  })
  ipcMain.handle('vanta:setPages', (_event, next: DesignPage[], nextActive: string, fileId?: string) => {
    if (fileId && fileId !== openFiles.activeId) return
    pages = Array.isArray(next) && next.length ? next : [{ ...DEFAULT_PAGE }]
    activePageId = pages.some((page) => page.id === nextActive) ? nextActive : pages[0].id
    scheduleSave()
  })
  ipcMain.handle('vanta:updateFrame', (_event, patch: Partial<BrowserFrame> & { id: string }) => {
    const current = frames.get(patch.id)
    if (!current) return
    frames.set(patch.id, { ...current, ...patch, tabs: patch.tabs || current.tabs })
    scheduleSave()
  })
  ipcMain.handle('vanta:setClickThrough', async (_event, enabled: boolean) => {
    await chromeHost.setClickThrough(enabled)
  })
  ipcMain.on('vanta:browser-wheel', (event, data: {
    deltaX: number
    deltaY: number
    deltaMode: number
    clientX: number
    clientY: number
    ctrlKey: boolean
    metaKey: boolean
    shiftKey: boolean
  }) => {
    chromeHost.forwardBrowserWheel(event.sender, data)
  })
  ipcMain.handle('vanta:setTheme', (_event, theme: 'light' | 'dark') => {
    const dark = theme === 'dark'
    nativeTheme.themeSource = dark ? 'dark' : 'light'
    chromeHost.setTheme(theme)
    if (!mainWindow) return
    try {
      mainWindow.setBackgroundColor(dark ? '#1a1a1a' : '#e8e8e8')
      mainWindow.setTitleBarOverlay({
        color: '#00000000',
        symbolColor: '#8f8f8f',
        height: 39
      })
    } catch {
      /* unsupported */
    }
  })
  ipcMain.handle('vanta:getChatBrowserStates', () => chromeHost.list(true).filter(page => page.id.startsWith('vanta-chat-browser-')))
  ipcMain.handle('vanta:openSidebarBrowser', async (_event, id: string, url: string) => {
    await chromeHost.openSidebarBrowser(id, url)
    mainWindow?.webContents.send('vanta:need-layout')
  })
  ipcMain.handle('vanta:syncLayout', async (_event, items: LayoutSyncItem[]) => {
    await chromeHost.syncLayout(
      items.map((item) => ({
        id: item.id,
        bounds: item.hole,
        clip: item.clip || item.hole,
        viewport: item.viewport,
        visible: item.visible,
        z: item.z
      }))
    )
  })
  ipcMain.handle('vanta:setInspect', (_event, id: string | null) => {
    chromeHost.setInspect(id)
  })
  ipcMain.handle(
    'vanta:setMesurer',
    (_event, id: string | null, mode: { inspect?: boolean; xray?: boolean } | null) => {
      chromeHost.setMesurer(id, mode)
    }
  )
  ipcMain.handle('vanta:setSnapshot', (_event, id: string | null) => {
    chromeHost.setSnapshot(id)
  })
  ipcMain.handle('vanta:snapshotPage', (_event, id: string) => chromeHost.snapshotPage(id))
  ipcMain.handle('vanta:extractStyleGuide', (_event, tabId: string) => chromeHost.extractStyleGuide(tabId))
  ipcMain.handle('vanta:cloudStatus', () => cloudStatus())
  ipcMain.handle('vanta:cloudSendCode', (_event, email: string) => sendSignInCode(email))
  ipcMain.handle('vanta:cloudVerifyCode', (_event, email: string, code: string) => verifySignInCode(email, code))
  ipcMain.handle('vanta:cloudSignOut', () => signOutCloud())
  ipcMain.handle('vanta:sendTeamInvites', (event, emails: unknown, role: unknown) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Invite people from the Scobe window.')
    return sendTeamInvites(emails, role)
  })
  ipcMain.handle('vanta:speechRealtimeToken', () => speechRealtimeToken())
  ipcMain.handle('vanta:speechStatus', () => speechStatus())
  ipcMain.handle('vanta:speechKey', (_event, key: string) => saveSpeechKey(key))
  ipcMain.handle('vanta:speechVoices', () => speechVoices())
  ipcMain.handle('vanta:speechCreate', (_event, text: string, voice: string, model: string) => createSpeech(text, voice, model))
  ipcMain.handle('vanta:agentStatus', () => agentStatus())
  ipcMain.handle('vanta:agentSetKey', (_event, key: string) => setAgentKey(key))
  ipcMain.handle('vanta:runAgent', async (_event, messages: import('../shared/chatAttachments').ChatAgentMessage[], model?: string, conversationId?: string) => {
    if (agentRunning) throw new Error('Agent is already running')
    agentRunning = true
    const emit = (event: AgentEvent) => mainWindow?.webContents.send('vanta:agent', event)
    try {
      await runAgent(
        messages,
        emit,
        async (url) => {
          const frame = await createBrowser({ url })
          return frame.activeTabId
        },
        (browserId) => {
          for (const frame of frames.values()) {
            if (frame.id === browserId || frame.activeTabId === browserId || frame.tabs.some((tab) => tab.id === browserId)) {
              const tab =
                frame.tabs.find((item) => item.id === browserId) ||
                frame.tabs.find((item) => item.id === frame.activeTabId)
              return {
                x: frame.x,
                y: frame.y,
                width: frame.width,
                height: frame.height,
                title: tab?.title
              }
            }
          }
          return null
        },
        { ...canvasBridge, openPrototype: openPrototypeFrame },
        model,
        conversationId
      )
    } finally {
      agentRunning = false
    }
  })
  ipcMain.handle('vanta:jevStatus', () => jevStatus())
  ipcMain.handle('vanta:pickChatAttachments', (_event, kind: 'files' | 'folder') => pickChatAttachments(kind))
  ipcMain.handle('vanta:jevSetKey', (_event, key: string) => setJevKey(key))
  ipcMain.handle('vanta:jevAsk', (_event, state: string, questions: JevQuestions) => askJev(state, questions))
  ipcMain.handle('vanta:quiverStatus', () => quiverStatus())
  ipcMain.handle('vanta:quiverSetKey', (_event, key: string) => setQuiverKey(key))
  ipcMain.handle('vanta:quiverGenerateSvg', async (event, input: QuiverGenerateInput) => {
    const webContents = event.sender
    const controller = new AbortController()
    const onAbort = () => controller.abort()
    ipcMain.once(`vanta:quiverAbort:${webContents.id}`, onAbort)
    try {
      const svg = await generateSvgStream(
        input,
        (streamEvent) => {
          if (!webContents.isDestroyed()) webContents.send('vanta:quiver', streamEvent)
        },
        controller.signal
      )
      return { ok: true as const, svg }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!webContents.isDestroyed()) webContents.send('vanta:quiver', { type: 'error', message })
      return { ok: false as const, error: message }
    } finally {
      ipcMain.removeListener(`vanta:quiverAbort:${webContents.id}`, onAbort)
    }
  })
  ipcMain.handle('vanta:quiverVectorizeSvg', async (event, input: QuiverVectorizeInput) => {
    const webContents = event.sender
    const controller = new AbortController()
    const onAbort = () => controller.abort()
    ipcMain.once(`vanta:quiverAbort:${webContents.id}`, onAbort)
    try {
      const svg = await vectorizeSvgStream(
        input,
        (streamEvent) => {
          if (!webContents.isDestroyed()) webContents.send('vanta:quiver', streamEvent)
        },
        controller.signal
      )
      return { ok: true as const, svg }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!webContents.isDestroyed()) webContents.send('vanta:quiver', { type: 'error', message })
      return { ok: false as const, error: message }
    } finally {
      ipcMain.removeListener(`vanta:quiverAbort:${webContents.id}`, onAbort)
    }
  })
  ipcMain.on('vanta:quiverAbort', (event) => {
    ipcMain.emit(`vanta:quiverAbort:${event.sender.id}`)
  })
  ipcMain.handle('vanta:transcriberStatus', () => transcriberStatus())
  ipcMain.handle('vanta:warmTranscriber', async () => {
    await warmTranscriber().catch(() => undefined)
    return transcriberStatus()
  })
  ipcMain.handle('vanta:transcribe', (_event, audio: Float32Array) => transcribe(audio))
  onTranscriberStatus((status) => mainWindow?.webContents.send('vanta:transcriber', status))
  ipcMain.handle('vanta:dictationStart', () => startDictation())
  ipcMain.handle('vanta:dictationStop', () => {
    stopDictation()
  })
  onDictation((event) => mainWindow?.webContents.send('vanta:dictation', event))

  ipcMain.handle('vanta:removeBackgroundStatus', () => removeBackgroundStatus())
  ipcMain.handle('vanta:warmRemoveBackground', async () => {
    await warmRemoveBackground().catch(() => undefined)
    return removeBackgroundStatus()
  })
  ipcMain.handle(
    'vanta:removeBackground',
    async (
      event,
      imageDataUrl: string
    ): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> => {
      try {
        const dataUrl = await removeImageBackground(imageDataUrl, (message) => {
          event.sender.send('vanta:removeBackgroundProgress', message)
        })
        return { ok: true, dataUrl }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        }
      }
    }
  )
  onRemoveBackgroundStatus((status) =>
    mainWindow?.webContents.send('vanta:removeBackgroundStatus', status)
  )

  ipcMain.handle('vanta:openInAgent', (event, target: unknown, prompt: unknown, folder: unknown) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('Open agents from the Scobe window.')
    return openInAgent(target, prompt, folder, VANTA_MCP_URL)
  })
  ipcMain.handle('vanta:getMcpStatus', (): McpStatus => ({
    running: isVantaMcpRunning(),
    url: VANTA_MCP_URL,
    port: VANTA_MCP_PORT
  }))

  // Design system import: pick a project folder or a tokens/CSS/Tailwind file; the renderer parses what we read.
  ipcMain.handle('vanta:importDesignSystem', async (event, mode: 'folder' | 'file') => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: mode === 'folder' ? 'Choose the project folder to import a design system from' : 'Choose a tokens, CSS or Tailwind file',
      properties: mode === 'folder' ? ['openDirectory'] : ['openFile'],
      ...(mode === 'file'
        ? {
            filters: [
              { name: 'Design tokens and styles', extensions: ['css', 'scss', 'sass', 'less', 'json', 'js', 'cjs', 'mjs', 'ts'] },
              { name: 'All files', extensions: ['*'] }
            ]
          }
        : {})
    }
    const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    const target = picked.filePaths[0]
    if (picked.canceled || !target) return null
    const result = await collectDesignSystemFiles(target)
    return { ...result, target, name: target.split(/[\\/]/).filter(Boolean).pop() || 'Imported design system' }
  })

  ipcMain.handle('vanta:captureRepositoryPreview', (event, previewUrl?: string, requestId?: string, repository?: RepositoryInput) => {
    if (event.sender !== mainWindow?.webContents) throw new Error('This action is only available in the Scobe editor.')
    const capture = (url?: string) => captureRepositoryPreview(event.sender, url,
      typeof requestId === 'string' ? (components) => {
        if (!event.sender.isDestroyed()) event.sender.send('vanta:repositoryPreviewFirst', requestId, components)
      } : undefined)
    if (previewUrl?.trim()) return capture(previewUrl.trim())
    if (repository) {
      if (!['github', 'gitlab'].includes(repository.provider) || typeof repository.repo !== 'string') throw new Error('Invalid repository.')
      // The app keeps running after the capture, in a live frame, so the import can lay out its
      // main page flow (and later the full flow) without installing and starting it a second time.
      // It runs from a project copy that is kept: Build saves design edits there, and the page can reopen later.
      const folder = join(app.getPath('userData'), 'repository-worktrees', randomUUID())
      return new Promise((resolve, reject) => {
        let captured = false
        const show = async (url: string) => {
          const frame = await createBrowser({ x: 0, y: 0, width: 1280, height: 800, url })
          frame.liveRepository = { name: repository.repo, branch: repository.branch, local: true, importPreview: true }
          branchFolders.set(frame.id, folder)
          frames.set(frame.id, frame)
          broadcastFrames()
          scheduleSave()
          try { resolve(await capture(url)); captured = true }
          catch (error) { reject(error); await closeWindow(frame.id).catch(() => undefined); return }
          await new Promise<void>(stop => liveFrameStops.set(frame.id, stop))
        }
        withRepositoryDesignCopy(repository, folder, text => {
          if (!event.sender.isDestroyed()) event.sender.send('vanta:repositoryPreviewStatus', requestId, text)
        }, show).catch(reject)
          // An import that never produced a page leaves no project copy behind.
          .finally(() => { if (!captured) void rm(folder, { recursive: true, force: true }).catch(() => undefined) })
      })
    }
    return capture()
  })
  ipcMain.handle('vanta:listGitLabRepositories', (_event, token?: string) =>
    listGitLabRepositories(typeof token === 'string' ? token.trim() : undefined))
  ipcMain.handle('vanta:listGithubRepositories', (_event, token?: string) =>
    listGithubRepositories(typeof token === 'string' ? token.trim() : undefined))
  // Design system import from a GitHub repo (zipball → temp → same scanner as folder import).
  ipcMain.handle(
    'vanta:importDesignSystemGithub',
    async (_event, input: { repo?: string; branch?: string; token?: string; provider?: 'github' | 'gitlab'; renderedOnly?: boolean }) => {
      if (!input || typeof input.repo !== 'string' || !input.repo.trim()) {
        throw new Error('Enter a GitHub repository (owner/repo or URL).')
      }
      let tempRoot = ''
      try {
        const downloaded = input.provider === 'gitlab'
          ? await downloadGitLabRepo({ repo: input.repo, branch: typeof input.branch === 'string' ? input.branch : undefined })
          : await downloadGithubRepo({
          repo: input.repo,
          branch: typeof input.branch === 'string' ? input.branch : undefined,
          token: (typeof input.token === 'string' && input.token.trim()) || await githubSessionToken()
        })
        tempRoot = downloaded.extractRoot
        const result = await collectDesignSystemFiles(downloaded.scanRoot, { includeComponents: !input.renderedOnly })
        return {
          ...result,
          target: downloaded.target,
          name: downloaded.name
        }
      } finally {
        if (tempRoot) await cleanupGithubTemp(tempRoot)
      }
    }
  )
  ipcMain.handle('vanta:getAgentMcpLink', (_event, agentId: McpAgentId) => getAgentMcpLinkStatus(agentId))
  ipcMain.handle('vanta:connectAgentMcp', (_event, agentId: McpAgentId) => connectAgentMcp(agentId))
  ipcMain.handle('vanta:disconnectAgentMcp', (_event, agentId: McpAgentId) => disconnectAgentMcp(agentId))
  ipcMain.handle('vanta:confirmCloudAgentMcp', (_event, agentId: McpAgentId) => confirmCloudAgentMcp(agentId))
  ipcMain.handle('vanta:openRepositorySetupPopup', async (_event, provider: unknown) => {
    const url = provider === 'github' ? 'https://github.com/settings/personal-access-tokens/new'
      : provider === 'gitlab' ? 'https://gitlab.com/-/user_settings/personal_access_tokens'
      : null
    if (!url) throw new Error('Unknown repository provider.')
    const locations = process.platform === 'win32'
      ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
          .filter((path): path is string => Boolean(path))
          .flatMap(root => [
            join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
            join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
          ])
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge']
    const browser = locations.find(path => existsSync(path))
    if (!browser) throw new Error('A compatible browser popup is unavailable.')
    await new Promise<void>((resolve, reject) => {
      const child = spawn(browser, [`--app=${url}`, '--window-size=720,740'], {
        detached: true,
        stdio: 'ignore'
      })
      child.once('error', reject)
      child.once('spawn', () => { child.unref(); resolve() })
    })
  })
  ipcMain.handle('vanta:openExternal', async (_event, url: string) => {
    if (typeof url !== 'string' || !url.trim()) return
    await shell.openExternal(url.trim())
  })
}

app.whenReady().then(async () => {
  if (!isPrimary) return
  allowMicrophone()
  loadEnv()
  workspaceFile = join(app.getPath('userData'), 'workspace.json')
  let saved: Workspace | null
  try {
    saved = await loadWorkspace(workspaceFile)
    if (saved) camera = saved.camera
    setDesign((await openFiles.restore(saved)).design)
  } catch (error) {
    // Starting with an empty canvas would save over work that is still there.
    console.error('[scobe] could not read the saved work', error)
    dialog.showErrorBox('Scobe can’t open your saved work', 'Another program may be using it. Nothing has been changed. Close other programs that might be reading your files, then open Scobe again.')
    app.exit(1)
    return
  }
  registerIpc()
  mainWindow = createWindow()
  chromeHost.attach(mainWindow)
  chromeHost.onChange(() => {
    broadcastFrames()
    scheduleSave()
  })
  chromeHost.onInspect((info: InspectInfo | null) => {
    mainWindow?.webContents.send('vanta:inspect', info)
  })
  chromeHost.onSnapshot((event: SnapshotEvent) => {
    mainWindow?.webContents.send('vanta:snapshot', event)
  })
  onDesignChange((nodes) => {
    sendToWindow('vanta:design', nodes, openFiles.activeId)
    scheduleSave()
  })
  onBuildEvent((event: BuildEvent) => {
    mainWindow?.webContents.send('vanta:build', event)
  })
  mainWindow.webContents.send('vanta:status', chromeHost.getStatus())
  await restoreWorkspaceBrowsers(saved)
  try {
    const mcpContext: CanvasToolContext = {
      ...canvasBridge,
      openBrowser: async (url) => {
        const frame = await createBrowser({ url })
        return frame.activeTabId
      },
      openPrototype: openPrototypeFrame,
      listBrowsers: () => mergeChromeState(),
      resolveBrowserGeometry: (browserId) => {
        for (const frame of frames.values()) {
          if (
            frame.id === browserId ||
            frame.activeTabId === browserId ||
            frame.tabs.some((tab) => tab.id === browserId)
          ) {
            const tab =
              frame.tabs.find((item) => item.id === browserId) ||
              frame.tabs.find((item) => item.id === frame.activeTabId)
            return {
              x: frame.x,
              y: frame.y,
              width: frame.width,
              height: frame.height,
              title: tab?.title
            }
          }
        }
        return null
      },
      resolveChromeTabId: (browserId) => {
        for (const frame of frames.values()) {
          if (frame.activeTabId === browserId || frame.tabs.some((tab) => tab.id === browserId)) {
            return browserId
          }
          if (frame.id === browserId) return frame.activeTabId
        }
        return null
      },
      moveBrowser: moveBrowserFrame,
      layoutBrowserFlow: layoutBrowserFlowFrames
    }
    void startPrototypeServer()
    await startVantaMcp(mcpContext)
    void installScobeCli(mcpContext)
    if (hasNamedTunnel()) {
      void ensureMcpTunnel().then((url) => {
        if (!url) console.warn('[vanta-mcp] named tunnel failed:', getTunnelError())
      })
    }
  } catch (error) {
    console.error('[vanta-mcp] failed to start', error)
  }
  startAutoUpdates()
})

app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

function confirmUnsaved(problem: string): 'retry' | 'leave' | 'stay' {
  const options = {
    type: 'warning' as const,
    message: problem,
    detail: 'Your last complete save is safe. If you quit now, anything you changed since then is lost.',
    buttons: ['Try again', 'Keep Scobe open', 'Quit without saving'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  }
  const choice = mainWindow && !mainWindow.isDestroyed() ? dialog.showMessageBoxSync(mainWindow, options) : dialog.showMessageBoxSync(options)
  return choice === 0 ? 'retry' : choice === 2 ? 'leave' : 'stay'
}

app.on('before-quit', (event) => {
  if (readyToLeave || !isPrimary) return
  event.preventDefault()
  if (quitting) return
  quitting = true
  void (async () => {
    // Save first, while everything is still running, so quitting can be called off if it doesn't work.
    await collectLastEdits()
    for (let problem = await saveNow(); problem; problem = await saveNow()) {
      const choice = confirmUnsaved(problem)
      if (choice === 'leave') break
      if (choice === 'stay') {
        quitting = false
        scheduleSave()
        return
      }
    }
    readyToLeave = true
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide()
    try {
      stopDictation()
      stopMcpTunnel()
      await stopVantaMcp()
      for (const stop of liveFrameStops.values()) stop()
      liveFrameStops.clear()
      await stopRepositoryPreviews()
    } catch {
      /* ignore */
    }
    try {
      await chromeHost.shutdown()
    } catch {
      /* ignore */
    }
    app.exit(0)
  })()
})
