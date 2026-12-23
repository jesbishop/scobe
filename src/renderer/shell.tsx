import { HomeSettings } from './HomeSettings'
import { ThemesPopover } from './ThemePicker'
import { Archive, Settings, Users, Folder, File as IconFile } from 'lucide-react'
import { InviteMembersCard, InviteMembersDialog } from './InviteMembers'
import { HomeWelcome } from './HomeWelcome'
import { HomeToolbar, GRID_COLUMNS, type GridSize, type HomeFilter } from './HomeToolbar'
import { OPEN_CLOUD_ACCOUNT } from './CloudAccount'
import {RulerGuidesPanel} from './RulerGuidesPanel'
import {useRulerGuides} from './rulerGuideStore'
import {CanvasViewMenu} from './CanvasViewMenu'
import type {ComponentLibraryFile} from './componentLibrary'
import type {ClosedFileSummary} from './closedFiles'
import {loadClosedFile} from './closedFiles'
import {OPEN_WORKSPACE_SEARCH} from './RepositoryPages'
import { ComponentAssets } from './ComponentAssets'
import { DesignSystemPanel } from './DesignSystemPanel'
import { DevModePanel } from './DevModePanel'
import { readDevMode, writeDevMode, DEV_MODE_EVENT } from './devModeStore'
import { LayerThumbnail } from './LayerThumbnail'
import { ArrowLeft, ArrowRight, RotateCw, Globe, Eye as LayerImagesIcon, EyeOff as LayerImagesOffIcon, Component, Diamond } from 'lucide-react'
import { GripVertical, Pin } from 'lucide-react'
import { UserRound as LuUserRound, MoreHorizontal as LuMoreHorizontal, ArrowUpDown as LuArrowUpDown, Check as LuCheck, Copy as LuCopy, Archive as LuArchive, ArchiveRestore as LuArchiveRestore, Trash2 as LuTrash2, X as LuX } from 'lucide-react'
import { FileMenuItems } from './HomeFileMenu'
import { IS_WEB } from './platform'
import { GetSnapshotDialog } from './GetSnapshotDialog'
import { PLACEHOLDER_COVERS, placeholderCover } from './placeholderCovers'
import { Compass as LuCompass, Home as LuHome, Clock as LuClock, Star as LuStar, ChevronDown as LuChevronDown, ChevronRight as LuChevronRight, ChevronsUpDown as LuChevronsUpDown, Plus as LuPlus, Search as LuSearch, LayoutGrid as LuLayoutGrid, List as LuList, Pin as LuPin, Sparkles as LuSparkles, Frame as LuFrame, LayoutTemplate as LuLayoutTemplate } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { VariablesPanel } from './VariablesPanel'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { PhotoCameraOutlinedIcon, StraightenIcon, CenterFocusStrongIcon, GridOnIcon, AccessTimeIcon, AddIcon, ArrowForwardIcon, ChangeHistoryIcon, ChatBubbleOutlineOutlinedIcon, CheckIcon, CircleOutlinedIcon, CloseIcon, CropSquareIcon, DescriptionOutlinedIcon, DrawIcon, EastIcon, FrameIcon, FullscreenExitIcon, FullscreenIcon, HorizontalRuleIcon, ImageLayerIcon, Inventory2OutlinedIcon, KeyboardArrowDownIcon, LanguageIcon, MoreHorizIcon, SearchIcon, SettingsOutlinedIcon, StarBorderIcon, TitleIcon, VectorLayerIcon, ViewListIcon, ViewModuleIcon, WidgetsOutlinedIcon } from './lucideIcons'
import type { BrowserFrame, DesignNode, DesignPage, DesignTool, InspectInfo } from '../shared/types'
import type { LayerDropTarget } from '../shared/layerMove'
import type { HistorySource } from './designHistory'
import { CURRENT_USER } from '../shared/comments'
import type { FramePreset } from '../shared/framePresets'
import { DesignInspector } from './DesignInspector'
import { GridPanel } from './GridPanel'
import { setGridPanel, useGridPanel } from './gridTracks'
import { ShapeCaptureOverlay } from './shapeCapture'
import { stepNumberInput } from './numberArrowKeys'
import { TabFavicon } from './tabFavicon'
import { ConnectAgentModal } from './ConnectAgentModal'
import { LayerTree } from './LayerTree'
import { TabsOpenPopup } from './TabsOpenPopup'
import { UrlOmnibox } from './UrlOmnibox'
import { recordVisit } from './urlHistory'
import {
  type AgentMcpLinkStatus,
  type AgentSideBrowserSlot,
  type CodingAgentBinding,
  type CodingAgentId,
  type DockedTabRef,
  AGENT_SIDE_BROWSER_MAX,
  SIDEBAR_BROWSER_ID,
  getCodingAgentMeta
} from '../shared/codingAgents'
import {
  IconCaret,
  IconClose,
  IconCodingAgents,
  IconHome,
  VantaLogo,
  IconMoon,
  IconNavChat,
  IconNavFile,
  IconNavSearch,
  IconNavAssets,
  IconNavDesignSystem,
  IconNavTabs,
  IconNavVariables,
  IconPlus,
  IconSection,
  IconSidebarPanel,
  IconSun,
  IconTextOnPath,
  type IconProps
} from './icons'
import { fileThumbnailUrl } from './fileThumb'

export type RailTab = 'file' | 'chat' | 'search' | 'coding-agents' | 'assets' | 'tabs' | 'variables' | 'design-system'

export type ProjectFile = {
  id: string
  name: string
  folder?: string
  editedAt?: number
  thumbnailUrl?: string
  thumbnailDarkUrl?: string
}

export type LayerItem = {
  id: string
  kind: 'frame' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'polygon' | 'star' | 'path' | 'text' | 'comment' | 'widget' | 'browser' | 'section' | 'image'
  name: string
  selected: boolean
  previewNode?: DesignNode
  previewNodes?: DesignNode[]
  textOnPath?: boolean
  /** Image layer holding live SVG (icons from Snapshot / Create SVG) — shown as a vector. */
  vector?: boolean
  depth?: number
  /** Design parent (frame/section) for nested layers. */
  parentId?: string | null
  /** Frames and sections accept dropped layers. */
  container?: boolean
  hidden?: boolean
  locked?: boolean
}

const SIDEBAR_SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.78 }
/** Expand/shrink chip from the sidebar edge — softer settle than the panel spring. */
const CHIP_EXPAND_SPRING = { type: 'spring' as const, stiffness: 340, damping: 30, mass: 0.92 }
/** Agent fullscreen expand — slightly heavier so the panel feels like it fills the canvas. */
const AGENT_FS_SPRING = { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.78 }
/** Rail section swaps (File ↔ Tabs ↔ …) — quick settle, follows the rail. */
const SECTION_SWITCH_SPRING = { type: 'spring' as const, stiffness: 520, damping: 40, mass: 0.72 }
/** Fast crossfade for rail sections — avoids waiting on exit + per-frame layout sync. */
const SECTION_SWITCH_QUICK = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const }
const RAIL_ORDER: RailTab[] = ['file', 'chat', 'search', 'coding-agents', 'assets', 'tabs', 'variables', 'design-system']
const AGENT_RAIL_WIDTH = 36
const LEFT_RAIL_WIDTH = 60

function measureWorkspaceFillWidth(rightInset = 0) {
  if (typeof window === 'undefined') return 960
  const canvas = document.querySelector('.canvas') as HTMLElement | null
  if (canvas && canvas.clientWidth > 80) {
    // Overlay sits on the canvas column — use its live width so dual-pane
    // fills exactly to the right sidebar (no leftover gap).
    return Math.max(640, canvas.clientWidth)
  }
  return Math.max(640, window.innerWidth - LEFT_RAIL_WIDTH - Math.max(0, rightInset))
}

function SidebarUiToggle({
  side,
  expanded,
  onClick,
  className,
  iconSize = 16
}: {
  side: 'left' | 'right'
  expanded: boolean
  onClick: () => void
  className?: string
  iconSize?: number
}) {
  const label = expanded ? 'Minimize UI' : 'Expand UI'
  const shortcut = side === 'left' ? 'Ctrl+Shift+\\' : undefined
  return (
    <button
      type="button"
      className={className || 'sidebar-min'}
      title={shortcut ? `${label} ${shortcut}` : label}
      aria-label={label}
      aria-expanded={expanded}
      onClick={onClick}
    >
      <IconSidebarPanel side={side} size={iconSize} />
    </button>
  )
}

/** File name that turns into an inline rename field on click, like Figma's file title. */
function FileNameField({
  name,
  onRename,
  variant
}: {
  name: string
  onRename: (name: string) => void
  variant: 'header' | 'chip'
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const cancelled = useRef(false)

  useEffect(() => {
    if (!editing) setDraft(name)
  }, [name, editing])

  const finish = () => {
    if (cancelled.current) {
      cancelled.current = false
      setDraft(name)
      setEditing(false)
      return
    }
    const next = draft.trim()
    if (next && next !== name) onRename(next)
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        autoFocus
        className={`file-name-input is-${variant}`}
        value={draft}
        aria-label="Rename file"
        spellCheck={false}
        style={variant === 'chip' ? { width: `${Math.max(6, draft.length + 2)}ch` } : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={finish}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
          if (event.key === 'Escape') {
            cancelled.current = true
            event.currentTarget.blur()
          }
        }}
      />
    )
  }

  return (
    <button
      type="button"
      className={`file-name-btn is-${variant}`}
      title="Rename file"
      onClick={(event) => {
        event.stopPropagation()
        setEditing(true)
      }}
    >
      <span className="file-name-text">{name}</span>
      {variant === 'header' ? (
        <span className="file-name-caret" aria-hidden>
          <IconCaret size={12} />
        </span>
      ) : null}
    </button>
  )
}

const LAYER_ICONS: Record<LayerItem['kind'], typeof FrameIcon | typeof IconSection> = {
  frame: FrameIcon,
  section: IconSection as typeof FrameIcon,
  rect: CropSquareIcon,
  ellipse: CircleOutlinedIcon,
  line: HorizontalRuleIcon,
  arrow: EastIcon,
  polygon: ChangeHistoryIcon,
  star: StarBorderIcon,
  path: DrawIcon,
  text: TitleIcon,
  comment: ChatBubbleOutlineOutlinedIcon,
  widget: WidgetsOutlinedIcon,
  image: ImageLayerIcon,
  browser: LanguageIcon
}

const RAIL: Array<{ id: RailTab; label: ReactNode; icon: ComponentType<IconProps> | (() => ReactNode); wide?: boolean }> = [
  { id: 'file', label: 'File', icon: IconNavFile },
  { id: 'search', label: 'Search', icon: IconNavSearch },
  {
    id: 'coding-agents',
    label: (
      <>
        Coding
        <br />
        agents
      </>
    ),
    icon: IconCodingAgents,
    wide: true
  },
  { id: 'assets', label: 'Assets', icon: IconNavAssets },
  { id: 'tabs', label: 'Tabs', icon: IconNavTabs },
  {
    id: 'design-system',
    label: (
      <>
        Design
        <br />
        system
      </>
    ),
    icon: IconNavDesignSystem,
    wide: true
  }
]

export function FileTabs({
  files,
  activeId,
  newTabActive = false,
  closedFiles = [],
  onReopen,
  onHome,
  onSelect,
  onClose,
  onNew,
  onCloseNewTab,
  onRename
}: {
  files: ProjectFile[]
  activeId: string
  newTabActive?: boolean
  closedFiles?: ClosedFileSummary[]
  onReopen?: (id:string)=>void|Promise<void>
  onHome: () => void
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
  onCloseNewTab?: () => void
  onRename: (id: string, name: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const skipRename = useRef(false)
  const [getSnapshot,setGetSnapshot]=useState(false)
  const recent=closedFiles.filter(item=>!files.some(f=>f.id===item.id))
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(!(e.ctrlKey||e.metaKey)||!e.shiftKey)return;if(e.key.toLowerCase()==='t'&&recent[0]&&onReopen){e.preventDefault();e.stopImmediatePropagation();void Promise.resolve(onReopen(recent[0].id)).catch(()=>{})}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[recent[0]?.id,onReopen])


  const commitTabRename = (id: string, value: string, currentName: string) => {
    if (skipRename.current) {
      skipRename.current = false
      setEditingId(null)
      return
    }
    const next = value.trim()
    if (next && next !== currentName) onRename(id, next)
    setEditingId(null)
  }

  return (
    <header className="file-tabs">
      {activeId === '' && !newTabActive ? (
        <div className="home-titlebar-profile"><button type="button" className="home-titlebar-logo" title="Scobe home" aria-label="Scobe home" aria-current="page" onClick={onHome}><VantaLogo height={13}/></button><button type="button" className="home-titlebar-search" title="Search" aria-label="Search files, folders, layers and history" onClick={()=>{window.dispatchEvent(new CustomEvent(OPEN_WORKSPACE_SEARCH,{detail:'All'}))}}><LuSearch size={15} strokeWidth={2}/></button></div>
      ) : (
        <button type="button" className="file-tab home-tab" title="Recents" onClick={onHome}>
          <IconHome size={18} />
        </button>
      )}
      <div className="file-tabs-list">
        {files.map((file) => (
          <div
            key={file.id}
            className={
              !newTabActive && file.id === activeId
                ? editingId === file.id
                  ? 'file-tab active is-editing'
                  : 'file-tab active'
                : editingId === file.id
                  ? 'file-tab is-editing'
                  : 'file-tab'
            }
            onClick={() => {
              if (editingId === file.id) return
              onSelect(file.id)
            }}
            onDoubleClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setEditingId(file.id)
            }}
          >
            <span className="file-tab-icon">
              <IconNavFile size={16} />
            </span>
            {editingId === file.id ? (
              <input
                autoFocus
                className="file-tab-name-input"
                defaultValue={file.name}
                aria-label="Rename file"
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onFocus={(event) => event.currentTarget.select()}
                onBlur={(event) => commitTabRename(file.id, event.currentTarget.value, file.name)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    event.currentTarget.blur()
                  }
                  if (event.key === 'Escape') {
                    skipRename.current = true
                    event.currentTarget.blur()
                  }
                }}
              />
            ) : (
              <span className="file-tab-name">{file.name}</span>
            )}
            <button
              type="button"
              className="file-tab-close"
              title="Close"
              onClick={(event) => {
                event.stopPropagation()
                onClose(file.id)
              }}
            >
              <IconClose size={14} />
            </button>
          </div>
        ))}
        {newTabActive ? (
          <div className="file-tab active">
            <span className="file-tab-icon">
              <IconNavFile size={16} />
            </span>
            <span className="file-tab-name">New tab</span>
            <button
              type="button"
              className="file-tab-close"
              title="Close"
              onClick={(event) => {
                event.stopPropagation()
                onCloseNewTab?.()
              }}
            >
              <IconClose size={14} />
            </button>
          </div>
        ) : null}
        <button type="button" className="file-tabs-new" title="New tab" onClick={onNew}>
          <IconPlus size={18} />
        </button>
      </div>
      <span className="titlebar-window-divider" aria-hidden="true"/>
      {/* The browser version has no window buttons here; this spot offers the desktop app instead. */}
      {IS_WEB && <button type="button" className="titlebar-get-snapshot" onClick={() => setGetSnapshot(true)}>Get Snapshot</button>}
      {getSnapshot && <GetSnapshotDialog onClose={() => setGetSnapshot(false)} />}
      {/* On Home the logo sits at the top left instead. */}
      {!(activeId === '' && !newTabActive) && <VantaLogo plain height={12} className="titlebar-scobe-logo titlebar-history-logo"/>}
    </header>
  )
}

