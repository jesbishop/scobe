import type { BrowserFrame, DesignNode } from '../shared/types'

/**
 * Presentation pass for repository design roots.
 * Live pages stay the live frame's size (Dessn-style): a `repositoryViewport` clips and scrolls the
 * full document inside. Never inflate a `liveSourceFrame` root — that made Design look wider/taller
 * than Live and broke the frame-sized editing surface.
 */
export function expandRepositoryDesignFrames(nodes: DesignNode[]) {
  return nodes
}

/** Uniformly scale a subtree (geometry + type) so a capture matches the live frame width. */
export function scaleDesignSubtree(nodes: DesignNode[], rootId: string, scale: number): DesignNode[] {
  if (!Number.isFinite(scale) || Math.abs(scale - 1) < 0.002) return nodes
  const ids = new Set<string>()
  const visit = (id: string) => {
    ids.add(id)
    for (const node of nodes) if (node.parentId === id) visit(node.id)
  }
  visit(rootId)
  const round = (n: number) => Math.round(n * scale)
  return nodes.map((node) => {
    if (!ids.has(node.id)) return node
    const next: DesignNode = {
      ...node,
      x: round(node.x),
      y: round(node.y),
      width: node.width != null ? Math.max(1, round(node.width)) : node.width,
      height: node.height != null ? Math.max(1, round(node.height)) : node.height
    }
    if (node.fontSize != null) next.fontSize = Math.max(1, Math.round(node.fontSize * scale * 10) / 10)
    if (node.lineHeight != null) next.lineHeight = Math.round(node.lineHeight * scale * 10) / 10
    if (node.letterSpacing != null) next.letterSpacing = Math.round(node.letterSpacing * scale * 100) / 100
    if (node.radius != null) next.radius = Math.round(node.radius * scale * 10) / 10
    if (node.cornerRadii) {
      next.cornerRadii = {
        tl: Math.round(node.cornerRadii.tl * scale * 10) / 10,
        tr: Math.round(node.cornerRadii.tr * scale * 10) / 10,
        br: Math.round(node.cornerRadii.br * scale * 10) / 10,
        bl: Math.round(node.cornerRadii.bl * scale * 10) / 10
      }
    }
    if (node.sourcePosition) {
      next.sourcePosition = { x: round(node.sourcePosition.x), y: round(node.sourcePosition.y) }
    }
    return next
  })
}

/** Local-space bounding box of a node and all descendants (page root at 0,0). */
function subtreeExtent(nodes: DesignNode[], rootId: string): { width: number; height: number; ids: Set<string> } {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const kids = new Map<string, DesignNode[]>()
  for (const node of nodes) {
    if (!node.parentId) continue
    const list = kids.get(node.parentId) || []
    list.push(node)
    kids.set(node.parentId, list)
  }
  const ids = new Set<string>()
  let width = 0, height = 0
  const walk = (id: string, ox: number, oy: number) => {
    const node = byId.get(id)
    if (!node) return
    ids.add(id)
    const w = node.width || 0, h = node.height || 0
    width = Math.max(width, ox + w)
    height = Math.max(height, oy + h)
    for (const child of kids.get(id) || []) walk(child.id, ox + child.x, oy + child.y)
  }
  walk(rootId, 0, 0)
  return { width, height, ids }
}

/**
 * Pin the captured page root to the live frame width — same as Claude/agent prototypes (1:1).
 * Never uniformly scale: that smooshed a correct 1280 layout whenever one overflow child
 * inflated the subtree extent. Overflow is clipped by `repositoryViewport` instead.
 * Clears Fill/Hug sizing so a later reflow can't inflate the editing surface.
 * Returns the same array when everything already fits, so callers can skip saving.
 */
export function fitRepositoryPageToFrame(nodes: DesignNode[], pageId: string, frameWidth: number): DesignNode[] {
  const page = nodes.find((node) => node.id === pageId)
  if (!page || !(frameWidth > 0)) return nodes
  const extent = subtreeExtent(nodes, pageId)
  const fits = (node: DesignNode) => {
    if (node.layoutSizingH || node.layoutSizingV) return false
    if (node.id === pageId) return node.width === frameWidth && !node.layout
    return !node.layout || node.layout.mode === 'none' || (node.layout.sizingH === 'fixed' && node.layout.sizingV === 'fixed')
  }
  if (nodes.every((node) => !extent.ids.has(node.id) || fits(node))) return nodes
  return nodes.map((node) => {
    if (!extent.ids.has(node.id) || fits(node)) return node
    const next: DesignNode = {
      ...node,
      layoutSizingH: undefined,
      layoutSizingV: undefined,
      layout: node.layout && node.layout.mode !== 'none'
        ? { ...node.layout, sizingH: 'fixed', sizingV: 'fixed' }
        : node.layout
    }
    if (node.id === pageId) {
      next.width = frameWidth
      next.layout = undefined
    }
    return next
  })
}

