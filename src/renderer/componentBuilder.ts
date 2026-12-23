import type { AutoLayout, AutoLayoutAlign, AutoLayoutJustify, DesignNode, LayoutSizing } from '../shared/types'
import type { ComponentProperty } from '../shared/components'
import type { VariableState } from '../shared/variables'
import { resolveVariable } from '../shared/variables'
import { findVariable } from '../shared/designSystemOps'
import { propertyIdFor } from '../shared/componentProperties'
import { COMPONENT_SET_COLOR, variantName } from '../shared/componentVariants'
import { MATERIAL_ICONS } from '../shared/materialIcons'
import { reflowAutoLayout } from '../shared/layoutEngine'
import { insertComponentInstance } from '../shared/componentInstances'
import { remeasureText } from './textLayout'
import { textStylePatch, type FileStyle } from './styleStore'

/**
 * Builds components the way the course builds them in Figma: auto layout frames whose colors, radii,
 * borders and spacing are bound to variables, text set in text styles, properties linked to layers,
 * and every variant combination gathered in a dashed purple component set.
 */

type Bind = Record<string, string>

export type LayerSpec =
  | {
      type: 'frame'
      name: string
      layout?: { mode: 'horizontal' | 'vertical'; gap?: number; padding?: number | [number, number] | [number, number, number, number]; align?: AutoLayoutAlign; justify?: AutoLayoutJustify; wrap?: boolean }
      sizingH?: LayoutSizing
      sizingV?: LayoutSizing
      width?: number
      height?: number
      /** Variable paths per field: fill, stroke, strokeWidth, radius, layout.gap, layout.padding… */
      bind?: Bind
      fill?: string
      stroke?: string
      strokeWidth?: number
      radius?: number
      /** Inside an auto layout parent: fill its width / height. */
      grow?: boolean
      growV?: boolean
      /** Taken out of the parent's flow (Figma "absolute position"). */
      absolute?: { x: number; y: number; constraintH?: DesignNode['constraintH']; constraintV?: DesignNode['constraintV'] }
      /** A focus ring: sized from the parent after layout, `inset` px outside it. */
      ring?: number
      visibleProp?: string
      hidden?: boolean
      opacity?: number
      clip?: boolean
      /** Figma individual strokes, e.g. { t: 0, r: 0, b: 1, l: 0 } for a bottom border only. */
      strokeSides?: { t: number; r: number; b: number; l: number }
      children?: LayerSpec[]
    }
  | { type: 'instance'; name: string; component: string; variant?: Record<string, string>; values?: Record<string, string | boolean>; grow?: boolean; visibleProp?: string }
  | { type: 'text'; name: string; text: string; style: string; bind?: Bind; textProp?: string; visibleProp?: string; grow?: boolean; align?: 'left' | 'center' | 'right'; absolute?: { x: number; y: number } }
  | { type: 'icon'; name: string; icon: string; size: number; bind?: Bind; visibleProp?: string; swapProp?: string; absolute?: { x: number; y: number } }

export type PropertySpec = { name: string; type: ComponentProperty['type']; value: string | boolean }

export type ComponentSpec = {
  name: string
  properties?: PropertySpec[]
  /** Variant axes in display order; the first axis runs across columns. */
  variants?: Array<[string, string[]]>
  /** Skip combinations the component doesn't have. */
  include?: (variant: Record<string, string>) => boolean
  build: (variant: Record<string, string>) => LayerSpec
}

export type BuildContext = { vars: VariableState; styles: FileStyle[]; pageId: string; x: number; y: number; systemId?: string; /** Existing layers, so specs can place instances of components built earlier. */ library?: DesignNode[] }

const clear = { fill: '#FFFFFF', fillOpacity: 0, fills: [{ type: 'solid' as const, color: '#FFFFFF', opacity: 0, visible: true }] }

function combos(axes: Array<[string, string[]]>): Record<string, string>[] {
  return axes.reduce<Record<string, string>[]>((acc, [axis, values]) => acc.flatMap((c) => values.map((v) => ({ ...c, [axis]: v }))), [{}])
}