function WorkspaceRail({ tab, onTab, theme, onToggleTheme, canOpenFile = true, showTabs = false }: {
  tab: RailTab
  onTab: (tab: RailTab) => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  canOpenFile?: boolean
  showTabs?: boolean
}) {
  const themesButton = useRef<HTMLButtonElement>(null)
  const [themesOpen, setThemesOpen] = useState(false)
  return (
    <nav aria-label="Sidebar navigation" className="leftbar-rail">
      <div className="leftbar-rail-top">
        {RAIL.filter(item => item.id !== 'coding-agents' && (showTabs || item.id !== 'tabs')).map(item => {
          const Icon = item.icon
          const label = item.id === 'file' ? 'Files' : item.id === 'design-system' ? 'Design system' : String(item.label)
          return (
            <button key={item.id} type="button" data-rail-tooltip={label} aria-label={label}
              aria-pressed={tab === item.id || (tab === 'variables' && item.id === 'design-system')}
              disabled={!canOpenFile && item.id !== 'file' && item.id !== 'search'}
              className={`rail-item${tab === item.id || (tab === 'variables' && item.id === 'design-system') ? ' active' : ''}`}
              onClick={() => onTab(item.id)}>
              <span className="rail-icon"><Icon size={16} /></span>
            </button>
          )
        })}
      </div>
      {/* Themes: opens a card with Light / Dark / System and every theme style. */}
      <button ref={themesButton} type="button" className={`rail-theme rail-themes${themesOpen ? ' is-open' : ''}`} data-rail-tooltip={themesOpen ? undefined : 'Themes'} aria-label="Themes"
        aria-haspopup="dialog" aria-expanded={themesOpen} onClick={() => setThemesOpen(open => !open)}>
        {/* The old light/dark toggle icon: a moon in light mode, a sun in dark. */}
        <span className="rail-icon">{theme === 'dark' ? <IconSun /> : <IconMoon />}</span>
      </button>
      {themesOpen && themesButton.current && <ThemesPopover anchor={themesButton.current} theme={theme} onClose={() => setThemesOpen(false)} />}
    </nav>
  )
}

