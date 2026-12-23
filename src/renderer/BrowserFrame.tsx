import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { FRAME_CHROME_HEIGHT, MIN_VIEWPORT, type BrowserFrame as Frame, type BrowserTab } from '../shared/types'
import { TabFavicon } from './tabFavicon'
import { UrlOmnibox } from './UrlOmnibox'
import { recordVisit } from './urlHistory'
import { Palette, ArrowLeft, ArrowRight, RotateCw, X, Maximize2 } from 'lucide-react'
/** A live repository page asks the app to stop playing (back to design) or go full screen. */
export const REPOSITORY_FRAME_ACTION = 'scobe:repository-frame-action'

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

type Props = {
  frame: Frame
  selected: boolean
  onSelect: (additive?: boolean) => void
  onChange: (patch: Partial<Frame>) => void
  onNavigate: (tabId: string, url: string) => void
  onBack: (tabId: string) => void
  onForward: (tabId: string) => void
  onReload: (tabId: string) => void
  onCloseWindow: () => void
  onNewTab: () => void
  onActivateTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onHole: (el: HTMLDivElement | null) => void
  onInteractEnd: () => void
  allTabs?: Array<{ id: string; windowId: string; title: string; url: string; favicon: string }>
  onSwitchTab?: (windowId: string, tabId: string) => void
  /** Build the open page's style guide beside the browser. */
  onStyleGuide?: () => void
  styleGuideBusy?: boolean
  /** Prototype is being assembled — show the generating overlay on the frame. */
  generating?: boolean
  generatingLabel?: string
  /** Play the outer stroke entrance when the frame first lands on the canvas. */
  arriving?: boolean
}

function nextRect(frame: Frame, handle: Handle, dx: number, dy: number): Partial<Frame> {
  let { x, y, width, height } = frame
  if (handle.includes('e')) width += dx
  if (handle.includes('s')) height += dy
  if (handle.includes('w')) {
    x += dx
    width -= dx
  }
  if (handle.includes('n')) {
    y += dy
    height -= dy
  }
  if (width < MIN_VIEWPORT.width) {
    if (handle.includes('w')) x -= MIN_VIEWPORT.width - width
    width = MIN_VIEWPORT.width
  }
  if (height < MIN_VIEWPORT.height) {
    if (handle.includes('n')) y -= MIN_VIEWPORT.height - height
    height = MIN_VIEWPORT.height
  }
  return { x, y, width, height }
}

function tabLabel(tab: BrowserTab): string {
  if (tab.title.trim()) return tab.title.trim()
  if (!tab.url || tab.url === 'about:blank') return 'New tab'
  try {
    return new URL(tab.url).hostname.replace(/^www\./, '')
  } catch {
    return tab.url
  }
}

