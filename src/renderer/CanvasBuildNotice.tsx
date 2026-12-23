import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { WavingClaudePixels } from './WavingClaudePixels'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

export function CanvasBuildNotice({ open, onClose, onConnect }: { open: boolean; onClose: () => void; onConnect: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const [position, setPosition] = useState({ left: 0, top: 0 })
  useLayoutEffect(() => {
    if (!open) return
    const toolbar = document.querySelector<HTMLElement>('.canvas-toolbar-stack') || document.querySelector<HTMLElement>('.canvas-toolbar-shell')
    const align = () => {
      const bounds = toolbar?.getBoundingClientRect()
      const width = panel.current?.offsetWidth || 320
      const height = panel.current?.offsetHeight || 330
      setPosition({
        left: Math.max(12, Math.min(bounds ? bounds.right + 12 : window.innerWidth - width - 20, window.innerWidth - width - 12)),
        top: Math.max(12, Math.min(bounds ? bounds.bottom - height : window.innerHeight - height - 20, window.innerHeight - height - 12))
      })
    }
    const observer = new ResizeObserver(align)
    if (toolbar) observer.observe(toolbar)
    if (panel.current) observer.observe(panel.current)
    window.addEventListener('resize', align)
    window.addEventListener('scroll', align, true)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }
    document.addEventListener('keydown', onKey, true)
    align()
    return () => { observer.disconnect(); window.removeEventListener('resize', align); window.removeEventListener('scroll', align, true); document.removeEventListener('keydown', onKey, true) }
  }, [open, onClose])
  return createPortal(<AnimatePresence>{open && <motion.div ref={panel} role="dialog" aria-labelledby="canvas-build-notice-title" aria-describedby="canvas-build-notice-description" data-chrome-overlay=""
    className="canvas-build-popover" style={position}
    initial={{ opacity: 0, y: reduceMotion ? 0 : 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : 3 }} transition={{ duration: reduceMotion ? 0 : .16 }}>
    <WavingClaudePixels />
    <button type="button" className="ca-connect-x" aria-label="Dismiss agent suggestion" onClick={onClose}>×</button>
    <div className="canvas-build-notice-copy">
      <span className="agent-dialog-eyebrow">BUILD MORE WITH SCOBE</span>
      <h2 id="canvas-build-notice-title">Big ideas, meet your agent.</h2>
      <p id="canvas-build-notice-description">Connect your coding agent for full pages and advanced canvas builds. Jev is here for quick edits, and chat is here for questions.</p>
      <div className="canvas-build-notice-actions"><button type="button" className="is-primary" onClick={onConnect}>Connect your agent <span aria-hidden="true">↗</span></button><button type="button" onClick={onClose}>Dismiss</button></div>
    </div>
  </motion.div>}</AnimatePresence>, document.body)
}
