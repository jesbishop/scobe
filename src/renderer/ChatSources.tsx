import { KeyboardArrowDownIcon } from './lucideIcons'
import { useId, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { ChatSource } from '../shared/chatSources'

function safeSources(sources: ChatSource[]) {
  const seen = new Set<string>()
  return sources.flatMap(source => {
    try {
      const url = new URL(source.url)
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || seen.has(url.href)) return []
      seen.add(url.href)
      return [{ ...source, url: url.href, host: url.hostname.replace(/^www\./, ''), favicon: new URL('/favicon.ico', url).href }]
    } catch { return [] }
  }).slice(0, 12)
}
function SourceIcon({ host, favicon }: { host: string; favicon: string }) {
  const [failed, setFailed] = useState(false)
  return <span className="chat-source-circle" aria-hidden="true"><span>{host.charAt(0).toUpperCase()}</span>{!failed && <img src={favicon} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailed(true)} />}</span>
}
export function ChatSources({ sources = [], onOpen }: { sources?: ChatSource[]; onOpen?: (url: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  const reduced = useReducedMotion()
  const listId = useId()
  const items = safeSources(sources)
  if (!items.length) return <div className="chat-source-provenance">No external sources used</div>
  const transition = reduced ? { duration: 0 } : { type: 'spring' as const, stiffness: 380, damping: 30 }
  const open = (url: string) => { if (onOpen) onOpen(url); else void window.vanta.openExternal(url).catch(() => undefined) }
  return <motion.nav layout className={`chat-sources${expanded ? ' is-expanded' : ''}`} aria-label="Answer sources"
    onHoverStart={() => setExpanded(true)} onHoverEnd={() => setExpanded(false)}
    onFocusCapture={event => { if (!(event.target instanceof HTMLButtonElement)) setExpanded(true) }}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(false) }} transition={transition}>
    <div className="chat-source-summary">
      <div className="chat-source-stack">
        {items.map((source, index) => <motion.a key={source.url} layout href={source.url} title={`${source.title} — ${source.host}`} aria-label={`Source: ${source.title} (${source.host})`}
          className="chat-source-avatar" style={{ zIndex: items.length - index }}
          animate={{ marginLeft: index === 0 ? 0 : expanded ? 5 : -11, y: 0 }}
          whileHover={reduced ? undefined : { y: -3 }} transition={transition}
          onClick={event => { event.preventDefault(); open(source.url) }}>
          <SourceIcon host={source.host} favicon={source.favicon} />
        </motion.a>)}
      </div>
      <button type="button" className="chat-source-toggle" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(value => !value)}>Sources <span>{items.length}</span><motion.span className="chat-source-chevron" aria-hidden="true" animate={{ rotate: expanded ? 180 : 0 }} transition={transition}><KeyboardArrowDownIcon size={16} strokeWidth={2} /></motion.span></button>
    </div>
    <AnimatePresence initial={false}>{expanded && <motion.div key="source-list" id={listId} className="chat-source-details" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={reduced ? { duration: 0 } : { duration: .18 }}>
      <div className="chat-source-list">{items.map(source => <a key={source.url} href={source.url} onClick={event => { event.preventDefault(); open(source.url) }}><span className="chat-source-title">{source.title || source.host}</span><span className="chat-source-host">{source.host} <span aria-hidden="true">↗</span></span></a>)}</div>
    </motion.div>}</AnimatePresence>
  </motion.nav>
}