export function BrowserFrame({
  frame,
  selected,
  onSelect,
  onChange,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onCloseWindow,
  onNewTab,
  onActivateTab,
  onCloseTab,
  onHole,
  onInteractEnd,
  allTabs,
  onSwitchTab,
  onStyleGuide,
  styleGuideBusy = false,
  generating = false,
  generatingLabel = 'Generating page…',
  arriving = false
}: Props) {
  const active = frame.tabs.find((tab) => tab.id === frame.activeTabId) || frame.tabs[0]
  const [draft, setDraft] = useState(active?.url || '')
  const live = useRef(frame)
  const dragging = useRef<{ kind: 'move' | Handle; x: number; y: number } | null>(null)
  live.current = frame
  const openTabs = (allTabs && allTabs.length
    ? allTabs
    : frame.tabs.map((tab) => ({
        id: tab.id,
        windowId: frame.id,
        title: tab.title,
        url: tab.url,
        favicon: tab.favicon
      }))
  ).filter((tab) => tab.id !== active?.id)

  useEffect(() => {
    setDraft(active?.url || '')
  }, [active?.url, active?.id])

  const onPointerDown = (kind: 'move' | Handle) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    onSelect(event.shiftKey)
    dragging.current = { kind, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragging.current
    if (!drag) return
    const scale = Number(event.currentTarget.closest('.world')?.getAttribute('data-zoom') || '1')
    const dx = (event.clientX - drag.x) / scale
    const dy = (event.clientY - drag.y) / scale
    drag.x = event.clientX
    drag.y = event.clientY
    const current = live.current
    const patch = drag.kind === 'move' ? { x: current.x + dx, y: current.y + dy } : nextRect(current, drag.kind, dx, dy)
    live.current = { ...current, ...patch }
    onChange(patch)
  }

  const onPointerUp = () => {
    if (!dragging.current) return
    dragging.current = null
    onInteractEnd()
  }

  if (!active) return null

  return (
    <div
      className={`${selected ? 'frame is-selected' : 'frame'}${frame.liveRepository ? ' repository-live-frame' : ''}${arriving ? ' is-arriving' : ''}${generating ? ' is-generating' : ''}`}
      style={{
        left: frame.x,
        top: frame.y,
        width: frame.width,
        height: frame.height + FRAME_CHROME_HEIGHT
      }}
      onPointerDown={(event) => {
        if (event.button === 0) onSelect(event.shiftKey)
      }}
    >
      {!frame.liveRepository && <div className="tab-strip" onPointerDown={onPointerDown('move')} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        {[active].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={tab.id === active.id ? 'tab is-active' : 'tab'}
            title={tab.url}
            onPointerDown={(event) => {
              event.stopPropagation()
              onSelect(event.shiftKey)
              onActivateTab(tab.id)
            }}
          >
            <span className="tab-favicon-wrap">
              <TabFavicon tab={tab} />
            </span>
            <span>{tabLabel(tab)}</span>
          </button>
        ))}
      </div>}
      {frame.liveRepository ? <div className="frame-toolbar repository-live-header" onPointerDown={onPointerDown('move')} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <button type="button" className="repository-live-expand" title="Full screen" aria-label="Full screen" onPointerDown={(event) => { event.stopPropagation(); onSelect() }}
          onClick={() => window.dispatchEvent(new CustomEvent(REPOSITORY_FRAME_ACTION, { detail: { id: frame.id, action: 'fullscreen' } }))}><Maximize2 size={18}/></button>
        <button type="button" className="repository-live-stop" title="Stop playing" aria-label="Stop playing" onPointerDown={(event) => { event.stopPropagation(); onSelect() }}
          onClick={() => window.dispatchEvent(new CustomEvent(REPOSITORY_FRAME_ACTION, { detail: { id: frame.id, action: 'stop' } }))}><X size={20} strokeWidth={2.25}/></button>
      </div> :
      <div className="frame-toolbar" onPointerDown={onPointerDown('move')} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
        <button
          type="button"
          disabled={!active.canGoBack}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onBack(active.id)}
        ><ArrowLeft size={16} aria-label="Back"/></button>
        <button
          type="button"
          disabled={!active.canGoForward}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onForward(active.id)}
        ><ArrowRight size={16} aria-label="Forward"/></button>
        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => onReload(active.id)}><RotateCw size={16} aria-label="Reload"/></button>
        <UrlOmnibox
          value={draft}
          onChange={setDraft}
          openTabs={openTabs}
          onSubmit={(url) => {
            recordVisit({ url, title: '' })
            onNavigate(active.id, url)
          }}
          onSwitchTab={({ tabId, windowId }) => {
            if (windowId && onSwitchTab) {
              onSwitchTab(windowId, tabId)
              return
            }
            onActivateTab(tabId)
            const next = frame.tabs.find((tab) => tab.id === tabId)
            if (next) setDraft(next.url)
            void window.vanta.focus(tabId)
          }}
          onInputFocus={() => {
            onSelect()
            void window.vanta.focusShell()
          }}
          onInputPointerDown={(event) => {
            event.stopPropagation()
            void window.vanta.focusShell()
          }}
          onInputMouseDown={(event) => event.stopPropagation()}
        />
        <button type="button" title="Close window" onPointerDown={(event) => event.stopPropagation()} onClick={onCloseWindow}><X size={16}/></button>
      </div>}
      <div className="frame-hole" ref={onHole} />
      {generating && (
        <div
          className="prototype-generating"
          style={{ top: FRAME_CHROME_HEIGHT }}
          aria-live="polite"
          aria-label={generatingLabel}
        >
          {/* Visual only — no “Building…” / label copy inside the live frame. */}
          <div className="prototype-generating-scan" />
          <div className="prototype-generating-shimmer" />
        </div>
      )}
      {(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as Handle[]).map((handle) => (
        <div
          key={handle}
          className={`handle ${handle}`}
          onPointerDown={onPointerDown(handle)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
      ))}
    </div>
  )
}

