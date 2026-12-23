import type { DesignNode } from './types'

/** Reconcile identities once, then reveal stable layers without rewalking component trees. */
export function prepareRepositoryBuild(current: DesignNode[], incoming: DesignNode[], systemId: string, partial = false) {
  const reconciled = refreshRepositoryComponents(current, incoming, systemId, partial)
  const generated = reconciled.slice(reconciled.length - incoming.length)
  const stableById = new Map(incoming.map((node, index) => [node.id, generated[index]]))
  const retained = new Set(reconciled.map(node => node.id))
  const replaced = new Set(generated.map(node => node.id))
  for (const node of current) if (!retained.has(node.id)) replaced.add(node.id)
  return (latest: DesignNode[], visible: DesignNode[]) => [
    ...latest.filter(node => !replaced.has(node.id)),
    ...visible.map(node => stableById.get(node.id)!).filter(Boolean)
  ]
}

/** Replace generated masters while keeping identities used by instances already on the canvas. */
export function refreshRepositoryComponents(current: DesignNode[], incoming: DesignNode[], systemId: string, partial = false, identitySource = current): DesignNode[] {
  const oldMasters = identitySource.filter((node) => node.systemId === systemId && (node.componentDefinition || node.repositoryComponentPath?.startsWith('rendered:')) && !node.componentInstance)
  const oldChildren = childrenByParent(identitySource)
  const currentChildren = childrenByParent(current)
  const currentMasters = current.filter(node => node.systemId === systemId && (node.componentDefinition || node.repositoryComponentPath?.startsWith('rendered:')) && !node.componentInstance)
  const newChildren = childrenByParent(incoming)
  const removed = new Set<string>()
  const carried = new Map<string, DesignNode>()

  const removeTree = (node: DesignNode) => {
    if (node.componentInstance || removed.has(node.id)) return
    removed.add(node.id)
    for (const child of currentChildren.get(node.id) || []) removeTree(child)
  }
  if (!partial) for (const node of currentMasters) removeTree(node)
  else {
    const paths = new Set(incoming.map(node => node.repositoryComponentPath).filter(Boolean))
    for (const node of currentMasters) if (node.repositoryComponentPath && paths.has(node.repositoryComponentPath)) removeTree(node)
  }

  const matchChildren = (next: DesignNode, previous: DesignNode) => {
    carried.set(next.id, previous)
    const available = (oldChildren.get(previous.id) || []).filter((child) => !child.componentInstance)
    for (const child of newChildren.get(next.id) || []) {
      let index = available.findIndex((old) => old.type === child.type && old.name === child.name)
      if (index < 0) index = available.findIndex((old) => old.type === child.type)
      if (index >= 0) matchChildren(child, available.splice(index, 1)[0])
    }
  }
  for (const node of incoming) {
    if (!node.componentDefinition && !node.repositoryComponentPath?.startsWith('rendered:')) continue
    const index = oldMasters.findIndex((old) => old.repositoryComponentPath
      ? old.repositoryComponentPath === node.repositoryComponentPath ||
        (node.repositoryComponentPath?.startsWith(old.repositoryComponentPath + '#') && old.name === node.name)
      : old.name === node.name)
    if (index >= 0) {
      const previous = oldMasters.splice(index, 1)[0]
      matchChildren(node, previous)
    }
  }

  const incomingById = new Map(incoming.map((node) => [node.id, node]))
  const pageFor = (node: DesignNode): string | undefined => {
    const old = carried.get(node.id)
    if (old?.pageId) return old.pageId
    const parent = node.parentId ? incomingById.get(node.parentId) : undefined
    return parent ? pageFor(parent) : node.pageId
  }
  const refreshed = incoming.map((node) => {
    const old = carried.get(node.id)
    const parentId = node.parentId ? carried.get(node.parentId)?.id || node.parentId : node.parentId
    if (!old) return { ...node, parentId, pageId: pageFor(node) }
    return {
      ...node, id: old.id, parentId, pageId: old.pageId,
      ...(old.componentDefinition && node.componentDefinition ? {
        ...(!node.parentId ? { x: old.x, y: old.y } : {}),
        componentDefinition: { ...node.componentDefinition, id: old.componentDefinition.id }
      } : {})
    }
  })
  return [...current.filter((node) => !removed.has(node.id)), ...refreshed]
}

function childrenByParent(nodes: DesignNode[]) {
  const grouped = new Map<string, DesignNode[]>()
  for (const node of nodes) {
    if (!node.parentId) continue
    const children = grouped.get(node.parentId)
    if (children) children.push(node)
    else grouped.set(node.parentId, [node])
  }
  return grouped
}