// Preview visibility is UI state, never a saved edit to the captured document.
export function repositoryNodeIsShown(node: DesignNode, designId: string | null, compareId: string | null = null) {
  return !node.liveSourceFrame || node.liveSourceFrame === designId || node.liveSourceFrame === compareId
}

/**
 * True when a repository Design capture has real page content — not just a white viewport /
 * empty shell from a snapshot taken before the SPA painted. Empty captures must be re-snapshotted
 * on Design entry or the frame stays blank while Live looks fine.
 */
export function repositoryCaptureHasContent(nodes: DesignNode[], frameId: string): boolean {
  const owned = nodes.filter((node) => node.liveSourceFrame === frameId)
  if (!owned.length) return false
  if (owned.some((node) => node.type === 'text' && String(node.text || '').trim())) return true
  // Captures can carry node types outside the DesignNode union, so compare them as plain strings.
  const typeOf = (node: DesignNode): string => node.type
  if (owned.some((node) => ['image', 'svg', 'icon'].includes(typeOf(node)))) return true
  if (owned.some((node) => ['component', 'instance'].includes(typeOf(node)))) return true
  const substance = owned.filter((node) => !node.repositoryViewport)
  // Blank shells are usually a viewport + one empty page frame (sometimes one empty body).
  if (substance.length <= 2) return false
  return substance.some((node) => node.parentId && substance.some((parent) => parent.id === node.parentId))
}

/**
 * True when a Design capture was taken under the wrong Electron zoom / CDP metrics:
 * shrunk (~4px type, 6px icons) or enlarged (oversized type/icons) vs Live.
 * Those captures must be thrown away and re-snapshotted from Live's CSS layout.
 */
export function repositoryCaptureLooksShrunk(nodes: DesignNode[], frameId: string): boolean {
  return repositoryCaptureLooksWrong(nodes, frameId)
}

export function repositoryCaptureLooksWrong(nodes: DesignNode[], frameId: string): boolean {
  const owned = nodes.filter((node) => node.liveSourceFrame === frameId && !node.repositoryViewport)
  const texts = owned.filter((node) => node.type === 'text' && (node.fontSize || 0) > 0)
  if (texts.length >= 3) {
    const avg = texts.reduce((sum, node) => sum + (node.fontSize || 0), 0) / texts.length
    if (avg > 0 && avg < 7.5) return true
    if (avg > 22) return true
  }
  const icons = owned.filter((node) =>
    ((node.type as string) === 'icon' || node.name === 'icon') && (node.width || 0) > 0
  )
  if (icons.length >= 3) {
    const avg = icons.reduce((sum, node) => sum + (node.width || 0), 0) / icons.length
    if (avg < 10 || avg > 40) return true
  }
  return false
}

export function selectedRepositoryFrame(frames: BrowserFrame[], browserId: string | null | undefined, nodes: DesignNode[], selectedIds: string[]) {
  const selected = new Set(selectedIds)
  const source = browserId || nodes.find(node => selected.has(node.id))?.liveSourceFrame
  return frames.find(frame => frame.liveRepository && frame.id === source) || null
}

export function positionRepositoryDesign(nodes: DesignNode[], frame: BrowserFrame, baseline: DesignNode[]) {
  const roots = nodes.filter(node => node.liveSourceFrame === frame.id && !node.parentId)
  const anchor = roots[0]
  if (!anchor) return nodes
  const old = new Map(baseline.map(node => [node.id, node]))
  const dx = frame.x - anchor.x, dy = frame.y - anchor.y
  return nodes.map(node => {
    if (node.liveSourceFrame !== frame.id) return node
    // Migrate captures made before browser geometry was preserved. Do this once;
    // layouts deliberately added by the user afterwards must survive mode switches.
    const prepared = node.sourceLayoutReady ? node : {...node, layout: undefined, sourceLayoutReady: true}
    return !node.parentId
      ? {...prepared, x: node.x + dx, y: node.y + dy, visible: old.get(node.id)?.visible ?? true}
      : prepared
  })
}

/**
 * The trash button on a repository page. With nothing (or only the page) selected, the page goes back to its captured
 * baseline. With elements selected, only those elements (and everything inside them) go back; elements you added are removed.
 */
