import type { DesignNode, PathPoint } from '../shared/types'
import { childIndexOf, hasWorldPoints, isAutoLayout, nodeIndexOf, resolveWorldRect } from '../shared/layoutEngine'
import { clampCornerRadii, resolveCornerRadii, type CornerRadii } from '../shared/corners'
import { polygonPoints, starPoints } from '../shared/polygonGeometry'
import { getNodePaints } from '../shared/paint'
import { pathDFromPoints, profileOutline } from './drawBrushes'
import { shapeInner } from './exportNode'
import { toHex, withAlpha } from './DesignInspector'

const SVG_NS = 'http://www.w3.org/2000/svg'

type Box = { x: number; y: number; width: number; height: number }

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function wrapSvg(inner: string, viewBox: Box): string {
  return `<svg xmlns="${SVG_NS}" data-scobe-flat="" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" width="100%" height="100%" preserveAspectRatio="none" style="display:block;overflow:visible">${inner}</svg>`
}

/** A stored vector (width/height 100%) re-rooted at an explicit box inside another drawing. */
function nestedSvg(markup: string, width: number, height: number): string {
  return markup.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const rest = attrs.replace(/\s(width|height|x|y|style)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    return `<svg${rest} x="0" y="0" width="${width}" height="${height}" overflow="visible">`
  })
}

function descendantsOf(all: DesignNode[], rootIds: Iterable<string>): Set<string> {
  const kids = childIndexOf(all)
  const out = new Set<string>()
  const stack = [...rootIds]
  while (stack.length) {
    const id = stack.pop()!
    if (out.has(id)) continue
    out.add(id)
    for (const child of kids.get(id) || []) stack.push(child.id)
  }
  return out
}

/** Selected layers without a selected ancestor, in paint order. */
function selectionRoots(all: DesignNode[], ids: string[]): DesignNode[] {
  const selected = new Set(ids)
  const byId = nodeIndexOf(all)
  return all.filter((node) => {
    if (!selected.has(node.id)) return false
    let parent = node.parentId ? byId.get(node.parentId) : undefined
    const seen = new Set<string>()
    while (parent && !seen.has(parent.id)) {
      if (selected.has(parent.id)) return false
      seen.add(parent.id)
      parent = parent.parentId ? byId.get(parent.parentId) : undefined
    }
    return true
  })
}

function worldPoints(node: DesignNode): PathPoint[] | null {
  return node.points?.length && (hasWorldPoints(node) || !node.parentId) ? node.points : null
}

function shiftPoints(points: PathPoint[], dx: number, dy: number): PathPoint[] {
  return points.map((p) => ({
    x: p.x + dx,
    y: p.y + dy,
    ...(p.inX != null && p.inY != null ? { inX: p.inX + dx, inY: p.inY + dy } : {}),
    ...(p.outX != null && p.outY != null ? { outX: p.outX + dx, outY: p.outY + dy } : {})
  }))
}

function fillColor(node: DesignNode): string {
  const top = getNodePaints(node).find((paint) => paint.visible !== false)
  if (top?.type === 'solid') return withAlpha(top.color, top.opacity ?? 1)
  if (!node.fill || node.fill === 'transparent') return 'none'
  return withAlpha(toHex(node.fill, '#D9D9D9'), node.fillOpacity ?? 1)
}

function strokeColor(node: DesignNode): string {
  const paint = node.strokePaint
  if (paint?.type === 'solid') return withAlpha(paint.color, (paint.opacity ?? 1) * (node.strokeOpacity ?? 1))
  return withAlpha(toHex(node.stroke, '#000000'), node.strokeOpacity ?? 1)
}

function strokePaintOf(node: DesignNode): { type: 'solid'; color: string; opacity: number; visible: true } {
  const paint = node.strokePaint
  if (paint?.type === 'solid') return { type: 'solid', color: toHex(paint.color, '#000000'), opacity: (paint.opacity ?? 1) * (node.strokeOpacity ?? 1), visible: true }
  return { type: 'solid', color: toHex(node.stroke, '#000000'), opacity: node.strokeOpacity ?? 1, visible: true }
}

function hasVisibleFill(node: DesignNode): boolean {
  const painted = (paint: ReturnType<typeof getNodePaints>[number]) =>
    paint.visible !== false && (paint.opacity ?? 1) > 0 && !(paint.type === 'solid' && /^(transparent|none)$/i.test(paint.color.trim()))
  if (node.fills) return node.fills.some(painted)
  return getNodePaints(node).some(painted)
}

