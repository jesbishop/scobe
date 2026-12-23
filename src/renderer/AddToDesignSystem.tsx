import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronLeft, Palette, Type, MoveHorizontal, SquareRoundCorner, Layers, Check, Plus } from 'lucide-react'
import { addVariable, createVariableCollection, type VariableState } from '../shared/variables'
import { readVariables, writeVariables } from './variableStore'
import { readFileStyles, writeFileStyles, type FileStyle } from './styleStore'
import './addToDesignSystem.css'

type Kind = 'color' | 'text' | 'spacing' | 'radius' | 'shadow'
const KINDS: { id: Kind; label: string; detail: string; Icon: typeof Palette }[] = [
  { id: 'color', label: 'Color', detail: 'A color variable for fills, text and borders', Icon: Palette },
  { id: 'text', label: 'Text style', detail: 'Font, size, weight and line height', Icon: Type },
  { id: 'spacing', label: 'Spacing', detail: 'Gaps and padding on a 4px scale', Icon: MoveHorizontal },
  { id: 'radius', label: 'Corner radius', detail: 'Rounding for cards, buttons and inputs', Icon: SquareRoundCorner },
  { id: 'shadow', label: 'Shadow', detail: 'An elevation effect style', Icon: Layers }
]

const COLOR_PRESETS: { name: string; group: string; hex: string }[] = [
  { name: 'background', group: 'Surface', hex: '#FFFFFF' }, { name: 'surface', group: 'Surface', hex: '#F7F7F8' }, { name: 'border', group: 'Surface', hex: '#E4E4E7' },
  { name: 'text', group: 'Text', hex: '#18181B' }, { name: 'text-muted', group: 'Text', hex: '#71717A' }, { name: 'text-subtle', group: 'Text', hex: '#A1A1AA' },
  { name: 'primary', group: 'Brand', hex: '#2563EB' }, { name: 'primary-hover', group: 'Brand', hex: '#1D4ED8' }, { name: 'accent', group: 'Brand', hex: '#7C3AED' },
  { name: 'success', group: 'Status', hex: '#16A34A' }, { name: 'warning', group: 'Status', hex: '#D97706' }, { name: 'danger', group: 'Status', hex: '#DC2626' }
]
type TextPreset = { name: string; size: number; weight: number; line: number; tracking?: number }
const TEXT_PRESETS: TextPreset[] = [
  { name: 'Display', size: 48, weight: 700, line: 56, tracking: -2 }, { name: 'Heading 1', size: 36, weight: 700, line: 44, tracking: -1.5 },
  { name: 'Heading 2', size: 28, weight: 600, line: 36, tracking: -1 }, { name: 'Heading 3', size: 22, weight: 600, line: 30 },
  { name: 'Body large', size: 18, weight: 400, line: 28 }, { name: 'Body', size: 16, weight: 400, line: 24 },
  { name: 'Small', size: 14, weight: 400, line: 20 }, { name: 'Label', size: 13, weight: 500, line: 16 }, { name: 'Caption', size: 12, weight: 500, line: 16 }
]
const SPACING_PRESETS = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96]
const RADIUS_PRESETS: { name: string; value: number }[] = [
  { name: 'none', value: 0 }, { name: 'xs', value: 2 }, { name: 'sm', value: 4 }, { name: 'md', value: 8 }, { name: 'lg', value: 12 }, { name: 'xl', value: 16 }, { name: '2xl', value: 24 }, { name: 'full', value: 9999 }
]
type ShadowPreset = { name: string; y: number; blur: number; spread: number; opacity: number }
const SHADOW_PRESETS: ShadowPreset[] = [
  { name: 'Shadow sm', y: 1, blur: 2, spread: 0, opacity: 0.06 }, { name: 'Shadow md', y: 4, blur: 12, spread: -2, opacity: 0.1 },
  { name: 'Shadow lg', y: 12, blur: 32, spread: -6, opacity: 0.14 }, { name: 'Shadow xl', y: 24, blur: 56, spread: -12, opacity: 0.2 }
]

