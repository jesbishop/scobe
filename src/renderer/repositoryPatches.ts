import type { RepositoryPatch } from '../main/repositoryDesignBuild'
import type { DesignNode } from '../shared/types'
import { repositoryShadersEqual, serializeRepositoryShader, visibleShaderPaint } from '../shared/repositoryShader'

/**
 * What changed in a page's Design layers since its baseline (the capture, or the last Build).
 * `changed` holds edited and added layers, `removed` the baseline layers that were deleted.
 */
export function repositoryEdits(design: DesignNode[], baseline: DesignNode[], frameId: string) {
  const owned = design.filter((node) => node.liveSourceFrame === frameId)
  // Without a baseline (a page captured before baselines were kept) nothing can be called an edit.
  if (!owned.length || !baseline.length) return { changed: [] as DesignNode[], removed: [] as DesignNode[] }
  const before = new Map(baseline.map((node) => [node.id, node]))
  const viewports = new Set([...owned, ...baseline].filter((node) => node.repositoryViewport).map((node) => node.id))
  const clean = (node: DesignNode) => {
    // Being typed in, hidden or renamed on the canvas is not an edit to the website.
    const { visible: _visible, editing: _editing, name: _name, x, y, ...rest } = node
    // The page root follows the frame: its scroll offset and width are UI state, not website edits.
    if (node.parentId && viewports.has(node.parentId)) {
      const { width: _width, layout: _layout, layoutSizingH: _h, layoutSizingV: _v, ...page } = rest
      return JSON.stringify(page)
    }
    return JSON.stringify({ ...rest, x: node.parentId ? x : 0, y: node.parentId ? y : 0 })
  }
  const changed = owned.filter((node) => {
    // The frame-sized scroll clip is chrome, not a website edit.
    if (node.repositoryViewport) return false
    const old = before.get(node.id)
    return !old || clean(old) !== clean(node)
  })
  const kept = new Set(owned.map((node) => node.id))
  const removed = baseline.filter((node) => !kept.has(node.id) && !node.repositoryViewport)
  return { changed, removed }
}

const solid = (node?: DesignNode) => {
  const paint = node?.fills?.find((fill) => fill.type === 'solid' && fill.visible !== false)
  if (paint?.type === 'solid') return { color: paint.color, opacity: paint.opacity ?? 1 }
  return node?.fill && !node.fills?.length ? { color: node.fill, opacity: node.fillOpacity ?? 1 } : undefined
}
const cssColor = ({ color, opacity }: { color: string; opacity: number }) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (opacity >= 0.999 || !hex) return color
  return `rgb(${[0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(' ')} / ${Math.round(opacity * 1000) / 1000})`
}
const isPainted = (node: DesignNode) => Boolean(node.fills?.some((fill) => fill.visible !== false) || (node.fill && !node.fills?.length) || node.strokeWidth)

/**
 * Turn Design edits into the style, text and shader patches that Build saves in the page's project copy.
 * `unsupported` lists edits with no counterpart on the live page (such as added layers). They stay pending.
 */
