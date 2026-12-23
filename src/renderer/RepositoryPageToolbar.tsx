import { useEffect, useRef, useState } from 'react'
import { Play, Square, Scan, Maximize2, Pencil, Columns2, Trash2, ChevronDown, Loader2, GitBranch, Monitor, Tablet, Smartphone, Presentation, Waypoints, Copy, X } from 'lucide-react'
import { DEVICE_PRESETS } from '../shared/framePresets'
import { OpenInAgent } from './OpenInAgent'
import { AGENT_NAMES, AGENT_TARGETS, type AgentTarget } from '../shared/agentHandoff'
import './repositoryPageToolbar.css'

export function RepositoryPageToolbar({ size, onResize, onOpenAgent, onExpandFlow, live, busy, note, onDismissNote, changes, onToggle, onSelect, onExtract, onFullscreen, onCompare, onDiscard, onBuild, onBranch, recording, onRecord, flowSteps = [], comparing = false, discardLabel = 'Discard pending edits' }: {
  comparing?: boolean
  discardLabel?: string
  flowSteps?: import('../main/flowRecording').FlowStep[]
  size: { width: number; height: number }
  onResize: (size: { width: number; height: number }) => void
  onOpenAgent: (target: AgentTarget) => void
  onExpandFlow?: (target: AgentTarget) => void
  recording?: boolean
  onRecord?: () => void
  live: boolean
  busy: string
  note?: string
  onDismissNote?: () => void
  changes: string[]
  onToggle: () => void
  onSelect: () => void
  onExtract: (element: boolean) => void
  onFullscreen: () => void
  onCompare: () => void
  onDiscard: () => void
  onBuild: () => void
  onBranch: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<'extract' | 'changes' | 'size' | 'expand' | null>(null)
  useEffect(() => {
    const place = () => {
      const toolbar = document.querySelector('.canvas-toolbar-stack')?.getBoundingClientRect()
      if (toolbar && root.current) {
        root.current.style.left = `${toolbar.left + toolbar.width / 2}px`
        root.current.style.bottom = `${window.innerHeight - toolbar.top + 8}px`
      }
    }
    const observer = new ResizeObserver(place)
    const toolbar = document.querySelector('.canvas-toolbar-stack')
    if (toolbar) observer.observe(toolbar)
    window.addEventListener('resize', place)
    const timer = window.setInterval(place, 200)
    place()
    return () => { observer.disconnect(); window.removeEventListener('resize', place); clearInterval(timer) }
  }, [])
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setMenu(null) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [])
  return <div ref={root} className="repo-page-toolbar" data-chrome-overlay="" role="toolbar" aria-label="Repository page">
    {recording && <div className="flow-recording-strip" aria-label="Recorded flow steps">{flowSteps.map((step,index)=><figure key={index} title={step.label}><img src={step.image} alt={step.label}/><figcaption>{index+1}</figcaption></figure>)}</div>}
    {note && !menu && <div className="repo-toolbar-note" data-chrome-overlay="" role="status"><span>{note}</span><button aria-label="Dismiss" onClick={onDismissNote}><X/></button></div>}
    <button className="repo-icon" title={live ? 'Stop preview and design' : 'Play live preview'} aria-label={live ? 'Stop preview and design' : 'Play live preview'} disabled={!!busy} onClick={onToggle}>{live ? <Square/> : <Play/>}</button>
    {onRecord && <button disabled={!live || !!busy} onClick={onRecord}>{recording ? 'Stop recording' : 'Record flow'}</button>}
    <i/>
    <button disabled={!!busy} aria-expanded={menu === 'extract'} onClick={() => setMenu(menu === 'extract' ? null : 'extract')}><Scan/>Snapshot<ChevronDown/></button>
    <i/>
    <button onClick={onFullscreen}><Maximize2/>Full screen</button>
    <i/>
    <OpenInAgent onOpen={onOpenAgent} />
    <i/>
    <button className="repo-size" title="Screen size" aria-haspopup="menu" aria-expanded={menu === 'size'} onClick={() => setMenu(menu === 'size' ? null : 'size')}>
      <DeviceIcon category={sizeCategory(size.width, size.height)} /><span>{sizeLabel(size.width, size.height)}</span><ChevronDown/></button>
    <i/>
    <button aria-label={`${changes.length} pending edits`} aria-expanded={menu === 'changes'} onClick={() => setMenu(menu === 'changes' ? null : 'changes')}><Pencil/>{changes.length}<ChevronDown/></button>
    <button className={`repo-icon${comparing ? ' is-on' : ''}`} title={comparing ? 'Hide before and after' : 'Compare before and after'} aria-label="Compare before and after" aria-pressed={comparing} disabled={!!busy} onClick={onCompare}><Columns2/></button>
    <button className="repo-icon" title="Duplicate design version" aria-label="Duplicate design version" disabled={!!busy} onClick={onBranch}><GitBranch/></button>
    {onExpandFlow && <button disabled={!!busy} aria-expanded={menu === 'expand'} title="Hand this design to an agent to invent the next screens in the flow" onClick={() => setMenu(menu === 'expand' ? null : 'expand')}><Waypoints/>Expand flow<ChevronDown/></button>}
    <button className="repo-icon" title={discardLabel} aria-label={discardLabel} disabled={!!busy || !changes.length} onClick={onDiscard}><Trash2/></button>
    <button className="repo-build" disabled={!!busy || !changes.length} onClick={onBuild}>{busy ? <><Loader2 className="repo-spin"/>{busy}</> : 'Build'}</button>
    {menu === 'extract' && <div className="repo-toolbar-menu"><button onClick={() => { setMenu(null); onExtract(false) }}>Snapshot page</button><button onClick={() => { setMenu(null); onExtract(true) }}>Snapshot selected element</button></div>}
    {menu === 'size' && <div className="repo-toolbar-menu repo-size-menu" role="menu">
      {[...new Set(DEVICE_PRESETS.map(preset => preset.category))].map(category => <div key={category} className="repo-size-group">
        <span>{category}</span>
        {DEVICE_PRESETS.filter(preset => preset.category === category).map(preset => <button key={preset.id} role="menuitemradio" aria-checked={preset.width === size.width && preset.height === size.height}
          className={preset.width === size.width && preset.height === size.height ? 'is-on' : ''} onClick={() => { setMenu(null); onResize({ width: preset.width, height: preset.height }) }}>
          <DeviceIcon category={preset.category} /><b>{preset.label}</b><em>{preset.width} × {preset.height}</em></button>)}
      </div>)}
    </div>}
    {menu === 'changes' && <div className="repo-toolbar-menu repo-changes"><strong>{changes.length} pending edits</strong>{changes.length ? changes.map((change, index) => <div key={index}><Pencil/>{change}</div>) : <p>No pending edits</p>}</div>}
    {menu === 'expand' && onExpandFlow && <div className="repo-toolbar-menu repo-expand-menu" role="menu">
      <strong>Expand flow</strong>
      <p>Hand this page to an agent to prototype the next screens in the product flow.</p>
      {(['claude', 'codex', 'cursor'] as const).map(agent => (
        <div key={agent} className="repo-expand-group" role="group" aria-label={AGENT_NAMES[agent]}>
          <span>{AGENT_NAMES[agent]}</span>
          {AGENT_TARGETS.filter(item => item.agent === agent).map(item => (
            <button key={item.id} type="button" role="menuitem" onClick={() => { setMenu(null); onExpandFlow(item.id) }}>
              <b>{item.label}</b><em>{item.detail}</em>
            </button>
          ))}
        </div>
      ))}
      <button type="button" role="menuitem" onClick={() => { setMenu(null); onExpandFlow('copy') }}><Copy/>Copy expand-flow prompt</button>
    </div>}
  </div>
}

function sizeCategory(width: number, height: number) {
  const match = DEVICE_PRESETS.find(preset => preset.width === width && preset.height === height)
  if (match) return match.category
  return width <= 480 ? 'Phone' : width <= 1100 ? 'Tablet' : width >= 1800 && height <= 1200 ? 'Presentation' : 'Desktop'
}
function sizeLabel(width: number, height: number) {
  return DEVICE_PRESETS.find(preset => preset.width === width && preset.height === height)?.label || `${width} × ${height}`
}
function DeviceIcon({ category }: { category: string }) {
  if (/phone/i.test(category)) return <Smartphone />
  if (/tablet/i.test(category)) return <Tablet />
  if (/presentation/i.test(category)) return <Presentation />
  return <Monitor />
}