export function discardRepositoryEdits(nodes: DesignNode[], baseline: DesignNode[], frameId: string, selectedIds: string[] = []) {
  if (!selectedIds.length) return { nodes: [...nodes.filter(node => node.liveSourceFrame !== frameId), ...structuredClone(baseline)], restored: [] as string[] }
  const subtree = (list: DesignNode[], ids: Set<string>) => {
    const found = new Set(ids)
    for (let grew = true; grew;) { grew = false; for (const node of list) if (node.parentId && found.has(node.parentId) && !found.has(node.id)) { found.add(node.id); grew = true } }
    return found
  }
  const ids = new Set(selectedIds)
  const current = subtree(nodes, ids), original = subtree(baseline, new Set(baseline.filter(node => ids.has(node.id)).map(node => node.id)))
  const back = structuredClone(baseline.filter(node => original.has(node.id)))
  // Keep restored layers in the spot they had among their siblings.
  const result = nodes.filter(node => !current.has(node.id) || original.has(node.id)).map(node => original.has(node.id) ? back.find(item => item.id === node.id)! : node)
  for (const node of back) if (!current.has(node.id)) result.push(node)
  return { nodes: result, restored: back.filter(node => ids.has(node.id)).map(node => node.id) }
}

/**
 * Put the captured page inside a frame-sized clipping box so Design matches Live (same width/height)
 * and the full document scrolls inside — like Dessn. Always wrap, even when the page isn't taller than
 * the frame (otherwise overflow / wider captures inflate the editing surface).
 *
 * Overflow past the live width is clipped (not scaled) so Design stays 1:1 with Live —
 * same pixels as Claude/agent prototypes.
 *
 * Applied with the same box id to the design and to its baseline, so wrapping never counts as an edit.
 */
export function wrapRepositoryViewport(nodes: DesignNode[], frame: BrowserFrame, viewportId: string) {
  // Any top-level capture root — requiring type==='frame' left tall full-page snapshots
  // unclipped, so Design looked much larger than Live / Claude prototypes.
  const roots = nodes.filter(node => node.liveSourceFrame === frame.id && !node.parentId)
  if (!roots.length) return nodes
  if (roots.some(node => node.repositoryViewport)) return syncRepositoryViewportToFrame(nodes, frame)
  const page = roots.reduce((a, b) => (b.width || 0) * (b.height || 0) > (a.width || 0) * (a.height || 0) ? b : a)
  const box: DesignNode = { id: viewportId, type: 'frame', name: page.name || 'Page', pageId: page.pageId, x: page.x, y: page.y,
    width: frame.width, height: frame.height, clipsContent: true, repositoryViewport: true, liveSourceFrame: frame.id,
    sourceLayoutReady: true, sourcePathname: page.sourcePathname, fill: page.fill || '#FFFFFF', fillOpacity: 1, fills: page.fills }
  const at = nodes.indexOf(page)
  const next = nodes.map(node => node.id === page.id ? { ...node, parentId: viewportId, x: 0, y: 0 } : node)
  next.splice(at, 0, box)
  return fitRepositoryPageToFrame(next, page.id, frame.width)
}

/** True when any descendant of the capture still extends past the live frame width. */
export function repositoryCaptureIsOversized(nodes: DesignNode[], pageId: string, frameWidth: number): boolean {
  if (!(frameWidth > 0)) return false
  const extent = subtreeExtent(nodes, pageId)
  return extent.width > frameWidth + 2
}

/** Keep an existing Design viewport aligned with the live frame size/position. */
export function syncRepositoryViewportToFrame(nodes: DesignNode[], frame: BrowserFrame) {
  const viewport = nodes.find(node => node.liveSourceFrame === frame.id && !node.parentId && node.repositoryViewport)
  if (!viewport) return nodes
  const content = nodes.find(node => node.parentId === viewport.id)
  // Pin root width + strip Fill sizing. Do not scale children — clip handles overflow.
  const fitted = content ? fitRepositoryPageToFrame(nodes, content.id, frame.width) : nodes
  const nextContent = fitted.find(node => node.id === content?.id) || content
  const nextX = Math.max(Math.min(0, nextContent?.x || 0), Math.min(0, frame.width - (nextContent?.width || 0)))
  const nextY = Math.max(Math.min(0, nextContent?.y || 0), Math.min(0, frame.height - (nextContent?.height || 0)))
  const viewportSame = viewport.x === frame.x && viewport.y === frame.y && viewport.width === frame.width && viewport.height === frame.height
  const contentSame = !nextContent || (
    nextContent.x === nextX && nextContent.y === nextY && (nextContent.width || 0) === frame.width
  )
  if (viewportSame && contentSame && fitted === nodes) return nodes
  return fitted.map(node => {
    if (node.id === viewport.id) {
      return { ...node, x: frame.x, y: frame.y, width: frame.width, height: frame.height }
    }
    if (nextContent && node.id === nextContent.id) return { ...node, x: nextX, y: nextY }
    return node
  })
}
