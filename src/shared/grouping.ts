import type { DesignNode } from './types'
import { nodeIndexOf, resolveWorldRect } from './layoutEngine'

/**
 * Figma's Group: a fill-less, non-clipping frame around the selection. Layers keep their exact
 * world position and paint order; the group takes the first one's slot in the layer stack.
 */
export function groupNodes(
  nodes: DesignNode[],
  ids: string[],
  opts: { id: string; name: string; pageId?: string }
): { nodes: DesignNode[]; groupId: string } | null {
  const selected = new Set(ids)
  const byId = nodeIndexOf(nodes)
  const roots = nodes.filter((node) => {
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
  if (!roots.length) return null
  const rects = new Map(roots.map((node) => [node.id, resolveWorldRect(node, nodes)]))
  const all = [...rects.values()]
  const minX = Math.min(...all.map((r) => r.x))
  const minY = Math.min(...all.map((r) => r.y))
  const maxX = Math.max(...all.map((r) => r.x + r.width))
  const maxY = Math.max(...all.map((r) => r.y + r.height))
  const first = roots[0]
  const parentId = roots.every((node) => node.parentId === first.parentId) ? first.parentId : undefined
  const parent = parentId ? byId.get(parentId) : undefined
  const origin = parent ? resolveWorldRect(parent, nodes) : { x: 0, y: 0 }
  const group: DesignNode = {
    id: opts.id,
    type: 'frame',
    name: opts.name,
    x: minX - origin.x,
    y: minY - origin.y,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    pageId: opts.pageId ?? first.pageId,
    parentId,
    fills: [],
    clipsContent: false,
    layout: { mode: 'none' },
    layoutAbsolute: first.layoutAbsolute
  }
  const moved = new Map(
    roots.map((node) => {
      const rect = rects.get(node.id)!
      const local = node.points?.length && node.pathTool ? {} : { x: rect.x - minX, y: rect.y - minY }
      return [node.id, { ...node, ...local, parentId: opts.id, layoutAbsolute: undefined } as DesignNode]
    })
  )
  const out: DesignNode[] = []
  for (const node of nodes) {
    if (!moved.has(node.id)) {
      out.push(node)
      continue
    }
    if (node.id === first.id) out.push(group, ...roots.map((root) => moved.get(root.id)!))
  }
  return { nodes: out, groupId: opts.id }
}
