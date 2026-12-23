import type { DesignNode } from './types'

/** True for the top-level layer that is a captured component itself (not its label, backdrop or board). */
export function isCapturedComponent(node: DesignNode): boolean {
  return Boolean(node.repositoryComponentPath?.startsWith('rendered:') && !node.repositoryComponentPath.startsWith('rendered:category:'))
}

export type BuildProgress = { built: number; total: number; latest?: DesignNode }

/**
 * Emit real parent-first layer additions, one component at a time, keeping the final frame positions
 * throughout. Each board (category frame and its title) appears first, then each component lands
 * together with its label and backdrop, so the canvas fills in the way a person would build it.
 */
export async function streamRepositoryBuild(
  nodes: DesignNode[],
  emit: (nodes: DesignNode[], done: boolean, progress: BuildProgress) => void,
  current: () => boolean = () => true,
  pause: (ms: number) => Promise<void> = (ms) => new Promise(resolve => setTimeout(resolve, ms))
): Promise<boolean> {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const roots = new Set(nodes.filter(node => !node.parentId).map(node => node.id))
  const headers = new Set(nodes.filter(node => roots.has(node.parentId || '') && node.name === 'Category header').map(node => node.id))
  const shell = nodes.filter(node => roots.has(node.id) || headers.has(node.id) || headers.has(node.parentId || ''))
  // Each board (frame + title) appears when its first component starts, not all at once up front.
  const boardOf = (node: DesignNode) => roots.has(node.id) ? node.id : headers.has(node.id) ? node.parentId! : byId.get(node.parentId || '')?.parentId || ''
  const shellByBoard = new Map<string, string[]>()
  for (const node of shell) shellByBoard.set(boardOf(node), [...(shellByBoard.get(boardOf(node)) || []), node.id])
  const firstBoard = nodes.find(node => roots.has(node.id))?.id
  const included = new Set<string>(firstBoard ? shellByBoard.get(firstBoard) || [] : [])
  const inShell = new Set(shell.map(node => node.id))

  // The direct child of a board that a layer sits under.
  const topOf = (node: DesignNode): DesignNode => {
    let at = node
    while (at.parentId && !roots.has(at.parentId)) {
      const parent = byId.get(at.parentId)
      if (!parent) break
      at = parent
    }
    return at
  }
  // Units close on the captured component, so its label, backdrop and any family title travel with it.
  const units: { tops: string[]; component?: DesignNode }[] = []
  const unitOfTop = new Map<string, number>()
  let open: { tops: string[]; component?: DesignNode } | null = null
  let board = ''
  for (const node of nodes) {
    if (inShell.has(node.id) || topOf(node) !== node) continue
    if (!open || node.parentId !== board) {
      open = { tops: [] }
      units.push(open)
      board = node.parentId || ''
    }
    unitOfTop.set(node.id, units.length - 1)
    open.tops.push(node.id)
    if (isCapturedComponent(node)) {
      open.component = node
      open = null
    }
  }
  const members = units.map(() => [] as string[])
  for (const node of nodes) {
    if (inShell.has(node.id)) continue
    const index = unitOfTop.get(topOf(node).id)
    if (index !== undefined) members[index].push(node.id)
    else included.add(node.id)
  }
  // A unit brings its board in first, so parents always arrive before their children.
  for (const [index, unit] of units.entries()) {
    const boardId = byId.get(unit.tops[0])?.parentId || ''
    members[index].unshift(...(shellByBoard.get(boardId) || []).filter(id => !included.has(id)))
  }
  // Boards with nothing inside still show up at the end.
  const leftover = shell.filter(node => !members.some(list => list.includes(node.id)) && !included.has(node.id)).map(node => node.id)
  if (members.length) members[members.length - 1].push(...leftover)
  else for (const id of leftover) included.add(id)
  // Page screens are built first so the chat can preview them while the components follow.
  const isPage = (index: number) => byId.get(byId.get(units[index].tops[0])?.parentId || '')?.name?.startsWith('Templates —') || false
  const order = units.map((_, index) => index).sort((a, b) => Number(isPage(b)) - Number(isPage(a)) || a - b)
  const sortedUnits = order.map(index => units[index])
  const sortedMembers = order.map(index => members[index])
  units.splice(0, units.length, ...sortedUnits)
  members.splice(0, members.length, ...sortedMembers)
  const total = units.filter(unit => unit.component).length

  if (!current()) return false
  emit(nodes.filter(node => included.has(node.id)), !units.length, { built: 0, total })
  // Keep the whole build watchable: about 18 seconds overall, at most ~140 canvas updates.
  const perEmit = Math.max(1, Math.ceil(units.length / 140))
  const emits = Math.max(1, Math.ceil(units.length / perEmit))
  const wait = Math.round(Math.max(45, Math.min(350, 18000 / emits)))
  let built = 0
  for (let index = 0; index < units.length; index += perEmit) {
    await pause(index === 0 ? 260 : wait)
    if (!current()) return false
    let latest: DesignNode | undefined
    for (let offset = index; offset < Math.min(units.length, index + perEmit); offset++) {
      for (const id of members[offset]) included.add(id)
      if (units[offset].component) {
        built += 1
        latest = units[offset].component
      }
    }
    emit(nodes.filter(node => included.has(node.id)), index + perEmit >= units.length, { built, total, latest })
  }
  return true
}
