import { useEffect, useRef, useState } from 'react'
import { CenterFocusStrongIcon, FullscreenExitIcon, FullscreenIcon, GridOnIcon, KeyboardArrowDownIcon, PhotoCameraOutlinedIcon, StraightenIcon } from './lucideIcons'
import { ALL_FRAME_PRESETS, DEVICE_PRESETS } from '../shared/framePresets'
import { IconCode, IconDesktop, IconMenu, IconPhone, IconSparkle, IconTablet } from './icons'

type SizePreset = {
  id: string
  label: string
  category: string
  width: number
  height: number
}

function matchPreset(presets: SizePreset[], width: number, height: number) {
  return presets.find((preset) => preset.width === width && preset.height === height) || null
}

function categoryFor(presets: SizePreset[], width: number, height: number): string {
  const match = matchPreset(presets, width, height)
  if (match) return match.category
  if (width <= 480) return 'Phone'
  if (width <= 1100) return 'Tablet'
  if (width >= 1800 && height <= 1200) return 'Presentation'
  return 'Desktop'
}

/** A tall page with a down arrow: "the whole page, top to bottom". */
function FullPageIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="3.5" y="1.5" width="9" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 4.5v6M5.75 8.5 8 10.75 10.25 8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function DeviceIcon({ category }: { category: string }) {
  if (category === 'Tablet') return <IconTablet />
  if (category === 'Phone') return <IconPhone />
  return <IconDesktop />
}

