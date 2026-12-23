import { useEffect, useRef, useState } from 'react'
import { Maximize2, Play } from 'lucide-react'
import type { Camera } from '../shared/types'
import './repositoryLiveControls.css'

type Rect = { x: number; y: number; width: number; height: number }
const BREAKPOINTS = [390, 768, 1024, 1280]
const MIN_WIDTH = 320, MAX_WIDTH = 2560, MIN_HEIGHT = 320, MAX_HEIGHT = 2400

/**
 * Controls drawn around a repository page on the canvas.
 * Design mode: a full-screen button and a red Play button above the frame's top-right corner.
 * Live mode: side and bottom handles around the page's card resize it, with a width ruler of common
 * breakpoints and a "1440 → 1786 px" readout while resizing. (The card itself is the browser frame.)
 */
export function RepositoryLiveControls({ frame, live, chrome = 0, getCamera, getCanvas, onPlay, onFullscreen, onResize, plain = false }: {
  frame: Rect & { id: string; title: string }
  live: boolean
  /** A regular browser on the canvas: just the resize bars. Its own toolbar sits above it, so no ruler or Play button,
   *  and the size readout goes under the frame instead of over that toolbar. */
  plain?: boolean
  /** Height of the live frame's header, in canvas units (the page starts below it). */
  chrome?: number
  getCamera: () => Camera
  getCanvas: () => HTMLElement | null
  onPlay: () => void
  onFullscreen: () => void
  onResize: (next: Rect) => void
}) {
  const [screen, setScreen] = useState<{ left: number; top: number; width: number; height: number; zoom: number } | null>(null)
  const [drag, setDrag] = useState<{ edge: 'left' | 'right' | 'bottom'; from: number; to: number } | null>(null)
  const [ruler, setRuler] = useState(false)
  const latest = useRef(frame)
  latest.current = frame

  // Follow the camera every frame; the camera lives in a ref, not React state.
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const canvas = getCanvas(), camera = getCamera(), current = latest.current
      if (canvas) {
        const box = canvas.getBoundingClientRect()
        const next = { left: box.left + current.x * camera.zoom + camera.x, top: box.top + current.y * camera.zoom + camera.y, width: current.width * camera.zoom, height: current.height * camera.zoom, zoom: camera.zoom }
        setScreen(prev => prev && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height ? prev : next)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [getCamera, getCanvas])

  // Enter plays the selected page, like the tooltip says.
  useEffect(() => {
    if (live) return
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key !== 'Enter' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return
      event.preventDefault(); onPlay()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [live, onPlay])

  if (!screen || screen.width < 24) return null

  const startResize = (edge: 'left' | 'right' | 'bottom') => (event: React.PointerEvent) => {
    event.preventDefault(); event.stopPropagation()
    const start = { ...latest.current }, sx = event.clientX, sy = event.clientY, zoom = screen.zoom
    const centre = start.x + start.width / 2
    const target = event.currentTarget as HTMLElement
    target.setPointerCapture(event.pointerId)
    setDrag({ edge, from: edge === 'bottom' ? start.height : start.width, to: edge === 'bottom' ? start.height : start.width })
    const move = (moveEvent: PointerEvent) => {
      if (edge === 'bottom') {
        const height = Math.round(Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, start.height + (moveEvent.clientY - sy) / zoom)))
        setDrag(value => value && { ...value, to: height })
        onResize({ ...start, height })
      } else {
        // Both sides grow together so the page stays centred, as in a responsive preview.
        const dx = (moveEvent.clientX - sx) / zoom * (edge === 'right' ? 1 : -1)
        const width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, start.width + dx * 2)))
        setDrag(value => value && { ...value, to: width })
        onResize({ ...start, width, x: Math.round(centre - width / 2) })
      }
    }
    const up = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); setDrag(null) }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  const snapTo = (width: number) => {
    const current = latest.current
    onResize({ ...current, width, x: Math.round(current.x + current.width / 2 - width / 2) })
  }

  // Design mode keeps the page at the frame's size, so it gets the same side and bottom handles as Live
  // (resizing the frame-sized box the page scrolls in), plus its full-screen and Play buttons.
  const actions = !live && <div className="rlc-actions" data-chrome-overlay="" style={{ left: screen.left + screen.width, top: screen.top - 10 }}>
    <button type="button" className="rlc-icon" aria-label="Full screen" title="Full screen" onClick={onFullscreen}><Maximize2 size={14} /></button>
    <button type="button" className="rlc-play" aria-label={`Play ${frame.title}`} onClick={onPlay}><Play size={13} fill="currentColor" strokeWidth={0} />
      <span className="rlc-tip" role="tooltip"><b>Play</b><kbd>Enter</kbd></span></button>
  </div>

  // Live: the page's own card (header + page) is the browser frame; the handles sit just outside it.
  const top = screen.top, height = screen.height + (live ? chrome : 0) * screen.zoom, left = screen.left, right = screen.left + screen.width
  const centre = left + screen.width / 2
  const showRuler = !plain && (ruler || !!drag)
  const rulerLeft = left - 80
  return <>
    {actions}
    {(['left', 'right'] as const).map(edge => <div key={edge} className={`rlc-handle is-side${drag?.edge === edge ? ' is-active' : ''}`} data-chrome-overlay=""
      role="slider" aria-label={`Resize width from the ${edge}`} aria-valuenow={frame.width} aria-valuemin={MIN_WIDTH} aria-valuemax={MAX_WIDTH}
      style={{ left: edge === 'left' ? left - 18 : right + 8, top: top + height / 2 - 24 }}
      onPointerEnter={() => setRuler(true)} onPointerLeave={() => setRuler(false)} onPointerDown={startResize(edge)} />)}
    <div className={`rlc-handle is-bottom${drag?.edge === 'bottom' ? ' is-active' : ''}`} data-chrome-overlay="" role="slider" aria-label="Resize height"
      aria-valuenow={frame.height} aria-valuemin={MIN_HEIGHT} aria-valuemax={MAX_HEIGHT}
      style={{ left: centre - 24, top: top + height + 8 }} onPointerDown={startResize('bottom')} />
    {showRuler && <div className="rlc-ruler" data-chrome-overlay="" style={{ left: rulerLeft, width: screen.width + 160, top: top - 40 }}
      onPointerEnter={() => setRuler(true)} onPointerLeave={() => setRuler(false)}>
      {BREAKPOINTS.flatMap(point => [-1, 1].map(side => {
        const offset = centre + side * point / 2 * screen.zoom - rulerLeft
        return <button type="button" key={`${point}${side}`} className="rlc-tick" style={{ left: offset }} title={`${point} px wide`} onClick={() => snapTo(point)}>
          {side > 0 && <span>{point}</span>}
        </button>
      }))}
    </div>}
    {drag && <div className="rlc-size" data-chrome-overlay="" style={{ left: centre, top: plain ? top + height + 28 : top - 48 }}>{drag.from} → {drag.to} px</div>}
  </>
}