/**
 * "+" in the design system panel: add a color, text style, spacing, radius or shadow to the system,
 * picking from common options or making your own.
 */
export function AddToDesignSystem({ fileId, systemId, collectionId, fontFamily, onAdded }: {
  fileId: string
  /** The design system the new tokens belong to (undefined for the file's own system). */
  systemId?: string
  /** The system's color/number collection, if it has one yet. */
  collectionId?: string
  /** The system's main font, used as the default for new text styles. */
  fontFamily?: string
  onAdded?: (message: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind | null>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!open) return
    const down = (event: PointerEvent) => { const target = event.target as Node; if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); if (kind) setKind(null); else setOpen(false) } }
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true) }
  }, [open, kind])

  // Variables go into the system's collection, created on first use.
  const withCollection = (change: (state: VariableState, collection: string) => VariableState) => {
    let state = readVariables(fileId)
    let target = state.collections.find(item => item.id === collectionId)
    if (!target) { target = createVariableCollection('Tokens', systemId); state = { ...state, collections: [...state.collections, target] } }
    writeVariables(fileId, change(state, target.id))
  }
  const addVar = (state: VariableState, collection: string, type: 'color' | 'number', group: string, name: string, value: unknown, scopes?: string[]) => {
    const next = addVariable(state, collection, type, group)
    const created = next.variables.at(-1)!
    const unique = (() => { let candidate = name, i = 2; while (state.variables.some(v => v.collectionId === collection && v.group === group && v.name === candidate)) candidate = `${name}-${i++}`; return candidate })()
    return { ...next, variables: next.variables.map(v => v.id === created.id ? { ...v, name: unique, values: Object.fromEntries(Object.keys(v.values).map(mode => [mode, value])) as typeof v.values, ...(scopes ? { scopes: scopes as typeof v.scopes } : {}) } : v) }
  }
  const addStyles = (styles: FileStyle[]) => {
    const all = readFileStyles(fileId)
    const names = new Set(all.filter(style => style.systemId === systemId).map(style => `${style.kind}:${style.name}`))
    writeFileStyles([...all, ...styles.filter(style => !names.has(`${style.kind}:${style.name}`)).map(style => ({ ...style, systemId }))], fileId)
  }
  const done = (message: string) => { onAdded?.(message); setOpen(false); setKind(null) }

  const place = () => { const rect = trigger.current?.getBoundingClientRect(); if (rect) setAnchor(rect) }
  const left = anchor ? Math.max(8, Math.min(window.innerWidth - 328, anchor.right - 320)) : 0
  const top = anchor ? Math.min(anchor.bottom + 6, window.innerHeight - 120) : 0

  return <>
    <button ref={trigger} type="button" title="Add to design system" aria-label="Add to design system" aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { place(); setKind(null); setOpen(value => !value) }}><Plus size={17} /></button>
    {createPortal(<AnimatePresence>{open && <motion.div ref={panel} className="adds-panel" data-chrome-overlay="" role="dialog" aria-label="Add to design system"
      style={{ left, top, maxHeight: `calc(100vh - ${top + 12}px)` }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}>
      {!kind ? <div className="adds-menu">
        <div className="adds-title">Add to design system</div>
        {KINDS.map(({ id, label, detail, Icon }) => <button key={id} type="button" className="adds-kind" onClick={() => setKind(id)}>
          <span className="adds-kind-icon"><Icon size={16} strokeWidth={1.7} /></span><span><b>{label}</b><small>{detail}</small></span>
        </button>)}
      </div> : <div className="adds-form">
        <header><button type="button" aria-label="Back" onClick={() => setKind(null)}><ChevronLeft size={16} /></button><b>{KINDS.find(item => item.id === kind)!.label}</b></header>
        {kind === 'color' && <ColorForm onAdd={(items) => { withCollection((state, collection) => items.reduce((acc, item) => addVar(acc, collection, 'color', item.group, item.name, { hex: item.hex.toUpperCase(), opacity: 1 }), state)); done(items.length === 1 ? `Added ${items[0].name}` : `Added ${items.length} colors`) }} />}
        {kind === 'text' && <TextForm font={fontFamily || 'Inter'} onAdd={(items) => { addStyles(items.map(item => ({ id: crypto.randomUUID(), kind: 'text', name: item.name, description: '', values: { fontFamily: item.font, fontSize: item.size, fontWeight: item.weight, lineHeight: item.line, letterSpacing: item.tracking ?? 0 } }))); done(items.length === 1 ? `Added ${items[0].name}` : `Added ${items.length} text styles`) }} />}
        {kind === 'spacing' && <NumberForm unit="space" presets={SPACING_PRESETS.map(value => ({ name: `space-${value}`, value }))} onAdd={(items) => { withCollection((state, collection) => items.reduce((acc, item) => addVar(acc, collection, 'number', 'Spacing', item.name, item.value, ['Gap', 'Padding']), state)); done(`Added ${items.length} spacing ${items.length === 1 ? 'value' : 'values'}`) }} />}
        {kind === 'radius' && <NumberForm unit="radius" presets={RADIUS_PRESETS.map(({ name, value }) => ({ name: `radius-${name}`, value }))} onAdd={(items) => { withCollection((state, collection) => items.reduce((acc, item) => addVar(acc, collection, 'number', 'Radius', item.name, item.value, ['Corner radius']), state)); done(`Added ${items.length} ${items.length === 1 ? 'radius' : 'radii'}`) }} />}
        {kind === 'shadow' && <ShadowForm onAdd={(items) => { addStyles(items.map(item => ({ id: crypto.randomUUID(), kind: 'effect', name: item.name, description: '', values: {}, effects: [{ id: crypto.randomUUID(), type: 'DROP_SHADOW', visible: true, color: '#000000', opacity: item.opacity, offsetX: 0, offsetY: item.y, radius: item.blur, spread: item.spread, blendMode: 'Normal', showShadowBehindNode: false }] }))); done(items.length === 1 ? `Added ${items[0].name}` : `Added ${items.length} shadows`) }} />}
      </div>}
    </motion.div>}</AnimatePresence>, document.body)}
  </>
}

