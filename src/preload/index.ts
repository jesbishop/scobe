import { contextBridge, ipcRenderer } from 'electron'
import type { ChatAttachment } from '../shared/chatAttachments'
import type {
  AgentEvent,
  BrowserFrame,
  BuildUiEvent,
  Camera,
  ChromeStatus,
  DesignNode,
  DesignPage,
  FileDoc,
  OpenFileMeta,
  InspectInfo,
  LayoutSyncItem,
  McpStatus,
  PageState,
  Workspace
} from '../shared/types'
import type { AgentMcpLinkStatus, McpAgentId } from '../shared/codingAgents'
import type { SnapshotEvent } from '../shared/snapshot'
import type { FileContent } from '../shared/openFiles'
import type { JevQuestions, JevResponse, JevStatus, TranscriberStatus } from '../shared/jev'
import type { QuiverGenerateInput, QuiverStatus, QuiverStreamEvent, QuiverVectorizeInput } from '../shared/quiver'

const api = {
  repositoryPages: (repo: import('../main/repositoryRunner').RepositoryInput | null, previewUrl?: string, requestId?: string): Promise<import('../shared/repositoryPages').RepositoryPageCatalog> => ipcRenderer.invoke('vanta:repositoryPages', repo, previewUrl, requestId),
  onRepositoryPage: (callback: (value: {requestId: string; page: import('../shared/repositoryPages').RepositoryPage}) => void) => { const listener=(_event:Electron.IpcRendererEvent,value:{requestId:string;page:import('../shared/repositoryPages').RepositoryPage})=>callback(value);ipcRenderer.on('vanta:repositoryPage',listener);return()=>{ipcRenderer.removeListener('vanta:repositoryPage',listener)} },
  addRepositoryPage: (sourceId: string, path: string, position: {x:number;y:number}): Promise<BrowserFrame> => ipcRenderer.invoke('vanta:addRepositoryPage', sourceId, path, position),
  onFlowStep:(handler:(event:{id:string;step:import('../main/flowRecording').FlowStep})=>void)=>{const listener=(_event:unknown,value:{id:string;step:import('../main/flowRecording').FlowStep})=>handler(value);ipcRenderer.on('vanta:flowStep',listener);return()=>{ipcRenderer.off('vanta:flowStep',listener)}},
  flowRecording: (id:string,record:boolean):Promise<import('../main/flowRecording').FlowStep[]|void>=>ipcRenderer.invoke('vanta:flowRecording',id,record),
  forkRepositoryFrame: (id: string): Promise<BrowserFrame> => ipcRenderer.invoke('vanta:forkRepositoryFrame', id),
  captureColorSampler: (): Promise<{dataUrl:string;width:number;height:number}> => ipcRenderer.invoke('vanta:captureColorSampler'),
  applyRepositoryDesign: (id: string, patches: import('../main/repositoryDesignBuild').RepositoryPatch[]): Promise<import('../main/repositoryDesignBuild').RepositoryVersion> => ipcRenderer.invoke('vanta:applyRepositoryDesign', id, patches),
  repositoryVersions: (id: string): Promise<import('../main/repositoryDesignBuild').RepositoryVersion[]> => ipcRenderer.invoke('vanta:repositoryVersions', id),
  restoreRepositoryVersion: (id: string, versionId: string): Promise<import('../main/repositoryDesignBuild').RepositoryVersion> => ipcRenderer.invoke('vanta:restoreRepositoryVersion', id, versionId),
  openBranchFolder: (id: string): Promise<void> => ipcRenderer.invoke('vanta:openBranchFolder', id),
  openRepositoryFrame: (repo: import('../main/repositoryRunner').RepositoryInput | null, position: { x: number; y: number }): Promise<BrowserFrame | null> =>
    ipcRenderer.invoke('vanta:openRepositoryFrame', repo, position),
  onLiveStatus: (callback: (message: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message)
    ipcRenderer.on('vanta:liveStatus', listener)
    return () => { ipcRenderer.removeListener('vanta:liveStatus', listener) }
  },
  getStatus: (): Promise<ChromeStatus> => ipcRenderer.invoke('vanta:getStatus'),
  getWorkspace: (): Promise<Workspace> => ipcRenderer.invoke('vanta:getWorkspace'),
  getBrowsers: (): Promise<BrowserFrame[]> => ipcRenderer.invoke('vanta:getBrowsers'),
  createBrowser: (input?: {
    url?: string
    x?: number
    y?: number
    width?: number
    height?: number
  }): Promise<BrowserFrame> => ipcRenderer.invoke('vanta:createBrowser', input),
  createTab: (windowId: string, url?: string): Promise<BrowserFrame> =>
    ipcRenderer.invoke('vanta:createTab', windowId, url),
  activateTab: (windowId: string, tabId: string): Promise<void> =>
    ipcRenderer.invoke('vanta:activateTab', windowId, tabId),
  closeTab: (windowId: string, tabId: string): Promise<void> => ipcRenderer.invoke('vanta:closeTab', windowId, tabId),
  closeBrowser: (id: string): Promise<void> => ipcRenderer.invoke('vanta:closeBrowser', id),
  navigate: (id: string, url: string): Promise<void> => ipcRenderer.invoke('vanta:navigate', id, url),
  back: (id: string): Promise<void> => ipcRenderer.invoke('vanta:back', id),
  forward: (id: string): Promise<void> => ipcRenderer.invoke('vanta:forward', id),
  reload: (id: string): Promise<void> => ipcRenderer.invoke('vanta:reload', id),
  focus: (id: string): Promise<void> => ipcRenderer.invoke('vanta:focus', id),
  focusShell: (): Promise<void> => ipcRenderer.invoke('vanta:focusShell'),
  setCamera: (camera: Camera): Promise<void> => ipcRenderer.invoke('vanta:setCamera', camera),
  updateFrame: (patch: Partial<BrowserFrame> & { id: string }): Promise<void> =>
    ipcRenderer.invoke('vanta:updateFrame', patch),
  setClickThrough: (enabled: boolean): Promise<void> => ipcRenderer.invoke('vanta:setClickThrough', enabled),
  setTheme: (theme: 'light' | 'dark'): Promise<void> => ipcRenderer.invoke('vanta:setTheme', theme),
  getChatBrowserStates: (): Promise<PageState[]> => ipcRenderer.invoke('vanta:getChatBrowserStates'),
  openSidebarBrowser: (id: string, url: string): Promise<void> =>
    ipcRenderer.invoke('vanta:openSidebarBrowser', id, url),
  syncLayout: (items: LayoutSyncItem[]): Promise<void> => ipcRenderer.invoke('vanta:syncLayout', items),
  setInspect: (id: string | null): Promise<void> => ipcRenderer.invoke('vanta:setInspect', id),
  setMesurer: (
    id: string | null,
    mode: { inspect?: boolean; xray?: boolean } | null
  ): Promise<void> => ipcRenderer.invoke('vanta:setMesurer', id, mode),
  setSnapshot: (id: string | null): Promise<void> => ipcRenderer.invoke('vanta:setSnapshot', id),
  snapshotPage: (id: string): Promise<void> => ipcRenderer.invoke('vanta:snapshotPage', id),
  extractStyleGuide: (tabId: string): Promise<import('../shared/pageStyleGuide').PageStyleGuide> => ipcRenderer.invoke('vanta:extractStyleGuide', tabId),
  getDesign: (): Promise<DesignNode[]> => ipcRenderer.invoke('vanta:getDesign'),
  setDesign: (nodes: DesignNode[], fileId?: string): Promise<DesignNode[]> => ipcRenderer.invoke('vanta:setDesign', nodes, fileId),
  /** Put a file on the canvas; the one leaving it is saved. */
  activateFile: (meta: OpenFileMeta, content: FileContent): Promise<void> => ipcRenderer.invoke('vanta:activateFile', meta, content),
  /** Save an open file that isn't on the canvas. */
  saveFile: (meta: OpenFileMeta, content: Partial<FileContent>): Promise<void> => ipcRenderer.invoke('vanta:saveFile', meta, content),
  loadFile: (id: string): Promise<FileDoc | null> => ipcRenderer.invoke('vanta:loadFile', id),
  /** Let go of a file's saved copy, once it is in the Archive. */
  closeFile: (id: string): Promise<void> => ipcRenderer.invoke('vanta:closeFile', id),
  setOpenFiles: (files: OpenFileMeta[]): Promise<void> => ipcRenderer.invoke('vanta:setOpenFiles', files),
  /** Scobe is closing: hand over any edit that hasn't been sent yet. */
  onFlush: (handler: () => void): (() => void) => {
    const listener = () => {
      try { handler() } finally { ipcRenderer.send('vanta:flushed') }
    }
    ipcRenderer.on('vanta:flush', listener)
    return () => ipcRenderer.off('vanta:flush', listener)
  },
  /** A message while saving isn't working; empty once it works again. */
  onSaveState: (handler: (problem: string) => void): (() => void) => {
    const listener = (_event: unknown, problem: string) => handler(problem)
    ipcRenderer.on('vanta:save-state', listener)
    return () => ipcRenderer.off('vanta:save-state', listener)
  },
  addDesign: (node: DesignNode): Promise<DesignNode[]> => ipcRenderer.invoke('vanta:addDesign', node),
  screenshotBrowser: (tabOrWindowId: string): Promise<{ width: number; height: number; dataUrl: string }> =>
    ipcRenderer.invoke('vanta:screenshotBrowser', tabOrWindowId),
  setPages: (pages: DesignPage[], activePageId: string, fileId?: string): Promise<void> =>
    ipcRenderer.invoke('vanta:setPages', pages, activePageId, fileId),
  pickChatAttachments: (kind: 'files' | 'folder'): Promise<ChatAttachment[]> => ipcRenderer.invoke('vanta:pickChatAttachments', kind),
  runAgent: (messages: import('../shared/chatAttachments').ChatAgentMessage[], model?: string, conversationId?: string): Promise<void> =>
    ipcRenderer.invoke('vanta:runAgent', messages, model, conversationId),
  cloudStatus: (): Promise<{ enabled: boolean; signedIn: boolean; email: string }> => ipcRenderer.invoke('vanta:cloudStatus'),
  cloudSendCode: (email: string): Promise<void> => ipcRenderer.invoke('vanta:cloudSendCode', email),
  cloudVerifyCode: (email: string, code: string): Promise<{ enabled: boolean; signedIn: boolean; email: string }> => ipcRenderer.invoke('vanta:cloudVerifyCode', email, code),
  cloudSignOut: (): Promise<{ enabled: boolean; signedIn: boolean; email: string }> => ipcRenderer.invoke('vanta:cloudSignOut'),
  openInAgent: (target: import('../shared/agentHandoff').AgentTarget, prompt: string, folder?: string): Promise<{ opened: boolean; copied: 'prompt' | 'command' | null; message: string }> => ipcRenderer.invoke('vanta:openInAgent', target, prompt, folder),
  sendTeamInvites: (emails: string[], role: 'admin' | 'editor' | 'viewer'): Promise<Array<{ email: string; status: 'sent' | 'existing' | 'failed' }>> => ipcRenderer.invoke('vanta:sendTeamInvites', emails, role),
  speechRealtimeToken: (): Promise<{ token: string }> => ipcRenderer.invoke('vanta:speechRealtimeToken'),
  speechStatus: (): Promise<{ configured: boolean; managed: boolean }> => ipcRenderer.invoke('vanta:speechStatus'),
  speechKey: (key: string): Promise<{ configured: boolean }> => ipcRenderer.invoke('vanta:speechKey', key),
  speechVoices: (): Promise<Array<{ id: string; name: string }>> => ipcRenderer.invoke('vanta:speechVoices'),
  speechCreate: (text: string, voice: string, model: string): Promise<string> => ipcRenderer.invoke('vanta:speechCreate', text, voice, model),
  agentStatus: (): Promise<{ configured: boolean }> => ipcRenderer.invoke('vanta:agentStatus'),
  /** Answer main-process requests that only the canvas can fulfil (render a layer, read tokens). */
  onRpc: (handler: (method: string, args: unknown) => Promise<unknown> | unknown): (() => void) => {
    const listener = async (_event: unknown, request: { id: string; method: string; args: unknown }) => {
      try {
        const result = await handler(request.method, request.args)
        ipcRenderer.send('vanta:rpcResult', { id: request.id, ok: true, result })
      } catch (error) {
        ipcRenderer.send('vanta:rpcResult', { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    }
    ipcRenderer.on('vanta:rpc', listener)
    return () => ipcRenderer.off('vanta:rpc', listener)
  },
  agentSetKey: (key: string): Promise<{ configured: boolean }> => ipcRenderer.invoke('vanta:agentSetKey', key),
  getMcpStatus: (): Promise<McpStatus> => ipcRenderer.invoke('vanta:getMcpStatus'),
  importDesignSystem: (
    mode: 'folder' | 'file'
  ): Promise<{
    root: string
    target: string
    name: string
    skipped: number
    files: Array<{ path: string; content: string }>
    components: import('../shared/designSystemImport').ScannedComponent[]
  } | null> =>
    ipcRenderer.invoke('vanta:importDesignSystem', mode),
  captureRepositoryPreview: (previewUrl?: string, onFirst?: (components: import('../shared/snapshot').RenderedRepositoryComponent[]) => void, repository?: import('../main/repositoryRunner').RepositoryInput, onStatus?: (text: string) => void):
    Promise<import('../shared/snapshot').RenderedRepositoryComponent[]> => {
    const id = globalThis.crypto.randomUUID()
    const first = (_event: unknown, requestId: string, components: import('../shared/snapshot').RenderedRepositoryComponent[]) => {
      if (requestId === id) onFirst?.(components)
    }
    if (onFirst) ipcRenderer.on('vanta:repositoryPreviewFirst', first)
    const status = (_event: unknown, requestId: string, text: string) => {
      if (requestId === id) onStatus?.(text)
    }
    ipcRenderer.on('vanta:repositoryPreviewStatus', status)
    return ipcRenderer.invoke('vanta:captureRepositoryPreview', previewUrl, id, repository)
      .finally(() => {
        ipcRenderer.removeListener('vanta:repositoryPreviewFirst', first)
        ipcRenderer.removeListener('vanta:repositoryPreviewStatus', status)
      })
  },
  listGitLabRepositories: (token?: string): Promise<Awaited<ReturnType<typeof import('../main/designSystemGithub').listGitLabRepositories>>> =>
    ipcRenderer.invoke('vanta:listGitLabRepositories', token),
  listGithubRepositories: (token?: string): Promise<Awaited<ReturnType<typeof import('../main/designSystemGithub').listGithubRepositories>>> =>
    ipcRenderer.invoke('vanta:listGithubRepositories', token),
  importDesignSystemGithub: (input: {
    renderedOnly?: boolean
    provider?: 'github' | 'gitlab'
    repo: string
    branch?: string
    token?: string
  }): Promise<{
    root: string
    target: string
    name: string
    skipped: number
    files: Array<{ path: string; content: string }>
    components: import('../shared/designSystemImport').ScannedComponent[]
    image?: string
  }> => ipcRenderer.invoke('vanta:importDesignSystemGithub', input),
  getAgentMcpLink: (agentId: McpAgentId): Promise<AgentMcpLinkStatus> =>
    ipcRenderer.invoke('vanta:getAgentMcpLink', agentId),
  connectAgentMcp: (agentId: McpAgentId): Promise<AgentMcpLinkStatus> =>
    ipcRenderer.invoke('vanta:connectAgentMcp', agentId),
  disconnectAgentMcp: (agentId: McpAgentId): Promise<AgentMcpLinkStatus> =>
    ipcRenderer.invoke('vanta:disconnectAgentMcp', agentId),
  confirmCloudAgentMcp: (agentId: McpAgentId): Promise<AgentMcpLinkStatus> =>
    ipcRenderer.invoke('vanta:confirmCloudAgentMcp', agentId),
  openRepositorySetupPopup: (provider: 'github' | 'gitlab'): Promise<void> =>
    ipcRenderer.invoke('vanta:openRepositorySetupPopup', provider),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('vanta:openExternal', url),
  jevStatus: (): Promise<JevStatus> => ipcRenderer.invoke('vanta:jevStatus'),
  jevSetKey: (key: string): Promise<JevStatus> => ipcRenderer.invoke('vanta:jevSetKey', key),
  jevAsk: (state: string, questions: JevQuestions): Promise<JevResponse> =>
    ipcRenderer.invoke('vanta:jevAsk', state, questions),
  quiverStatus: (): Promise<QuiverStatus> => ipcRenderer.invoke('vanta:quiverStatus'),
  quiverSetKey: (key: string): Promise<QuiverStatus> => ipcRenderer.invoke('vanta:quiverSetKey', key),
  quiverGenerateSvg: (
    input: QuiverGenerateInput
  ): Promise<{ ok: true; svg: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('vanta:quiverGenerateSvg', input),
  quiverVectorizeSvg: (
    input: QuiverVectorizeInput
  ): Promise<{ ok: true; svg: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('vanta:quiverVectorizeSvg', input),
  quiverAbort: (): void => {
    ipcRenderer.send('vanta:quiverAbort')
  },
  onQuiver: (handler: (event: QuiverStreamEvent) => void): (() => void) => {
    const listener = (_event: unknown, payload: QuiverStreamEvent) => handler(payload)
    ipcRenderer.on('vanta:quiver', listener)
    return () => ipcRenderer.off('vanta:quiver', listener)
  },
  transcriberStatus: (): Promise<TranscriberStatus> => ipcRenderer.invoke('vanta:transcriberStatus'),
  warmTranscriber: (): Promise<TranscriberStatus> => ipcRenderer.invoke('vanta:warmTranscriber'),
  transcribe: (audio: Float32Array): Promise<string> => ipcRenderer.invoke('vanta:transcribe', audio),
  dictationStart: (): Promise<{ ok: true } | { ok: false; error: string }> => ipcRenderer.invoke('vanta:dictationStart'),
  dictationStop: (): Promise<void> => ipcRenderer.invoke('vanta:dictationStop'),
  onDictation: (handler: (event: { type: 'partial' | 'final' | 'error'; text: string }) => void): (() => void) => {
    const listener = (_event: unknown, payload: { type: 'partial' | 'final' | 'error'; text: string }) => handler(payload)
    ipcRenderer.on('vanta:dictation', listener)
    return () => ipcRenderer.off('vanta:dictation', listener)
  },
  onTranscriber: (handler: (status: TranscriberStatus) => void): (() => void) => {
    const listener = (_event: unknown, status: TranscriberStatus) => handler(status)
    ipcRenderer.on('vanta:transcriber', listener)
    return () => ipcRenderer.off('vanta:transcriber', listener)
  },
  removeBackgroundStatus: (): Promise<{ state: 'idle' | 'loading' | 'ready' | 'error'; error?: string }> =>
    ipcRenderer.invoke('vanta:removeBackgroundStatus'),
  warmRemoveBackground: (): Promise<{ state: 'idle' | 'loading' | 'ready' | 'error'; error?: string }> =>
    ipcRenderer.invoke('vanta:warmRemoveBackground'),
  removeBackground: (
    imageDataUrl: string
  ): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('vanta:removeBackground', imageDataUrl),
  onRemoveBackgroundProgress: (handler: (message: string) => void): (() => void) => {
    const listener = (_event: unknown, message: string) => handler(message)
    ipcRenderer.on('vanta:removeBackgroundProgress', listener)
    return () => ipcRenderer.off('vanta:removeBackgroundProgress', listener)
  },
  onRemoveBackgroundStatus: (
    handler: (status: { state: 'idle' | 'loading' | 'ready' | 'error'; error?: string }) => void
  ): (() => void) => {
    const listener = (
      _event: unknown,
      status: { state: 'idle' | 'loading' | 'ready' | 'error'; error?: string }
    ) => handler(status)
    ipcRenderer.on('vanta:removeBackgroundStatus', listener)
    return () => ipcRenderer.off('vanta:removeBackgroundStatus', listener)
  },
  onBrowsers: (handler: (browsers: BrowserFrame[]) => void): (() => void) => {
    const listener = (_event: unknown, browsers: BrowserFrame[]) => handler(browsers)
    ipcRenderer.on('vanta:browsers', listener)
    return () => ipcRenderer.off('vanta:browsers', listener)
  },
  onStatus: (handler: (status: ChromeStatus) => void): (() => void) => {
    const listener = (_event: unknown, status: ChromeStatus) => handler(status)
    ipcRenderer.on('vanta:status', listener)
    return () => ipcRenderer.off('vanta:status', listener)
  },
  onNeedLayout: (handler: () => void): (() => void) => {
    const listener = () => handler()
    ipcRenderer.on('vanta:need-layout', listener)
    return () => ipcRenderer.off('vanta:need-layout', listener)
  },
  onWorkspace: (handler: (workspace: Workspace) => void): (() => void) => {
    const listener = (_event: unknown, workspace: Workspace) => handler(workspace)
    ipcRenderer.on('vanta:workspace', listener)
    return () => ipcRenderer.off('vanta:workspace', listener)
  },
  onInspect: (handler: (info: InspectInfo | null) => void): (() => void) => {
    const listener = (_event: unknown, info: InspectInfo | null) => handler(info)
    ipcRenderer.on('vanta:inspect', listener)
    return () => ipcRenderer.off('vanta:inspect', listener)
  },
  onSnapshot: (handler: (event: SnapshotEvent) => void): (() => void) => {
    const listener = (_event: unknown, event: SnapshotEvent) => handler(event)
    ipcRenderer.on('vanta:snapshot', listener)
    return () => ipcRenderer.off('vanta:snapshot', listener)
  },
  onAgent: (handler: (event: AgentEvent) => void): (() => void) => {
    const listener = (_event: unknown, event: AgentEvent) => handler(event)
    ipcRenderer.on('vanta:agent', listener)
    return () => ipcRenderer.off('vanta:agent', listener)
  },
  /** Layers changed by an agent, and the file they belong to. */
  onDesign: (handler: (nodes: DesignNode[], fileId?: string) => void): (() => void) => {
    const listener = (_event: unknown, nodes: DesignNode[], fileId?: string) => handler(nodes, fileId)
    ipcRenderer.on('vanta:design', listener)
    return () => ipcRenderer.off('vanta:design', listener)
  },
  onBuild: (handler: (event: BuildUiEvent) => void): (() => void) => {
    const listener = (_event: unknown, event: BuildUiEvent) => handler(event)
    ipcRenderer.on('vanta:build', listener)
    return () => ipcRenderer.off('vanta:build', listener)
  },
  onCanvasWheel: (
    handler: (event: {
      deltaX: number
      deltaY: number
      deltaMode: number
      clientX: number
      clientY: number
      ctrlKey: boolean
      metaKey: boolean
      shiftKey: boolean
    }) => void
  ): (() => void) => {
    const listener = (
      _event: unknown,
      payload: {
        deltaX: number
        deltaY: number
        deltaMode: number
        clientX: number
        clientY: number
        ctrlKey: boolean
        metaKey: boolean
        shiftKey: boolean
      }
    ) => handler(payload)
    ipcRenderer.on('vanta:canvas-wheel', listener)
    return () => ipcRenderer.off('vanta:canvas-wheel', listener)
  },
  onCanvasZoomKey: (handler: (event: { key: string; shiftKey: boolean }) => void): (() => void) => {
    const listener = (_event: unknown, payload: { key: string; shiftKey: boolean }) => handler(payload)
    ipcRenderer.on('vanta:canvas-zoom-key', listener)
    return () => ipcRenderer.off('vanta:canvas-zoom-key', listener)
  }
}

contextBridge.exposeInMainWorld('vanta', api)

export type VantaApi = typeof api
