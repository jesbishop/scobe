export type ChatTextPart = { text: string; url?: string }
/** Render real HTTP links as links, including Markdown labels and bare URLs. */
export function chatTextLinks(text: string): ChatTextPart[] {
  const pattern = /\[([^\]\n]+)\]\((https?:\/\/(?:[^()\s]|\([^()\s]*\))+)\)|(https?:\/\/[^\s<>"`]+|www\.[^\s<>"`]+)/g
  const parts: ChatTextPart[] = []
  let offset = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index!
    if (start > offset) parts.push({ text: text.slice(offset, start) })
    let raw = match[2] || match[3], tail = ''
    if (!match[2]) {
      while (/[.,!?;:]$/.test(raw) || raw.endsWith(')') && (raw.match(/\)/g)?.length || 0) > (raw.match(/\(/g)?.length || 0) || raw.endsWith(']')) { tail = raw.slice(-1) + tail; raw = raw.slice(0, -1) }
    }
    try {
      const url = new URL(raw.startsWith('www.') ? 'https://' + raw : raw)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error('Unsupported link')
      parts.push({ text: match[1] || raw, url: url.href })
      if (tail) parts.push({ text: tail })
    } catch { parts.push({ text: match[0] }) }
    offset = start + match[0].length
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) })
  return parts
}