export function repositoryPatches(design: DesignNode[], baseline: DesignNode[], frameId: string) {
  const { changed, removed } = repositoryEdits(design, baseline, frameId)
  const owned = design.filter((node) => node.liveSourceFrame === frameId)
  const byId = new Map(owned.map((node) => [node.id, node]))
  const before = new Map(baseline.map((node) => [node.id, node]))
  const baselineSelectors = new Set(baseline.map((node) => node.sourceSelector).filter(Boolean))
  const isBorder = (node: DesignNode) => node.type === 'frame' && /^border-(top|right|bottom|left)$/.test(node.name || '')
  // A captured element is a frame; its text and one-sided borders are child layers that share its selector.
  const hostOf = (node: DesignNode) => {
    const parent = node.parentId ? byId.get(node.parentId) || before.get(node.parentId) : undefined
    return parent && parent.sourceSelector === node.sourceSelector ? parent : undefined
  }
  const patches: RepositoryPatch[] = []
  const unsupported: DesignNode[] = []

  for (const node of changed) {
    const old = before.get(node.id)
    const shader = visibleShaderPaint(node.fills)
    const oldShader = visibleShaderPaint(old?.fills)
    const shaderChanged = !repositoryShadersEqual(shader ? serializeRepositoryShader(shader) : null, oldShader ? serializeRepositoryShader(oldShader) : null)
    const shaderPatch = shaderChanged ? { shader: shader ? serializeRepositoryShader(shader) : null } : {}
    // A layer that came back (undo after Build) is the only layer of its element; a duplicate is not.
    const restored = !old && !!node.sourceSelector && !baselineSelectors.has(node.sourceSelector)
    if (!node.sourceSelector || (!old && !restored)) {
      // Added on the canvas: never write its look or text over the element it sits on. A shader can fill that element.
      let parent = node.parentId ? byId.get(node.parentId) : undefined
      while (parent && !parent.sourceSelector) parent = parent.parentId ? byId.get(parent.parentId) : undefined
      if (shaderChanged && parent?.sourceSelector) {
        patches.push({ selector: parent.sourceSelector, pathname: parent.sourcePathname, css: shader ? { 'background-color': 'transparent' } : {}, ...shaderPatch })
      } else unsupported.push(node)
      continue
    }
    const css: Record<string, string> = {}
    const host = hostOf(node)
    const isText = node.type === 'text'
    const paint = solid(node)
    const oldPaint = solid(old)
    const paintChanged = paint?.color !== oldPaint?.color || paint?.opacity !== oldPaint?.opacity
    if (isBorder(node)) {
      if (paint && paintChanged) css[`border-${node.name!.slice(7)}-color`] = cssColor(paint)
    } else {
      if (restored) css.display = ''
      // Solid colors write CSS; shader fills are applied by the Paper runtime (not background-color).
      if (shader && !isText) css['background-color'] = 'transparent'
      else if (paint && paintChanged) css[isText ? 'color' : 'background-color'] = cssColor(paint)
      else if (!paint && oldPaint && !isText && !node.fills?.some((fill) => fill.visible !== false)) css['background-color'] = 'transparent'
      if (node.opacity !== old?.opacity) css.opacity = String(node.opacity ?? 1)
      if (node.radius !== old?.radius) css['border-radius'] = (node.radius || 0) + 'px'
      if (node.fontSize && node.fontSize !== old?.fontSize) css['font-size'] = node.fontSize + 'px'
      if (node.fontFamily && node.fontFamily !== old?.fontFamily) css['font-family'] = node.fontFamily
      if (node.fontWeight && node.fontWeight !== old?.fontWeight) css['font-weight'] = String(node.fontWeight)
      if (node.textAlign && node.textAlign !== old?.textAlign) css['text-align'] = node.textAlign
      // A text layer resizes itself to fit new text or type. That is not a size for the page's element.
      const refit = isText && old && ['text', 'fontSize', 'fontFamily', 'fontWeight', 'letterSpacing', 'lineHeight'].some((key) => node[key as keyof DesignNode] !== old[key as keyof DesignNode])
      const paintedHost = isText && host && isPainted(host)
      if (old && !refit && !paintedHost) {
        if (node.width !== old.width) css.width = node.width + 'px'
        if (node.height !== old.height) css.height = node.height + 'px'
        if (node.parentId && (node.x !== old.x || node.y !== old.y)) {
          // Text moves its element, so add the text's own move to where the element already is.
          const moved = (axis: 'x' | 'y') => host && isText
            ? host[axis] - (host.sourcePosition?.[axis] ?? host[axis]) + node[axis] - old[axis]
            : node[axis] - (node.sourcePosition?.[axis] ?? old[axis])
          css.translate = `${Math.round(moved('x') * 10) / 10}px ${Math.round(moved('y') * 10) / 10}px`
        }
      }
      if (old && node.rotation !== old.rotation) css.rotate = (node.rotation || 0) + 'deg'
      if (old && node.strokeWidth !== old.strokeWidth) { css['border-width'] = (node.strokeWidth || 0) + 'px'; css['border-style'] = 'solid' }
      if (node.stroke && node.stroke !== old?.stroke) css['border-color'] = node.stroke
      if (old && node.clipsContent !== old.clipsContent) css.overflow = node.clipsContent ? 'hidden' : 'visible'
      if (node.layout && JSON.stringify(node.layout) !== JSON.stringify(old?.layout)) {
        const layout = node.layout
        const side = (value: string) => value === 'start' ? 'flex-start' : value === 'end' ? 'flex-end' : value
        if (layout.mode !== 'none') { css.display = 'flex'; css['flex-direction'] = layout.mode === 'horizontal' ? 'row' : 'column' }
        if (typeof layout.gap === 'number') css.gap = layout.gap + 'px'
        if (layout.gap === 'auto') css['justify-content'] = 'space-between'
        if (layout.alignItems) css['align-items'] = side(layout.alignItems)
        if (layout.justifyContent) css['justify-content'] = side(layout.justifyContent)
        css['flex-wrap'] = layout.wrap ? 'wrap' : 'nowrap'
        const pad = layout.padding
        if (typeof pad === 'number') css.padding = pad + 'px'
        else if (pad) css.padding = [pad.t, pad.r, pad.b, pad.l].map((value) => value + 'px').join(' ')
      }
    }
    const text = isText && node.text !== old?.text ? node.text : undefined
    if (!Object.keys(css).length && text === undefined && !shaderChanged) { unsupported.push(node); continue }
    patches.push({ selector: node.sourceSelector, pathname: node.sourcePathname, css, text, ...shaderPatch })
  }

  const gone = new Set(removed.map((node) => node.id))
  const inUse = new Set(owned.map((node) => node.sourceSelector).filter(Boolean))
  for (const node of removed) {
    // Hiding an element hides everything inside it.
    if (!node.sourceSelector || (node.parentId && gone.has(node.parentId))) continue
    if (!inUse.has(node.sourceSelector)) patches.push({ selector: node.sourceSelector, pathname: node.sourcePathname, css: { display: 'none' } })
    else if (node.type === 'text') patches.push({ selector: node.sourceSelector, pathname: node.sourcePathname, css: {}, text: '' })
    else if (isBorder(node)) patches.push({ selector: node.sourceSelector, pathname: node.sourcePathname, css: { [`border-${node.name!.slice(7)}-color`]: 'transparent' } })
  }
  return { patches, unsupported }
}

/** The baseline after a Build: everything that was written, while unsupported edits stay pending. */
export function builtRepositoryBaseline(design: DesignNode[], baseline: DesignNode[], frameId: string, unsupported: DesignNode[]): DesignNode[] {
  const pending = new Set(unsupported.map((node) => node.id))
  const before = new Map(baseline.map((node) => [node.id, node]))
  return structuredClone(design.filter((node) => node.liveSourceFrame === frameId)
    .flatMap((node) => pending.has(node.id) ? before.get(node.id) || [] : node))
}
