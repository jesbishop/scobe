/** Bound plain-text conversation context before any signed provider turns exist. */
export function recentChatContext<T extends { role: 'user' | 'assistant'; text: string }>(messages: T[]): T[] {
  const selected: T[] = []
  let characters = 0
  for (let index = messages.length - 1; index >= 0 && selected.length < 240; index--) {
    const message = messages[index]
    if (!message.text.trim()) continue
    // Always retain the current request, including its explicitly attached context.
    if (selected.length && characters + message.text.length > 180000) break
    selected.push(message)
    characters += message.text.length
  }
  selected.reverse()
  while (selected.length > 1 && selected[0].role === 'assistant') selected.shift()
  return selected
}