export function LeftSidebar({
  tab,
  onTab,
  theme,
  onToggleTheme,
  fileName,
  onRenameFile,
  browsers,
  onFocusWindow: _onFocusWindow,
  onActivateTab,
  onCloseTab,
  chats,
  activeChatId,
  onSelectChat,
  onTogglePinChat,
  onMoveChat,
  onNewChat,
  chatPane,
  chatContent,
  onChatPane,
  canvasHistory = [],
  onRestoreHistory,
  onSearchLayers,
  pages,
  activePageId,
  pageQuery,
  onPageQuery,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onPageAction,
  layers,
  variableFileId = 'default',
  onApplyVariable,
  hasCanvasSelection = false,
  onApplyDesignStyle,
  onApplyVariableMode,
  componentNodes = [],
  onOpenRepository,
  onInsertComponent,
  onSelectLayer,
  onHoverLayer,
  onRenameLayer,
  onOpenLayerMenu,
  onToggleLayerVisible,
  onToggleLayerLock,
  onMoveLayers,
  onCollapseLayersToken = 0,
  panelOpen,
  panelWidth,
  onTogglePanel,
  onResizePanel,
  rightOpen = true,
  rightWidth = 241,
  codingActive,
  codingAgentUrl,
  codingRecents,
  codingPopup,
  codingFullscreen,
  dockedTab,
  sideBrowsers,
  hideFullscreenControl = false,
  tabsPopup,
  onTabsPopup,
  onOpenTabInCanvas,
  onOpenTabToLeft,
  onCodingPopup,
  onCodingChoose,
  onCodingResume,
  onCodingFullscreen,
  onCodingAgentNavigate,
  onCodingAgentBack,
  onCodingAgentForward,
  onCodingAgentReload,
  onDockTab,
  onUndockTab,
  onDockedTabNavigate,
  onDockedTabBack,
  onDockedTabForward,
  onDockedTabReload,
  onAddAgentSideBrowser,
  onCloseSideBrowser,
  onCloseCodingAgent,
  onSideBrowserUrl,
  onSideBrowserNavigate,
  onSideBrowserBack,
  onSideBrowserForward,
  onSideBrowserReload,
  onAgentHole,
  onSideBrowserHole,
  onChromeLayout
}: {
  tab: RailTab
  onTab: (tab: RailTab) => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  fileName: string
  onRenameFile: (name: string) => void
  browsers: BrowserFrame[]
  dockedTab: DockedTabRef | null
  onDockTab: (windowId: string, tabId: string) => void
  onUndockTab: () => void
  onDockedTabNavigate: (url: string) => void
  onDockedTabBack: () => void
  onDockedTabForward: () => void
  onDockedTabReload: () => void
  onFocusWindow: (id: string) => void
  onActivateTab: (windowId: string, tabId: string) => void
  onCloseTab: (windowId: string, tabId: string) => void
  chats: Array<{ id: string; title: string; prompt: string; pinned?: boolean }>
  activeChatId: string
  onSelectChat: (id: string) => void
  onTogglePinChat: (id: string) => void
  onMoveChat: (sourceId: string, targetId: string | null, after: boolean, pinned: boolean) => void
  onNewChat: () => void
  chatPane: 'chat' | 'history'
  chatContent?: ReactNode
  onChatPane: (pane: 'chat' | 'history') => void
  canvasHistory?: CanvasHistoryItem[]
  onRestoreHistory?: (id: string) => void
  onSearchLayers?: () => void
  pages: DesignPage[]
  activePageId: string
  pageQuery: string
  onPageQuery: (value: string) => void
  onSelectPage: (id: string) => void
  onAddPage: () => void
  onRenamePage: (id: string, name: string) => void
  onPageAction?: (ids: string[], action: 'copy-link' | 'duplicate' | 'delete' | 'up' | 'down' | 'top' | 'bottom') => void
  layers: LayerItem[]
  variableFileId?: string
  onApplyVariable?: (id:string,field:string)=>void
  hasCanvasSelection?: boolean
  onApplyDesignStyle?: (style: import('./styleStore').FileStyle) => void
  onApplyVariableMode?: (collectionId:string,modeId:string)=>void
  componentNodes?: DesignNode[]
  onOpenRepository?: (repo: import('../main/repositoryRunner').RepositoryInput | null) => Promise<void>
  onInsertComponent?: (id:string,sourceFile?:ComponentLibraryFile)=>void
  onSelectLayer: (id: string, kind: LayerItem['kind']) => void
  onHoverLayer?: (id: string | null) => void
  onRenameLayer: (id: string, name: string) => void
  onOpenLayerMenu?: (id: string, kind: LayerItem['kind'], rect: DOMRect) => void
  onToggleLayerVisible?: (id: string) => void
  onToggleLayerLock?: (id: string) => void
  onMoveLayers?: (ids: string[], target: LayerDropTarget) => void
  onCollapseLayersToken?: number
  panelOpen: boolean
  panelWidth: number
  onTogglePanel: () => void
  onResizePanel: (width: number) => void
  rightOpen?: boolean
  rightWidth?: number
  codingActive: CodingAgentBinding | null
  codingAgentUrl: string
  codingRecents: CodingAgentBinding[]
  codingPopup: boolean
  codingFullscreen: boolean
  sideBrowsers: AgentSideBrowserSlot[]
  hideFullscreenControl?: boolean
  tabsPopup: boolean
  onTabsPopup: (open: boolean) => void
  onOpenTabInCanvas: () => void
  onOpenTabToLeft: () => void
  onCodingPopup: (open: boolean) => void
  onCodingChoose: (agentId: CodingAgentId, openUrl?: string) => void
  onCodingResume: (id: string) => void
  onCodingFullscreen: () => void
  onCodingAgentNavigate: (url: string) => void
  onCodingAgentBack: () => void
  onCodingAgentForward: () => void
  onCodingAgentReload: () => void
  onAddAgentSideBrowser: () => void
  onCloseSideBrowser: (id: string) => void
  onCloseCodingAgent: () => void
  onSideBrowserUrl: (id: string, url: string) => void
  onSideBrowserNavigate: (id: string, url: string) => void
  onSideBrowserBack: (id: string) => void
  onSideBrowserForward: (id: string) => void
  onSideBrowserReload: (id: string) => void
  onAgentHole: (el: HTMLDivElement | null) => void
  onSideBrowserHole: (id: string, el: HTMLDivElement | null) => void
  onChromeLayout?: () => void
}) {
  useEffect(() => {
    const openMcp = () => onCodingPopup(true)
    window.addEventListener('scobe:open-mcp', openMcp)
    return () => window.removeEventListener('scobe:open-mcp', openMcp)
  }, [onCodingPopup])
  const codingSidebar = Boolean(codingActive && tab === 'coding-agents')
  const dockedTabSidebar = Boolean(dockedTab && tab === 'tabs')
  const leftBrowserSidebar = codingSidebar || dockedTabSidebar
  const hasOpenTabs = browsers.some((frame) => frame.tabs.length > 0)
  const sideBrowserCount = sideBrowsers.length

  // Never leave the Tabs rail empty — jump back to File when the last tab is gone.
  useEffect(() => {
    if (tab !== 'tabs') return
    if (hasOpenTabs || dockedTab || tabsPopup) return
    onTab('file')
  }, [tab, hasOpenTabs, dockedTab, tabsPopup, onTab])
  const canAddSideBrowser = sideBrowserCount < AGENT_SIDE_BROWSER_MAX
  const dockedTabUrl =
    dockedTabSidebar && dockedTab
      ? browsers.find((frame) => frame.id === dockedTab.windowId)?.tabs.find((item) => item.id === dockedTab.tabId)?.url ||
        ''
      : ''
  const openTabCandidates = [
    ...browsers.flatMap((frame) =>
      frame.tabs.map((item) => ({
        id: item.id,
        windowId: frame.id,
        title: item.title,
        url: item.url,
        favicon: item.favicon
      }))
    ),
    ...(codingActive
      ? [
          {
            id: SIDEBAR_BROWSER_ID,
            windowId: SIDEBAR_BROWSER_ID,
            title: getCodingAgentMeta(codingActive.agentId).name,
            url: codingAgentUrl,
            favicon: getCodingAgentMeta(codingActive.agentId).favicon
          }
        ]
      : []),
    ...sideBrowsers.map((slot) => {
      let title = slot.url
      try {
        title = new URL(slot.url).hostname.replace(/^www\./, '') || slot.url
      } catch {
        /* keep */
      }
      return {
        id: slot.id,
        windowId: slot.id,
        title,
        url: slot.url,
        favicon: ''
      }
    })
  ]
  const reduceMotion = useReducedMotion()
  const notifyLayout = () => onChromeLayout?.()
  const prevTabRef = useRef(tab)
  const sectionDir = RAIL_ORDER.indexOf(tab) >= RAIL_ORDER.indexOf(prevTabRef.current) ? 1 : -1
  useEffect(() => {
    prevTabRef.current = tab
  }, [tab])
  const sectionKey = dockedTabSidebar
    ? `tabs-dock-${dockedTab?.tabId || 'tab'}`
    : tab === 'coding-agents' && codingActive
      ? `agent-${codingActive.id}`
      : tab === 'variables' || tab === 'design-system' ? 'design-system-views' : tab
  const sectionTransition = reduceMotion ? { duration: 0.01 } : SECTION_SWITCH_QUICK
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [draggingChat, setDraggingChat] = useState<string | null>(null)
  const [chatDrop, setChatDrop] = useState<{ id: string; after: boolean } | null>(null)
  const visibleChats = chats.filter(chat => !chatSearch.trim() || (chat.title + ' ' + chat.prompt).toLowerCase().includes(chatSearch.trim().toLowerCase()))
  const rightInset = codingFullscreen || !rightOpen ? 0 : rightWidth
  const [browserPanelLimit, setBrowserPanelLimit] = useState(268)
  const [fillPanelW, setFillPanelW] = useState(() => measureWorkspaceFillWidth(rightInset))
  const openRef = useRef(panelOpen)
  const fsRef = useRef(codingFullscreen)
  const wasOpen = openRef.current
  const wasFs = fsRef.current
  const fsToggled = codingFullscreen !== wasFs
  const resizingPanel = panelOpen && wasOpen && !fsToggled && !codingFullscreen
  openRef.current = panelOpen
  fsRef.current = codingFullscreen
  const activeSpring = reduceMotion
    ? { duration: 0.01 }
    : fsToggled || codingFullscreen || sideBrowserCount > 0
      ? AGENT_FS_SPRING
      : resizingPanel
        ? { duration: 0 }
        : SIDEBAR_SPRING
  const chipSpring = reduceMotion ? { duration: 0.14 } : CHIP_EXPAND_SPRING
  const leftChipMotion = reduceMotion
    ? { initial: false as const, animate: { opacity: 1, scaleX: 1, scaleY: 1 }, exit: undefined }
    : {
        initial: { opacity: 0, scaleX: 0.28, scaleY: 0.9 },
        animate: { opacity: 1, scaleX: 1, scaleY: 1 },
        exit: { opacity: 0, scaleX: 0.28, scaleY: 0.9 }
      }

  const showPanel = panelOpen || codingFullscreen
  const showAgentRail = leftBrowserSidebar && showPanel
  const showSideBrowsers = Boolean(showAgentRail && sideBrowserCount > 0)
  const paneCount = 1 + sideBrowserCount

  useEffect(() => {
    // Full screen runs from the left rail to the very edge of the window (the canvas column can stop
    // short of it, e.g. beside a collapsed right sidebar); otherwise fill the canvas column.
    const update = () => {
      if (codingFullscreen && !showSideBrowsers) {
        const railRight = document.querySelector('.slim-leftbar .leftbar-rail')?.getBoundingClientRect().right ?? LEFT_RAIL_WIDTH
        setFillPanelW(Math.max(640, Math.floor(window.innerWidth - railRight)))
      } else setFillPanelW(measureWorkspaceFillWidth(rightInset))
    }
    update()
    window.addEventListener('resize', update)
    const canvas = document.querySelector('.canvas')
    const ro = canvas ? new ResizeObserver(update) : null
    if (canvas && ro) ro.observe(canvas)
    return () => {
      window.removeEventListener('resize', update)
      ro?.disconnect()
    }
  }, [rightInset, showSideBrowsers, codingFullscreen, panelOpen, sideBrowserCount])

  useLayoutEffect(() => {
    const measure = () => {
      const toolbar = document.querySelector('.canvas-toolbar-stack')?.getBoundingClientRect()
      const rail = document.querySelector('.slim-leftbar .leftbar-rail')?.getBoundingClientRect()
      const railRight = rail?.right || 0
      const edge = toolbar?.left ?? (window.innerWidth - 640) / 2
      setBrowserPanelLimit(Math.max(44, Math.floor(edge - railRight - AGENT_RAIL_WIDTH - 16)))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [leftBrowserSidebar, panelOpen, codingFullscreen])
  const boundedPanelWidth = leftBrowserSidebar && !codingFullscreen && !showSideBrowsers ? Math.min(panelWidth, browserPanelLimit) : panelWidth
  const railW = showAgentRail ? AGENT_RAIL_WIDTH : 0
  // Multi-pane fills the workspace (to the right sidebar / window edge) and splits evenly.
  const dualFillW = Math.max(railW + 640, fillPanelW)
  const dualContentW = Math.max(640, dualFillW - railW)
  const sideW = showSideBrowsers ? Math.floor(dualContentW / paneCount) : 0
  const agentContentW = showSideBrowsers
    ? dualContentW - sideW * sideBrowserCount
    : codingFullscreen
      ? Math.max(320, fillPanelW - railW)
      : boundedPanelWidth
  const targetPanelWidth = showPanel
    ? showSideBrowsers || codingFullscreen
      ? dualFillW
      : boundedPanelWidth + railW
    : 0
  // Snap multi-pane width so side browsers aren't clipped while the panel is still narrow.
  const dualPane = showSideBrowsers || codingFullscreen
  const panelTransition = reduceMotion
    ? { duration: 0.01 }
    : dualPane
      ? { type: 'spring' as const, stiffness: 520, damping: 40, mass: 0.72 }
      : activeSpring

  return (
    <aside
      className={`leftbar slim-leftbar${leftBrowserSidebar ? ' has-coding-agent' : ''}${codingFullscreen ? ' has-agent-full' : ''}${panelOpen ? '' : ' is-panel-collapsed'}`}
    >
      <WorkspaceRail showTabs={!IS_WEB} tab={tab} theme={theme} onToggleTheme={onToggleTheme}
        onTab={next => {
          if (next === 'tabs' && !hasOpenTabs && !dockedTab) onTabsPopup(true)
          else onTab(next)
        }}
      />
      <motion.div
        className={
          showPanel
            ? `leftbar-panel${tab === 'chat' ? ' is-chat' : ''}${leftBrowserSidebar ? ' coding-agents-panel' : ''}${codingFullscreen ? ' is-agent-full' : ''}${showAgentRail ? ' has-agent-rail' : ''}`
            : `leftbar-panel is-collapsed${tab === 'chat' ? ' is-chat' : ''}${leftBrowserSidebar ? ' coding-agents-panel' : ''}${codingFullscreen ? ' is-agent-full' : ''}${showAgentRail ? ' has-agent-rail' : ''}`
        }
        initial={false}
        animate={{
          width: targetPanelWidth,
          opacity: showPanel ? 1 : 0
        }}
        transition={panelTransition}
        style={{ pointerEvents: showPanel ? 'auto' : 'none', maxWidth: leftBrowserSidebar && !codingFullscreen && !showSideBrowsers ? browserPanelLimit + railW : undefined }}
        onAnimationComplete={notifyLayout}
      >
        <motion.div
          className="leftbar-panel-inner"
          initial={false}
          style={{
            flex: codingFullscreen && !showSideBrowsers ? '1 1 auto' : '0 0 auto',
            minWidth: 0
          }}
          animate={{ width: agentContentW }}
          transition={panelTransition}
          onAnimationComplete={notifyLayout}
        >
        <AnimatePresence initial={false}>
          {tab !== 'coding-agents' && !dockedTabSidebar ? (
            <motion.div
              key="leftbar-filehead"
              className="leftbar-filehead"
              initial={reduceMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={sectionTransition}
            >
              <div className="leftbar-filename">
                <FileNameField name={fileName} onRename={onRenameFile} variant="header" />
              </div>
              {tab === 'chat' && <button type="button" className="chat-sidebar-search-toggle" aria-label="Search chats" title="Search chats" aria-expanded={chatSearchOpen} onClick={() => { setChatSearchOpen(value => !value); setChatSearch('') }}><SearchIcon size={16} /></button>}
              <SidebarUiToggle side="left" expanded iconSize={18} onClick={onTogglePanel} />
            </motion.div>
          ) : null}
        </AnimatePresence>
        <AnimatePresence mode="popLayout" initial={false} onExitComplete={notifyLayout}>
          <motion.div
            key={sectionKey}
            className="leftbar-section"
            custom={sectionDir}
            initial={reduceMotion ? false : { opacity: 0, y: sectionDir * 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: sectionDir * -4 }}
            transition={sectionTransition}
            onAnimationComplete={notifyLayout}
          >
        {tab === 'assets' && <ComponentAssets fileId={variableFileId} fileName={fileName} nodes={componentNodes} onInsert={onInsertComponent}/>}
        {tab === 'file' && (
          <div className="leftbar-body pages-layers">
            <PagesLayers
              pages={pages}
              activePageId={activePageId}
              onSearchLayers={onSearchLayers}
              pageQuery={pageQuery}
              onPageQuery={onPageQuery}
              onSelectPage={onSelectPage}
              onAddPage={onAddPage}
              onRenamePage={onRenamePage}
              onPageAction={onPageAction}
              layers={layers}
              onSelectLayer={onSelectLayer}
              onHoverLayer={onHoverLayer}
              onRenameLayer={onRenameLayer}
              onOpenLayerMenu={onOpenLayerMenu}
              onToggleLayerVisible={onToggleLayerVisible}
              onToggleLayerLock={onToggleLayerLock}
              onMoveLayers={onMoveLayers}
              collapseToken={onCollapseLayersToken}
            />
          </div>
        )}
        {tab === 'chat' && chatContent}
        {tab === 'chat' && !chatContent && (
          <div className="leftbar-chat-list">
            <div className="chat-sidebar-toolbar"><SidebarSegment
              layoutId="chat-pane-pill"
              value={chatPane}
              options={[
                { id: 'chat', label: 'Chat' },
                { id: 'history', label: 'Canvas edits' }
              ]}
              onChange={onChatPane}
            /></div>
            {chatSearchOpen && <div className="chat-sidebar-search"><SearchIcon size={14} /><input autoFocus value={chatSearch} onChange={event => setChatSearch(event.target.value)} placeholder="Search chats" aria-label="Search conversations" onKeyDown={event => { if (event.key === 'Escape') { setChatSearch(''); setChatSearchOpen(false) } }} /><button type="button" aria-label="Close chat search" onClick={() => { setChatSearch(''); setChatSearchOpen(false) }}><CloseIcon size={13} /></button></div>}
            <button type="button" className="chat-new-conversation" onClick={onNewChat}><svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M10 10l7-7-2-2-7 7-1 4 3-2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>New chat</button>
            {(['Pinned', 'Recents'] as const).map(group => <section key={group} className="chat-conversation-group" aria-label={group} onDragOver={event => { if (draggingChat) event.preventDefault() }} onDrop={event => { if (!draggingChat) return; event.preventDefault(); onMoveChat(draggingChat, null, true, group === 'Pinned'); setDraggingChat(null); setChatDrop(null) }}>
              <div className="chat-list-head"><span>{group}</span></div>
              <div className="chat-list">
                {visibleChats.filter(chat => group === 'Pinned' ? chat.pinned : !chat.pinned).map(chat => <div key={chat.id} draggable
                  className={`chat-conversation-row${chat.id === activeChatId ? ' is-active' : ''}${draggingChat === chat.id ? ' is-dragging' : ''}${chatDrop?.id === chat.id ? chatDrop.after ? ' drop-after' : ' drop-before' : ''}`}
                  onDragStart={event => { setDraggingChat(chat.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-scobe-chat', chat.id) }}
                  onDragEnd={() => { setDraggingChat(null); setChatDrop(null) }}
                  onDragOver={event => { if (!draggingChat || draggingChat === chat.id) return; event.preventDefault(); event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); setChatDrop({ id: chat.id, after: event.clientY > box.top + box.height / 2 }) }}
                  onDrop={event => { if (!draggingChat) return; event.preventDefault(); event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); onMoveChat(draggingChat, chat.id, event.clientY > box.top + box.height / 2, group === 'Pinned'); setDraggingChat(null); setChatDrop(null) }}
                  onKeyDown={event => { if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return; const peers = visibleChats.filter(item => group === 'Pinned' ? item.pinned : !item.pinned); const index = peers.findIndex(item => item.id === chat.id); const next = peers[index + (event.key === 'ArrowUp' ? -1 : 1)]; if (!next) return; event.preventDefault(); onMoveChat(chat.id, next.id, event.key === 'ArrowDown', group === 'Pinned') }}>
                  <GripVertical className="chat-conversation-grip" size={12} aria-hidden="true" />
                  <button type="button" className="chat-conversation-title" title={chat.title} aria-current={chat.id === activeChatId ? 'page' : undefined} onClick={() => onSelectChat(chat.id)}>{chat.title}</button>
                  <button type="button" className="chat-conversation-pin" title={chat.pinned ? 'Unpin conversation' : 'Pin conversation'} aria-label={`${chat.pinned ? 'Unpin' : 'Pin'} ${chat.title}`} aria-pressed={Boolean(chat.pinned)} onClick={() => onTogglePinChat(chat.id)}><Pin size={14} strokeWidth={1.6} fill={chat.pinned ? 'currentColor' : 'none'} aria-hidden="true" /></button>
                </div>)}
                {group === 'Pinned' && !chats.some(chat => chat.pinned) && <p className="chat-pinned-empty">Pin a conversation to keep it here.</p>}
                {group === 'Recents' && !chats.length && <p className="chat-pinned-empty">No conversations yet.</p>}
              </div>
            </section>)}
            {chatSearch.trim() && !visibleChats.length && <p className="chat-pinned-empty">No matching conversations.</p>}
          </div>
        )}
        {tab === 'search' && (
          <div className="leftbar-body">
            <input className="panel-search" placeholder="Search" />
            <p className="panel-note">Search across files, layers, and browsers will land here.</p>
          </div>
        )}
        {tab === 'coding-agents' && codingActive && (
            <div className="ca-dock-enter">
              <DockedBrowserPanel
                fullscreen={codingFullscreen}
                url={codingAgentUrl}
                showAddressBar
                canvasMcpAgentId={codingActive.agentId}
                onNavigate={onCodingAgentNavigate}
                onBack={onCodingAgentBack}
                onForward={onCodingAgentForward}
                onReload={onCodingAgentReload}
                onClose={onCloseCodingAgent}
                onHole={onAgentHole}
                openTabs={openTabCandidates.filter((item) => item.id !== SIDEBAR_BROWSER_ID)}
                onSwitchTab={onActivateTab}
              />
            </div>
        )}
        {tab === 'tabs' && (hasOpenTabs || dockedTabSidebar) && (
          dockedTabSidebar ? (
            <div className="ca-dock-enter">
              <DockedBrowserPanel
                fullscreen={codingFullscreen}
                url={dockedTabUrl}
                showAddressBar
                onNavigate={onDockedTabNavigate}
                onBack={onDockedTabBack}
                onForward={onDockedTabForward}
                onReload={onDockedTabReload}
                onClose={onUndockTab}
                onHole={onAgentHole}
                openTabs={openTabCandidates.filter((item) => item.id !== dockedTab?.tabId)}
                allTabs={openTabCandidates}
                activeTabId={dockedTab?.tabId}
                onSwitchTab={onActivateTab}
              />
            </div>
          ) : (
            <div className="leftbar-body pages-layers">
              <div className="tree-head">
                <span>Tabs</span>
                <span className="tree-head-actions">
                  <button type="button" className="tree-search-icon" title="Search workspace" aria-label="Search workspace" onClick={() => onTab('search')}>
                    <SearchIcon sx={{ fontSize: 16 }} />
                  </button>
                  <button type="button" title="New tab" aria-label="New tab" onClick={() => onTabsPopup(true)}>
                    <AddIcon sx={{ fontSize: 18 }} />
                  </button>
                </span>
              </div>
              <div className="panel-kicker">Open tabs</div>
              {browsers.flatMap((frame) =>
                frame.tabs.map((item) => {
                  const isDocked = dockedTab?.tabId === item.id
                  return (
                    <div key={item.id} className={item.id === frame.activeTabId ? 'panel-tab is-active' : 'panel-tab'}>
                      <button
                        type="button"
                        className="panel-tab-main"
                        onClick={() => onActivateTab(frame.id, item.id)}
                      >
                        <TabFavicon tab={item} />
                        <span>{item.title || item.url || 'New tab'}</span>
                      </button>
                      <button
                        type="button"
                        className={`panel-tab-dock${isDocked ? ' is-docked' : ''}`}
                        title={isDocked ? 'Close left panel' : 'Open on left'}
                        aria-label={isDocked ? 'Close left panel' : 'Open tab on left'}
                        aria-pressed={isDocked}
                        onClick={() => {
                          if (isDocked) onUndockTab()
                          else onDockTab(frame.id, item.id)
                        }}
                      >
                        {isDocked ? <FullscreenExitIcon sx={{ fontSize: 14 }} /> : <FullscreenIcon sx={{ fontSize: 14 }} />}
                      </button>
                      <button
                        type="button"
                        className="panel-tab-close"
                        title="Close tab"
                        aria-label="Close tab"
                        onClick={() => onCloseTab(frame.id, item.id)}
                      >
                        <IconClose size={12} />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          )
        )}
        {tab === 'variables' && (
          <div className="leftbar-body tokens-body">
            <div data-variables-navigation=""/>
          </div>
        )}
        {tab === 'design-system' && (
          <DesignSystemPanel onOpenRepository={onOpenRepository} fileId={variableFileId} fileName={fileName} nodes={componentNodes} onInsert={onInsertComponent} onOpenVariables={() => onTab('variables')} hasCanvasSelection={hasCanvasSelection}
            onApplyVariable={onApplyVariable} onApplyStyle={onApplyDesignStyle} />
        )}
          </motion.div>
        </AnimatePresence>
        </motion.div>
        <AnimatePresence onExitComplete={notifyLayout}>
          {sideBrowsers.map((slot) =>
            showAgentRail ? (
              <motion.div
                key={slot.id}
                className="ca-side-browser-motion"
                style={{ width: sideW, flex: `0 0 ${sideW}px` }}
                initial={reduceMotion ? false : { opacity: 0, x: 36 }}
                animate={{ opacity: 1, x: 0 }}
                exit={
                  reduceMotion
                    ? { opacity: 0, transition: { duration: 0.08 } }
                    : { opacity: 0, x: 36 }
                }
                transition={reduceMotion ? { duration: 0.01 } : AGENT_FS_SPRING}
                onUpdate={notifyLayout}
                onAnimationComplete={notifyLayout}
              >
                <AgentSideBrowser
                  url={slot.url}
                  onUrlChange={(url) => onSideBrowserUrl(slot.id, url)}
                  onNavigate={(url) => onSideBrowserNavigate(slot.id, url)}
                  onBack={() => onSideBrowserBack(slot.id)}
                  onForward={() => onSideBrowserForward(slot.id)}
                  onReload={() => onSideBrowserReload(slot.id)}
                  onClose={() => onCloseSideBrowser(slot.id)}
                  onHole={(el) => onSideBrowserHole(slot.id, el)}
                  openTabs={openTabCandidates.filter((item) => item.id !== slot.id)}
                  onSwitchTab={onActivateTab}
                />
              </motion.div>
            ) : null
          )}
        </AnimatePresence>
        {showAgentRail && (
          <DockedBrowserRail
            fullscreen={codingFullscreen}
            hideFullscreen={hideFullscreenControl || sideBrowserCount > 0}
            canAddBrowser={canAddSideBrowser}
            sideBrowserCount={sideBrowserCount}
            onFullscreen={onCodingFullscreen}
            onAddBrowser={onAddAgentSideBrowser}
            onMinimize={onTogglePanel}
          />
        )}
        {panelOpen && !codingFullscreen && !showSideBrowsers && (
          <SidebarResizer
            side="left"
            width={boundedPanelWidth}
            onResize={width => onResizePanel(leftBrowserSidebar ? Math.min(width, browserPanelLimit) : width)}
          />
        )}
      </motion.div>
      <AnimatePresence>
        {!panelOpen && !codingFullscreen && tab!=='variables' && (
          <motion.div
            key="left-ui-chip"
            className="sidebar-ui-chip left is-file-chip"
            initial={leftChipMotion.initial}
            animate={leftChipMotion.animate}
            exit={leftChipMotion.exit}
            transition={chipSpring}
          >
            <FileNameField name={fileName} onRename={onRenameFile} variant="chip" />
            <button
              type="button"
              className="collapsed-left-ui-toggle"
              title="Expand UI Ctrl+Shift+\\"
              aria-label="Expand UI"
              onClick={onTogglePanel}
            >
              <IconSidebarPanel side="left" size={17} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <VariablesPanel panelOpen={panelOpen} onTogglePanel={onTogglePanel} fileName={fileName} active={tab==='variables'} fileId={variableFileId} onApply={onApplyVariable} onApplyMode={onApplyVariableMode} onMinimize={()=>onTab('design-system')} onExpand={()=>onTab('variables')} onClose={()=>onTab('design-system')}/>
      <ConnectAgentModal
        open={codingPopup}
        initialAgentId={codingRecents[0]?.agentId || 'codex'}
        onClose={() => onCodingPopup(false)}
        onDone={(agentId, openUrl) => {
          onCodingPopup(false)
          onCodingChoose(agentId, openUrl)
        }}
      />
      <TabsOpenPopup
        open={tabsPopup}
        onClose={() => onTabsPopup(false)}
        onOpenInCanvas={onOpenTabInCanvas}
        onOpenToLeft={onOpenTabToLeft}
      />
    </aside>
  )
}

function BrowserAddressBar({
  url,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onClose,
  openTabs = [],
  onSwitchTab
}: {
  url: string
  onNavigate: (url: string) => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onClose?: () => void
  openTabs?: Array<{ id: string; windowId: string; title: string; url: string; favicon: string }>
  onSwitchTab?: (windowId: string, tabId: string) => void
}) {
  const [draft, setDraft] = useState(url)
  useEffect(() => {
    setDraft(url)
  }, [url])

  return (
    <div className="ca-side-browser-toolbar chat-research-address" data-chrome-overlay="">
      <button type="button" title="Back" aria-label="Back" onClick={onBack}>
        <ArrowLeft size={14} />
      </button>
      <button type="button" title="Forward" aria-label="Forward" onClick={onForward}>
        <ArrowRight size={14} />
      </button>
      <button type="button" title="Reload" aria-label="Reload" onClick={onReload}>
        <RotateCw size={14} />
      </button>
      <UrlOmnibox
        value={draft}
        onChange={setDraft}
        openTabs={openTabs}
        onSubmit={(next) => {
          recordVisit({ url: next, title: '' })
          setDraft(next)
          onNavigate(next)
        }}
        onSwitchTab={
          onSwitchTab
            ? ({ tabId, windowId }) => {
                if (windowId) onSwitchTab(windowId, tabId)
              }
            : undefined
        }
      />
      {onClose && (
        <button type="button" title="Close browser" aria-label="Close browser" onClick={onClose}>
          <IconClose size={12} />
        </button>
      )}
    </div>
  )
}

function CanvasMcpLinkStrip({ agentId }: { agentId: CodingAgentId }) {
  const [link, setLink] = useState<AgentMcpLinkStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<'url' | 'prompt' | 'steps' | null>(null)

  useEffect(() => {
    let cancelled = false
    setLink(null)
    const getLink = window.vanta.getAgentMcpLink
    if (typeof getLink !== 'function') return
    void getLink(agentId)
      .then((status) => {
        if (!cancelled) setLink(status)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [agentId])

  const connected = link?.state === 'connected'
  const needsSetup = link?.state === 'needs-setup'
  const apiReady = typeof window.vanta.getAgentMcpLink === 'function'
  const cloudReady = Boolean(link?.publicUrl)
  const showSetup = Boolean(link && (needsSetup || (connected && cloudReady)))
  const label = !apiReady
    ? 'Scobe MCP · Restart app'
    : !link
      ? 'Scobe MCP'
      : busy
        ? 'Scobe MCP · Tunneling…'
        : connected
          ? 'Scobe MCP · Ready'
          : needsSetup && cloudReady
            ? 'Scobe MCP · Add in Agents'
            : needsSetup
              ? 'Scobe MCP · Setup'
              : 'Scobe MCP · Off'

  const copyText = async (text: string, kind: 'url' | 'prompt' | 'steps') => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      /* ignore */
    }
  }

  const onConnect = async () => {
    if (busy || typeof window.vanta.connectAgentMcp !== 'function') return
    setBusy(true)
    try {
      const status = await window.vanta.connectAgentMcp(agentId)
      setLink(status)
      if (status.publicUrl) await copyText(status.publicUrl, 'url')
      else if (status.setupSnippet) await copyText(status.setupSnippet, 'steps')
    } catch {
      /* ignore */
    } finally {
      setBusy(false)
    }
  }

  const onDisconnect = async () => {
    if (busy || typeof window.vanta.disconnectAgentMcp !== 'function') return
    setBusy(true)
    try {
      const status = await window.vanta.disconnectAgentMcp(agentId)
      setLink(status)
    } catch {
      /* ignore */
    } finally {
      setBusy(false)
    }
  }

  const onConfirm = async () => {
    if (busy || typeof window.vanta.confirmCloudAgentMcp !== 'function') return
    setBusy(true)
    try {
      const status = await window.vanta.confirmCloudAgentMcp(agentId)
      setLink(status)
    } catch {
      /* ignore */
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ca-mcp-link" data-chrome-overlay="">
      <div className="ca-mcp-link-strip" title={link?.detail || undefined}>
        <span
          className={`ca-mcp-link-dot${connected ? ' is-on' : needsSetup ? ' is-warn' : ''}`}
          aria-hidden
        />
        <span className="ca-mcp-link-label">{label}</span>
        <span className="ca-mcp-link-spacer" />
        {link?.state !== 'off' && link != null ? (
          <button type="button" className="ca-mcp-link-btn" disabled={busy} onClick={() => void onDisconnect()}>
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            className="ca-mcp-link-btn is-primary"
            disabled={busy || !apiReady || !link}
            onClick={() => void onConnect()}
          >
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        )}
      </div>
      {link && showSetup && (
        <div className="ca-mcp-setup">
          <p className="ca-mcp-setup-title">
            {agentId === 'cursor'
              ? 'Cursor Agents use Cursor canvas unless you add Scobe MCP'
              : 'Add Scobe MCP in this agent site'}
          </p>
          <ol className="ca-mcp-setup-steps">
            <li>
              Copy tunnel URL
              <button
                type="button"
                className="ca-mcp-link-btn"
                disabled={busy || !link.publicUrl}
                onClick={() => void copyText(link.publicUrl || '', 'url')}
              >
                {copied === 'url' ? 'Copied' : cloudReady ? 'Copy URL' : 'No tunnel'}
              </button>
            </li>
            <li>
              Agents → MCP → add HTTP <code>scobe</code> → enable it
            </li>
            <li>
              New chat, paste Scobe prompt (never Cursor canvas)
              <button
                type="button"
                className="ca-mcp-link-btn"
                disabled={busy || !link.buildPrompt}
                onClick={() => void copyText(link.buildPrompt || '', 'prompt')}
              >
                {copied === 'prompt' ? 'Copied' : 'Copy prompt'}
              </button>
            </li>
          </ol>
          {needsSetup && cloudReady && (
            <button type="button" className="ca-mcp-link-btn is-primary" disabled={busy} onClick={() => void onConfirm()}>
              I’ve added Scobe MCP
            </button>
          )}
          {!cloudReady && link.state !== 'off' && (
            <p className="ca-mcp-setup-note">Tunnel not running — click Connect again.</p>
          )}
        </div>
      )}
    </div>
  )
}

function DockedBrowserPanel({
  fullscreen,
  onHole,
  showAddressBar = false,
  canvasMcpAgentId,
  url = '',
  onNavigate,
  onBack,
  onForward,
  onReload,
  onClose,
  openTabs = [],
  onSwitchTab,
  allTabs,
  activeTabId
}: {
  fullscreen: boolean
  onHole: (el: HTMLDivElement | null) => void
  showAddressBar?: boolean
  /** Every open tab in order, plus which one this panel shows: the tab strip then keeps their order. */
  allTabs?: Array<{ id: string; windowId: string; title: string; url: string; favicon: string }>
  activeTabId?: string
  /** When set, show opt-in Connect strip for this coding agent (Paper-style). */
  canvasMcpAgentId?: CodingAgentId
  url?: string
  onNavigate?: (url: string) => void
  onBack?: () => void
  onForward?: () => void
  onReload?: () => void
  onClose?: () => void
  openTabs?: Array<{ id: string; windowId: string; title: string; url: string; favicon: string }>
  onSwitchTab?: (windowId: string, tabId: string) => void
}) {
  const addressBar = Boolean(showAddressBar && onNavigate && onBack && onForward && onReload)
  return (
    <div
      className={`ca-panel ca-panel-browser${fullscreen ? ' is-full' : ''}${addressBar || onClose ? ' has-address-bar' : ''}${canvasMcpAgentId ? ' has-mcp-link' : ''}`}
    >
      {addressBar && !canvasMcpAgentId && <div className="docked-browser-chat-chrome">
        <div className="chat-research-tabbar"><div className="chat-research-tabs" role="tablist" aria-label="Browser tabs">
          {/* With the full tab list, tabs keep their places and the open one is just marked (it doesn't jump to the front). */}
          {allTabs && activeTabId && allTabs.some(tab => tab.id === activeTabId) ? allTabs.map(tab => tab.id === activeTabId
            ? <div className="chat-research-tab is-active" key={tab.id}><button type="button" role="tab" aria-selected="true" title={tab.title || url}><TabFavicon tab={{...tab,url:url || tab.url}} /><span>{tab.title || (() => { try { return new URL(url || '').hostname.replace(/^www\./,'') } catch { return 'New tab' } })()}</span></button>{onClose && <button type="button" className="chat-research-close-tab" aria-label="Close browser tab" onClick={onClose}><IconClose size={12} /></button>}</div>
            : <div className="chat-research-tab" key={tab.id}><button type="button" role="tab" aria-selected="false" title={tab.title || tab.url} onClick={() => onSwitchTab?.(tab.windowId,tab.id)}><TabFavicon tab={tab} /><span>{tab.title || 'New tab'}</span></button></div>) : <>
          <div className="chat-research-tab is-active"><button type="button" role="tab" aria-selected="true" title={url}><TabFavicon tab={{url:url || 'about:blank',favicon:''}} /><span>{(() => { try { return new URL(url || '').hostname.replace(/^www\./,'') } catch { return 'New tab' } })()}</span></button>{onClose && <button type="button" className="chat-research-close-tab" aria-label="Close browser tab" onClick={onClose}><IconClose size={12} /></button>}</div>
          {openTabs?.filter(tab => tab.url !== url).map(tab => <div className="chat-research-tab" key={tab.id}><button type="button" role="tab" aria-selected="false" title={tab.title || tab.url} onClick={() => onSwitchTab?.(tab.windowId,tab.id)}><TabFavicon tab={tab} /><span>{tab.title || 'New tab'}</span></button></div>)}
          </>}
        </div></div>
      </div>}
      {addressBar ? (
        <BrowserAddressBar
          url={url}
          onNavigate={onNavigate!}
          onBack={onBack!}
          onForward={onForward!}
          onReload={onReload!}
          onClose={onClose}
          openTabs={openTabs}
          onSwitchTab={onSwitchTab}
        />
      ) : onClose ? (
        <div className="ca-side-browser-toolbar ca-main-browser-toolbar" data-chrome-overlay="">
          <span className="ca-main-browser-toolbar-spacer" />
          <button type="button" title="Close browser" aria-label="Close browser" onClick={onClose}>
            <IconClose size={12} />
          </button>
        </div>
      ) : null}
      {canvasMcpAgentId ? <CanvasMcpLinkStrip agentId={canvasMcpAgentId} /> : null}
      <div className="ca-chrome-host live" ref={onHole} />
    </div>
  )
}

function DockedBrowserRail({
  fullscreen,
  hideFullscreen,
  canAddBrowser,
  sideBrowserCount,
  onFullscreen,
  onAddBrowser,
  onMinimize
}: {
  fullscreen: boolean
  hideFullscreen: boolean
  canAddBrowser: boolean
  sideBrowserCount: number
  onFullscreen: () => void
  onAddBrowser: () => void
  onMinimize: () => void
}) {
  const [inspectPopup, setInspectPopup] = useState(false)
  const [inspection, setInspection] = useState({ inspect: false, xray: false })
  const popupRoot = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  useEffect(() => {
    if (!inspectPopup) return
    const close = (event: PointerEvent) => { if (!popupRoot.current?.contains(event.target as Node)) setInspectPopup(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setInspectPopup(false) }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key) }
  }, [inspectPopup])
  const toggleInspection = (action: 'inspect' | 'xray') => {
    const active = !inspection[action]
    setInspection(value => ({ ...value, [action]: active }))
    window.dispatchEvent(new CustomEvent('scobe:docked-browser-tool', { detail: { action, active } }))
  }
  return (
    <div className="ca-agent-rail" data-chrome-overlay="">
      {!hideFullscreen && (
        <button
          type="button"
          className={`ca-agent-rail-btn${fullscreen ? ' is-full' : ''}`}
          title={fullscreen ? 'Exit full screen' : 'Full screen'}
          aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
          aria-pressed={fullscreen}
          onClick={onFullscreen}
        >
          {fullscreen ? <FullscreenExitIcon sx={{ fontSize: 18 }} /> : <FullscreenIcon sx={{ fontSize: 18 }} />}
        </button>
      )}
      <button
        type="button"
        className={`ca-agent-rail-btn${sideBrowserCount > 0 ? ' is-full' : ''}`}
        title={canAddBrowser ? 'Add browser' : 'Browser limit reached'}
        aria-label="Add browser"
        aria-pressed={sideBrowserCount > 0}
        disabled={!canAddBrowser}
        onClick={onAddBrowser}
      >
        <LanguageIcon sx={{ fontSize: 18 }} />
      </button>
      <button type="button" className="ca-agent-rail-btn" title="Snapshot to canvas" aria-label="Snapshot to canvas" onClick={() => window.dispatchEvent(new CustomEvent('scobe:docked-browser-tool', { detail: { action: 'snapshot', active: true } }))}><PhotoCameraOutlinedIcon sx={{ fontSize:18 }} /></button>
      <div className="ca-inspect-control" ref={popupRoot}>
        <button type="button" className="ca-agent-rail-btn" title="Measure and inspect" aria-label="Measure and inspect" aria-expanded={inspectPopup} onClick={() => setInspectPopup(value => !value)}><StraightenIcon sx={{ fontSize:18 }} /></button>
        <AnimatePresence>{inspectPopup && <motion.div className="ca-inspect-popup" data-chrome-overlay="" role="menu" aria-label="Inspection options" initial={{ opacity:0, x:reduceMotion ? 0 : 4 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0 }} transition={{ duration:0.15 }}>
          <button type="button" role="menuitemcheckbox" aria-checked={inspection.inspect} onClick={() => toggleInspection('inspect')}><CenterFocusStrongIcon sx={{ fontSize:16 }} /><span>Inspect</span><span>{inspection.inspect ? '✓' : ''}</span></button>
          <button type="button" role="menuitemcheckbox" aria-checked={inspection.xray} onClick={() => toggleInspection('xray')}><GridOnIcon sx={{ fontSize:16 }} /><span>X-ray</span><span>{inspection.xray ? '✓' : ''}</span></button>
        </motion.div>}</AnimatePresence>
      </div>
      {!fullscreen && (
        <SidebarUiToggle
          side="left"
          expanded
          iconSize={16}
          className="ca-agent-rail-btn ca-agent-rail-min"
          onClick={onMinimize}
        />
      )}
    </div>
  )
}

function AgentSideBrowser({
  url,
  onUrlChange,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onClose,
  onHole,
  openTabs = [],
  onSwitchTab
}: {
  url: string
  onUrlChange: (url: string) => void
  onNavigate: (url: string) => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onClose: () => void
  onHole: (el: HTMLDivElement | null) => void
  openTabs?: Array<{ id: string; windowId: string; title: string; url: string; favicon: string }>
  onSwitchTab?: (windowId: string, tabId: string) => void
}) {
  return (
    <div className="ca-side-browser">
      <BrowserAddressBar
        url={url}
        onNavigate={(next) => {
          onUrlChange(next)
          onNavigate(next)
        }}
        onBack={onBack}
        onForward={onForward}
        onReload={onReload}
        onClose={onClose}
        openTabs={openTabs}
        onSwitchTab={onSwitchTab}
      />
      <div className="ca-panel ca-panel-browser ca-side-browser-body">
        <div className="ca-chrome-host live ca-side-browser-hole" ref={onHole} />
      </div>
    </div>
  )
}

function LayerEyeOpenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}

function LayerEyeClosedIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8s-2.5 4.5-6.5 4.5S1.5 8 1.5 8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3 13.5 13 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

function LayerLockOpenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="3.25" y="7.4" width="9.5" height="6.1" rx="1.5" stroke="currentColor" strokeWidth="1.25" fill="none" />
      <path
        d="M5.4 7.4V5.05c0-1.55 1.15-2.7 2.7-2.7 1.1 0 2.05.6 2.45 1.5"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

function LayerLockClosedIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="3.25" y="7.4" width="9.5" height="6.1" rx="1.5" stroke="currentColor" strokeWidth="1.25" fill="none" />
      <path
        d="M5.4 7.4V5.05c0-1.55 1.2-2.7 2.7-2.7s2.7 1.15 2.7 2.7V7.4"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

export type CanvasHistoryItem = { id: string; at: number; label: string; source: HistorySource }

const HISTORY_SOURCE_LABEL: Record<HistorySource, string> = { you: 'You', chat: 'Chat', agent: 'Agent' }

function historyTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 45) return 'Just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const date = new Date(at)
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return date.toDateString() === new Date(now).toDateString()
    ? time
    : `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`
}

/** Two-option switch with a sliding pill, like the Design / Theme switch. */
function SidebarSegment<T extends string>({
  value,
  options,
  onChange,
  layoutId
}: {
  value: T
  options: Array<{ id: T; label: string }>
  onChange: (value: T) => void
  layoutId: string
}) {
  const reduceMotion = useReducedMotion()
  return (
    <div className="sidebar-segment" role="tablist">
      {options.map((option) => {
        const active = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`sidebar-segment-btn${active ? ' is-active' : ''}`}
            onClick={() => onChange(option.id)}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                className="sidebar-segment-pill"
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40, mass: 0.7 }}
              />
            ) : null}
            <span className="sidebar-segment-label">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Jev quick-edit versions only. Restoring an older version remains undoable. */
function CanvasHistoryList({ entries, currentId, onRestore }: { entries: CanvasHistoryItem[]; currentId?: string; onRestore?: (id: string) => void }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => setNow(Date.now()), [entries])
  if (!entries.length) return <p className="panel-empty">Your Jev quick edits will appear here.</p>
  return (
    <div className="history-list" role="list">
      {entries.map((entry) => {
        const current = entry.id === currentId
        const meta = `Jev quick edit · ${historyTime(entry.at, now)}`
        return (
          <button
            key={entry.id}
            type="button"
            role="listitem"
            className={`history-item${current ? ' is-current' : ''}`}
            disabled={current || !onRestore}
            title={current ? 'This is the canvas right now' : 'Restore this version'}
            onClick={() => onRestore?.(entry.id)}
          >
            <span className={`history-dot is-${entry.source}`} aria-hidden="true" />
            <span className="history-copy">
              <span className="history-label">{entry.label}</span>
              <span className="history-meta">{meta}</span>
            </span>
            <span className="history-action">{current ? 'Current' : 'Restore'}</span>
          </button>
        )
      })}
    </div>
  )
}

function PagesLayers({
  onSearchLayers,
  pages,
  activePageId,
  pageQuery,
  onPageQuery,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onPageAction,
  layers,
  onSelectLayer,
  onHoverLayer,
  onRenameLayer,
  onOpenLayerMenu,
  onToggleLayerVisible,
  onToggleLayerLock,
  onMoveLayers,
  collapseToken = 0
}: {
  pages: DesignPage[]
  activePageId: string
  pageQuery: string
  onPageQuery: (value: string) => void
  onSelectPage: (id: string) => void
  onAddPage: () => void
  onRenamePage: (id: string, name: string) => void
  onPageAction?: (ids: string[], action: 'copy-link' | 'duplicate' | 'delete' | 'up' | 'down' | 'top' | 'bottom') => void
  layers: LayerItem[]
  onSelectLayer: (id: string, kind: LayerItem['kind']) => void
  onHoverLayer?: (id: string | null) => void
  onRenameLayer: (id: string, name: string) => void
  onOpenLayerMenu?: (id: string, kind: LayerItem['kind'], rect: DOMRect) => void
  onToggleLayerVisible?: (id: string) => void
  onToggleLayerLock?: (id: string) => void
  onMoveLayers?: (ids: string[], target: LayerDropTarget) => void
  collapseToken?: number
  onSearchLayers?: () => void
}) {
  const [editingPage,setEditingPage]=useState<{id:string;value:string}|null>(null)
  const renamingPageRef=useRef<string|null>(null)
  const beginPageRename=(page:DesignPage)=>{renamingPageRef.current=page.id;setEditingPage({id:page.id,value:page.name})}
  const finishPageRename=()=>{if(!editingPage||renamingPageRef.current!==editingPage.id)return;renamingPageRef.current=null;const name=editingPage.value.trim();if(name&&name!==pages.find(p=>p.id===editingPage.id)?.name)onRenamePage(editingPage.id,name);setEditingPage(null)}
  const [layersExpanded,setLayersExpanded] = useState(true)
  const [showLayerImages,setShowLayerImages] = useState(()=>{try{return localStorage.getItem('scobe:show-layer-images')!=='false'}catch{return true}})
  const visiblePages = pages.filter((page) => page.name.toLowerCase().includes(pageQuery.trim().toLowerCase()))
  // Ctrl/Cmd-click adds pages to a selection, Shift-click selects a range; right-click opens the page menu for them.
  const [pickedPages,setPickedPages]=useState<string[]>([])
  const [pageMenu,setPageMenu]=useState<{ids:string[];x:number;y:number}|null>(null)
  const pageMenuRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(!pageMenu)return;const close=(event:PointerEvent)=>{if(!pageMenuRef.current?.contains(event.target as Node))setPageMenu(null)};const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setPageMenu(null)};window.addEventListener('pointerdown',close,true);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',close,true);window.removeEventListener('keydown',key)}},[pageMenu])
  const clickPage=(event:React.MouseEvent,page:DesignPage)=>{
    if(event.ctrlKey||event.metaKey){setPickedPages(list=>list.includes(page.id)?list.filter(id=>id!==page.id):[...(list.length?list:[activePageId]),page.id]);return}
    if(event.shiftKey){const from=pages.findIndex(item=>item.id===activePageId),to=pages.findIndex(item=>item.id===page.id);setPickedPages(pages.slice(Math.min(from,to),Math.max(from,to)+1).map(item=>item.id));return}
    setPickedPages([]);onSelectPage(page.id)
  }
  const pageMenuFor=(event:React.MouseEvent,page:DesignPage)=>{
    if(!onPageAction)return
    event.preventDefault()
    const ids=pickedPages.includes(page.id)&&pickedPages.length>1?pages.filter(item=>pickedPages.includes(item.id)).map(item=>item.id):[page.id]
    if(ids.length===1){setPickedPages([]);if(page.id!==activePageId)onSelectPage(page.id)}
    setPageMenu({ids,x:Math.min(event.clientX,window.innerWidth-232),y:Math.min(event.clientY,window.innerHeight-(ids.length>1?220:330))})
  }
  const runPageAction=(action:Parameters<NonNullable<typeof onPageAction>>[1]|'rename')=>{
    if(!pageMenu)return
    const ids=pageMenu.ids
    setPageMenu(null)
    if(action==='rename'){const page=pages.find(item=>item.id===ids[0]);if(page)beginPageRename(page);return}
    onPageAction?.(ids,action)
    if(action==='delete'||action==='duplicate')setPickedPages([])
  }
  const openMenu = (layer: LayerItem, target: HTMLElement) => {
    onSelectLayer(layer.id, layer.kind)
    if (layer.kind === 'browser' || layer.kind === 'comment') return
    onOpenLayerMenu?.(layer.id, layer.kind, target.getBoundingClientRect())
  }
  const layerActions = (layer: LayerItem) => {
    if (layer.kind === 'browser' || layer.kind === 'comment') return null
    const hidden = Boolean(layer.hidden)
    const locked = Boolean(layer.locked)
    return (
      <span className="layer-row-actions">
        <button
          type="button"
          className={`layer-row-action${locked ? ' is-on' : ''}`}
          title={locked ? 'Unlock' : 'Lock'}
          aria-label={locked ? 'Unlock layer' : 'Lock layer'}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onToggleLayerLock?.(layer.id)
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {locked ? <LayerLockClosedIcon /> : <LayerLockOpenIcon />}
        </button>
        <button
          type="button"
          className={`layer-row-action${hidden ? ' is-on' : ''}`}
          title={hidden ? 'Show' : 'Hide'}
          aria-label={hidden ? 'Show layer' : 'Hide layer'}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onToggleLayerVisible?.(layer.id)
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {hidden ? <LayerEyeClosedIcon /> : <LayerEyeOpenIcon />}
        </button>
      </span>
    )
  }
  return (
    <>
      <div className="tree-head">
        <span>Pages</span>
        <span className="tree-head-actions">
          <button type="button" className="tree-search-icon" title="Search layers" aria-label="Search layers" onClick={onSearchLayers}>
            <SearchIcon sx={{ fontSize: 16 }} />
          </button>
          <button type="button" title="New page" onClick={onAddPage}>
            <AddIcon sx={{ fontSize: 18 }} />
          </button>
        </span>
      </div>
      <div className="tree-list">
        {visiblePages.map((page) => (
          <div key={page.id} role="button" tabIndex={0} aria-current={page.id===activePageId?'page':undefined} className={'tree-row page-row'+(page.id===activePageId?' is-active':'')+(pickedPages.includes(page.id)?' is-picked':'')} title="Double-click to rename page" onClick={event=>clickPage(event,page)} onContextMenu={event=>pageMenuFor(event,page)} onDoubleClick={()=>beginPageRename(page)} onKeyDown={event=>{if(event.target!==event.currentTarget)return;if(event.key==='F2'){event.preventDefault();event.stopPropagation();beginPageRename(page)}else if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelectPage(page.id)}}}>
            {editingPage?.id===page.id?<input autoFocus aria-label="Page name" className="page-name-input" value={editingPage.value} onFocus={event=>event.currentTarget.select()} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onChange={event=>setEditingPage({...editingPage,value:event.target.value})} onBlur={finishPageRename} onKeyDown={event=>{event.stopPropagation();if(event.key==='Enter'){event.preventDefault();finishPageRename()}else if(event.key==='Escape'){event.preventDefault();renamingPageRef.current=null;setEditingPage(null)}}}/>:<span className="page-row-name">{page.name}</span>}
          </div>
        ))}
        {visiblePages.length === 0 && <p className="panel-empty">No pages</p>}
      </div>
      {pageMenu&&createPortal(<div ref={pageMenuRef} className="home-file-context home-file-menu page-context-menu" data-chrome-overlay="" role="menu" aria-label={pageMenu.ids.length>1?`${pageMenu.ids.length} pages`:'Page options'} style={{left:pageMenu.x,top:pageMenu.y}} onContextMenu={event=>event.preventDefault()}>
        {(()=>{
          const many=pageMenu.ids.length>1,first=pages.findIndex(page=>page.id===pageMenu.ids[0]),last=pages.findIndex(page=>page.id===pageMenu.ids.at(-1))
          const atTop=pages.slice(0,pageMenu.ids.length).every(page=>pageMenu.ids.includes(page.id)),atBottom=pages.slice(-pageMenu.ids.length).every(page=>pageMenu.ids.includes(page.id))
          const item=(action:Parameters<typeof runPageAction>[0],label:string,danger=false,disabled=false)=><button key={action} type="button" role="menuitem" className={danger?'is-danger':''} disabled={disabled} onClick={()=>runPageAction(action)}><span>{label}</span></button>
          return <>
            {!many&&<>{item('copy-link','Copy link to page')}<i className="home-file-menu-sep"/></>}
            {!many&&item('rename','Rename page')}
            {item('duplicate',many?`Duplicate ${pageMenu.ids.length} pages`:'Duplicate page')}
            <i className="home-file-menu-sep"/>
            {!atTop&&first>0&&item('up','Move up')}
            {!atBottom&&last<pages.length-1&&item('down','Move down')}
            {!atTop&&item('top','Move to top')}
            {!atBottom&&item('bottom','Move to bottom')}
            {(!atTop||!atBottom)&&<i className="home-file-menu-sep"/>}
            {item('delete',many?`Delete ${pageMenu.ids.length} pages`:'Delete page',true,pageMenu.ids.length>=pages.length)}
          </>
        })()}
      </div>,document.body)}
      <div className="tree-head layers-heading">
        <button type="button" className="layers-heading-toggle" aria-expanded={layersExpanded} onClick={()=>{setLayersExpanded(value=>!value);onHoverLayer?.(null)}}><IconCaret size={12} style={{transform:layersExpanded?undefined:'rotate(-90deg)'}}/><span>Layers</span></button>
        <button type="button" className="layers-collapse-all" title={showLayerImages?'Hide layer images':'Show layer images'} aria-label={showLayerImages?'Hide layer images':'Show layer images'} aria-pressed={showLayerImages} onClick={()=>{const next=!showLayerImages;setShowLayerImages(next);try{localStorage.setItem('scobe:show-layer-images',String(next))}catch{}}}>{showLayerImages?<LayerImagesIcon size={14}/>:<LayerImagesOffIcon size={14}/>}</button>
      </div>
      <div hidden={!layersExpanded}>
      <LayerTree
        layers={layers}
        collapseToken={collapseToken}
        showThumbnails={showLayerImages}
        onSelectLayer={onSelectLayer}
              onHoverLayer={onHoverLayer}
        onRenameLayer={onRenameLayer}
        onOpenMenu={openMenu}
        onMoveLayers={onMoveLayers}
        renderActions={layerActions}
        renderIcon={(layer) => {
          if (layer.previewNode?.componentInstance) return <Diamond size={16}/>
          if (layer.previewNode?.componentDefinition) return <Component size={16}/>
          if (layer.textOnPath) return <IconTextOnPath size={16} />
          if (layer.kind === 'section') return <IconSection size={16} />
          const Icon = layer.vector ? VectorLayerIcon : LAYER_ICONS[layer.kind]
          return <Icon sx={{ fontSize: 16 }} />
        }}
      />
      </div>
    </>
  )
}

function SidebarResizer({
  side,
  width,
  onResize,
  style
}: {
  side: 'left' | 'right'
  width: number
  onResize: (width: number) => void
  style?: CSSProperties
}) {
  const drag = useRef({ x: 0, width: 0 })
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    drag.current = { x: event.clientX, width }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const dx = event.clientX - drag.current.x
    const next = side === 'left' ? drag.current.width + dx : drag.current.width - dx
    onResize(Math.min(720, Math.max(200, Math.round(next))))
  }
  return (
    <div
      className={`sidebar-resizer ${side}`}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
    />
  )
}

function BranchActivity({ id, onRestored }: { id: string; onRestored?: (id: string) => void }) {
  const [versions, setVersions] = useState<import('../main/repositoryDesignBuild').RepositoryVersion[]>([])
  const [error, setError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const refresh = () => { void window.vanta.repositoryVersions(id).then(setVersions).catch(e => setError(e.message)) }
  useEffect(() => { refresh(); window.addEventListener('scobe:repository-built', refresh); return () => window.removeEventListener('scobe:repository-built', refresh) }, [id])
  // Keep this section out of the way until a build creates the first version.
  if (!versions.length && !error) return null
  return <div className="repository-versions">
    <strong>Code</strong><span>Versions</span>
    {error && <small role="alert">{error}</small>}
    {[...versions].reverse().map((version, index) => <div key={version.id} className="repository-version">
      <span className="repository-version-dot"/>
      <div><b>{version.label}</b><small>{new Date(version.createdAt).toLocaleString()}{index === 0 ? ' · Now' : ''}</small>
      {index > 0 && <button className="prop-copy-link" disabled={restoring} onClick={async () => {
        setRestoring(true)
        try { await window.vanta.restoreRepositoryVersion(id, version.id); onRestored?.(id); refresh() }
        catch(error) { setError(error instanceof Error ? error.message : 'Restore failed') }
        finally { setRestoring(false) }
      }}>Restore this version</button>}</div>
    </div>)}
  </div>
}

export function RightSidebar({
  zoom,
  inspect,
  inspectOn,
  page,
  node,
  nodes = [],
  selectedIds = [],
  onAlign,
  onSpace,
  browser,
  repositoryBrowser,
  onRepositoryRestored,
  tool,
  onPatchPage,
  onPatchNode,
  onPatchMany,
  onEnableAutoLayout,
  onReorderChildren,
  onPatchBrowser,
  onSpawnFrame,
  onSpawnBrowser,
  onZoom,
  onCopyLink,
  open,
  width,
  onToggle,
  onResize,
  commentsMode = false,
  commentsPanel = null,
  browserPanel = null,
  decisionsPanel = null,
  theme = 'light',
  hideExpandChip = false,
  quickEdits,
  variableFileId = 'default',
  fileName = 'Untitled'
}: {
  variableFileId?: string
  fileName?: string
  zoom: number
  inspect: InspectInfo | null
  inspectOn: boolean
  page: DesignPage
  node: DesignNode | null
  nodes?: DesignNode[]
  selectedIds?: string[]
  onAlign?: (action: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom') => void
  onSpace?: (axis: 'x' | 'y', gap: number) => void
  browser: BrowserFrame | null
  repositoryBrowser?: BrowserFrame | null
  onRepositoryRestored?: (id: string) => void
  tool?: DesignTool
  theme?: 'light' | 'dark'
  onPatchPage: (patch: Partial<DesignPage>) => void
  onPatchNode: (id: string, patch: Partial<DesignNode>) => void
  onPatchMany?: (patches: Array<{ id: string; patch: Partial<DesignNode> }>) => void
  onEnableAutoLayout?: (id: string, opts?: { mode?: 'horizontal' | 'vertical'; wrap?: boolean }) => void
  onReorderChildren?: (parentId: string, orderedChildIds: string[], parentPatch?: Partial<DesignNode>) => void
  onPatchBrowser: (id: string, patch: { x?: number; y?: number; width?: number; height?: number }) => void
  onSpawnFrame?: (preset: FramePreset) => void
  onSpawnBrowser?: (preset: FramePreset) => void
  onZoom: () => void
  onCopyLink: () => void
  open: boolean
  width: number
  onToggle: () => void
  onResize: (width: number) => void
  commentsMode?: boolean
  commentsPanel?: ReactNode
  browserPanel?: ReactNode
  /** When set (Jev mode), replaces the design inspector with the Decisions log. */
  decisionsPanel?: ReactNode
  hideExpandChip?: boolean
  quickEdits?: ReactNode
}) {
  const reduceMotion = useReducedMotion()
  const rulerGuides = useRulerGuides()
  const [devMode, setDevMode] = useState(readDevMode)
  useEffect(() => {
    const sync = (event: Event) => setDevMode(Boolean((event as CustomEvent<{ on: boolean }>).detail?.on))
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && event.code === 'KeyD') {
        event.preventDefault()
        writeDevMode(!readDevMode())
      }
    }
    window.addEventListener(DEV_MODE_EVENT, sync)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(DEV_MODE_EVENT, sync)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  const gridPanel = useGridPanel()
  const gridFrame = gridPanel && node?.id === gridPanel.frameId && node.layout?.grid ? node : null
  useEffect(() => {
    if (gridPanel && !gridFrame) setGridPanel(null)
  }, [gridPanel, gridFrame])
  const openRef = useRef(open)
  const skipWidthSpring = open && openRef.current
  openRef.current = open
  const panelSpring = reduceMotion
    ? { duration: 0.01 }
    : skipWidthSpring
      ? { duration: 0 }
      : SIDEBAR_SPRING
  const chipSpring = reduceMotion ? { duration: 0.14 } : CHIP_EXPAND_SPRING
  const rightChipMotion = reduceMotion
    ? { initial: false as const, animate: { opacity: 1, scaleX: 1, scaleY: 1 }, exit: undefined }
    : {
        initial: { opacity: 0, scaleX: 0.28, scaleY: 0.9 },
        animate: { opacity: 1, scaleX: 1, scaleY: 1 },
        exit: { opacity: 0, scaleX: 0.28, scaleY: 0.9 }
      }

  if (browserPanel && open) {
    return (
      <motion.aside
        className="rightbar is-browser"
        initial={false}
        animate={{ width }}
        transition={panelSpring}
        style={{ overflow: 'hidden' }}
      >
        <SidebarResizer side="right" width={width} onResize={onResize} />
        <SidebarUiToggle side="right" expanded iconSize={18} className="chat-browser-min" onClick={onToggle} />
        {browserPanel}
      </motion.aside>
    )
  }

  return (
    <>
      <motion.aside
        className={`rightbar${open ? '' : ' is-collapsed'}`}
        initial={false}
        animate={{
          width: open ? width : 0,
          opacity: open ? 1 : 0
        }}
        transition={panelSpring}
        style={{ overflow: 'hidden', flexShrink: 0, pointerEvents: open ? 'auto' : 'none' }}
        aria-hidden={!open}
      >
        <div className="rightbar-inner" style={{ width }}>
          {open && <SidebarResizer side="right" width={width} onResize={onResize} />}
          <div className="rightbar-chrome">
            <div className="rightbar-chrome-row">
              <SidebarUiToggle side="right" expanded iconSize={18} onClick={onToggle} />
              <SidebarProfile />
              <span className="rightbar-chrome-spacer" />
              {devMode ? <span className="dev-mode-badge" title="Dev Mode (Shift+D)">Dev Mode</span> : null}
              <CanvasViewMenu zoom={zoom}/>
            </div>
          </div>
          <div className="props" onKeyDown={stepNumberInput}>
            {repositoryBrowser?.liveRepository && <section style={{display: 'grid', gap: 12, padding: 12, overflowWrap: 'anywhere', flexShrink: 0}}>
              <strong>{repositoryBrowser.liveRepository.name}</strong>
              <button type="button" className="prop-copy-link" onClick={() => void window.vanta.openBranchFolder(repositoryBrowser.id).catch(error => window.alert(error.message))}>Open design copy files</button>
              {repositoryBrowser.liveRepository.local && <BranchActivity key={repositoryBrowser.id} id={repositoryBrowser.id} onRestored={onRepositoryRestored} />}
            </section>}
            {rulerGuides.open ? (
              <RulerGuidesPanel/>
            ) : commentsMode ? (
              commentsPanel
            ) : decisionsPanel ? (
              decisionsPanel
            ) : devMode && !browser ? (
              <DevModePanel node={node} nodes={nodes} variableFileId={variableFileId} fileName={fileName} pageName={page.name} />
            ) : gridFrame ? (
              <GridPanel frame={gridFrame} nodes={nodes} onPatchNode={onPatchNode} onReorderChildren={onReorderChildren} />
            ) : (
              <DesignInspector
                page={page}
                node={node}
                nodes={nodes}
                selectedIds={selectedIds}
                onAlign={onAlign}
                onSpace={onSpace}
                browser={browser}
                inspect={inspect}
                inspectOn={inspectOn}
                tool={tool}
                theme={theme}
                onCopyLink={onCopyLink}
                onPatchPage={onPatchPage}
                onPatchNode={onPatchNode}
                onPatchMany={onPatchMany}
                onEnableAutoLayout={onEnableAutoLayout}
                onPatchBrowser={onPatchBrowser}
                onSpawnFrame={onSpawnFrame}
                onSpawnBrowser={onSpawnBrowser}
              />
            )}
          </div>
        </div>
      </motion.aside>
      <ShapeCaptureOverlay nodes={nodes} excludeIds={selectedIds} />
      <AnimatePresence>
        {!open && !hideExpandChip && (
          <motion.div key="right-ui-chip" className="sidebar-ui-chip right is-profile-chip" initial={rightChipMotion.initial} animate={rightChipMotion.animate} exit={rightChipMotion.exit} transition={chipSpring}>
            <button type="button" className="collapsed-right-ui-toggle" title="Expand UI" aria-label="Expand UI" onClick={onToggle}><IconSidebarPanel side="right" size={17} /></button>
            {quickEdits}
            <SidebarProfile />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

export function HomeScreen({ files, closedFiles, onOpen, onNew, onReopen, onDeleteClosed, theme, onToggleTheme, onFileAction }: {
  onFileAction: (id: string, action: string, value?: string) => void
  files: ProjectFile[]
  onOpen: (id: string) => void
  onNew: (folder?: string) => void
  closedFiles: ClosedFileSummary[]
  onReopen: (id: string) => Promise<void>
  onDeleteClosed: (ids: string[]) => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}) {
  const [section, setSection] = useState<'Recents' | 'Files' | 'Archive' | 'Settings'>('Recents')
  const fileSection = section === 'Recents' || section === 'Files'
  // The search button beside the Scobe logo: jump to a file list and focus its search field.
  useEffect(()=>{const focus=()=>{if(!fileSection)setSection('Files');window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>{const input=document.querySelector<HTMLInputElement>('.paper-home .home-search input');input?.focus();input?.select()}))};window.addEventListener('scobe:home-search',focus);return()=>window.removeEventListener('scobe:home-search',focus)},[fileSection])
  const [search, setSearch] = useState('')
  // Archived files keep their thumbnails in the saved snapshot (IndexedDB); the index only has names and dates.
  const [archivedThumbs, setArchivedThumbs] = useState<Record<string, Pick<ProjectFile, 'thumbnailUrl' | 'thumbnailDarkUrl' | 'folder'>>>({})
  useEffect(() => {
    if (section !== 'Archive') return
    let live = true
    const missing = closedFiles.filter(closed => !(closed.id in archivedThumbs))
    if (!missing.length) return
    void Promise.all(missing.map(closed => loadClosedFile(closed.id).then(record => [closed.id, record?.file] as const).catch(() => [closed.id, undefined] as const)))
      .then(entries => { if (!live) return; setArchivedThumbs(current => { const next = { ...current }; for (const [id, file] of entries) next[id] = { thumbnailUrl: file?.thumbnailUrl, thumbnailDarkUrl: file?.thumbnailDarkUrl, folder: file?.folder }; return next }) })
    return () => { live = false }
  }, [section, closedFiles])
  const [headerCompact, setHeaderCompact] = useState(false)
  // Once the page title scrolls up under the toolbar, the title slides into the toolbar.
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [titleTucked, setTitleTucked] = useState(false)
  useEffect(() => {
    const title = titleRef.current; const scroller = title?.closest('.home-scroll')
    if (!title || !scroller) { setTitleTucked(false); return }
    const observer = new IntersectionObserver(([entry]) => setTitleTucked(!entry.isIntersecting && entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0) + 80), { root: scroller, rootMargin: '-64px 0px 0px 0px' })
    observer.observe(title)
    return () => observer.disconnect()
  })
  const [sortChoice, setSortChoice] = useState<'edited' | 'name' | null>(null)
  const sortBy = sortChoice ?? (section === 'Files' ? 'name' : 'edited')
  const setSortBy = (value: 'edited' | 'name') => setSortChoice(value)
  const [fileView,setFileView] = useState<'grid'|'list'>(()=>{try{return localStorage.getItem('scobe:dashboard-file-view')==='list'?'list':'grid'}catch{return 'grid'}})
  const changeFileView=(next:'grid'|'list')=>{setFileView(next);try{localStorage.setItem('scobe:dashboard-file-view',next)}catch{}}
  const [gridSize,setGridSize] = useState<GridSize>(()=>{try{const saved=localStorage.getItem('scobe:dashboard-grid-size');return saved==='small'||saved==='medium'?saved:'large'}catch{return 'large'}})
  const changeGridSize=(next:GridSize)=>{setGridSize(next);try{localStorage.setItem('scobe:dashboard-grid-size',next)}catch{}}
  const [homeFilter,setHomeFilter] = useState<HomeFilter>('all')
  const [selected,setSelected] = useState<string[]>([])
  useEffect(() => { setSelected([]) }, [section])
  const [sharing,setSharing] = useState(false)
  const [workspaceOpen,setWorkspaceOpen] = useState(false)
  const workspaceRef = useRef<HTMLDivElement>(null)
  useEffect(()=>{if(!workspaceOpen)return;const down=(event:PointerEvent)=>{if(!workspaceRef.current?.contains(event.target as Node))setWorkspaceOpen(false)};const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setWorkspaceOpen(false)};window.addEventListener('pointerdown',down,true);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',down,true);window.removeEventListener('keydown',key)}},[workspaceOpen])
  const [folders,setFolders] = useState<string[]>(() => { try { const value=JSON.parse(localStorage.getItem('scobe:folders')||'[]'); return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[] } catch { return [] } })
  const [folder,setFolder] = useState('')
  const [moveFile,setMoveFile] = useState<string|null>(null)
  const [destination,setDestination] = useState('')
  const [creatingFolder,setCreatingFolder] = useState(false)
  const [folderName,setFolderName] = useState('')
  const [folderError,setFolderError] = useState('')
  const allFolders=[...new Set([...folders,...files.map(file=>file.folder).filter((value):value is string=>Boolean(value))])].sort()
  const directFolders=(parent:string)=>allFolders.filter(path=>path.startsWith(parent?parent+'/':'')&&!path.slice(parent?parent.length+1:0).includes('/'))
  const createFolder=()=>{ const name=folderName.trim();const parent=moveFile?destination:folder;const path=parent?parent+'/'+name:name;if(!name||name.includes('/')){setFolderError('Enter a folder name without /.');return}if(allFolders.includes(path)){setFolderError('A folder with that name already exists.');return}const next=[...allFolders,path];try{localStorage.setItem('scobe:folders',JSON.stringify(next))}catch{setFolderError('Could not save the folder.');return}setFolders(next);setCreatingFolder(false);setFolderName('');setFolderError('');if(moveFile)setDestination(path) }
  useEffect(()=>{if(!moveFile&&!creatingFolder)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setMoveFile(null);setCreatingFolder(false)}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[moveFile,creatingFolder])
  const [starred, setStarred] = useState<string[]>(() => { try { const saved = JSON.parse(localStorage.getItem('scobe:starred-files') || '[]'); return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [] } catch { return [] } })
  const [starsOpen, setStarsOpen] = useState(true)
  const [foldersOpen, setFoldersOpen] = useState(true)
  const toggleStar = (id: string) => setStarred(current => { const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]; try { localStorage.setItem('scobe:starred-files', JSON.stringify(next)) } catch {} return next })
  const [menu, setMenu] = useState<{id:string;x:number;y:number;kind:'file'|'folder'|'archived'}|null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const down = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(null) }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(null); return }
      // Like Scobe's other popups, the page under an open menu doesn't scroll.
      if (['PageUp','PageDown','Home','End',' ','ArrowUp','ArrowDown'].includes(event.key) && !menuRef.current?.contains(event.target as Node)) event.preventDefault()
    }
    const wheel = (event: WheelEvent) => { if (!menuRef.current?.contains(event.target as Node)) event.preventDefault() }
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true); window.addEventListener('wheel', wheel, { passive: false, capture: true })
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); window.removeEventListener('wheel', wheel, true) }
  }, [menu])
  const openMenu = (id: string, kind: 'file'|'folder'|'archived', x: number, y: number) => setMenu({ id, kind, x: Math.max(8, Math.min(x, window.innerWidth - 240)), y: Math.max(8, Math.min(y, window.innerHeight - (kind === 'folder' ? 260 : 430))) })
  const menuFromButton = (event: React.MouseEvent<HTMLButtonElement>, id: string, kind: 'file'|'folder'|'archived') => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); openMenu(id, kind, box.right - 232, box.bottom + 6) }
  // Once the menu has rendered, measure it and keep it inside the window (it's taller than the first guess above).
  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return
    // Layout size (offsetWidth/Height), not the on-screen box: the menu scales in, so it measures small while opening.
    const width = menuRef.current.offsetWidth, height = menuRef.current.offsetHeight
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8))
    const y = Math.max(8, Math.min(menu.y, window.innerHeight - height - 8))
    if (x !== menu.x || y !== menu.y) setMenu({ ...menu, x, y })
  }, [menu])
  // Rename right on the card: the name turns into a field; Enter or clicking away saves, Escape cancels.
  const [renaming, setRenaming] = useState<{id:string;kind:'file'|'folder';value:string}|null>(null)
  const renamingRef = useRef<{id:string;kind:'file'|'folder';value:string}|null>(null)
  const startRename = (id: string, kind: 'file'|'folder') => { const value = kind === 'folder' ? id.split('/').at(-1) || '' : files.find(item => item.id === id)?.name || ''; renamingRef.current = { id, kind, value }; setRenaming(renamingRef.current) }
  const savePinned = (next: string[]) => { try { localStorage.setItem('scobe:starred-files', JSON.stringify(next)) } catch {} return next }
  const saveFolders = (next: string[]) => { try { localStorage.setItem('scobe:folders', JSON.stringify(next)) } catch {} setFolders(next) }
  const folderParent = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  const inFolder = (path: string, root: string) => path === root || path.startsWith(root + '/')
  const renameFolder = (old: string, name: string) => {
    const parent = folderParent(old); const next = parent ? parent + '/' + name : name
    if (!name || name.includes('/') || next === old) return
    relocateFolder(old, next)
  }
  const moveFolder = (old: string, parent: string) => {
    if (inFolder(parent, old)) { window.alert('A folder can’t be moved inside itself.'); return }
    const name = old.split('/').at(-1) || ''; const next = parent ? parent + '/' + name : name
    if (next !== old) relocateFolder(old, next)
  }
  const relocateFolder = (old: string, next: string) => {
    if (allFolders.includes(next)) { window.alert('A folder with that name already exists there.'); return }
    const remap = (path: string) => inFolder(path, old) ? next + path.slice(old.length) : path
    saveFolders(allFolders.map(remap))
    files.forEach(item => { if (item.folder && inFolder(item.folder, old)) onFileAction(item.id, 'Move to…', remap(item.folder)) })
    setStarred(current => savePinned(current.map(id => id.startsWith('folder:') ? 'folder:' + remap(id.slice(7)) : id)))
    if (folder && inFolder(folder, old)) setFolder(remap(folder))
  }
  const deleteFolder = (path: string) => {
    const parent = folderParent(path)
    if (!window.confirm(`Delete the folder “${path.split('/').at(-1)}”? Its files move to ${parent ? '“' + parent.split('/').at(-1) + '”' : 'Files'}.`)) return
    saveFolders(allFolders.filter(item => !inFolder(item, path)))
    files.forEach(item => { if (item.folder && inFolder(item.folder, path)) onFileAction(item.id, 'Move to…', parent) })
    setStarred(current => savePinned(current.filter(id => !(id.startsWith('folder:') && inFolder(id.slice(7), path)))))
    if (folder && inFolder(folder, path)) setFolder(parent)
  }
  const finishRename = (commit: boolean) => {
    const current = renamingRef.current
    if (!current) return
    renamingRef.current = null; setRenaming(null)
    const value = current.value.trim()
    if (!commit || !value) return
    if (current.kind === 'folder') renameFolder(current.id, value)
    else if (value !== files.find(item => item.id === current.id)?.name) onFileAction(current.id, 'Rename', value)
  }
  const renameField = (label: string) => renaming && <input className="home-rename-input" autoFocus aria-label={label} value={renaming.value}
    onFocus={event => event.currentTarget.select()} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}
    onChange={event => { if (!renamingRef.current) return; renamingRef.current = { ...renamingRef.current, value: event.target.value }; setRenaming(renamingRef.current) }}
    onBlur={() => finishRename(true)}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Enter') { event.preventDefault(); finishRename(true) } else if (event.key === 'Escape') { event.preventDefault(); finishRename(false) } }} />
  const pinnedFolders = starred.filter(id => id.startsWith('folder:')).map(id => id.slice(7)).filter(path => allFolders.includes(path))
  const pinnedFiles = files.filter(item => starred.includes(item.id))
  const query = search.trim().toLowerCase()
  const visible = files
    .filter(file => section !== 'Files' || (file.folder || '') === folder)
    .filter(file => !query || file.name.toLowerCase().includes(query))
    .filter(file => homeFilter !== 'starred' || starred.includes(file.id))
    .sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : (b.editedAt || 0) - (a.editedAt || 0))
  const archivedVisible = closedFiles
    .filter(closed => !query || closed.name.toLowerCase().includes(query))
    .sort((a, b) => sortBy === 'name' ? a.name.localeCompare(b.name) : b.closedAt - a.closedAt)

  return (
    <div className="home paper-home">
      <aside className="leftbar slim-leftbar">
        <nav className="leftbar-rail dashboard-rail" aria-label="Dashboard">
          {/* The workspace box (in place of search; search lives in the toolbar): the current workspace, with a menu to invite people or open settings. */}
          <div className="dashboard-workspace-box-wrap" ref={workspaceRef}>
            <button type="button" className="dashboard-workspace-box" aria-haspopup="menu" aria-expanded={workspaceOpen} onClick={() => setWorkspaceOpen(open => !open)}>
              {/* Your account picture when there is one; the people icon otherwise. The arrow turns down while the menu is open. */}
              {CURRENT_USER.avatarUrl ? <img className="dashboard-workspace-avatar" src={CURRENT_USER.avatarUrl} alt="" /> : <Users size={18} strokeWidth={1.7} />}<span>Your workspace</span><i aria-hidden="true" className={workspaceOpen ? 'is-open' : undefined}><ArrowRight size={13} strokeWidth={2.4} /></i>
            </button>
            {workspaceOpen && <div className="home-menu dashboard-workspace-menu" role="menu">
              <div className="home-menu-label">Workspaces</div>
              <button type="button" role="menuitemradio" aria-checked="true" className="is-on" onClick={() => { setWorkspaceOpen(false); setSection('Files'); setFolder('') }}><Users size={15} />Your workspace<LuCheck size={14} style={{ marginLeft: 'auto' }} /></button>
              <button type="button" role="menuitem" onClick={() => { setWorkspaceOpen(false); setSharing(true) }}><LuPlus size={15} />Invite people…</button>
              <button type="button" role="menuitem" onClick={() => { setWorkspaceOpen(false); setSection('Settings') }}><Settings size={15} />Workspace settings</button>
            </div>}
          </div>
          <div className="dashboard-group">
            {([{ title: 'Recents', Icon: LuClock }] as const).map(({ title, Icon }) => (
              <button type="button" key={title} className="dashboard-link" aria-current={section === title ? 'page' : undefined}
                onClick={() => setSection(title)}><Icon size={16} />{title}</button>
            ))}
          </div>
          <div className="dashboard-group is-workspace">
            <div className="dashboard-workspace"><Users size={16} /> Your workspace</div>
            {([{ title: 'Files', Icon: LuLayoutGrid }, { title: 'Archive', Icon: Archive }, { title: 'Settings', Icon: Settings }] as const).map(({ title, Icon }) => (
              <button type="button" key={title} className="dashboard-link" aria-current={section === title ? 'page' : undefined}
                onClick={() => setSection(title)}><Icon size={16} />{title}</button>
            ))}
          </div>
          <div className="dashboard-group dashboard-starred">
            <button type="button" className="dashboard-link dashboard-starred-heading" aria-expanded={starsOpen} onClick={() => setStarsOpen(open => !open)}><LuChevronDown size={14} style={{transform:starsOpen?'none':'rotate(-90deg)'}} />Pinned</button>
            {starsOpen && pinnedFolders.map(path => <button type="button" key={'folder:' + path} className="dashboard-link dashboard-starred-file" title={path} aria-current={section === 'Files' && folder === path ? 'page' : undefined} onClick={() => { setSection('Files'); setFolder(path) }}><Folder size={15} /><span>{path.split('/').at(-1)}</span></button>)}
            {starsOpen && pinnedFiles.map(file => <button type="button" key={file.id} className="dashboard-link dashboard-starred-file" title={file.name} onClick={() => onOpen(file.id)}><IconFile size={15} /><span>{file.name}</span></button>)}
            {starsOpen && !pinnedFolders.length && !pinnedFiles.length && <span className="dashboard-starred-empty">Pin files and folders for quick access</span>}
          </div>
          <div className="dashboard-group dashboard-rail-folders">
            <div className="dashboard-rail-folders-head">
              <button type="button" className="dashboard-link dashboard-starred-heading" aria-expanded={foldersOpen} onClick={() => setFoldersOpen(open => !open)}><LuChevronDown size={14} style={{transform:foldersOpen?'none':'rotate(-90deg)'}} />Folders</button>
              <button type="button" className="dashboard-rail-folders-add" title="New folder" aria-label="New folder" onClick={() => { setSection('Files'); setFolder(''); setFolderName(''); setFolderError(''); setCreatingFolder(true) }}><LuPlus size={15} /></button>
            </div>
            {foldersOpen && directFolders('').map(path => <div key={path} className={`dashboard-rail-folder${menu?.kind==='folder'&&menu.id===path?' is-menu-open':''}`}>
              {renaming?.kind==='folder'&&renaming.id===path
                ? <div className="dashboard-link dashboard-starred-file is-renaming"><Folder size={15} />{renameField('Folder name')}</div>
                : <button type="button" className="dashboard-link dashboard-starred-file" title={path} aria-current={section === 'Files' && folder === path ? 'page' : undefined} onClick={() => { setSection('Files'); setFolder(path) }} onContextMenu={event => { event.preventDefault(); openMenu(path, 'folder', event.clientX, event.clientY - 340) }}><Folder size={15} /><span>{path}</span></button>}
              <button type="button" className="dashboard-rail-folder-more" aria-label={`Options for ${path}`} aria-haspopup="menu" aria-expanded={menu?.kind==='folder'&&menu.id===path} onClick={event => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); openMenu(path, 'folder', box.left - 8, box.top - 344) }}><LuMoreHorizontal size={16} /></button>
            </div>)}
            {foldersOpen && !directFolders('').length && <span className="dashboard-starred-empty">No folders yet</span>}
          </div>
          <button type="button" className="dashboard-new-file" onClick={() => onNew(section === 'Files' ? folder : undefined)}>New file</button>
          <div className="dashboard-rail-profile"><SidebarProfile variant="rail" spotlightOption={false} /></div>
        </nav>
      </aside>
      <main className="home-main">
        <div className={`home-scroll${headerCompact?' has-compact-header':''}`} onScroll={event=>{const top=event.currentTarget.scrollTop;setHeaderCompact(current=>current?top>8:top>48)}}>
          {fileSection ? <>
          {/* A slim toolbar that stays on top (it turns white once you scroll), the Scobe tips band, then the page title. */}
          <header className="home-head home-toolbar">
            <div className="home-toolbar-left"><AnimatePresence initial={false}>{titleTucked&&<motion.span key="title" className="home-toolbar-title" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:10}} transition={{duration:.22,ease:[.22,1,.36,1]}}>{section === 'Files' && folder ? folder.split('/').at(-1) : section}</motion.span>}</AnimatePresence>{section==='Files'&&folder&&<button className="dashboard-breadcrumb" type="button" onClick={()=>setFolder(folder.includes('/')?folder.slice(0,folder.lastIndexOf('/')):'')}><ArrowLeft className="dashboard-breadcrumb-arrow" size={14} strokeWidth={2.2} aria-hidden/><span>{folder.includes('/')?folder.slice(0,folder.lastIndexOf('/')):'Files'}</span></button>}</div>
            <HomeToolbar view={fileView} onView={changeFileView} gridSize={gridSize} onGridSize={changeGridSize} sortBy={sortBy} onSort={setSortBy} filter={homeFilter} onFilter={setHomeFilter} search={search} onSearch={setSearch} />
          </header>
          {!folder && <HomeWelcome onNewFile={() => onNew(section === 'Files' ? folder : undefined)} />}
          <div className="home-title">
            <h1 ref={titleRef}>{section === 'Files' && folder ? folder.split('/').at(-1) : section}</h1>
            <p>{section === 'Files' ? (folder ? 'The files in this folder.' : 'Every file in your workspace, organized in folders.') : 'Files you’ve worked on lately — pick up right where you left off.'}</p>
          </div>
          </> : section === 'Settings' ? <>
          {/* Same slim toolbar as the file pages: the title slides into it once the page title scrolls away. */}
          <header className="home-head home-toolbar">
            {/* No page title here: "Settings" slides into the toolbar once you scroll (headerCompact has on/off thresholds, so it can't flicker at the top). */}
            <div className="home-toolbar-left"><AnimatePresence initial={false}>{headerCompact&&<motion.span key="title" className="home-toolbar-title" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:10}} transition={{duration:.22,ease:[.22,1,.36,1]}}>Settings</motion.span>}</AnimatePresence></div>
          </header>
          </> : section === 'Archive' ? <>
          <header className="home-head home-toolbar">
            <div className="home-toolbar-left"><AnimatePresence initial={false}>{titleTucked&&<motion.span key="title" className="home-toolbar-title" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:10}} transition={{duration:.22,ease:[.22,1,.36,1]}}>Archive</motion.span>}</AnimatePresence></div>
            <HomeToolbar view={fileView} onView={changeFileView} gridSize={gridSize} onGridSize={changeGridSize} sortBy={sortBy} onSort={setSortBy} filter={homeFilter} onFilter={setHomeFilter} search={search} onSearch={setSearch} />
          </header>
          <div className="home-title">
            <h1 ref={titleRef}>Archive</h1>
            <p>Files you’ve closed — open one to bring it back.</p>
          </div>
          </> : <header className="home-head">
            <div><h1 className="home-head-title">{section}</h1></div>
          </header>}
          {section==='Files'&&directFolders(folder).length>0&&<div className="dashboard-folders">{directFolders(folder).map(path=><div key={path} className={`dashboard-folder-wrap${starred.includes('folder:'+path)?' is-pinned':''}`} onContextMenu={event=>{event.preventDefault();openMenu(path,'folder',event.clientX,event.clientY)}}>
            <HomeFolderCard path={path} files={files.filter(file=>file.folder===path)} theme={theme} onOpen={()=>setFolder(path)} nameField={renaming?.kind==='folder'&&renaming.id===path?renameField('Folder name'):undefined} />
            <button type="button" className="home-file-more" aria-label={`Options for ${path.split('/').at(-1)}`} aria-haspopup="menu" aria-expanded={menu?.id===path} onClick={event=>menuFromButton(event,path,'folder')}><LuMoreHorizontal size={18}/></button>
            {starred.includes('folder:'+path)&&<span className="home-pin-notch" title="Pinned" aria-label="Pinned"><LuPin size={14}/></span>}
          </div>)}</div>}
          {fileSection && (visible.length ? (
            <div className={`home-grid${fileView==='list'?' is-list-view':''}`} style={fileView==='list'?undefined:{gridTemplateColumns:`repeat(${GRID_COLUMNS[gridSize]}, minmax(0, 1fr))`}}>
              {visible.map(file => (
                <div className={`home-file-card-wrap${starred.includes(file.id)?' is-pinned':''}`} key={file.id}><HomeFileCard file={file} theme={theme} onOpen={() => onOpen(file.id)} nameField={renaming?.kind==='file'&&renaming.id===file.id?renameField('File name'):undefined} onContextMenu={event => { event.preventDefault(); openMenu(file.id,'file',event.clientX,event.clientY) }} /><button type="button" className="home-file-more" aria-label={`Options for ${file.name}`} aria-haspopup="menu" aria-expanded={menu?.id===file.id}
                  onClick={event=>menuFromButton(event,file.id,'file')}><LuMoreHorizontal size={18}/></button>
                <label className={`home-file-select${selected.includes(file.id)?' is-on':''}`} title="Select"><input type="checkbox" checked={selected.includes(file.id)} onChange={()=>setSelected(list=>list.includes(file.id)?list.filter(id=>id!==file.id):[...list,file.id])} aria-label={`Select ${file.name}`}/><span aria-hidden="true">{selected.includes(file.id)&&<LuCheck size={12} strokeWidth={3}/>}</span></label>
                {starred.includes(file.id)&&<span className="home-pin-notch" title="Pinned" aria-label="Pinned"><LuPin size={14}/></span>}</div>
              ))}
            </div>
          ) : (
            <p className="home-empty">{query ? 'No files match your search.' : 'No files yet.'}</p>
          ))}
          {/* Archive: closed files as the same cards as Recents; open one to bring it back. */}
          {section === 'Archive' && (archivedVisible.length ? (
            <div className={`home-grid${fileView==='list'?' is-list-view':''}`} style={fileView==='list'?undefined:{gridTemplateColumns:`repeat(${GRID_COLUMNS[gridSize]}, minmax(0, 1fr))`}}>
              {archivedVisible.map(closed => {
                const known = files.find(item => item.id === closed.id)
                const file: ProjectFile = { ...archivedThumbs[closed.id], ...known, id: closed.id, name: closed.name, editedAt: closed.closedAt }
                return <div className="home-file-card-wrap" key={closed.id}>
                  <HomeFileCard file={file} theme={theme} onOpen={() => void onReopen(closed.id).catch(() => {})} onContextMenu={event => { event.preventDefault(); openMenu(closed.id, 'archived', event.clientX, event.clientY) }} />
                  <button type="button" className="home-file-more" aria-label={`Options for ${closed.name}`} aria-haspopup="menu" aria-expanded={menu?.id===closed.id} onClick={event=>menuFromButton(event,closed.id,'archived')}><LuMoreHorizontal size={18}/></button>
                  <label className={`home-file-select${selected.includes(closed.id)?' is-on':''}`} title="Select"><input type="checkbox" checked={selected.includes(closed.id)} onChange={()=>setSelected(list=>list.includes(closed.id)?list.filter(id=>id!==closed.id):[...list,closed.id])} aria-label={`Select ${closed.name}`}/><span aria-hidden="true">{selected.includes(closed.id)&&<LuCheck size={12} strokeWidth={3}/>}</span></label>
                </div>
              })}
            </div>
          ) : <p className="home-empty">{query && closedFiles.length ? 'No archived files match your search.' : 'No closed files yet.'}</p>)}
          {section === 'Settings' && <HomeSettings theme={theme} onToggleTheme={onToggleTheme} onInvite={() => setSharing(true)} />}
        </div>
      </main>
{(moveFile||creatingFolder)&&createPortal(<div className="dashboard-modal-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget){setMoveFile(null);setCreatingFolder(false)}}}><section className="dashboard-folder-dialog" role="dialog" aria-modal="true" aria-label={moveFile?(moveFile.startsWith('folder:')?'Move folder':'Move file'):'New folder'}><h2>{moveFile?`Move ${moveFile.startsWith('folder:')?moveFile.slice(7).split('/').at(-1):files.find(file=>file.id===moveFile)?.name||'file'}`:'New folder'}</h2>{moveFile&&<><div className="dashboard-folder-crumbs"><button type="button" onClick={()=>setDestination('')}><LuLayoutGrid size={16}/>Files</button>{destination.split('/').filter(Boolean).map((part,index,parts)=><span key={index}> / <button type="button" onClick={()=>setDestination(parts.slice(0,index+1).join('/'))}>{part}</button></span>)}</div><div className="dashboard-folder-list">{creatingFolder&&<form id="dashboard-create-folder" onSubmit={e=>{e.preventDefault();createFolder()}}><label>Folder name<input autoFocus value={folderName} onChange={e=>setFolderName(e.target.value)} placeholder="Untitled folder"/></label>{folderError&&<p role="alert">{folderError}</p>}</form>}{destination&&<button type="button" className="dashboard-folder-back" onClick={()=>setDestination(destination.includes('/')?destination.slice(0,destination.lastIndexOf('/')):'')}><LuChevronRight size={14} style={{transform:'rotate(180deg)'}}/>Back to {destination.includes('/')?destination.split('/').at(-2):'Files'}</button>}{directFolders(destination).filter(path=>!(moveFile?.startsWith('folder:')&&inFolder(path,moveFile.slice(7)))).map(path=><button type="button" key={path} onClick={()=>setDestination(path)}><Folder size={17}/>{path.split('/').at(-1)}<LuChevronRight size={14}/></button>)}{files.filter(file=>(file.folder||'')===destination).map(file=><div className="dashboard-folder-file" key={file.id}><IconFile size={16}/>{file.name}</div>)}{!directFolders(destination).length&&!files.some(file=>(file.folder||'')===destination)&&<p>This folder is empty.</p>}</div></>}{creatingFolder&&!moveFile&&<form id="dashboard-create-folder" onSubmit={e=>{e.preventDefault();createFolder()}}><label>Folder name<input autoFocus value={folderName} onChange={e=>setFolderName(e.target.value)} placeholder="Untitled folder"/></label>{folderError&&<p role="alert">{folderError}</p>}</form>}<footer>{moveFile&&!creatingFolder&&<button type="button" onClick={()=>{setCreatingFolder(true);setFolderName('');setFolderError('')}}><LuPlus size={16}/>New folder</button>}<span/><button type="button" onClick={()=>{if(creatingFolder&&moveFile)setCreatingFolder(false);else{setMoveFile(null);setCreatingFolder(false)}}}>Cancel</button>{creatingFolder?<button type="submit" form="dashboard-create-folder">Create folder</button>:<button type="button" onClick={()=>{if(moveFile?.startsWith('folder:'))moveFolder(moveFile.slice(7),destination);else if(moveFile)onFileAction(moveFile,'Move to…',destination);setMoveFile(null)}}>Move here</button>}</footer></section></div>,document.body)}
      {selected.length>0&&section==='Archive'&&createPortal(<div className="home-select-bar" role="toolbar" aria-label="Selected archived files"><span>{selected.length} selected</span><button type="button" onClick={()=>{const ids=selected.filter(id=>closedFiles.some(f=>f.id===id));setSelected([]);void ids.reduce((done,id)=>done.then(()=>onReopen(id)).catch(()=>{}),Promise.resolve())}}><LuArchiveRestore size={14}/>Restore</button><button type="button" className="is-danger" onClick={()=>{const ids=selected.filter(id=>closedFiles.some(f=>f.id===id));if(ids.length&&window.confirm(`Delete ${ids.length} archived file${ids.length===1?'':'s'} permanently? This can’t be undone.`)){onDeleteClosed(ids);setSelected([])}}}><LuTrash2 size={14}/>Delete</button><button type="button" aria-label="Clear selection" onClick={()=>setSelected([])}><LuX size={14}/></button></div>,document.body)}
      {selected.length>0&&section!=='Archive'&&createPortal(<div className="home-select-bar" role="toolbar" aria-label="Selected files"><span>{selected.length} selected</span><button type="button" onClick={()=>{selected.forEach(id=>{if(!starred.includes(id))toggleStar(id)});setSelected([])}}><LuPin size={14}/>Pin</button><button type="button" onClick={()=>{selected.forEach(id=>onFileAction(id,'Duplicate'));setSelected([])}}><LuCopy size={14}/>Duplicate</button><button type="button" className="is-danger" onClick={()=>{selected.forEach(id=>onFileAction(id,'Archive'));setSelected([])}}><LuArchive size={14}/>Archive</button><button type="button" aria-label="Clear selection" onClick={()=>setSelected([])}><LuX size={14}/></button></div>,document.body)}
      {sharing&&<InviteMembersDialog onClose={()=>setSharing(false)}/>}
      {menu && createPortal(<div ref={menuRef} className="home-file-context home-file-menu" role="menu" aria-label={menu.kind==='folder'?'Folder options':'File options'} style={{left:menu.x,top:menu.y}} onContextMenu={e=>e.preventDefault()}>
        <FileMenuItems kind={menu.kind} pinned={starred.includes(menu.kind==='folder'?'folder:'+menu.id:menu.id)} onRun={action=>{
          const {id,kind}=menu
          setMenu(null)
          // an archived file: open or restore it, pin it, share or link it, or download its saved copy
          if(kind==='archived'){
            if(action==='Open'||action==='Open in new tab'||action==='Restore')void onReopen(id).catch(()=>{})
            else if(action==='Pin')toggleStar(id)
            else if(action==='Delete'){const name=closedFiles.find(f=>f.id===id)?.name||'this file';if(window.confirm(`Delete “${name}” permanently? This can’t be undone.`))onDeleteClosed([id])}
            else if(action==='Share')setSharing(true)
            else if(action==='Copy link')void navigator.clipboard.writeText('vanta://file/'+id).catch(()=>{})
            else if(action==='Download')void loadClosedFile(id).then(record=>{if(!record)return;const payload={scobe:1,name:record.file.name,exportedAt:new Date().toISOString(),nodes:record.nodes,pages:record.pages,variables:record.variables};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=(record.file.name.replace(/[^a-z0-9 _-]/gi,'').trim()||'Untitled')+'.scobe.json';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}).catch(()=>{})
            return
          }
          if(action==='Rename'){startRename(id,kind);return}
          if(action==='Pin'){toggleStar(kind==='folder'?'folder:'+id:id);return}
          if(kind==='folder'){
            if(action==='Open'||action==='Edit'){setSection('Files');setFolder(id)}
            else if(action==='Share')setSharing(true)
            else if(action==='Copy link'){void navigator.clipboard.writeText('scobe://folder/'+encodeURIComponent(id)).catch(()=>{})}
            else if(action==='Move to…'){setMoveFile('folder:'+id);setDestination(folderParent(id));setCreatingFolder(false)}
            else if(action==='New folder'){setSection('Files');setFolder(id);setFolderName('');setFolderError('');setCreatingFolder(true)}
            else if(action==='Delete')deleteFolder(id)
            return
          }
          const target=files.find(f=>f.id===id)
          if(action==='Move to…'){setMoveFile(id);setDestination(target?.folder||'');setCreatingFolder(false);return}
          if(action==='Share'){setSharing(true);return}
          onFileAction(id,action)
        }}/>
      </div>,document.body)}
    </div>
  )
}

