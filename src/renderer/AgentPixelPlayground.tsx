import { useState } from 'react'

const PIXEL_COLORS = ['#b4f64d', '#ea56c4', '#7a56ed', '#f7bb42', '#50c9eb', '#f46a43']
export function AgentPixelPlayground() {
  const [seed, setSeed] = useState(0)
  const [hover, setHover] = useState(-1)
  return <button type="button" className="build-pixel-playground" aria-label="Remix the pixel colors" title="Play with the pixels" onClick={() => setSeed(s => s + 1)} onPointerLeave={() => setHover(-1)}>
    <span className="build-pixel-grid" aria-hidden="true">{Array.from({ length: 180 }, (_, i) => {
      const x = i % 20, y = Math.floor(i / 20)
      const wave = Math.round(3 + Math.sin((x + seed) * .48) * 2)
      const filled = y >= wave && y < wave + 4
      const near = hover >= 0 && Math.abs(x - hover % 20) + Math.abs(y - Math.floor(hover / 20)) < 3
      return <span key={i} onPointerEnter={() => setHover(i)} className={near ? 'is-near' : ''} style={{ background: filled || near ? PIXEL_COLORS[(Math.floor(x / 3) + y + seed) % PIXEL_COLORS.length] : 'transparent', opacity: filled || near ? 1 : .12 }} />
    })}</span>
    <span className="build-pixel-caption" aria-hidden="true">A little imagination. A bigger canvas. <span>↗</span></span>
  </button>
}