/** Pick any number of presets, or fill in your own; the button adds whatever is chosen. */
function useChoice<T>(key: (item: T) => string) {
  const [chosen, setChosen] = useState<T[]>([])
  return { chosen, has: (item: T) => chosen.some(other => key(other) === key(item)), toggle: (item: T) => setChosen(list => list.some(other => key(other) === key(item)) ? list.filter(other => key(other) !== key(item)) : [...list, item]) }
}

function ColorForm({ onAdd }: { onAdd: (items: { name: string; group: string; hex: string }[]) => void }) {
  const pick = useChoice<(typeof COLOR_PRESETS)[number]>(item => item.name)
  const [name, setName] = useState(''), [hex, setHex] = useState('#3B82F6'), [group, setGroup] = useState('Colors')
  const valid = /^#[0-9a-f]{6}$/i.test(hex)
  const custom = name.trim() && valid ? [{ name: name.trim(), group: group.trim() || 'Colors', hex }] : []
  const items = [...pick.chosen, ...custom]
  return <>
    <div className="adds-section">Common colors</div>
    <div className="adds-swatches">{COLOR_PRESETS.map(item => <button key={item.name} type="button" className={`adds-swatch${pick.has(item) ? ' is-on' : ''}`} aria-pressed={pick.has(item)} title={`${item.group} / ${item.name} · ${item.hex}`} onClick={() => pick.toggle(item)}>
      <span style={{ background: item.hex }}>{pick.has(item) && <Check size={12} strokeWidth={3} />}</span><small>{item.name}</small>
    </button>)}</div>
    <div className="adds-section">Or make your own</div>
    <div className="adds-row"><input type="color" aria-label="Color" value={valid ? hex : '#000000'} onChange={event => setHex(event.target.value.toUpperCase())} />
      <input aria-label="Hex" value={hex} onChange={event => setHex(event.target.value.startsWith('#') ? event.target.value : `#${event.target.value}`)} className="adds-hex" />
      <input aria-label="Name" placeholder="Name, e.g. brand" value={name} onChange={event => setName(event.target.value)} /></div>
    <label className="adds-field"><span>Group</span><input value={group} onChange={event => setGroup(event.target.value)} /></label>
    <AddButton count={items.length} noun="color" onClick={() => onAdd(items)} />
  </>
}