function parentOrigin(node: DesignNode, all: DesignNode[]): { x: number; y: number } {
  const parent = node.parentId ? nodeIndexOf(all).get(node.parentId) : undefined
  if (!parent) return { x: 0, y: 0 }
  const rect = resolveWorldRect(parent, all)
  return { x: rect.x, y: rect.y }
}

function parentIsAuto(node: DesignNode, all: DesignNode[]): boolean {
  const parent = node.parentId ? nodeIndexOf(all).get(node.parentId) : undefined
  return Boolean(parent && isAutoLayout(parent))
}

function layerMarkup(node: DesignNode, all: DesignNode[], ox: number, oy: number): string {
  if (node.visible === false) return ''
  const points = worldPoints(node)
  if (node.type === 'path' && points && !node.svgMarkup) {
    const d = pathDFromPoints(shiftPoints(points, -ox, -oy), node.closed)
    const fill = node.closed ? fillColor(node) : 'none'
    return `<path d="${d}" fill="${fill}" stroke="${strokeColor(node)}" stroke-width="${node.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round" opacity="${node.opacity ?? 1}" />`
  }
  const rect = resolveWorldRect(node, all)
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const rotate = node.rotation ? ` rotate(${node.rotation} ${width / 2} ${height / 2})` : ''
  const body = node.svgMarkup ? nestedSvg(node.svgMarkup, width, height) : shapeInner(node, width, height, all)
  return `<g transform="translate(${rect.x - ox} ${rect.y - oy})${rotate}" opacity="${node.svgMarkup ? node.opacity ?? 1 : 1}">${body}</g>`
}

/** An editable vector layer's markup: one `data-scobe-vector` path drawn in its own coordinates. */
function vectorSvg(d: string, box: Box, evenOdd: boolean): string {
  return `<svg xmlns="${SVG_NS}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" width="100%" height="100%" preserveAspectRatio="none"><path data-scobe-vector="" data-scobe-stroke-scale="1" d="${d}"${evenOdd ? ' fill-rule="evenodd"' : ''} /></svg>`
}

/** World-space fill geometry of one layer; null when it isn't plain geometry (text, raster, rotated). */
function geometryD(node: DesignNode, all: DesignNode[]): string | null {
  if (node.rotation || node.flipX || node.flipY) return null
  const points = worldPoints(node)
  if (node.type === 'path' && points && !node.svgMarkup) return pathDFromPoints(points, node.closed)
  const { x, y, width, height } = resolveWorldRect(node, all)
  if (node.type === 'ellipse') {
    if ((node.arcSweep ?? 360) < 360 || node.arcInnerRadius) return null
    return ellipseD(x + width / 2, y + height / 2, width / 2, height / 2)
  }
  if (node.type === 'polygon' || node.type === 'star') {
    const list = node.type === 'polygon' ? polygonPoints(width, height, node.polygonCount ?? 3) : starPoints(width, height, node.starCount ?? 5, node.starRatio ?? 0.382)
    const pts = parsePointList(list)
    return pts.length ? `M${pts.map((p) => `${p.x + x},${p.y + y}`).join(' L')} Z` : null
  }
  if (node.svgMarkup) return vectorPathInBox(node, width, height, x, y)
  if (node.type === 'rect' || node.type === 'frame' || node.type === 'widget') {
    return roundedRectD(x, y, width, height, resolveCornerRadii(node, 0))
  }
  return null
}

/** Geometry of a layer and everything inside it; null if any visible part can't become a path. */
function collectGeometry(node: DesignNode, all: DesignNode[]): string[] | null {
  if (node.visible === false) return []
  const kids = childIndexOf(all).get(node.id) || []
  if (node.type === 'frame' && kids.length) {
    const own = hasVisibleFill(node) ? geometryD(node, all) : ''
    if (own === null) return null
    const parts: string[] = own ? [own] : []
    for (const child of kids) {
      const inner = collectGeometry(child, all)
      if (!inner) return null
      parts.push(...inner)
    }
    return parts
  }
  const d = geometryD(node, all)
  return d ? [d] : null
}

