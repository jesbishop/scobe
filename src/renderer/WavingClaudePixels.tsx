import { useState } from 'react'

const BODY = [
  '......................',
  '..cccccccccccccccccc..',
  '.cccccccccccccccccccc.',
  '.cccccccccccccccccccc.',
  '.ccccceeecccceeeccccc.',
  '.ccccceeecccceeeccccc.',
  '.ccccceeecccceeeccccc.',
  'cccccccccccccccccccccc',
  'cccccccccccccccccccccc',
  'cc.cccccccccccccccccc.',
  'cc.cccccccccccccccccc.',
  '...cccccccccccccccc...',
  '...ccc.cc..cc.ccc.....',
  '...ccc.cc..cc.ccc.....',
  '...ccc.cc..cc.ccc.....'
]
const UPPER_ARM = [[0, 0], [1, 0], [2, 0], [2, -1], [3, -1]]
const HAND = [[0, 0], [1, 0], [0, -1], [1, -1], [0, -2], [1, -2], [-1, -3], [0, -3], [1, -3], [2, -3], [-1, -4], [0, -4], [1, -4], [2, -4], [-1, -5], [0, -5], [1, -5]]
const CURSOR = [
  'p..............', 'pp.............', 'plp............', 'pllp...........',
  'plllp..........', 'pllllp.........', 'plllllp........', 'pllllllp.......',
  'plllllllp......', 'pllllllllp.....', 'plllllllllp....', 'plllllppppp....',
  'plllpllp.......', 'pll.ppllp......', 'pl...pllp......', 'p.....pllp.....',
  '......pllp.....', '.......pp......'
]
export function WavingClaudePixels({ withCursor = false }: { withCursor?: boolean }) {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [wave, setWave] = useState(0)
  const near = (x: number, y: number) => pointer && Math.abs(pointer.x - x) + Math.abs(pointer.y - y) < 3
  return <div className={`waving-claude-pixels${withCursor ? ' has-pixel-cursor' : ''}`} onPointerEnter={() => setWave(value => value + 1)}>
    <svg viewBox={withCursor ? "0 0 52 26" : "3 1 34 24"} role="img" aria-label={withCursor ? "A waving pixel Claude with a pixel cursor behind it. Hover over either to lift the pixels." : "A waving pixel Claude. Hover to lift its pixels."} shapeRendering="crispEdges"
      onPointerMove={event => { const bounds = event.currentTarget.getBoundingClientRect(); setPointer({ x: (event.clientX - bounds.left) / bounds.width * (withCursor ? 52 : 34) + (withCursor ? 0 : 3), y: (event.clientY - bounds.top) / bounds.height * (withCursor ? 26 : 24) + (withCursor ? 0 : 1) }) }}
      onPointerLeave={() => setPointer(null)}>
      {withCursor && <g className="claude-background-cursor">{CURSOR.flatMap((row, y) => Array.from(row).flatMap((pixel, x) => pixel === '.' ? [] : <rect key={`cursor-${x}-${y}`} x={x + 32} y={y + 3} width="1" height="1" fill={pixel === 'p' ? 'var(--claude-cursor-edge)' : 'var(--claude-cursor-fill)'} className={near(x + 32, y + 3) ? 'is-near' : undefined} />))}</g>}
      {BODY.flatMap((row, y) => Array.from(row).flatMap((pixel, x) => pixel === '.' ? [] : <rect key={`${x}-${y}`} x={x + 7} y={y + 5} width="1" height="1" fill={pixel === 'e' ? '#251d1a' : '#d97757'} className={near(x + 7, y + 5) ? 'is-near' : undefined} />))}
      <g key={wave} className="claude-waving-arm">
        {UPPER_ARM.map(([x, y]) => <rect key={`upper-${x}-${y}`} x={x + 28} y={y + 13} width="1" height="1" fill="#d97757" className={near(x + 28, y + 13) ? 'is-near' : undefined} />)}
        <g className="claude-waving-hand">{HAND.map(([x, y]) => <rect key={`hand-${x}-${y}`} x={x + 31} y={y + 11} width="1" height="1" fill="#d97757" className={near(x + 31, y + 11) ? 'is-near' : undefined} />)}</g>
      </g>
    </svg>
    <button type="button" onClick={() => setWave(value => value + 1)} aria-label="Make Claude wave again">Hey, let’s build together. <span aria-hidden="true">↗</span></button>
  </div>
}