function TextForm({ font, onAdd }: { font: string; onAdd: (items: (TextPreset & { font: string })[]) => void }) {
  const pick = useChoice<TextPreset>(item => item.name)
  const [family, setFamily] = useState(font)
  const [custom, setCustom] = useState({ name: '', size: 16, weight: 400, line: 24 })
  const items = [...pick.chosen, ...(custom.name.trim() ? [{ ...custom, name: custom.name.trim() }] : [])].map(item => ({ ...item, font: family.trim() || font }))
  return <>
    <label className="adds-field"><span>Font</span><input value={family} onChange={event => setFamily(event.target.value)} /></label>
    <div className="adds-section">Type scale</div>
    <div className="adds-list">{TEXT_PRESETS.map(item => <button key={item.name} type="button" className={`adds-text${pick.has(item) ? ' is-on' : ''}`} aria-pressed={pick.has(item)} onClick={() => pick.toggle(item)}>
      <span style={{ fontFamily: family, fontSize: Math.min(item.size, 26), fontWeight: item.weight, lineHeight: 1.15 }}>{item.name}</span>
      <small>{item.size}/{item.line} · {item.weight}</small>{pick.has(item) && <Check size={14} />}
    </button>)}</div>
    <div className="adds-section">Or make your own</div>
    <div className="adds-grid">
      <label className="adds-field is-wide"><span>Name</span><input placeholder="e.g. Hero title" value={custom.name} onChange={event => setCustom({ ...custom, name: event.target.value })} /></label>
      <label className="adds-field"><span>Size</span><input type="number" min={6} max={200} value={custom.size} onChange={event => setCustom({ ...custom, size: Number(event.target.value) || 16 })} /></label>
      <label className="adds-field"><span>Weight</span><select value={custom.weight} onChange={event => setCustom({ ...custom, weight: Number(event.target.value) })}>{[300, 400, 500, 600, 700, 800].map(weight => <option key={weight}>{weight}</option>)}</select></label>
      <label className="adds-field"><span>Line height</span><input type="number" min={6} max={240} value={custom.line} onChange={event => setCustom({ ...custom, line: Number(event.target.value) || 24 })} /></label>
    </div>
    <AddButton count={items.length} noun="text style" onClick={() => onAdd(items)} />
  </>
}