/** First layer with a fill lends the flattened vector its paint (Figma keeps one fill per vector). */
function paintFrom(roots: DesignNode[], all: DesignNode[]): DesignNode {
  const stack = [...roots]
  while (stack.length) {
    const node = stack.shift()!
    if (node.visible !== false && hasVisibleFill(node) && node.type !== 'text') return node
    stack.push(...(childIndexOf(all).get(node.id) || []))
  }
  return roots[0]
}

/** Flatten (Ctrl+E): the selection becomes one vector layer in place of the first selected layer. */
export function flattenSelection(all: DesignNode[], ids: string[], newId: string): { nodes: DesignNode[]; id: string } | null {
  const roots = selectionRoots(all, ids).filter((node) => node.type !== 'section' && node.type !== 'comment')
  if (!roots.length) return null
  const first = roots[0]
  const sameParent = roots.every((node) => node.parentId === first.parentId)
  const parentId = sameParent ? first.parentId : undefined
  const origin = sameParent ? parentOrigin(first, all) : { x: 0, y: 0 }
  const parts: string[] = []
  let geometric = true
  for (const root of roots) {
    const found = collectGeometry(root, all)
    if (!found) {
      geometric = false
      break
    }
    parts.push(...found)
  }
  const d = geometric ? parts.join(' ') : ''
  const pathBox = d ? pathBBox(d) : null
  let vector: DesignNode
  if (d && pathBox) {
    const source = paintFrom(roots, all)
    vector = {
      id: newId,
      type: 'path',
      name: roots.length === 1 ? first.name || 'Vector' : 'Vector',
      x: pathBox.x - origin.x,
      y: pathBox.y - origin.y,
      width: Math.max(1, pathBox.width),
      height: Math.max(1, pathBox.height),
      pageId: first.pageId,
      parentId,
      layoutAbsolute: first.layoutAbsolute,
      closed: true,
      svgMarkup: vectorSvg(d, pathBox, false),
      fills: source.fills ? structuredClone(source.fills) : undefined,
      fill: source.fill,
      fillOpacity: source.fillOpacity,
      stroke: source.stroke,
      strokeWidth: source.strokeWidth,
      strokeOpacity: source.strokeOpacity,
      strokeAlign: 'center',
      opacity: source.opacity
    }
  } else {
    // Text, raster images or rotated layers: keep the exact look as one SVG drawing.
    const rects = roots.map((node) => resolveWorldRect(node, all))
    const minX = Math.min(...rects.map((r) => r.x))
    const minY = Math.min(...rects.map((r) => r.y))
    const maxX = Math.max(...rects.map((r) => r.x + r.width))
    const maxY = Math.max(...rects.map((r) => r.y + r.height))
    const box = { x: 0, y: 0, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) }
    const svg = wrapSvg(roots.map((node) => layerMarkup(node, all, minX, minY)).join(''), box)
    vector = {
      id: newId,
      type: 'image',
      name: roots.length === 1 ? first.name || 'Vector' : 'Vector',
      x: minX - origin.x,
      y: minY - origin.y,
      width: box.width,
      height: box.height,
      pageId: first.pageId,
      parentId,
      layoutAbsolute: first.layoutAbsolute,
      svgMarkup: svg,
      imageDataUrl: svgDataUrl(svg)
    }
  }
  const removed = descendantsOf(
    all,
    roots.map((node) => node.id)
  )
  const nodes: DesignNode[] = []
  for (const node of all) {
    if (node.id === first.id) nodes.push(vector)
    if (!removed.has(node.id)) nodes.push(node)
  }
  return { nodes, id: newId }
}

function roundedRectD(x: number, y: number, w: number, h: number, r: CornerRadii): string {
  const { tl, tr, br, bl } = clampCornerRadii(r, w, h)
  const x2 = x + w
  const y2 = y + h
  return [
    `M${x + tl},${y}`,
    `H${x2 - tr}`,
    tr ? `A${tr},${tr} 0 0 1 ${x2},${y + tr}` : '',
    `V${y2 - br}`,
    br ? `A${br},${br} 0 0 1 ${x2 - br},${y2}` : '',
    `H${x + bl}`,
    bl ? `A${bl},${bl} 0 0 1 ${x},${y2 - bl}` : '',
    `V${y + tl}`,
    tl ? `A${tl},${tl} 0 0 1 ${x + tl},${y}` : '',
    'Z'
  ].join(' ')
}

