export type ChatSource = { url: string; title: string }

/** Only display citations attached to the provider's answer, never invented links. */
export function citedSources(content: unknown): ChatSource[] {
  const sources = new Map<string, ChatSource>()
  if (!Array.isArray(content)) return []
  for (const block of content) {
    if (block?.type !== 'text' || !Array.isArray(block.citations)) continue
    for (const citation of block.citations) {
      if (citation?.type !== 'web_search_result_location' || typeof citation.url !== 'string') continue
      try {
        const url = new URL(citation.url)
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue
        if (sources.size >= 12) break
        sources.set(url.href, { url: url.href, title: typeof citation.title === 'string' ? citation.title.slice(0, 200) : url.hostname })
      } catch { /* Invalid citations are not links. */ }
    }
  }
  return [...sources.values()]
}