function HomeFolderCard({path,files,theme,onOpen,nameField}:{path:string;files:ProjectFile[];theme:'light'|'dark';onOpen:()=>void;nameField?:ReactNode}) {
  const previews=[...files].sort((a,b)=>(b.editedAt||0)-(a.editedAt||0)).slice(0,3)
  const Root = (nameField ? 'div' : 'button') as 'button'
  return <Root type={nameField?undefined:'button'} className={`dashboard-folder-card${nameField?' is-renaming':''}`} onClick={nameField?undefined:onOpen}>
    <Folder size={24}/>{nameField||<strong>{path.split('/').at(-1)}</strong>}<span className="dashboard-folder-count">{files.length} {files.length===1?'file':'files'}</span>
    {previews.length>0&&<span className="dashboard-folder-previews" aria-hidden="true">{previews.map((file,index)=>{
      const src=fileThumbnailUrl(file,theme)
      return <span className="dashboard-folder-preview" key={file.id} style={{'--preview-index':index} as CSSProperties}>{src?<img src={src} alt="" loading="lazy" decoding="async" draggable={false}/>:<IconFile size={20}/>}</span>
    })}</span>}
  </Root>
}

function HomeFileCard({ file, theme, onOpen, onContextMenu, nameField }: {
  nameField?: ReactNode
  onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => void
  file: ProjectFile
  theme: 'light' | 'dark'
  onOpen: () => void
}) {
  const preview = PLACEHOLDER_COVERS ? placeholderCover(file.id) : fileThumbnailUrl(file, theme)
  const Root = (nameField ? 'div' : 'button') as 'button'
  return (
    <Root type={nameField ? undefined : 'button'} className={`home-file-card${nameField ? ' is-renaming' : ''}`} onClick={nameField ? undefined : onOpen} onContextMenu={onContextMenu}>
      <span className="home-file-preview">
        {preview && <img className={PLACEHOLDER_COVERS ? 'is-cover' : undefined} src={preview} alt="" loading="lazy" decoding="async" draggable={false} />}
      </span>
      <span className="home-file-caption">
        {nameField || <strong>{file.name}</strong>}
        {/* Folder, when edited, and who: the same line under every card. */}
        <span className="home-file-meta">
          <b>{file.folder ? file.folder.split('/').at(-1) : 'Drafts'}</b>
          <time>{formatEdited(file.editedAt)}</time>
          <span className="home-file-owner" style={{ background: CURRENT_USER.color }} aria-label={CURRENT_USER.name}>{CURRENT_USER.avatarUrl ? <img src={CURRENT_USER.avatarUrl} alt="" /> : CURRENT_USER.initial}</span>
        </span>
      </span>
    </Root>
  )
}

