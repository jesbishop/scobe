import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, ArrowRight, Globe, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Plus, RotateCw, X } from 'lucide-react'
import { UrlOmnibox } from './UrlOmnibox'
import { TabFavicon } from './tabFavicon'
import { normalizeUrl } from '../shared/url'
import type { ChatBrowserTab } from './chatBrowserTabs'

export function ChatBrowserSidebar({ open, width, maxWidth, fullscreen, onFullscreen, tabs, activeId, onToggle, onWidth, onSelect, onNew, onClose, onNavigate, onHole, onLayout }: {
  open: boolean; width: number; maxWidth: number; fullscreen: boolean; onFullscreen: (value: boolean) => void; tabs: ChatBrowserTab[]; activeId: string
  onToggle: () => void; onWidth: (width: number) => void; onSelect: (id: string) => void
  onNew: () => void; onClose: (id: string) => void; onNavigate: (id: string, url: string) => void
  onHole: (element: HTMLDivElement | null) => void; onLayout: () => void
}) {
  const active = tabs.find(tab => tab.id === activeId)
  const [fullscreenWidth, setFullscreenWidth] = useState(0)
  const [draft, setDraft] = useState('')
  const root = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    const measure = () => {
      const workspace = root.current?.parentElement?.getBoundingClientRect()
      if (!workspace) return
      const panel = document.querySelector('.leftbar-panel:not(.is-collapsed)')?.getBoundingClientRect()
      const rail = document.querySelector('.leftbar')?.getBoundingClientRect()
      const left = Math.max(workspace.left, panel?.right || 0, rail?.right || 0)
      setFullscreenWidth(Math.max(44, workspace.right - left))
      onLayout()
    }
    const observer = new ResizeObserver(measure)
    if (root.current?.parentElement) observer.observe(root.current.parentElement)
    const panel = document.querySelector('.leftbar-panel')
    if (panel) observer.observe(panel)
    window.addEventListener('resize', measure)
    measure()
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [onLayout])
  const drag = useRef({ x: 0, width: 0 })
  useEffect(() => { setDraft(active?.url === 'about:blank' ? '' : active?.url || '') }, [active?.id, active?.url])
  useEffect(() => { if (!root.current) return; const observer = new ResizeObserver(onLayout); observer.observe(root.current); return () => observer.disconnect() }, [onLayout])
  useEffect(() => { if (!open) onFullscreen(false) }, [open, onFullscreen])
  useEffect(() => {
    if (!fullscreen) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) onFullscreen(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [fullscreen, onFullscreen])
  const go = () => {
    if (!active || !draft.trim()) return
    const url = normalizeUrl(draft)
    if (!['http:', 'https:'].includes(new URL(url).protocol)) return
    onNavigate(active.id, url)
  }
  const selectFromRail = (id: string) => { onSelect(id); if (!open) onToggle() }
  return <motion.aside ref={root} className={`chat-research-sidebar${open ? ' is-open' : ' is-collapsed'}${fullscreen ? ' is-fullscreen' : ''}`} aria-label="Chat browser"
    initial={false} style={{ maxWidth: fullscreen ? undefined : maxWidth, minWidth: fullscreen ? 0 : open ? Math.min(260, maxWidth) : 44 }} animate={{ width: fullscreen ? fullscreenWidth : open ? Math.min(width, maxWidth) : 44 }} transition={reduced ? { duration: 0 } : fullscreen ? { duration: 0.5, delay: 0.22, ease: [0.22, 1, 0.36, 1] } : { type: 'spring', stiffness: 420, damping: 38 }} onUpdate={onLayout}>
    {open ? <>
      {!fullscreen && <div className="chat-research-resizer" role="separator" aria-label="Resize chat browser" aria-orientation="vertical" aria-valuemin={260} aria-valuemax={maxWidth} aria-valuenow={Math.min(width, maxWidth)} tabIndex={0}
        onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); onWidth(width + (event.key === 'ArrowLeft' ? 24 : -24)) } }}
        onPointerDown={event => { event.preventDefault(); drag.current = { x: event.clientX, width: root.current?.getBoundingClientRect().width || width }; event.currentTarget.setPointerCapture(event.pointerId) }}
        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) onWidth(drag.current.width + drag.current.x - event.clientX) }} />}
      <header className="chat-research-header"><span className="chat-research-header-spacer" aria-hidden /><div className="chat-research-header-actions"><button type="button" onClick={() => onFullscreen(!fullscreen)} aria-label={fullscreen ? "Exit fullscreen browser" : "Expand browser to fullscreen"} title={fullscreen ? "Exit fullscreen" : "Fullscreen"}>{fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button><button type="button" onClick={onToggle} aria-label="Collapse chat browser" title="Collapse browser"><PanelRightClose size={17} /></button></div></header>
      <div className="chat-research-tabbar"><div className="chat-research-tabs" role="tablist" aria-label="Browser tabs">{tabs.map((tab, index) => <div className={`chat-research-tab${activeId === tab.id ? ' is-active' : ''}`} key={tab.id}>
        <button type="button" role="tab" aria-selected={activeId === tab.id} tabIndex={activeId === tab.id ? 0 : -1} data-chat-browser-tab={tab.id} title={tab.title || tab.url} onClick={() => onSelect(tab.id)}
          onKeyDown={event => { let next = index; if (event.key === 'ArrowRight') next = (index + 1) % tabs.length; else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length; else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = tabs.length - 1; else return; event.preventDefault(); onSelect(tabs[next].id); root.current?.querySelector<HTMLButtonElement>(`[data-chat-browser-tab="${tabs[next].id}"]`)?.focus() }}>
          <TabFavicon tab={tab} /><span>{tab.title || 'New tab'}</span></button>
        <button type="button" className="chat-research-close-tab" onClick={() => onClose(tab.id)} aria-label={`Close ${tab.title || 'tab'}`}><X size={12} /></button>
      </div>)}</div><button type="button" className="chat-research-new-tab" onClick={onNew} disabled={tabs.length >= 12} aria-label="New browser tab" title="New tab"><Plus size={15} /></button></div>
      <form className="chat-research-address" onSubmit={event => { event.preventDefault(); go() }}>
        <button type="button" disabled={!active?.canGoBack} onClick={() => { if (active) void window.vanta.back(active.id) }} aria-label="Back"><ArrowLeft size={14} /></button>
        <button type="button" disabled={!active?.canGoForward} onClick={() => { if (active) void window.vanta.forward(active.id) }} aria-label="Forward"><ArrowRight size={14} /></button>
        <button type="button" disabled={!active || active.url === 'about:blank'} onClick={() => { if (active) void window.vanta.reload(active.id) }} aria-label="Reload"><RotateCw size={14} className={active?.loading ? 'is-loading' : undefined} /></button>
        <UrlOmnibox ariaLabel="Search or enter a website" placeholder="Search or enter a website" value={draft} onChange={setDraft} openTabs={tabs} onSubmit={url => { if (active) onNavigate(active.id, url) }} />
        <button type="submit" aria-label="Go" disabled={!draft.trim()}><ArrowRight size={14} /></button>
      </form>
      {active?.error && <div className="chat-research-error" role="status">{active.error}</div>}
      <div className="chat-research-hole" ref={onHole}>{(!active || active.url === 'about:blank') && <div className="chat-research-empty"><Globe size={27} strokeWidth={1.3} /><strong>Browse beside your chat</strong><p>Search above or open a source from an answer.</p></div>}</div>
    </> : <div className="chat-research-rail"><button type="button" aria-label="Expand chat browser" title="Expand browser" onClick={onToggle}><PanelRightOpen size={18} /></button>{tabs.map(tab => <button key={tab.id} type="button" className={activeId === tab.id ? 'is-active' : ''} aria-label={`Open ${tab.title || 'browser tab'}`} title={tab.title || 'New tab'} onClick={() => selectFromRail(tab.id)}><TabFavicon tab={tab} /></button>)}<button type="button" aria-label="New browser tab" title="New tab" onClick={() => { onNew(); onToggle() }} disabled={tabs.length >= 12}><Plus size={17} /></button></div>}
  </motion.aside>
}
