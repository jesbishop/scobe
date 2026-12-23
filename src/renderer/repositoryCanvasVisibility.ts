import { childIndexOf } from '../shared/layoutEngine'
import type { Camera, DesignNode } from '../shared/types'

export function indexRepositoryCanvas(nodes: DesignNode[]) {
  const owners = new Map<string, string>()
  const groups = new Map<string, { left: number; top: number; right: number; bottom: number }>()
  const parents = new Map<string, string>()
  const children = childIndexOf(nodes)
  for (const root of nodes) {
    const importedMaster = root.componentDefinition && !root.componentInstance &&
      (root.repositoryComponentPath || (root.systemId && root.systemId !== 'local'))
    const generatedBoard = root.type === 'frame' && ((root.clipsContent && /(?:^| — )Design system$/i.test(root.name || '')) || /^Repository foundations:/i.test(root.name || '') || !!root.repositoryComponentPath?.startsWith('style-guide:'))
    if (root.parentId || (!importedMaster && !generatedBoard && !root.repositoryComponentPath?.startsWith('rendered:category:'))) continue
    const category = root.repositoryComponentPath?.startsWith('rendered:category:')
    const visit = (node: DesignNode, x: number, y: number, owner: string) => {
      const bounds = groups.get(owner)!
      if (owners.has(node.id)) return
      owners.set(node.id, owner)
      // A diagonal gives rotated shapes room without per-frame transform calculations.
      const extent = Math.hypot(node.width || 1, node.height || 1)
      bounds.left = Math.min(bounds.left, x - extent)
      bounds.top = Math.min(bounds.top, y - extent)
      bounds.right = Math.max(bounds.right, x + extent)
      bounds.bottom = Math.max(bounds.bottom, y + extent)
      for (const child of children.get(node.id) || []) {
        const childX = x + child.x
        const childY = y + child.y
        // Each imported component or template can leave the viewport independently.
        if (category && node === root && child.repositoryComponentPath?.startsWith('rendered:')) {
          parents.set(child.id, root.id)
          groups.set(child.id, { left: childX, top: childY, right: childX, bottom: childY })
          visit(child, childX, childY, child.id)
        } else {
          visit(child, childX, childY, owner)
        }
      }
    }
    groups.set(root.id, { left: root.x, top: root.y, right: root.x, bottom: root.y })
    visit(root, root.x, root.y, root.id)
  }
  return { nodes, owners, groups, parents, ordinary: groups.size ? nodes.filter((node) => !owners.has(node.id)) : nodes }
}

export function visibleRepositoryCanvas(
  index: ReturnType<typeof indexRepositoryCanvas>, camera: Camera, size: { width: number; height: number }, selected: string[]
) {
  if (!size.width || !size.height || !index.groups.size || !(camera.zoom > 0)) return index.nodes
  const padding = 300
  const left = (-camera.x - padding) / camera.zoom
  const top = (-camera.y - padding) / camera.zoom
  const right = (size.width - camera.x + padding) / camera.zoom
  const bottom = (size.height - camera.y + padding) / camera.zoom
  const shown = new Set<string>()
  for (const id of selected) {
    const owner = index.owners.get(id)
    if (owner) shown.add(owner)
    // Selecting a category keeps its complete contents available for editing.
    if (owner === id && !index.parents.has(id)) {
      for (const [child, parent] of index.parents) if (parent === id) shown.add(child)
    }
  }
  for (const [id, box] of index.groups) {
    if (box.right >= left && box.left <= right && box.bottom >= top && box.top <= bottom) shown.add(id)
  }
  for (const id of shown) {
    const parent = index.parents.get(id)
    if (parent) shown.add(parent)
  }
  if (!shown.size) return index.ordinary
  if (shown.size === index.groups.size) return index.nodes
  return index.nodes.filter((node) => {
    const owner = index.owners.get(node.id)
    return !owner || shown.has(owner)
  })
}

