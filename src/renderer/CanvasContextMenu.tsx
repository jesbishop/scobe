import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { DesignNode, DesignPage } from '../shared/types'
import { isAutoLayout } from '../shared/layoutEngine'

export type ContextMenuState = {
  x: number
  y: number
  worldX: number
  worldY: number
  layers: DesignNode[]
}

type Props = {
  menu: ContextMenuState
  selectedIds: string[]
  selectedNodes: DesignNode[]
  canPaste: boolean
  canPasteStyles: boolean
  pages?: DesignPage[]
  activePageId?: string
  onClose: () => void
  onSelectLayer: (id: string) => void
  onSelectParent: () => void
  onSelectChildren: () => void
  onCopy: () => void
  onCopyLink: () => void
  onCopyAsPng: () => void
  onCopyAsTailwind: () => void
  onCopyAsReact: () => void
  onPaste: () => void
  onPasteOnTop: () => void
  onPasteReplace: () => void
  onDuplicate: () => void
  onCopyStyles: () => void
  onPasteStyles: () => void
  onCreateComponent: () => void
  onFrameSelection: () => void
  onWrapFlex: () => void
  onRemoveFlex: () => void
  onDelete: () => void
  onMoveToPage?: (pageId: string) => void
  onBringToFront?: () => void
  onSendToBack?: () => void
  onGroup?: () => void
  onUngroup?: () => void
  onDetachInstance?: () => void
  onGoToMainComponent?: () => void
  onToggleVisible?: () => void
  onToggleLock?: () => void
  onFlipHorizontal?: () => void
  onFlipVertical?: () => void
  onUseAsMask?: () => void
  onFlatten?: () => void
  onOutlineStroke?: () => void
  onCombineAsVariants?: () => void
  onAddVariant?: () => void
  onSetThumbnail?: () => void
}

type Sub = 'copy-as' | 'layer' | 'page' | null

