import type { DesignNode } from './types'
import { resolveWorldRect } from './layoutEngine'

/** Component sets are plain groups now: a quiet neutral outline, not Figma purple. */
export const COMPONENT_SET_COLOR = '#B3B3B3'
export const SWAP_INSTANCE_EVENT = 'scobe:swap-instance'
export const ADD_VARIANT_EVENT = 'scobe:add-variant'

export type VariantProperty = { name: string; options: string[] }

function subtree(nodes: DesignNode[], rootId: string): DesignNode[] {
  const ids = new Set([rootId])
  let changed = true
  while (changed) {
    changed = false
    for (const node of nodes) {
      if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
        ids.add(node.id)
        changed = true
      }
    }
  }
  return nodes.filter((node) => ids.has(node.id))
}

/** Figma's variant layer names: "Size=Small, State=Hover". */
export function parseVariantName(name: string | undefined): Record<string, string> | null {
  if (!name || !name.includes('=')) return null
  const out: Record<string, string> = {}
  for (const part of name.split(',')) {
    const [key, ...rest] = part.split('=')
    const value = rest.join('=').trim()
    if (!key?.trim() || !value) return null
    out[key.trim()] = value
  }
  return Object.keys(out).length ? out : null
}

export function variantName(variant: Record<string, string>): string {
  return Object.entries(variant)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')
}

export function setVariants(nodes: DesignNode[], setId: string): DesignNode[] {
  return nodes.filter((node) => node.parentId === setId && node.componentDefinition)
}

/** Every variant property in a set, with its values in first-seen order. */
export function variantSchema(nodes: DesignNode[], setId: string): VariantProperty[] {
  const props = new Map<string, string[]>()
  for (const main of setVariants(nodes, setId)) {
    for (const [key, value] of Object.entries(main.componentDefinition?.variant || {})) {
      const options = props.get(key) || []
      if (!options.includes(value)) options.push(value)
      props.set(key, options)
    }
  }
  return [...props.entries()].map(([name, options]) => ({ name, options }))
}

export function componentSetOf(nodes: DesignNode[], main: DesignNode | undefined): DesignNode | undefined {
  if (!main?.parentId) return undefined
  const parent = nodes.find((node) => node.id === main.parentId)
  return parent?.componentSet ? parent : undefined
}

/** The variant in the same set closest to `main` once `property` is set to `value`. */
export function variantTarget(nodes: DesignNode[], main: DesignNode, property: string, value: string): DesignNode | undefined {
  const set = componentSetOf(nodes, main)
  if (!set) return undefined
  const wanted = { ...(main.componentDefinition?.variant || {}), [property]: value }
  let best: DesignNode | undefined
  let bestScore = -1
  for (const candidate of setVariants(nodes, set.id)) {
    const variant = candidate.componentDefinition?.variant || {}
    if (variant[property] !== value) continue
    const score = Object.entries(wanted).filter(([key, v]) => variant[key] === v).length
    if (score > bestScore) {
      best = candidate
      bestScore = score
    }
  }
  return best
}

/** Combine as variants: selected mains move into a padded component set frame. */
export function combineAsVariants(nodes: DesignNode[], ids: string[], setId: string): DesignNode[] | null {
  const mains = nodes.filter((node) => ids.includes(node.id) && node.componentDefinition && !node.componentInstance)
  if (mains.length < 2) return null
  const pad = 20
  const parentId = mains.every((node) => node.parentId === mains[0].parentId) ? mains[0].parentId : undefined
  const parent = parentId ? nodes.find((node) => node.id === parentId) : undefined
  const parentWorld = parent ? resolveWorldRect(parent, nodes) : { x: 0, y: 0 }
  const rects = mains.map((node) => resolveWorldRect(node, nodes))
  const minX = Math.min(...rects.map((r) => r.x)) - pad
  const minY = Math.min(...rects.map((r) => r.y)) - pad
  const maxX = Math.max(...rects.map((r) => r.x + r.width)) + pad
  const maxY = Math.max(...rects.map((r) => r.y + r.height)) + pad
  const parsed = mains.map((node) => parseVariantName(node.name))
  const baseName = (mains[0].name || 'Component').split(/[=,/]/)[0].trim() || 'Component'
  const set: DesignNode = {
    id: setId,
    type: 'frame',
    name: parsed.every(Boolean) ? 'Component' : baseName,
    x: minX - parentWorld.x,
    y: minY - parentWorld.y,
    width: maxX - minX,
    height: maxY - minY,
    pageId: mains[0].pageId,
    parentId,
    fills: [],
    stroke: COMPONENT_SET_COLOR,
    strokeWidth: 1,
    strokeAlign: 'inside',
    strokeDash: 4,
    strokeGap: 4,
    radius: 5,
    clipsContent: false,
    layout: { mode: 'none' },
    componentSet: { id: crypto.randomUUID() }
  }
  const moved = new Map<string, DesignNode>()
  mains.forEach((main, index) => {
    const rect = rects[index]
    const variant = parsed[index] || { 'Property 1': index === 0 ? 'Default' : `Variant${index + 1}` }
    moved.set(main.id, {
      ...main,
      parentId: setId,
      layoutAbsolute: undefined,
      x: rect.x - minX,
      y: rect.y - minY,
      name: variantName(variant),
      componentDefinition: { ...main.componentDefinition!, variant }
    })
  })
  const out: DesignNode[] = []
  let placed = false
  for (const node of nodes) {
    if (moved.has(node.id)) {
      if (!placed) {
        out.push(set)
        placed = true
      }
      continue
    }
    out.push(node)
  }
  // Variants paint inside the set, after it, keeping their relative order.
  const setIndex = out.indexOf(set)
  out.splice(setIndex + 1, 0, ...mains.map((main) => moved.get(main.id)!))
  return out
}

