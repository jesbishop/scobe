import { useState } from 'react'
import { ArrowRight, ShieldCheck, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { InviteMembersDialog } from './InviteMembers'

const DISMISSED = 'scobe:home-welcome-dismissed-v3'

/* Illustrations: pixel art on a 16×16 grid (k = ink, w = paper, c = grey), shown at 32px so each pixel is 2px. */
const INK = '#000000'
const PAPER = '#FFFFFF'
type Sprite = { x: number; y: number; rows: string[] }
function PixelArt({ sprites, color, size = 32 }: { sprites: Sprite[]; color: string; size?: number }) {
  const grid: string[][] = Array.from({ length: 16 }, () => Array(16).fill('.'))
  for (const { x, y, rows } of sprites) rows.forEach((row, r) => [...row].forEach((cell, c) => { if (cell !== '.' && grid[y + r]?.[x + c] !== undefined) grid[y + r][x + c] = cell }))
  const fill = { k: INK, w: PAPER, c: color } as Record<string, string>
  return <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" shapeRendering="crispEdges">
    {grid.flatMap((row, y) => row.map((cell, x) => cell === '.' || fill[cell] === 'transparent' ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={fill[cell]} />))}
  </svg>
}
function NewFileArt({ size }: { size?: number }) {
  // A canvas tile with a frame on it, and a "+" badge.
  return <PixelArt color="#304D7A" size={size} sprites={[
    { x: 1, y: 1, rows: ['.kkkkkkkkkk.', 'kcccccccccck', 'kcccccccccck', 'kcckkkkkkcck', 'kcckwwwwkcck', 'kcckwwwwkcck', 'kcckwwwwkcck', 'kcckkkkkkcck', 'kcccccccccck', 'kcccccccccck', 'kcccccccccck', '.kkkkkkkkkk.'] },
    { x: 9, y: 9, rows: ['.kkkkk.', 'kwwwwwk', 'kwwkwwk', 'kwkkkwk', 'kwwkwwk', 'kwwwwwk', '.kkkkk.'] }
  ]} />
}
function CollaborateArt({ size }: { size?: number }) {
  // Two people: a paper one behind, a navy one in front.
  return <PixelArt color="#64B4A3" size={size} sprites={[
    { x: 8, y: 1, rows: ['.kkk.', 'kwwwk', 'kwwwk', 'kwwwk', '.kkk.'] },
    { x: 6, y: 7, rows: ['.kkkkkkk.', 'kwwwwwwwk', 'kwwwwwwwk', 'kwwwwwwwk', 'kwwwwwwwk', 'kkkkkkkkk'] },
    { x: 2, y: 5, rows: ['.kkk.', 'kccck', 'kccck', 'kccck', '.kkk.'] },
    { x: 0, y: 10, rows: ['.kkkkkkk.', 'kccccccck', 'kccccccck', 'kccccccck', 'kkkkkkkkk'] }
  ]} />
}

/* The coding agents Scobe connects to, as small round app-style marks that overlap: ChatGPT, Claude, Cursor (their real logos, from Simple Icons). */
const OPENAI_PATH = 'M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z'
const CLAUDE_PATH = 'm4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z'
const CURSOR_PATH = 'M11.503.131L1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23'
const AGENT_MARKS = [
  { name: 'ChatGPT', path: OPENAI_PATH, background: '#ffffff', color: '#000000' },
  { name: 'Claude', path: CLAUDE_PATH, background: '#D97757', color: '#ffffff' },
  { name: 'Cursor', path: CURSOR_PATH, background: '#000000', color: '#ffffff' }
]
function AgentMarks() {
  return <span className="home-agent-marks" aria-hidden="true">
    {AGENT_MARKS.map(({ name, path, background, color }) => <span key={name} className="home-agent-mark" title={name}>
      <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r={background === '#ffffff' ? 11.6 : 12} fill={background} stroke={background === '#ffffff' ? '#E3E3E3' : 'none'} strokeWidth="0.8" /><path d={path} fill={color} transform="translate(5.5 5.5) scale(0.5417)" /></svg>
    </span>)}
  </span>
}

/**
 * The band at the top of Home, laid out like the selected design: three ways to get going with Scobe,
 * a close button that hides the band for good, then a one-line tip.
 */
export function HomeWelcome({ onNewFile }: { onNewFile: () => void }) {
  const reduceMotion = useReducedMotion()
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(DISMISSED) === '1' } catch { return false } })
  const [inviting, setInviting] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyMcp = async () => {
    try {
      const { url } = await window.vanta.getMcpStatus()
      // No MCP server (the browser version of Scobe): let the host explain instead of copying nothing.
      if (!url) { window.dispatchEvent(new CustomEvent('scobe:desktop-only', { detail: 'Connecting coding agents' })); return }
      await navigator.clipboard.writeText(url)
      setCopied(true); window.setTimeout(() => setCopied(false), 1800)
    } catch { /* clipboard unavailable: the label stays as is */ }
  }
  const tips = [
    { Art: NewFileArt, title: 'Start a New File', body: 'Open a blank canvas for live pages, prototypes and designs', action: 'New File', onClick: onNewFile },
    { Art: CollaborateArt, title: 'Start Collaborating', body: 'Invite people as Editors or Viewers to start collaborating', action: 'Invite People', onClick: () => setInviting(true) }
  ]
  return <>
    {/* Closing it: the band fades, shrinks a touch and folds away, then the page below slides up. */}
    <AnimatePresence initial={false}>
    {!hidden && <motion.section key="welcome" className="home-welcome hw-band" aria-label="Get started with Scobe" style={{ overflow: 'hidden', transformOrigin: 'top center' }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, height: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 0, borderWidth: 0, transition: { opacity: { duration: 0.16 }, scale: { duration: 0.2 }, default: { duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: 0.08 } } }}>
      <div className="hw-intro">
        <h2>Welcome<br />to Scobe</h2>
        <p>Design and code in one place. Learn Scobe in under 10 minutes.</p>
        <button type="button" className="hw-start" onClick={onNewFile}>Get started</button>
      </div>
      {/* A canvas in miniature: outlined lettering, selected frames holding the illustrations, and teammates' cursors. */}
      <div className="hw-scene">
        <span className="hw-outline" aria-hidden="true">welcome<br /><span>to Scobe</span></span>
        {tips.map(({ Art, title, action, onClick }, index) => <button key={title} type="button" className={`hw-frame hw-frame-${index + 1}`} onClick={onClick} title={title} aria-label={title}>
          <span className="hw-frame-name">{action}</span>
          <span className="hw-measure" aria-hidden="true" />
          <span className="hw-art"><Art size={96} /></span>
          <i className="hw-h hw-h1" /><i className="hw-h hw-h2" /><i className="hw-h hw-h3" /><i className="hw-h hw-h4" />
        </button>)}
        {[['Designer', 'is-navy'], ['Agent', 'is-yellow'], ['Builder', 'is-teal'], ['Dev', 'is-maroon']].map(([label, tone]) =>
          <span key={label} className={`hw-cursor hw-cursor-${label.toLowerCase()} ${tone}`} aria-hidden="true"><svg className="hw-pointer" viewBox="0 0 12 14"><path d="M1 1v10.5l2.9-2.6 1.9 4.3 1.9-.8-1.9-4.2H10z" /></svg>{label}</span>)}
      </div>
      <button type="button" className="home-welcome-close" aria-label="Hide these tips" title="Hide"
        onClick={() => { setHidden(true); try { localStorage.setItem(DISMISSED, '1') } catch { /* hidden for this session */ } }}><X size={13} strokeWidth={2.4} /></button>
    </motion.section>}
    </AnimatePresence>
    <aside className="home-notice">
      <AgentMarks />
      <p>Connect Claude Code, Codex or Cursor so your coding agent can build and edit right on the canvas.</p>
      <button type="button" onClick={() => void copyMcp()}>{copied ? <><ShieldCheck size={14} /> Copied</> : 'Copy MCP Address'}</button>
    </aside>
    {inviting && <InviteMembersDialog onClose={() => setInviting(false)} />}
  </>
}