function ellipseD(cx: number, cy: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return ''
  // Clockwise like the rect outlines, so overlapping shapes union under the nonzero rule.
  return `M${cx - rx},${cy} A${rx},${ry} 0 1 1 ${cx + rx},${cy} A${rx},${ry} 0 1 1 ${cx - rx},${cy} Z`
}

function parsePointList(list: string): PathPoint[] {
  return list
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number))
    .filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
    .map(([x, y]) => ({ x, y }))
}

/** Points along a path `d`, one polyline per absolute subpath (needs the DOM). */
function samplePath(d: string): { points: PathPoint[]; closed: boolean }[] {
  const host = document.createElementNS(SVG_NS, 'svg')
  host.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden')
  document.body.appendChild(host)
  try {
    return d
      .split(/(?=M)/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const path = document.createElementNS(SVG_NS, 'path')
        path.setAttribute('d', part)
        host.appendChild(path)
        const length = path.getTotalLength()
        const steps = Math.max(8, Math.min(2000, Math.ceil(length / 1.5)))
        const points: PathPoint[] = []
        for (let i = 0; i <= steps; i++) {
          const p = path.getPointAtLength((length * i) / steps)
          points.push({ x: p.x, y: p.y })
        }
        return { points, closed: /z\s*$/i.test(part) }
      })
  } finally {
    host.remove()
  }
}

function pathBBox(d: string): Box | null {
  const host = document.createElementNS(SVG_NS, 'svg')
  host.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden')
  document.body.appendChild(host)
  try {
    const path = document.createElementNS(SVG_NS, 'path')
    path.setAttribute('d', d)
    host.appendChild(path)
    const box = path.getBBox()
    return box.width > 0 || box.height > 0 ? { x: box.x, y: box.y, width: box.width, height: box.height } : null
  } finally {
    host.remove()
  }
}

/** The vector layer's first scobe path, mapped from its viewBox into layer pixels. */
function vectorPathInBox(node: DesignNode, width: number, height: number, offsetX = 0, offsetY = 0): string | null {
  if (!node.svgMarkup) return null
  const doc = new DOMParser().parseFromString(node.svgMarkup, 'image/svg+xml')
  const root = doc.documentElement
  const path = doc.querySelector('[data-scobe-vector]') || doc.querySelector('path')
  const d = path?.getAttribute('d')
  if (!d) return null
  const vb = (root.getAttribute('viewBox') || `0 0 ${width} ${height}`).split(/[\s,]+/).map(Number)
  const [vx, vy, vw, vh] = vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? vb : [0, 0, width, height]
  const sx = width / vw
  const sy = height / vh
  return samplePath(d)
    .map(({ points, closed }) => {
      const mapped = points.map((p) => ({ x: (p.x - vx) * sx + offsetX, y: (p.y - vy) * sy + offsetY }))
      return pathDFromPoints(mapped, closed)
    })
    .join(' ')
}