function formatEdited(editedAt?: number): string {
  if (!editedAt) return 'just now'
  const delta = Math.max(0, Date.now() - editedAt)
  const minutes = Math.floor(delta / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(editedAt).toLocaleDateString()
}

export function NewTabScreen({
  files,
  theme,
  onNewFile,
  onBrowse,
  onToggleTheme,
  onOpenRailTab,
  onOpen
}: {
  files: ProjectFile[]
  theme: 'light' | 'dark'
  onNewFile: () => void
  onBrowse: () => void
  onToggleTheme: () => void
  onOpenRailTab: (tab: RailTab) => void
  onOpen: (id: string) => void
}) {
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const sorted = [...files]
    .filter((file) => !search.trim() || file.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (b.editedAt || 0) - (a.editedAt || 0))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        onNewFile()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNewFile])

  return (
    <div className="new-file-workspace">
      <aside className="leftbar slim-leftbar">
        <WorkspaceRail tab="file" theme={theme} onToggleTheme={onToggleTheme} canOpenFile={files.length > 0}
          onTab={tab => {
            if (tab === 'file') onBrowse()
            else if (tab === 'search') searchRef.current?.focus()
            else onOpenRailTab(tab)
          }}
        />
      </aside>
      <main className="new-tab">
        <div className="new-tab-inner">
          <h1 className="new-file-heading">New file</h1>
        <div className="new-tab-actions">
          <button type="button" className="new-tab-btn" onClick={onNewFile}>
            <LuPlus size={15} /> Create file
            <span className="new-tab-shortcut">Ctrl + N</span>
          </button>
          <button type="button" className="new-tab-btn" onClick={onBrowse}>
            <LuLayoutGrid size={15} /> Browse all files
          </button>
        </div>

        <label className="new-tab-search">
          <SearchIcon sx={{ fontSize: 18 }} />
          <input
            ref={searchRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search files"
            spellCheck={false}
          />
          <span className="new-tab-search-hint">Ctrl+F</span>
        </label>

        <h2 className="new-file-list-heading">{search.trim() ? 'Search results' : 'Recent files'}</h2>
        <div className="new-tab-list">
          {sorted.map((file) => {
            const thumb = fileThumbnailUrl(file, theme)
            return (
            <button
              key={file.id}
              type="button"
              className="new-tab-row"
              onClick={() => onOpen(file.id)}
            >
              <span className="new-tab-thumb">
                {thumb ? (
                  <img src={thumb} alt="" draggable={false} />
                ) : (
                  <FileThumbPreview seed={file.id} name={file.name} />
                )}
              </span>
              <span className="new-tab-row-name">{file.name}</span>
              <span className="new-tab-row-avatar" style={{ background: CURRENT_USER.color }} aria-hidden>
                {CURRENT_USER.avatarUrl ? <img src={CURRENT_USER.avatarUrl} alt="" /> : CURRENT_USER.initial}
              </span>
              <span className="new-tab-row-time">{formatEdited(file.editedAt)}</span>
            </button>
            )
          })}
          {sorted.length === 0 ? (
            <p className="new-tab-empty">{search.trim() ? 'No files match your search' : 'No recent files yet'}</p>
          ) : null}
        </div>
        </div>
      </main>
    </div>
  )
}

