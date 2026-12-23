import type { ComponentProperty } from './components'
import type { DesignNode } from './types'

/**
 * Figma-style component properties on layers. A layer inside a main component can be linked to a
 * property (boolean → its visibility, text → its characters). Each instance root keeps its own values;
 * anything it hasn't set falls back to the main's default. Mains themselves show their defaults.
 */

/** Stable property id from its name, so every variant in a set shares the same property. */
export function propertyIdFor(name: string): string {
  return 'prop:' + name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** The main component a layer belongs to (itself, or its nearest ancestor with a definition). */
export function owningMain(node: DesignNode, byId: Map<string, DesignNode>): DesignNode | undefined {
  let at: DesignNode | undefined = node
  for (let hops = 0; at && hops < 64; hops++) {
    if (at.componentDefinition && !at.componentInstance) return at
    at = at.parentId ? byId.get(at.parentId) : undefined
  }
  return undefined
}

export function applyComponentProperties(nodes: DesignNode[]): DesignNode[] {
  if (!nodes.some((node) => node.componentPropertyRefs)) return nodes
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const mains = new Map<string, DesignNode>()
  for (const node of nodes) if (node.componentDefinition && !node.componentInstance) mains.set(node.componentDefinition.id, node)
  let changed = false
  const out = nodes.map((node) => {
    const refs = node.componentPropertyRefs
    if (!refs) return node
    let properties: ComponentProperty[] | undefined
    let values: Record<string, string | boolean> | undefined
    if (node.componentInstance) {
      properties = mains.get(node.componentInstance.componentId)?.componentDefinition?.properties
      values = byId.get(node.componentInstance.rootId)?.componentPropertyValues
    } else {
      properties = owningMain(node, byId)?.componentDefinition?.properties
    }
    if (!properties) return node
    const valueOf = (id: string) => {
      const property = properties!.find((p) => p.id === id)
      if (!property) return undefined
      return values && id in values ? values[id] : property.value
    }
    let next = node
    if (refs.visible) {
      const value = valueOf(refs.visible)
      if (typeof value === 'boolean' && (node.visible !== false) !== value) next = { ...next, visible: value }
    }
    if (refs.characters && node.type === 'text') {
      const value = valueOf(refs.characters)
      if (typeof value === 'string' && value !== node.text) next = { ...next, text: value, name: node.name === node.text ? value : node.name }
    }
    if (next !== node) changed = true
    return next
  })
  return changed ? out : nodes
}

/** Adds (or reuses) a property on a main and, when given, links a layer inside it. Every variant in its set gets the property too. */
export function addComponentProperty(
  nodes: DesignNode[],
  main: DesignNode,
  property: { name: string; type: ComponentProperty['type']; value: string | boolean; options?: string[] },
  link?: { layerId: string; field: 'visible' | 'characters' | 'mainComponent' }
): DesignNode[] {
  const id = propertyIdFor(property.name)
  const siblings = main.parentId ? nodes.filter((n) => n.parentId === main.parentId && n.componentDefinition && !n.componentInstance) : []
  const setParent = main.parentId ? nodes.find((n) => n.id === main.parentId && n.componentSet) : undefined
  const targets = new Set([main.id, ...(setParent ? siblings.map((n) => n.id) : [])])
  // Linking by layer name lets the same layer in every variant follow the property.
  const linkedName = link ? nodes.find((n) => n.id === link.layerId)?.name : undefined
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return nodes.map((node) => {
    if (targets.has(node.id) && node.componentDefinition) {
      const existing = node.componentDefinition.properties.filter((p) => p.id !== id)
      return { ...node, componentDefinition: { ...node.componentDefinition, properties: [...existing, { id, ...property }] } }
    }
    if (link && linkedName !== undefined && !node.componentInstance) {
      const owner = owningMain(node, byId)
      const sameLayer = node.id === link.layerId || (owner && targets.has(owner.id) && node.name === linkedName && node.type === byId.get(link.layerId)?.type)
      if (sameLayer) return { ...node, componentPropertyRefs: { ...node.componentPropertyRefs, [link.field]: id } }
    }
    return node
  })
}

/** Sets an instance's value for a property (by name or id). */
export function setInstanceProperty(nodes: DesignNode[], rootId: string, nameOrId: string, value: string | boolean): DesignNode[] | null {
  const root = nodes.find((n) => n.id === rootId)
  const meta = root?.componentInstance
  if (!root || !meta) return null
  const main = nodes.find((n) => n.componentDefinition?.id === meta.componentId)
  const wanted = nameOrId.trim().toLowerCase()
  const property = main?.componentDefinition?.properties.find((p) => p.id === nameOrId || p.name.toLowerCase() === wanted || p.name.toLowerCase().replace(/^[^a-z0-9]+/, '') === wanted)
  if (!property) return null
  return nodes.map((n) => (n.id === rootId ? { ...n, componentPropertyValues: { ...n.componentPropertyValues, [property.id]: value } } : n))
}