/** Filled outline of the node's stroke: `d` plus the world origin its coordinates are relative to. */
function strokeOutline(node: DesignNode, all: DesignNode[]): { d: string; origin: { x: number; y: number } } | null {
  const weight = node.strokeWidth || 0
  if (weight <= 0) return null
  const cap = node.strokeCap || (node.type === 'path' ? 'round' : 'none')
  const points = worldPoints(node)
  if (node.type === 'path' && points && !node.svgMarkup) {
    const d = profileOutline(points, Boolean(node.closed), weight, node.strokeProfile || 'uniform', Boolean(node.strokeProfileFlip), cap)
    return d ? { d, origin: { x: 0, y: 0 } } : null
  }
  const rect = resolveWorldRect(node, all)
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const origin = { x: rect.x, y: rect.y }
  if (node.type === 'line' || node.type === 'arrow') {
    const line = points && points.length >= 2 ? shiftPoints(points.slice(0, 2), -rect.x, -rect.y) : [{ x: 0, y: height / 2 }, { x: width, y: height / 2 }]
    const d = profileOutline(line, false, weight, 'uniform', false, cap)
    return d ? { d, origin } : null
  }
  const align = node.strokeAlign || 'inside'
  const outer = align === 'inside' ? 0 : align === 'center' ? weight / 2 : weight
  const inner = outer - weight
  if (node.type === 'ellipse') {
    const cx = width / 2
    const cy = height / 2
    return { d: `${ellipseD(cx, cy, cx + outer, cy + outer)} ${ellipseD(cx, cy, cx + inner, cy + inner)}`, origin }
  }
  if (node.type === 'polygon' || node.type === 'star') {
    const list = node.type === 'polygon' ? polygonPoints(width, height, node.polygonCount ?? 3) : starPoints(width, height, node.starCount ?? 5, node.starRatio ?? 0.382)
    const d = profileOutline(parsePointList(list), true, weight, 'uniform', false, 'none')
    return d ? { d, origin } : null
  }
  if (node.svgMarkup) {
    const d = vectorPathInBox(node, width, height)
    if (!d) return null
    const outline = samplePath(d)
      .map(({ points: line, closed }) => profileOutline(line, closed, weight, 'uniform', false, cap))
      .join(' ')
    return outline ? { d: outline, origin } : null
  }
  const radii = resolveCornerRadii(node, 0)
  const grow = (r: CornerRadii, by: number): CornerRadii => ({
    tl: r.tl ? Math.max(0, r.tl + by) : 0,
    tr: r.tr ? Math.max(0, r.tr + by) : 0,
    br: r.br ? Math.max(0, r.br + by) : 0,
    bl: r.bl ? Math.max(0, r.bl + by) : 0
  })
  const outerD = roundedRectD(-outer, -outer, width + outer * 2, height + outer * 2, grow(radii, outer))
  const innerW = width + inner * 2
  const innerH = height + inner * 2
  const innerD = innerW > 0 && innerH > 0 ? roundedRectD(-inner, -inner, innerW, innerH, grow(radii, inner)) : ''
  return { d: `${outerD} ${innerD}`, origin }
}

/**
 * Outline stroke (Ctrl+Alt+O): each stroke becomes a filled vector. Filled layers keep their fill
 * without the stroke and get the outline above them; stroke-only layers are replaced.
 */
export function outlineSelectionStrokes(all: DesignNode[], ids: string[]): { nodes: DesignNode[]; ids: string[] } | null {
  const selected = new Set(ids)
  const created = new Map<string, DesignNode>()
  const replaced = new Set<string>()
  const stripped = new Set<string>()
  for (const node of all) {
    if (!selected.has(node.id) || node.visible === false) continue
    const outline = strokeOutline(node, all)
    if (!outline) continue
    const box = pathBBox(outline.d)
    if (!box) continue
    const origin = parentOrigin(node, all)
    const paint = strokePaintOf(node)
    const keepsFill = node.type !== 'line' && node.type !== 'arrow' && !(node.type === 'path' && !node.closed) && hasVisibleFill(node) && !node.svgMarkup
    created.set(node.id, {
      id: crypto.randomUUID(),
      type: 'path',
      name: keepsFill ? `${node.name || 'Layer'} stroke` : node.name || 'Vector',
      x: outline.origin.x + box.x - origin.x,
      y: outline.origin.y + box.y - origin.y,
      width: Math.max(1, box.width),
      height: Math.max(1, box.height),
      rotation: worldPoints(node) ? undefined : node.rotation,
      opacity: node.opacity,
      pageId: node.pageId,
      parentId: node.parentId,
      layoutAbsolute: keepsFill && parentIsAuto(node, all) ? true : node.layoutAbsolute,
      closed: true,
      svgMarkup: vectorSvg(outline.d, box, true),
      fills: [paint],
      fill: paint.color,
      fillOpacity: paint.opacity,
      strokeWidth: 0
    })
    if (keepsFill) stripped.add(node.id)
    else replaced.add(node.id)
  }
  if (!created.size) return null
  const removed = descendantsOf(all, [...replaced].filter((id) => !(childIndexOf(all).get(id) || []).length))
  const nodes: DesignNode[] = []
  for (const node of all) {
    const outline = created.get(node.id)
    if (removed.has(node.id)) {
      if (outline) nodes.push(outline)
      continue
    }
    nodes.push(stripped.has(node.id) || (outline && replaced.has(node.id)) ? { ...node, strokeWidth: 0, stroke: undefined, strokePaint: undefined } : node)
    if (outline) nodes.push(outline)
  }
  return { nodes, ids: [...created.values()].map((node) => node.id) }
}