function NumberForm({ unit, presets, onAdd }: { unit: 'space' | 'radius'; presets: { name: string; value: number }[]; onAdd: (items: { name: string; value: number }[]) => void }) {
  const pick = useChoice<{ name: string; value: number }>(item => item.name)
  const [custom, setCustom] = useState({ name: '', value: unit === 'space' ? 56 : 6 })
  const items = [...pick.chosen, ...(custom.name.trim() ? [{ name: custom.name.trim(), value: custom.value }] : [])]
  return <>
    <div className="adds-section">{unit === 'space' ? 'Spacing scale' : 'Radius scale'}<button type="button" className="adds-all" onClick={() => presets.forEach(item => { if (!pick.has(item)) pick.toggle(item) })}>Select all</button></div>
    <div className="adds-chips">{presets.map(item => <button key={item.name} type="button" className={`adds-chip${pick.has(item) ? ' is-on' : ''}`} aria-pressed={pick.has(item)} onClick={() => pick.toggle(item)}>
      {unit === 'radius' ? <i style={{ borderRadius: Math.min(item.value, 10) }} /> : <i style={{ width: Math.max(2, Math.min(item.value, 40)) }} />}
      <span>{unit === 'radius' ? item.name.replace('radius-', '') : item.value}</span>
    </button>)}</div>
    <div className="adds-section">Or make your own</div>
    <div className="adds-grid">
      <label className="adds-field is-wide"><span>Name</span><input placeholder={unit === 'space' ? 'e.g. space-section' : 'e.g. radius-card'} value={custom.name} onChange={event => setCustom({ ...custom, name: event.target.value })} /></label>
      <label className="adds-field"><span>Value (px)</span><input type="number" min={0} max={9999} value={custom.value} onChange={event => setCustom({ ...custom, value: Number(event.target.value) || 0 })} /></label>
    </div>
    <AddButton count={items.length} noun={unit === 'space' ? 'spacing value' : 'radius'} onClick={() => onAdd(items)} />
  </>
}

function ShadowForm({ onAdd }: { onAdd: (items: ShadowPreset[]) => void }) {
  const pick = useChoice<ShadowPreset>(item => item.name)
  const [custom, setCustom] = useState({ name: '', y: 8, blur: 24, spread: -4, opacity: 0.12 })
  const items = [...pick.chosen, ...(custom.name.trim() ? [{ ...custom, name: custom.name.trim() }] : [])]
  const css = (item: ShadowPreset) => `0 ${item.y}px ${item.blur}px ${item.spread}px rgba(0,0,0,${item.opacity})`
  return <>
    <div className="adds-section">Elevation</div>
    <div className="adds-shadows">{SHADOW_PRESETS.map(item => <button key={item.name} type="button" className={`adds-shadow${pick.has(item) ? ' is-on' : ''}`} aria-pressed={pick.has(item)} onClick={() => pick.toggle(item)}>
      <i style={{ boxShadow: css(item) }} /><span>{item.name.replace('Shadow ', '')}</span>
    </button>)}</div>
    <div className="adds-section">Or make your own</div>
    <div className="adds-grid">
      <label className="adds-field is-wide"><span>Name</span><input placeholder="e.g. Card shadow" value={custom.name} onChange={event => setCustom({ ...custom, name: event.target.value })} /></label>
      <label className="adds-field"><span>Y</span><input type="number" value={custom.y} onChange={event => setCustom({ ...custom, y: Number(event.target.value) || 0 })} /></label>
      <label className="adds-field"><span>Blur</span><input type="number" min={0} value={custom.blur} onChange={event => setCustom({ ...custom, blur: Number(event.target.value) || 0 })} /></label>
      <label className="adds-field"><span>Spread</span><input type="number" value={custom.spread} onChange={event => setCustom({ ...custom, spread: Number(event.target.value) || 0 })} /></label>
      <label className="adds-field"><span>Opacity %</span><input type="number" min={0} max={100} value={Math.round(custom.opacity * 100)} onChange={event => setCustom({ ...custom, opacity: Math.max(0, Math.min(100, Number(event.target.value) || 0)) / 100 })} /></label>
    </div>
    <AddButton count={items.length} noun="shadow" onClick={() => onAdd(items)} />
  </>
}

function AddButton({ count, noun, onClick }: { count: number; noun: string; onClick: () => void }) {
  return <button type="button" className="adds-submit" disabled={!count} onClick={onClick}>
    {count ? `Add ${count} ${noun}${count === 1 ? '' : noun.endsWith('s') ? 'es' : 's'}` : `Choose or make a ${noun}`}
  </button>
}