export function buildComponentSet(spec: ComponentSpec, ctx: BuildContext): { nodes: DesignNode[]; setId: string | null; mainIds: string[] } {
  const varId = (path: string) => findVariable(ctx.vars, path)?.id
  const bindings = (bind?: Bind) => {
    const out: Record<string, string> = {}
    for (const [field, path] of Object.entries(bind || {})) {
      const id = varId(path)
      if (id) out[field] = id
    }
    return out
  }
  const colorOf = (path?: string) => {
    const id = path && varId(path)
    const value = id ? resolveVariable(ctx.vars, id) : undefined
    return value && typeof value === 'object' && 'hex' in value ? value.hex : undefined
  }
  const numberOf = (path?: string) => {
    const id = path && varId(path)
    const value = id ? resolveVariable(ctx.vars, id) : undefined
    return typeof value === 'number' ? value : undefined
  }
  const style = (name: string) => ctx.styles.find((s) => s.kind === 'text' && s.name.toLowerCase() === name.toLowerCase())
  const properties: ComponentProperty[] = (spec.properties || []).map((p) => ({ id: propertyIdFor(p.name), name: p.name, type: p.type, value: p.value }))
  const nodes: DesignNode[] = []
  const rings: Array<{ id: string; parentId: string; inset: number }> = []

  const make = (layer: LayerSpec, parentId: string | undefined): string => {
    const id = crypto.randomUUID()
    const base = { id, name: layer.name, pageId: ctx.pageId, parentId, x: 0, y: 0 } as DesignNode
    const refs = {
      ...('visibleProp' in layer && layer.visibleProp ? { visible: propertyIdFor(layer.visibleProp) } : {}),
      ...(layer.type === 'text' && layer.textProp ? { characters: propertyIdFor(layer.textProp) } : {})
    }
    const absolute = 'absolute' in layer && layer.absolute ? { layoutAbsolute: true, x: layer.absolute.x, y: layer.absolute.y } : {}
    if (layer.type === 'text') {
      const st = style(layer.style)
      const color = colorOf(layer.bind?.fill) || '#1E1E1E'
      let node: DesignNode = {
        ...base,
        type: 'text',
        text: layer.text,
        ...(st ? textStylePatch(st, ctx.vars) : { fontFamily: 'Inter', fontSize: 16, fontWeight: 400 }),
        fill: color,
        fills: [{ type: 'solid', color, opacity: 1, visible: true }],
        textResize: layer.grow ? 'auto-height' : 'auto-width',
        textAlign: layer.align,
        variableBindings: bindings(layer.bind),
        ...(layer.grow ? { layoutSizingH: 'fill' as LayoutSizing } : {}),
        ...absolute
      }
      if (Object.keys(refs).length) node.componentPropertyRefs = refs
      node = remeasureText(node)
      nodes.push(node)
      return id
    }
    if (layer.type === 'instance') {
      const library = [...(ctx.library || []), ...nodes]
      const wanted = layer.component.toLowerCase()
      const set = library.find((n) => n.componentSet && n.name?.toLowerCase() === wanted)
      const candidates = library.filter((n) => n.componentDefinition && !n.componentInstance && (set ? n.parentId === set.id : n.name?.toLowerCase() === wanted))
      const main = candidates.find((n) => Object.entries(layer.variant || {}).every(([k, v]) => n.componentDefinition?.variant?.[k] === v)) || candidates[0]
      if (!main) throw new Error(`Build the ${layer.component} component first.`)
      const placed = insertComponentInstance(library, main.componentDefinition!.id, { x: 0, y: 0 }, ctx.pageId)!
      const copies = placed.nodes.slice(library.length)
      const values: Record<string, string | boolean> = {}
      for (const [name, value] of Object.entries(layer.values || {})) values[propertyIdFor(name)] = value
      for (const copy of copies) {
        if (copy.id === placed.instanceId) {
          copy.parentId = parentId
          copy.name = layer.name
          if (Object.keys(values).length) copy.componentPropertyValues = values
          if (layer.grow) copy.layoutSizingH = 'fill'
          if (layer.visibleProp) copy.componentPropertyRefs = { visible: propertyIdFor(layer.visibleProp) }
        }
        nodes.push(copy)
      }
      return placed.instanceId
    }
    if (layer.type === 'icon') {
      const body = MATERIAL_ICONS[layer.icon] || MATERIAL_ICONS['help-outline']
      const d = [...body.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]).join(' ')
      const color = colorOf(layer.bind?.fill) || '#1E1E1E'
      const frame: DesignNode = { ...base, type: 'frame', width: layer.size, height: layer.size, ...clear, clipsContent: false, ...absolute }
      if (Object.keys(refs).length) frame.componentPropertyRefs = refs
      nodes.push(frame)
      const scale = layer.size / 24
      nodes.push({
        id: crypto.randomUUID(),
        type: 'path',
        name: 'Vector',
        pageId: ctx.pageId,
        parentId: id,
        x: 0,
        y: 0,
        width: layer.size,
        height: layer.size,
        closed: true,
        svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%" preserveAspectRatio="none"><path data-scobe-vector="" data-scobe-stroke-scale="${scale}" d="${d}"/></svg>`,
        fill: color,
        fillOpacity: 1,
        fills: [{ type: 'solid', color, opacity: 1, visible: true }],
        variableBindings: bindings(layer.bind)
      })
      return id
    }
    // Frame
    const fillColor = layer.fill || colorOf(layer.bind?.fill)
    const strokeColor = layer.stroke || colorOf(layer.bind?.stroke)
    const pad = layer.layout?.padding
    const padding = pad === undefined ? 0 : typeof pad === 'number' ? pad : pad.length === 2 ? { t: pad[1], r: pad[0], b: pad[1], l: pad[0] } : { t: pad[0], r: pad[1], b: pad[2], l: pad[3] }
    const layout: AutoLayout | undefined = layer.layout
      ? { mode: layer.layout.mode, gap: layer.layout.gap ?? 0, padding, alignItems: layer.layout.align || 'center', justifyContent: layer.layout.justify || 'start', wrap: layer.layout.wrap, sizingH: layer.sizingH || 'hug', sizingV: layer.sizingV || 'hug' }
      : undefined
    const frame: DesignNode = {
      ...base,
      type: 'frame',
      width: layer.width || 10,
      height: layer.height || 10,
      layout,
      ...(fillColor ? { fill: fillColor, fillOpacity: 1, fills: [{ type: 'solid' as const, color: fillColor, opacity: 1, visible: true }] } : clear),
      ...(strokeColor ? { stroke: strokeColor, strokeWidth: layer.strokeWidth ?? numberOf(layer.bind?.strokeWidth) ?? 1, strokeAlign: 'inside' as const } : {}),
      radius: layer.radius ?? numberOf(layer.bind?.radius) ?? 0,
      clipsContent: Boolean(layer.clip),
      ...(layer.strokeSides ? { strokeSides: layer.strokeSides } : {}),
      variableBindings: bindings(layer.bind),
      ...(layer.grow ? { layoutSizingH: 'fill' as LayoutSizing } : {}),
      ...(layer.growV ? { layoutSizingV: 'fill' as LayoutSizing } : {}),
      ...(layer.hidden ? { visible: false } : {}),
      ...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
      ...absolute,
      ...(layer.absolute ? { constraintH: layer.absolute.constraintH, constraintV: layer.absolute.constraintV } : {})
    }
    if (Object.keys(refs).length) frame.componentPropertyRefs = refs
    nodes.push(frame)
    if (layer.ring !== undefined && parentId) rings.push({ id, parentId, inset: layer.ring })
    for (const child of layer.children || []) make(child, id)
    return id
  }

  const variants = spec.variants?.length ? combos(spec.variants).filter((v) => !spec.include || spec.include(v)) : [{}]
  const mainIds: string[] = []
  for (const variant of variants) {
    const rootId = make(spec.build(variant), undefined)
    const root = nodes.find((n) => n.id === rootId)!
    root.name = spec.variants?.length ? variantName(variant) : spec.name
    root.componentDefinition = { id: crypto.randomUUID(), properties: structuredClone(properties), ...(spec.variants?.length ? { variant } : {}) }
    if (ctx.systemId) root.systemId = ctx.systemId
    mainIds.push(rootId)
  }

  // Lay the auto layout out to learn real sizes, then size focus rings from their parents.
  let laid = reflowAutoLayout(nodes)
  // Text that fills its parent only learns its width from the first pass; measure its height at
  // that width and lay out again so rows hug the real text height.
  laid = reflowAutoLayout(laid.map((n) => (n.type === 'text' && n.layoutSizingH === 'fill' ? remeasureText(n) : n)))
  const byId = () => new Map(laid.map((n) => [n.id, n]))
  if (rings.length) {
    const map = byId()
    laid = laid.map((n) => {
      const ring = rings.find((r) => r.id === n.id)
      const parent = ring && map.get(ring.parentId)
      return ring && parent ? { ...n, x: -ring.inset, y: -ring.inset, width: (parent.width || 0) + ring.inset * 2, height: (parent.height || 0) + ring.inset * 2, constraintH: 'left-right', constraintV: 'top-bottom' } : n
    })
  }

  if (!spec.variants?.length) {
    const map = byId()
    const root = map.get(mainIds[0])!
    laid = laid.map((n) => (n.id === root.id ? { ...n, x: ctx.x, y: ctx.y } : n))
    return { nodes: laid, setId: null, mainIds }
  }

  // Grid inside the set: the first axis across, every other combination down.
  const PAD = 24
  const GAP = 24
  const map = byId()
  const firstAxis = spec.variants[0][0]
  const rowKey = (v: Record<string, string>) => Object.entries(v).filter(([k]) => k !== firstAxis).map(([, value]) => value).join('|')
  const rows = [...new Set(variants.map(rowKey))]
  const columns = spec.variants[0][1]
  const colWidth = columns.map((c) => Math.max(0, ...variants.filter((v) => v[firstAxis] === c).map((v) => map.get(mainIds[variants.indexOf(v)])!.width || 0)))
  const rowHeight = rows.map((r) => Math.max(0, ...variants.filter((v) => rowKey(v) === r).map((v) => map.get(mainIds[variants.indexOf(v)])!.height || 0)))
  const setId = crypto.randomUUID()
  const placed = new Map<string, { x: number; y: number }>()
  variants.forEach((v, i) => {
    const col = columns.indexOf(v[firstAxis])
    const row = rows.indexOf(rowKey(v))
    placed.set(mainIds[i], { x: PAD + colWidth.slice(0, col).reduce((a, b) => a + b + GAP, 0), y: PAD + rowHeight.slice(0, row).reduce((a, b) => a + b + GAP, 0) })
  })
  const width = PAD * 2 + colWidth.reduce((a, b) => a + b, 0) + GAP * (columns.length - 1)
  const height = PAD * 2 + rowHeight.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1)
  const set: DesignNode = {
    id: setId,
    type: 'frame',
    name: spec.name,
    pageId: ctx.pageId,
    x: ctx.x,
    y: ctx.y,
    width,
    height,
    ...clear,
    stroke: COMPONENT_SET_COLOR,
    strokeWidth: 1,
    strokeAlign: 'inside',
    strokeDash: 4,
    strokeGap: 4,
    radius: 5,
    clipsContent: false,
    layout: { mode: 'none' },
    componentSet: { id: crypto.randomUUID() },
    ...(ctx.systemId ? { systemId: ctx.systemId } : {})
  }
  laid = laid.map((n) => {
    const at = placed.get(n.id)
    return at ? { ...n, parentId: setId, x: at.x, y: at.y } : n
  })
  return { nodes: [set, ...laid], setId, mainIds }
}
