import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import './repositoryCompareSlider.css'

/**
 * Before / after slider over a repository page in design mode. Your edited layers are drawn underneath (the "after");
 * this lays the page as it was before editing over them and clips it to the left of the divider, so dragging the handle
 * wipes between the two. Lives in canvas (world) coordinates; the handle and labels keep their on-screen size at any zoom.
 */
export function RepositoryCompareSlider({ rect, before, beforeLabel, zoom }: {
  rect: { x: number; y: number; width: number; height: number }
  before?: string
  beforeLabel: string
  zoom: number
}) {
  const root = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(50)
  const [dragging, setDragging] = useState(false)
  const move = (clientX: number) => {
    const box = root.current?.getBoundingClientRect()
    if (box?.width) setPosition(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)))
  }
  const scale = 1 / Math.max(zoom, 0.05)
  return <div ref={root} className={`repo-compare${dragging ? ' is-dragging' : ''}`}
    style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height, ['--compare-scale' as string]: scale, ['--compare-at' as string]: `${position}%` }}>
    <div className="repo-compare-before" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
      {before ? <img src={before} alt="" draggable={false} /> : <div className="repo-compare-missing">Original unavailable</div>}
    </div>
    <span className="repo-compare-label is-before" style={{ opacity: position > 4 ? 1 : 0 }}>{beforeLabel}</span>
    <span className="repo-compare-label is-after" style={{ opacity: position < 96 ? 1 : 0 }}>Your edits</span>
    <div className="repo-compare-line" />
    <button type="button" className="repo-compare-handle" data-chrome-overlay="" aria-label="Drag to compare the original and your edits" role="slider"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(position)}
      onPointerDown={event => { event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setDragging(true) }}
      onPointerMove={event => { if (dragging) move(event.clientX) }}
      onPointerUp={event => { event.currentTarget.releasePointerCapture(event.pointerId); setDragging(false) }}
      onKeyDown={event => {
        const step = event.shiftKey ? 10 : 2
        if (event.key === 'ArrowLeft') { event.preventDefault(); setPosition(value => Math.max(0, value - step)) }
        if (event.key === 'ArrowRight') { event.preventDefault(); setPosition(value => Math.min(100, value + step)) }
      }}>
      <ChevronLeft strokeWidth={2.25} /><ChevronRight strokeWidth={2.25} />
    </button>
  </div>
}