/** Figma's canvas context menu: dark, compact, same order and shortcuts. */
export function CanvasContextMenu({
  menu,
  selectedIds,
  selectedNodes,
  canPaste,
  canPasteStyles,
  pages = [],
  activePageId,
  onClose,
  onSelectLayer,
  onSelectParent,
  onSelectChildren,
  onCopy,
  onCopyLink,
  onCopyAsPng,
  onCopyAsTailwind,
  onCopyAsReact,
  onPaste,
  onPasteOnTop,
  onPasteReplace,
  onDuplicate,
  onDelete,
  onCopyStyles,
  onPasteStyles,
  onCreateComponent,
  onFrameSelection,
  onWrapFlex,
  onRemoveFlex,
  onMoveToPage,
  onBringToFront,
  onSendToBack,
  onGroup,
  onUngroup,
  onDetachInstance,
  onGoToMainComponent,
  onToggleVisible,
  onToggleLock,
  onFlipHorizontal,
  onFlipVertical,
  onUseAsMask,
  onFlatten,
  onOutlineStroke,
  onCombineAsVariants,
  onAddVariant,
  onSetThumbnail
}: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [sub, setSub] = useState<Sub>(null)
  const hasSelection = selectedIds.length > 0
  const primary = selectedNodes[selectedNodes.length - 1] || null
  const hasParent = Boolean(primary?.parentId)
  const canSelectChildren = selectedNodes.length === 1 && (primary?.type === 'frame' || primary?.type === 'section')
  const allFlex = selectedNodes.length > 0 && selectedNodes.every((node) => isAutoLayout(node))
  const isInstance = selectedNodes.some((node) => node.componentInstance)
  const isMainComponent = selectedNodes.length > 0 && selectedNodes.every((node) => node.componentDefinition && !node.componentInstance)
  const canUngroup = selectedNodes.length === 1 && (primary?.type === 'frame' || primary?.type === 'section')
  const allHidden = selectedNodes.length > 0 && selectedNodes.every((node) => node.visible === false)
  const allLocked = selectedNodes.length > 0 && selectedNodes.every((node) => node.locked)
  const otherPages = pages.filter((page) => page.id !== activePageId)
  const allMasks = selectedNodes.length > 0 && selectedNodes.every((node) => node.isMask)
  const hasStroke = selectedNodes.some((node) => (node.strokeWidth || 0) > 0)
  const isComponentSet = selectedNodes.length === 1 && Boolean(primary?.componentSet)
  const canCombine = selectedNodes.length > 1 && isMainComponent && !selectedNodes.some((node) => node.componentSet)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown, true)
    }
  }, [onClose])

  useEffect(() => {
    const el = root.current
    if (!el) return
    const pad = 8
    const rect = el.getBoundingClientRect()
    let left = menu.x
    let top = menu.y
    if (left + rect.width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - rect.width - pad)
    if (top + rect.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - rect.height - pad)
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [menu.x, menu.y])

  const run = (action?: () => void) => () => {
    action?.()
    onClose()
  }

  const item = (label: ReactNode, action: (() => void) | undefined, keys?: string, enabled = true) => (
    <button
      type="button"
      className={`ctx-item${enabled && action ? '' : ' is-disabled'}`}
      disabled={!enabled || !action}
      onMouseEnter={() => setSub(null)}
      onClick={run(action)}
    >
      <span>{label}</span>
      {keys ? <kbd>{keys}</kbd> : null}
    </button>
  )

  const submenu = (id: Exclude<Sub, null>, label: string, enabled: boolean, children: ReactNode) => (
    <div
      className={`ctx-item has-sub${enabled ? '' : ' is-disabled'}${sub === id ? ' is-open' : ''}`}
      onMouseEnter={() => enabled && setSub(id)}
    >
      <span>{label}</span>
      <em className="ctx-chevron" aria-hidden="true">
        <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
          <path d="M3 1.5 5.5 4 3 6.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </em>
      {sub === id && enabled && <div className="ctx-submenu">{children}</div>}
    </div>
  )

  return createPortal(
    <div ref={root} className="ctx-menu is-figma" style={{ left: menu.x, top: menu.y }} onContextMenu={(event) => event.preventDefault()}>
      <div className="ctx-section">
        {item(selectedIds.length > 1 ? `Copy ${selectedIds.length} layers` : 'Copy', hasSelection ? onCopy : undefined, 'Ctrl+C')}
        {item('Duplicate', hasSelection ? onDuplicate : undefined, 'Ctrl+D')}
        {item('Paste here', canPaste ? onPaste : undefined, 'Ctrl+V')}
        {item('Paste to replace', canPaste && hasSelection ? onPasteReplace : undefined, 'Ctrl+Shift+R')}
        {submenu(
          'copy-as',
          'Copy/Paste as',
          true,
          <>
            {item('Copy as PNG', hasSelection ? onCopyAsPng : undefined, 'Ctrl+Shift+C')}
            {item('Copy as Tailwind', hasSelection ? onCopyAsTailwind : undefined, 'Alt+T')}
            {item('Copy as React', hasSelection ? onCopyAsReact : undefined, 'Alt+R')}
            <div className="ctx-divider" role="separator" />
            {item('Copy link', onCopyLink, 'Ctrl+L')}
            <div className="ctx-divider" role="separator" />
            {item('Copy properties', hasSelection ? onCopyStyles : undefined, 'Ctrl+Alt+C')}
            {item('Paste properties', canPasteStyles && hasSelection ? onPasteStyles : undefined, 'Ctrl+Alt+V')}
            {item('Paste on top', canPaste ? onPasteOnTop : undefined, 'Ctrl+Shift+V')}
          </>
        )}
      </div>

      <div className="ctx-section">
        {submenu(
          'layer',
          'Select layer',
          menu.layers.length > 0 || hasParent || canSelectChildren,
          <>
            {item('Select parent', hasParent ? onSelectParent : undefined, 'Esc')}
            {item('Select children', canSelectChildren ? onSelectChildren : undefined, 'Enter')}
            {menu.layers.length > 0 && <div className="ctx-divider" role="separator" />}
            {[...menu.layers].reverse().map((layer) => (
              <button key={layer.id} type="button" className="ctx-item" onMouseEnter={() => undefined} onClick={run(() => onSelectLayer(layer.id))}>
                <span>{layer.name || layer.type}</span>
              </button>
            ))}
          </>
        )}
        {hasSelection &&
          submenu(
            'page',
            'Move to page',
            otherPages.length > 0 && Boolean(onMoveToPage),
            otherPages.map((page) => (
              <button key={page.id} type="button" className="ctx-item" onClick={run(() => onMoveToPage?.(page.id))}>
                <span>{page.name}</span>
              </button>
            ))
          )}
        {hasSelection && item('Bring to front', onBringToFront, ']')}
        {hasSelection && item('Send to back', onSendToBack, '[')}
      </div>

      {hasSelection && (
        <div className="ctx-section">
          {item('Group selection', onGroup, 'Ctrl+G')}
          {item('Frame selection', onFrameSelection, 'Ctrl+Alt+G')}
          {canUngroup && item('Ungroup', onUngroup, 'Ctrl+Shift+G')}
        </div>
      )}

      {hasSelection && (
        <div className="ctx-section">
          {allFlex ? item('Remove auto layout', onRemoveFlex, 'Shift+Alt+A') : item('Add auto layout', onWrapFlex, 'Shift+A')}
          {!isMainComponent && !isComponentSet && item('Create component', onCreateComponent, 'Ctrl+Alt+K')}
        </div>
      )}

      {hasSelection && (
        <div className="ctx-section">
          {item(allHidden ? 'Show' : 'Show/Hide', onToggleVisible, 'Ctrl+Shift+H')}
          {item(allLocked ? 'Unlock' : 'Lock/Unlock', onToggleLock, 'Ctrl+Shift+L')}
        </div>
      )}

      {hasSelection && (
        <div className="ctx-section">
          {item('Flatten', onFlatten, 'Ctrl+E')}
          {item('Outline stroke', hasStroke ? onOutlineStroke : undefined, 'Ctrl+Alt+O')}
          {item(allMasks ? 'Remove mask' : 'Use as mask', onUseAsMask, 'Ctrl+Alt+M')}
        </div>
      )}

      {hasSelection && (
        <div className="ctx-section">
          {item('Flip horizontal', onFlipHorizontal, 'Shift+H')}
          {item('Flip vertical', onFlipVertical, 'Shift+V')}
        </div>
      )}
      {selectedNodes.length === 1 && primary?.type === 'frame' && <div className="ctx-section">{item(primary.isFileThumbnail ? 'Undo thumbnail' : 'Set as thumbnail', onSetThumbnail)}</div>}

      {hasSelection && (
        <div className="ctx-section">
          {item('Delete', onDelete, 'Backspace')}
        </div>
      )}
    </div>, document.body
  )
}