function thumbTone(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash + id.charCodeAt(i) * (i + 1)) % 5
  return hash
}

function FileThumbPreview({ seed, name }: { seed: string; name: string }) {
  const tone = thumbTone(seed)
  return (
    <div className="home-thumb-art" aria-hidden>
      <div className={`home-thumb-frame f-${tone}`}>
        <span />
        <span />
        <span />
      </div>
      <div className="home-thumb-label">{name.slice(0, 18)}</div>
    </div>
  )
}

function SidebarProfile({ showName = false, spotlightOption = true, compact = false, variant }: { showName?: boolean; spotlightOption?: boolean; compact?: boolean; variant?: 'rail' } = {}) {
  const [open,setOpen]=useState(false)
  // Signed-in account for the menu: "Signed in as …" and Log out.
  const [account,setAccount]=useState<{enabled:boolean;signedIn:boolean;email:string}|null>(null)
  useEffect(()=>{const read=()=>{void window.vanta.cloudStatus().then(setAccount).catch(()=>undefined)};read();window.addEventListener('scobe:cloud-auth-changed',read);return()=>window.removeEventListener('scobe:cloud-auth-changed',read)},[])
  const logOut=async()=>{setOpen(false);setAccount(await window.vanta.cloudSignOut());window.dispatchEvent(new Event('scobe:cloud-auth-changed'))}
  const [spotlight,setSpotlight]=useState(false)
  const [position,setPosition]=useState<{left:number;top?:number;bottom?:number}>({left:0,top:0})
  const trigger=useRef<HTMLButtonElement>(null)
  const popup=useRef<HTMLDivElement>(null)
  const reduceMotion=useReducedMotion()
  const place=()=>{const rect=trigger.current?.getBoundingClientRect();if(!rect)return;if(variant==='rail'){const side=(trigger.current?.closest('aside, .leftbar, .dashboard-rail') as HTMLElement|null)?.getBoundingClientRect();setPosition({left:Math.max(8,(side?side.right:rect.right)+8),bottom:Math.max(8,window.innerHeight-rect.bottom)});return}setPosition({left:Math.max(8,Math.min(window.innerWidth-268,rect.right-260)),top:rect.bottom+8})}
  useEffect(()=>{
    if(!open)return
    place()
    const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!trigger.current?.contains(target)&&!popup.current?.contains(target))setOpen(false)}
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus()}}
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key);window.addEventListener('resize',place)
    return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key);window.removeEventListener('resize',place)}
  },[open])
  useEffect(()=>{document.body.classList.toggle('scobe-local-spotlight',spotlight);return()=>document.body.classList.remove('scobe-local-spotlight')},[spotlight])
  const avatar=<span className="sidebar-profile-avatar" style={{background:CURRENT_USER.color}}>{CURRENT_USER.avatarUrl?<img src={CURRENT_USER.avatarUrl} alt=""/>:CURRENT_USER.initial}</span>
  return <div className="rightbar-avatars">
    {variant==='rail'
      // Only the ••• button opens the profile menu; the avatar and name are just a label.
      ?<div className="rail-profile is-static">{avatar}<span className="rail-profile-name">{CURRENT_USER.name}</span><button ref={trigger} type="button" className="rail-profile-more-btn" aria-label="Your profile" aria-expanded={open} aria-haspopup="dialog" onClick={()=>{place();setOpen(value=>!value)}}><LuMoreHorizontal size={19} className="rail-profile-more"/></button></div>
      :<button ref={trigger} type="button" className={`sidebar-profile-trigger${compact?' is-compact':''}`} aria-label="Your profile" aria-expanded={open} aria-haspopup="dialog" onClick={()=>{place();setOpen(value=>!value)}}>{avatar}{showName && <span className="home-profile-name">{CURRENT_USER.name}</span>}<span className="sidebar-profile-chevron"><IconCaret size={12}/></span></button>}
    {createPortal(<AnimatePresence>{open&&<motion.div ref={popup} className={`sidebar-profile-popup${spotlightOption?'':' is-account'}${variant==='rail'?' is-rail':''}`} data-chrome-overlay="" role="dialog" aria-label="Your profile" style={position} initial={{opacity:0,y:reduceMotion?0:-4,scale:reduceMotion?1:.99}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0}} transition={{duration:.15}}>
      {spotlightOption&&<div className="sidebar-profile-person">{avatar}<span>{CURRENT_USER.name} <span className="sidebar-profile-you">(You)</span></span></div>}
      {account?.enabled&&(account.signedIn
        ?<div className="sidebar-profile-account"><span>Signed in as</span><b title={account.email}>{account.email}</b></div>
        :<div className="sidebar-profile-account"><span>Not signed in</span></div>)}
      {spotlightOption&&<button type="button" className="sidebar-profile-spotlight" aria-pressed={spotlight} title="Highlight your local canvas" onClick={()=>{setSpotlight(value=>!value);setOpen(false)}}>{spotlight?'Stop spotlight':'Spotlight me'}</button>}
      {account?.enabled&&<><div className="sidebar-profile-divider"/>{account.signedIn
        ?<button type="button" className="sidebar-profile-item" onClick={()=>void logOut()}>Log out</button>
        :<button type="button" className="sidebar-profile-item" onClick={()=>{setOpen(false);window.dispatchEvent(new Event(OPEN_CLOUD_ACCOUNT))}}>Sign in</button>}</>}
    </motion.div>}</AnimatePresence>,document.body)}
  </div>
}