export function FrameActionBar({
  id,
  width,
  height,
  title,
  anchor,
  offset = 52,
  showDevice = true,
  sizeCatalog = 'browser',
  renameable = false,
  onRename,
  onConvert,
  onResize,
  snapshot,
  measure,
  styleGuide,
  dock,
  onChromeChange
}: {
  id: string
  width: number
  height: number
  title: string
  anchor: DOMRect | null
  offset?: number
  showDevice?: boolean
  /** `all` = full Figma frame list; `browser` = phone/tablet/desktop/presentation subset */
  sizeCatalog?: 'all' | 'browser'
  renameable?: boolean
  onRename?: (name: string) => void
  onConvert?: () => void
  onResize: (size: { width: number; height: number; name?: string }) => void
  snapshot?: {
    active: boolean
    onToggle: () => void
    /** Snapshot the whole page, top to bottom, instead of one clicked element. */
    onCapturePage?: () => void
  }
  measure?: {
    active: boolean
    inspect: boolean
    xray: boolean
    onToggle: () => void
    onInspect: () => void
    onXray: () => void
  }
  styleGuide?: {
    busy: boolean
    disabled?: boolean
    onBuild: () => void
  }
  dock?: {
    active: boolean
    onToggle: () => void
  }
  onChromeChange?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [snapOpen, setSnapOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const skipRename = useRef(false)
  const presets = sizeCatalog === 'all' ? ALL_FRAME_PRESETS : DEVICE_PRESETS
  const current = matchPreset(presets, width, height)
  const currentCategory = categoryFor(presets, width, height)
  const designMode = sizeCatalog === 'all'
  const sizeLabel = current?.label || (designMode ? `${width} × ${height}` : currentCategory)

  useEffect(() => {
    setOpen(false)
    setSnapOpen(false)
    setEditing(false)
  }, [id])

  useEffect(() => {
    if (!snapOpen) return
    const onDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest?.('.frame-action-snapshot-wrap')) setSnapOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSnapOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [snapOpen])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    onChromeChange?.()
    const frame = requestAnimationFrame(() => onChromeChange?.())
    return () => cancelAnimationFrame(frame)
  }, [open, snapOpen, anchor, onChromeChange])

  if (!anchor || anchor.width < 8) return null

  const topRaw = anchor.top - offset
  const leftRaw = anchor.left + anchor.width / 2
  // Keep the bar in the canvas band so it never covers sidebars or file tabs.
  const leftPanel = document.querySelector('.leftbar-panel:not(.is-collapsed)')?.getBoundingClientRect()
  const leftRail = document.querySelector('.leftbar')?.getBoundingClientRect()
  const rightPane = document.querySelector('.rightbar:not(.is-collapsed)')?.getBoundingClientRect()
  const tabs = document.querySelector('.file-tabs')?.getBoundingClientRect()
  const half = 180
  const minLeft = (leftPanel && leftPanel.width > 2 ? leftPanel.right : leftRail?.right ?? 0) + half + 8
  const maxLeft =
    (rightPane && rightPane.width > 2 ? rightPane.left : window.innerWidth) - half - 8
  const minTop = (tabs?.bottom ?? 0) + 4
  const left = maxLeft > minLeft ? Math.min(maxLeft, Math.max(minLeft, leftRaw)) : leftRaw
  const top = Math.max(minTop, topRaw)
  const categories = Array.from(new Set(presets.map((preset) => preset.category)))

  const sizeMenu = open && showDevice && (
    <div className="frame-action-menu frame-action-menu-sizes">
      {categories.map((category) => (
        <div key={category} className="frame-action-menu-group">
          <div className="frame-action-menu-label">{category}</div>
          {presets
            .filter((preset) => preset.category === category)
            .map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={current?.id === preset.id ? 'is-on' : ''}
                onClick={() => {
                  onResize({ width: preset.width, height: preset.height, name: preset.label })
                  setOpen(false)
                }}
              >
                <DeviceIcon category={preset.category} />
                <span>{preset.label}</span>
                <em>
                  {preset.width} × {preset.height}
                </em>
              </button>
            ))}
        </div>
      ))}
    </div>
  )

  const commitRename = (value: string) => {
    if (skipRename.current) {
      skipRename.current = false
      setEditing(false)
      return
    }
    const next = value.trim()
    if (next && next !== title) onRename?.(next)
    setEditing(false)
  }

  const nameField =
    editing && renameable ? (
      <input
        autoFocus
        className="frame-action-title-input"
        defaultValue={title}
        aria-label="Frame name"
        style={{ width: `${Math.min(28, Math.max(10, title.length + 1))}ch` }}
        onPointerDown={(event) => event.stopPropagation()}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={(event) => commitRename(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            skipRename.current = true
            event.currentTarget.blur()
          }
        }}
      />
    ) : renameable ? (
      <button
        type="button"
        className="frame-action-title"
        title="Rename frame"
        onClick={() => {
          setOpen(false)
          setEditing(true)
        }}
      >
        {title}
      </button>
    ) : (
      <span className="frame-action-title" title={title}>
        {title}
      </span>
    )

  return (
    <div ref={root} className="frame-action-wrap" style={{ top, left }} onPointerDown={(event) => event.stopPropagation()}>
      <div className="frame-action-bar">
        {nameField}
        {showDevice && (
          <div className="frame-action-size-wrap">
            <button
              type="button"
              className={`frame-action-size${open ? ' is-on' : ''}`}
              title="Screen size"
              onClick={() => setOpen((value) => !value)}
            >
              {!designMode && <DeviceIcon category={currentCategory} />}
              <span className="frame-action-size-label">{sizeLabel}</span>
              <KeyboardArrowDownIcon sx={{ fontSize: 16, opacity: 0.55 }} />
            </button>
            {sizeMenu}
          </div>
        )}
        {measure && (
          <>
            <span className="frame-action-divider" aria-hidden />
            <button
              type="button"
              className={`frame-action-icon${measure.active ? ' is-on' : ''}`}
              title={measure.active ? 'Measure — hold Alt for spacing' : 'Measure'}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                measure.onToggle()
              }}
            >
              <StraightenIcon sx={{ fontSize: 18 }} />
            </button>
          </>
        )}
        {styleGuide && (
          <>
            <span className="frame-action-divider" aria-hidden />
            <button
              type="button"
              className={`frame-action-measure${styleGuide.busy ? ' is-on' : ''}`}
              title="Build a style guide from this page, to the right of the browser"
              disabled={styleGuide.busy || styleGuide.disabled}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                styleGuide.onBuild()
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="13.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r=".8" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r=".8" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12" r=".8" fill="currentColor" stroke="none"/><path d="M12 2a10 10 0 0 0 0 20c.9 0 1.5-.7 1.5-1.5 0-.4-.1-.7-.4-1-.3-.3-.5-.7-.5-1.1 0-.9.7-1.6 1.6-1.6H16a6 6 0 0 0 0-12h-4z"/></svg>
              <span>{styleGuide.busy ? 'Reading…' : 'Style guide'}</span>
            </button>
          </>
        )}
        {snapshot && (
          <>
            <span className="frame-action-divider" aria-hidden />
            <div className="frame-action-snapshot-wrap">
              <button
                type="button"
                className={`frame-action-measure${snapshot.active || snapOpen ? ' is-on' : ''}`}
                title={snapshot.active ? 'Snapshot — click an element, ↑ parent, ↓ child, Esc cancels' : 'Snapshot'}
                aria-haspopup="menu"
                aria-expanded={snapOpen}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  // While picking an element, the button cancels; otherwise it asks what to snapshot.
                  if (snapshot.active) { snapshot.onToggle(); return }
                  setSnapOpen((value) => !value)
                }}
              >
                <PhotoCameraOutlinedIcon sx={{ fontSize: 16 }} />
                <span>Snapshot</span>
                {!snapshot.active && <KeyboardArrowDownIcon sx={{ fontSize: 16, opacity: 0.55 }} />}
              </button>
              {snapOpen && (
                <div className="frame-action-menu frame-action-snapshot-menu" role="menu">
                  <button type="button" role="menuitem" disabled={!snapshot.onCapturePage}
                    onClick={() => { setSnapOpen(false); snapshot.onCapturePage?.() }}>
                    <span>Snapshot page</span><em>Whole page</em>
                  </button>
                  <button type="button" role="menuitem"
                    onClick={() => { setSnapOpen(false); snapshot.onToggle() }}>
                    <span>Snapshot element</span><em>Click to pick</em>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
