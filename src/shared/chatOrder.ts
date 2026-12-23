/** Reorder visible conversations without removing filtered or other-group entries. */
export function moveChat<T extends { id: string; pinned?: boolean }>(chats: T[], sourceId: string, targetId: string | null, after: boolean, pinned: boolean): T[] {
  const source = chats.find(chat => chat.id === sourceId)
  if (!source || sourceId === targetId || (targetId && !chats.some(chat => chat.id === targetId))) return chats
  const next = chats.filter(chat => chat.id !== sourceId)
  const moved = { ...source, pinned }
  const index = targetId ? next.findIndex(chat => chat.id === targetId) + (after ? 1 : 0) : next.length
  next.splice(index, 0, moved)
  return next
}
