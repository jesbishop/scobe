import { useEffect, useRef, useState } from 'react'
import { Box, ChevronDown, Copy } from 'lucide-react'
import { AGENT_NAMES, AGENT_TARGETS, type AgentTarget } from '../shared/agentHandoff'

const DEFAULT_KEY = 'scobe:agent-target'
const readDefault = (): AgentTarget => {
  try { const saved = localStorage.getItem(DEFAULT_KEY) as AgentTarget | null; if (saved && AGENT_TARGETS.some(item => item.id === saved)) return saved } catch { /* default below */ }
  return 'claude-app'
}

function ClaudeMark() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g stroke="#D97757" strokeWidth="2.2" strokeLinecap="round">{Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return <line key={i} x1={12 + Math.cos(a) * 3} y1={12 + Math.sin(a) * 3} x2={12 + Math.cos(a) * 10} y2={12 + Math.sin(a) * 10} /> })}</g></svg>
}
function CodexMark() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9" /><path d="M8 10l3 2-3 2M13 15h3" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
const MARKS = { claude: ClaudeMark, codex: CodexMark, cursor: () => <Box size={16} strokeWidth={1.7} aria-hidden="true" /> }

/** "Open in Claude Code ⌄": sends the page to a coding agent. The last choice becomes the default. */
export function OpenInAgent({ onOpen, disabled }: { onOpen: (target: AgentTarget) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<AgentTarget>(readDefault)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key) }
  }, [open])
  const current = AGENT_TARGETS.find(item => item.id === target) || AGENT_TARGETS[0]
  const Mark = MARKS[current.agent]
  const choose = (id: AgentTarget) => {
    setOpen(false)
    if (id !== 'copy') { setTarget(id); try { localStorage.setItem(DEFAULT_KEY, id) } catch { /* remembered for this session */ } }
    onOpen(id)
  }
  return <div ref={root} className="open-agent">
    <button type="button" className="open-agent-main" disabled={disabled} onClick={() => onOpen(target)} title={`${current.label}: ${current.detail}`}>
      <Mark />Open in {AGENT_NAMES[current.agent]}
    </button>
    <button type="button" className="open-agent-more" disabled={disabled} aria-label="Choose a coding agent" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}><ChevronDown /></button>
    {open && <div className="open-agent-menu" role="menu">
      {(['claude', 'codex', 'cursor'] as const).map(agent => {
        const GroupMark = MARKS[agent]
        return <div key={agent} className="open-agent-group" role="group" aria-label={AGENT_NAMES[agent]}>
          <div className="open-agent-group-label"><GroupMark />{AGENT_NAMES[agent]}</div>
          {AGENT_TARGETS.filter(item => item.agent === agent).map(item => <button key={item.id} type="button" role="menuitem" onClick={() => choose(item.id)}>
            <span className="open-agent-name">{item.label}{item.id === target && <em>Default</em>}</span>
            <span className="open-agent-detail">{item.detail}</span>
          </button>)}
        </div>
      })}
      <button type="button" role="menuitem" className="open-agent-copy" onClick={() => choose('copy')}><Copy />Copy agent prompt</button>
    </div>}
  </div>
}
