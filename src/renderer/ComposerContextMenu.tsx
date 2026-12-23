import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { ChatAttachment } from '../shared/chatAttachments'

export type ComposerContextProps = {
  attachments?: ChatAttachment[]
  conversations?: Array<{ id: string; title: string }>
  onAttachFiles?: (kind: 'files' | 'folder') => void
  onAttachConversation?: (id: string) => void
  onRemoveAttachment?: (id: string) => void
}

export function ComposerContextMenu({ conversations = [], onAttachFiles, onAttachConversation, disabled = false, children }: ComposerContextProps & { disabled?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false), [past, setPast] = useState(false), [query, setQuery] = useState('')
  const [position, setPosition] = useState({ left: 0, bottom: 0, maxHeight: 320 })
  const trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (!open) return
    const place = () => { const rect = trigger.current?.getBoundingClientRect(); if (rect) setPosition({ left: Math.max(12, Math.min(rect.left, innerWidth - 292)), bottom: innerHeight - rect.top + 8, maxHeight: Math.max(100, Math.min(340, rect.top - 20)) }) }
    place()
    const outside = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus() } }
    window.addEventListener('pointerdown', outside); window.addEventListener('keydown', key); window.addEventListener('resize', place); window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', key); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open])
  const choose = (action: () => void) => { setOpen(false); action(); trigger.current?.focus() }
  return <><button ref={trigger} type="button" className="composer-add-button" title="Add context" aria-label="Add context" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => { setOpen(!open); setPast(false); setQuery('') }}><svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button>
    {createPortal(<AnimatePresence>{open && <motion.div ref={panel} role="dialog" aria-label="Add chat context" className="composer-context-menu" style={{ left: position.left, bottom: position.bottom, maxHeight: position.maxHeight }} initial={reduced ? false : { opacity: 0, y: 3, scale: .99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: .12 }}>
      {past ? <><button type="button" onClick={() => setPast(false)}>← Past conversations</button><input autoFocus aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={event => setQuery(event.target.value)} />{conversations.filter(chat => chat.title.toLowerCase().includes(query.toLowerCase())).map(chat => <button key={chat.id} type="button" onClick={() => choose(() => onAttachConversation?.(chat.id))}>{chat.title}</button>)}{!conversations.length && <p>No past conversations yet.</p>}</> : <>
        <button type="button" onClick={() => choose(() => onAttachFiles?.('files'))}><span aria-hidden="true">↗</span> Images and files</button>
        <button type="button" onClick={() => choose(() => onAttachFiles?.('folder'))}><span aria-hidden="true">▱</span> Folder</button>
        <button type="button" onClick={() => setPast(true)}><span aria-hidden="true">◷</span> Past conversations <span className="context-menu-chevron">›</span></button>
        <p>Images, text, and code files are added as context when you send.</p>
        {children && <div className="composer-context-settings">{children}</div>}
      </>}
    </motion.div>}</AnimatePresence>, document.body)}</>
}