/** Add variant: duplicate the last variant to its right and grow the set. */
export function addVariant(nodes: DesignNode[], setId: string): { nodes: DesignNode[]; id: string } | null {
  const set = nodes.find((node) => node.id === setId && node.componentSet)
  const variants = setVariants(nodes, setId)
  const source = variants[variants.length - 1]
  if (!set || !source) return null
  const tree = subtree(nodes, source.id)
  const ids = new Map(tree.map((node) => [node.id, crypto.randomUUID()]))
  const schema = variantSchema(nodes, setId)
  const first = schema[0]?.name || 'Property 1'
  const used = new Set(variants.map((main) => main.componentDefinition?.variant?.[first]))
  let n = variants.length + 1
  while (used.has(`Variant${n}`)) n++
  const variant = { ...(source.componentDefinition?.variant || {}), [first]: `Variant${n}` }
  const gap = 20
  const copies = tree.map((node) => {
    const copy: DesignNode = { ...structuredClone(node), id: ids.get(node.id)!, parentId: node.id === source.id ? setId : ids.get(node.parentId!) }
    if (node.id === source.id) {
      copy.x = source.x + (source.width || 0) + gap
      copy.name = variantName(variant)
      copy.componentDefinition = { ...structuredClone(source.componentDefinition!), id: crypto.randomUUID(), variant }
    } else {
      delete copy.componentDefinition
    }
    return copy
  })
  const right = (copies[0].x || 0) + (copies[0].width || 0) + 20
  const grown = nodes.map((node) => (node.id === setId ? { ...node, width: Math.max(node.width || 0, right) } : node))
  const lastIndex = Math.max(...tree.map((node) => grown.findIndex((item) => item.id === node.id)))
  grown.splice(lastIndex + 1, 0, ...copies)
  return { nodes: grown, id: copies[0].id }
}

function namePath(node: DesignNode, byId: Map<string, DesignNode>, stopId: string): string {
  const parts: string[] = []
  let current: DesignNode | undefined = node
  while (current && current.id !== stopId) {
    parts.unshift(current.name || current.type)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return parts.join('/')
}

/**
 * Swap an instance to another main (variant change or instance swap). Layers whose name path
 * matches keep their overrides; the rest are rebuilt from the new main on the next sync.
 */
export function swapInstance(nodes: DesignNode[], rootId: string, componentId: string): DesignNode[] | null {
  const root = nodes.find((node) => node.id === rootId && node.componentInstance?.rootId === rootId)
  const main = nodes.find((node) => node.componentDefinition?.id === componentId)
  if (!root || !main || root.componentInstance!.componentId === componentId) return null
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const sources = subtree(nodes, main.id).filter((node) => node.id !== main.id)
  const byPath = new Map<string, DesignNode[]>()
  for (const source of sources) {
    const key = namePath(source, byId, main.id)
    byPath.set(key, [...(byPath.get(key) || []), source])
  }
  return nodes.map((node) => {
    const meta = node.componentInstance
    if (!meta || meta.rootId !== rootId) return node
    if (node.id === rootId) {
      return {
        ...node,
        width: main.width,
        height: main.height,
        componentInstance: {
          ...meta,
          componentId,
          sourceNodeId: main.id,
          overrides: meta.overrides.filter((key) => key !== 'width' && key !== 'height' && key !== 'name')
        }
      }
    }
    const match = byPath.get(namePath(node, byId, rootId))?.shift()
    return {
      ...node,
      componentInstance: { ...meta, componentId, sourceNodeId: match ? match.id : `${meta.sourceNodeId}:swapped` }
    }
  })
}
