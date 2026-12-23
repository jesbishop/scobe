import { useEffect, useMemo, useState } from 'react'
import { Check, Code2, Copy, Diamond, Link2, Send, Sparkles } from 'lucide-react'
import { ScobeSelect } from './ThemePicker'
import type { DesignNode } from '../shared/types'
import { getNodePaints } from '../shared/paint'
import { getNodeEffects } from '../shared/effects'
import { normalizePadding, isAutoLayout, resolveWorldRect } from '../shared/layoutEngine'
import { componentSetOf } from '../shared/componentVariants'
import { layerCode, nodesToReact } from './codeExport'
import { hexToRgb, parseHex, rgbToHsl } from './colorMath'
import { readVariables } from './variableStore'
import { CODING_AGENTS, type CodingAgentId, VANTA_BUILD_PROMPT } from '../shared/codingAgents'
import {
  DEV_RESOURCES_EVENT,
  DEV_SEND_AGENT_EVENT,
  buildSelectionHandoffPrompt,
  buildSendToScobePrompt,
  clearCodeConnect,
  getCodeConnect,
  isReadyForDev,
  readDevInspectPrefs,
  setCodeConnect,
  setReadyForDev,
  writeDevInspectPrefs,
  type CodeConnectLink,
  type DevSendAgentDetail
} from './devResourcesStore'
import './devMode.css'

type CodeTab = 'css' | 'tailwind' | 'react'
type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'css'
type Unit = 'px' | 'rem'

/** The first line of the handoff prompt; the prompt box lets you rewrite it. */
const DEFAULT_INSTRUCTION = 'Implement this Scobe design selection in code.'

const round = (value: number) => Math.round(value * 100) / 100

function formatColor(hex: string, opacity: number, format: ColorFormat): string {
  const value = parseHex(hex, '#000000').toUpperCase()
  const { r, g, b } = hexToRgb(value)
  const alpha = round(opacity)
  if (format === 'rgb') return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha})` : `rgb(${r}, ${g}, ${b})`
  if (format === 'hsl') {
    const { h, s, l } = rgbToHsl({ r, g, b })
    const body = `${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%`
    return alpha < 1 ? `hsla(${body}, ${alpha})` : `hsl(${body})`
  }
  if (format === 'css') return alpha < 1 ? `rgb(${r} ${g} ${b} / ${Math.round(alpha * 100)}%)` : value
  return alpha < 1 ? `${value} · ${Math.round(alpha * 100)}%` : value
}

function formatLen(px: number, unit: Unit): string {
  if (unit === 'rem') return `${round(px / 16)}rem`
  return String(round(px))
}

function useCopy(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 1200)
    return () => window.clearTimeout(timer)
  }, [copied])
  return [
    copied,
    (key, text) => {
      void navigator.clipboard.writeText(text).catch(() => undefined)
      setCopied(key)
    }
  ]
}

function sendToAgent(agentId: CodingAgentId, prompt: string, openAgent = true) {
  const detail: DevSendAgentDetail = { agentId, prompt, openAgent }
  window.dispatchEvent(new CustomEvent(DEV_SEND_AGENT_EVENT, { detail }))
  void navigator.clipboard.writeText(prompt).catch(() => undefined)
}

/**
 * Figma-style Dev Mode inspect: specs, Ready for development, agent handoff,
 * Code Connect, MCP clients, and flows stubs.
 */
export function DevModePanel({
  node,
  nodes,
  variableFileId,
  fileName = 'Untitled',
  pageName = 'Page'
}: {
  node: DesignNode | null
  nodes: DesignNode[]
  variableFileId: string
  fileName?: string
  pageName?: string
}) {
  const prefs = readDevInspectPrefs()
  const [tab, setTab] = useState<CodeTab>(() => prefs.language || (localStorage.getItem('scobe:dev-code-tab') as CodeTab) || 'css')
  const [format, setFormat] = useState<ColorFormat>(() => (localStorage.getItem('scobe:dev-color-format') as ColorFormat) || 'hex')
  const [unit, setUnit] = useState<Unit>(() => prefs.unit)
  const [copied, copy] = useCopy()
  const [ready, setReady] = useState(false)
  const [connectPath, setConnectPath] = useState('')
  const [connectLang, setConnectLang] = useState<CodeConnectLink['language']>('react')
  const [agentOpen, setAgentOpen] = useState(false)
  const [mcpStatus, setMcpStatus] = useState<{ running?: boolean; url?: string } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [instruction, setInstruction] = useState(DEFAULT_INSTRUCTION)
  const [notes, setNotes] = useState('')

  useEffect(() => localStorage.setItem('scobe:dev-code-tab', tab), [tab])
  useEffect(() => localStorage.setItem('scobe:dev-color-format', format), [format])
  useEffect(() => {
    writeDevInspectPrefs({ language: tab, unit })
  }, [tab, unit])

  useEffect(() => {
    if (!node) {
      setReady(false)
      setConnectPath('')
      return
    }
    setReady(isReadyForDev(variableFileId, node.id))
    const link = getCodeConnect(variableFileId, node.id)
    setConnectPath(link?.path || '')
    setConnectLang(link?.language || 'react')
    const sync = () => {
      setReady(isReadyForDev(variableFileId, node.id))
      const next = getCodeConnect(variableFileId, node.id)
      setConnectPath(next?.path || '')
      if (next?.language) setConnectLang(next.language)
    }
    window.addEventListener(DEV_RESOURCES_EVENT, sync)
    return () => window.removeEventListener(DEV_RESOURCES_EVENT, sync)
  }, [node?.id, variableFileId])

  useEffect(() => {
    let cancelled = false
    void window.vanta.getMcpStatus().then((status) => {
      if (!cancelled) setMcpStatus(status)
    }).catch(() => {
      if (!cancelled) setMcpStatus(null)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const variables = useMemo(() => readVariables(variableFileId), [variableFileId, node])
  const code = useMemo(() => {
    if (!node) return ''
    if (tab === 'react') return nodesToReact([node], nodes, { tailwind: false })
    const { decls, tailwind } = layerCode(node, nodes)
    if (tab === 'tailwind') return tailwind.join(' ')
    return decls.map(([prop, value]) => `${prop}: ${value};`).join('\n')
  }, [node, nodes, tab])

  const flash = (message: string) => setToast(message)

  if (!node) {
    const languageLabel = tab === 'css' ? 'CSS' : tab === 'tailwind' ? 'Tailwind' : 'React'
    return (
      <div className="dev-panel is-empty-inspect">
        {toast ? <div className="dev-toast" role="status">{toast}</div> : null}

        <section className="dev-section dev-accordion">
          <div className="dev-section-head">
            <h4>Code settings</h4>
          </div>
          <div className="dev-field">
            <span>Language</span>
            <ScobeSelect<CodeTab> label="Code language" value={tab} onChange={setTab}
              options={[{ value: 'css', label: 'CSS' }, { value: 'tailwind', label: 'Tailwind' }, { value: 'react', label: 'React' }]} />
          </div>
          <div className="dev-field">
            <span>Unit</span>
            <ScobeSelect<Unit> label="Length unit" value={unit} onChange={setUnit}
              options={[{ value: 'px', label: 'px' }, { value: 'rem', label: 'rem' }]} />
          </div>
          <p className="dev-note">Defaults for inspect output · {languageLabel} · {unit}</p>
        </section>

        <McpSection />
      </div>
    )
  }

  const parent = node.parentId ? nodes.find((item) => item.id === node.parentId) : undefined
  const world = resolveWorldRect(node, nodes)
  const parentWorld = parent ? resolveWorldRect(parent, nodes) : null
  const variableName = (field: string) => {
    const id = node.variableBindings?.[field]
    const variable = id ? variables.variables.find((v) => v.id === id) : undefined
    return variable ? [variable.group, variable.name].filter(Boolean).join('/') : null
  }
  const pad = node.layout && isAutoLayout(node) ? normalizePadding(node.layout.padding) : null
  const paints = getNodePaints(node).filter((paint) => paint.visible !== false)
  const effects = getNodeEffects(node).filter((fx) => fx.visible !== false)
  const radius = node.cornerRadii ? `${node.cornerRadii.tl} ${node.cornerRadii.tr} ${node.cornerRadii.br} ${node.cornerRadii.bl}` : node.radius ? String(node.radius) : ''
  const main = node.componentInstance ? nodes.find((item) => item.componentDefinition?.id === node.componentInstance!.componentId) : undefined
  const set = componentSetOf(nodes, main)
  const connectTarget = main || (node.componentDefinition ? node : null)

  const handoffPrompt = buildSelectionHandoffPrompt({
    fileName,
    nodeName: node.name || node.type,
    nodeType: node.type,
    size: `${round(world.width)} × ${round(world.height)}`,
    code,
    codeConnectPath: connectPath || undefined,
    ready
  })

  const row = (key: string, label: string, value: string | number, variable?: string | null) => (
    <button type="button" key={key} className={`dev-row${copied === key ? ' is-copied' : ''}`} title="Copy" onClick={() => copy(key, variable ? `var(--${variable.replace(/\//g, '-')})` : String(value))}>
      <span className="dev-row-label">{label}</span>
      <span className="dev-row-value">
        {variable ? <span className="dev-var">{variable}</span> : null}
        <span>{value}</span>
      </span>
      {copied === key ? <Check size={12} className="dev-row-icon" /> : null}
    </button>
  )

  const colorRows: Array<{ key: string; label: string; hex: string; opacity: number; variable: string | null }> = []
  paints.forEach((paint, i) => {
    if (paint.type === 'solid') colorRows.push({ key: `fill${i}`, label: node.type === 'text' ? 'Text' : 'Fill', hex: paint.color, opacity: paint.opacity ?? 1, variable: i === 0 ? variableName('fill') : null })
    if (paint.type === 'gradient') paint.stops.forEach((stop, s) => colorRows.push({ key: `stop${i}-${s}`, label: `Stop ${Math.round(stop.position * 100)}%`, hex: stop.color, opacity: stop.opacity * (paint.opacity ?? 1), variable: null }))
  })
  if ((node.strokeWidth || 0) > 0 && node.stroke) colorRows.push({ key: 'stroke', label: 'Stroke', hex: node.stroke, opacity: node.strokeOpacity ?? 1, variable: variableName('stroke') })

  return (
    <div className="dev-panel">
      {toast ? <div className="dev-toast" role="status">{toast}</div> : null}

      <header className="dev-head">
        <div className="dev-head-title">
          <b>{node.name || node.type}</b>
        </div>
        <span className="dev-size">{formatLen(world.width, unit)} × {formatLen(world.height, unit)}</span>
      </header>

      <section className="dev-section">
        <div className="dev-section-head">
          <h4><Send size={13} />Send to agent</h4>
        </div>
        <p className="dev-note">Copy a handoff prompt with this selection’s specs, then open an agent to paste it.</p>
        <label className="dev-prompt-box">
          <textarea
            value={instruction}
            rows={1}
            spellCheck={false}
            aria-label="Prompt"
            onChange={(event) => setInstruction(event.target.value)}
            onInput={(event) => { const el = event.currentTarget; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px' }}
          />
          <span className="dev-prompt-ref">@{fileName} / {node.name || node.type}</span>
          <textarea
            className="dev-prompt-more"
            value={notes}
            rows={1}
            spellCheck={false}
            placeholder="Add more details…"
            aria-label="More details"
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <button
          type="button"
          className={`dev-prompt-copy${copied === 'handoff' ? ' is-copied' : ''}`}
          onClick={() => {
            // The button itself confirms the copy (black, with a check that draws in); no banner at the top.
            copy('handoff', handoffPrompt.replace(DEFAULT_INSTRUCTION, (instruction.trim() || DEFAULT_INSTRUCTION) + (notes.trim() ? `\n\n${notes.trim()}` : '')))
          }}
        >
          {copied === 'handoff' ? <svg className="dev-prompt-check" width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
          {copied === 'handoff' ? 'Copied' : 'Copy prompt'}
        </button>
      </section>

      {main && (
        <section className="dev-section">
          <h4>Component</h4>
          <div className="dev-component">
            <Diamond size={12} />
            <span>{set?.name || main.name || 'Component'}</span>
          </div>
          {Object.entries(main.componentDefinition?.variant || {}).map(([key, value]) => row(`variant-${key}`, key, value))}
        </section>
      )}

      <section className="dev-section">
        <div className="dev-section-head">
          <h4><Code2 size={13} />Code</h4>
          <div className="dev-seg">
            {(['css', 'tailwind', 'react'] as CodeTab[]).map((id) => (
              <button key={id} type="button" className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
                {id === 'css' ? 'CSS' : id === 'tailwind' ? 'Tailwind' : 'React'}
              </button>
            ))}
          </div>
        </div>
        <div className="dev-prefs-row">
          <span>Units</span>
          <div className="dev-seg">
            {(['px', 'rem'] as Unit[]).map((id) => (
              <button key={id} type="button" className={unit === id ? 'is-on' : ''} onClick={() => setUnit(id)}>{id}</button>
            ))}
          </div>
        </div>
        <div className="dev-code">
          <pre>{code || '/* Nothing to style */'}</pre>
          <button type="button" className="dev-copy" onClick={() => copy('code', code)}>
            {copied === 'code' ? <Check size={12} /> : <Copy size={12} />}
            {copied === 'code' ? 'Copied' : 'Copy'}
          </button>
        </div>
      </section>

      <section className="dev-section">
        <h4>Box model</h4>
        <div className="dev-box">
          <span className="dev-box-tag">{parent ? `in ${parent.name || 'parent'}` : 'Canvas'}</span>
          <div className="dev-box-pad">
            <span className="dev-box-tag is-pad">Padding</span>
            <span className="dev-box-t">{pad ? formatLen(pad.t, unit) : '–'}</span>
            <span className="dev-box-r">{pad ? formatLen(pad.r, unit) : '–'}</span>
            <span className="dev-box-b">{pad ? formatLen(pad.b, unit) : '–'}</span>
            <span className="dev-box-l">{pad ? formatLen(pad.l, unit) : '–'}</span>
            <div className="dev-box-content">{formatLen(world.width, unit)} × {formatLen(world.height, unit)}</div>
          </div>
        </div>
      </section>

      <section className="dev-section">
        <h4>Layout</h4>
        {row('w', 'Width', formatLen(world.width, unit), variableName('width'))}
        {row('h', 'Height', formatLen(world.height, unit), variableName('height'))}
        {row('top', parentWorld ? 'Top' : 'Y', formatLen(parentWorld ? world.y - parentWorld.y : world.y, unit))}
        {row('left', parentWorld ? 'Left' : 'X', formatLen(parentWorld ? world.x - parentWorld.x : world.x, unit))}
        {node.rotation ? row('rot', 'Rotation', `${round(node.rotation)}°`) : null}
        {radius ? row('radius', 'Radius', radius, variableName('radius')) : null}
        {node.opacity != null && node.opacity < 1 ? row('opacity', 'Opacity', `${Math.round(node.opacity * 100)}%`, variableName('opacity')) : null}
        {node.layout && isAutoLayout(node) && (
          <>
            {row('dir', 'Auto layout', node.layout.mode === 'vertical' ? 'Vertical' : 'Horizontal')}
            {row('gap', 'Gap', node.layout.gap === 'auto' ? 'Auto (space between)' : formatLen(Number(node.layout.gap) || 0, unit), variableName('layout.gap'))}
            {pad && row('pad', 'Padding', pad.t === pad.r && pad.r === pad.b && pad.b === pad.l ? formatLen(pad.t, unit) : `${formatLen(pad.t, unit)} ${formatLen(pad.r, unit)} ${formatLen(pad.b, unit)} ${formatLen(pad.l, unit)}`)}
            {row('align', 'Align', `${node.layout.justifyContent || 'start'} · ${node.layout.alignItems || 'start'}`)}
            {node.layout.wrap ? row('wrap', 'Wrap', 'On') : null}
          </>
        )}
      </section>

      {node.type === 'text' && (
        <section className="dev-section">
          <h4>Typography</h4>
          <div className="dev-type-sample" style={{ fontFamily: node.fontFamily || 'Inter', fontWeight: node.fontWeight || 400, fontStyle: node.fontStyle || 'normal' }}>Ag</div>
          {row('font', 'Font', node.fontFamily || 'Inter', variableName('fontFamily'))}
          {row('weight', 'Weight', node.fontWeight || 400)}
          {row('size', 'Size', formatLen(node.fontSize || 12, unit), variableName('fontSize'))}
          {row('lh', 'Line height', node.lineHeight ? (typeof node.lineHeight === 'number' ? formatLen(node.lineHeight, unit) : node.lineHeight) : 'Auto', variableName('lineHeight'))}
          {node.letterSpacing ? row('ls', 'Letter spacing', `${node.letterSpacing}${node.letterSpacingUnit === 'px' ? 'px' : '%'}`) : null}
          {node.textAlign && node.textAlign !== 'left' ? row('align-t', 'Align', node.textAlign) : null}
        </section>
      )}

      {colorRows.length > 0 && (
        <section className="dev-section">
          <div className="dev-section-head">
            <h4>Colors</h4>
            <ScobeSelect<ColorFormat> small label="Color format" value={format} onChange={setFormat}
              options={[{ value: 'hex', label: 'HEX' }, { value: 'rgb', label: 'RGB' }, { value: 'hsl', label: 'HSL' }, { value: 'css', label: 'CSS' }]} />
          </div>
          {colorRows.map((color) => {
            const value = formatColor(color.hex, color.opacity, format)
            return (
              <button
                type="button"
                key={color.key}
                className={`dev-color${copied === color.key ? ' is-copied' : ''}`}
                onClick={() => copy(color.key, color.variable ? `var(--${color.variable.replace(/\//g, '-')})` : value)}
              >
                <span className="dev-swatch" style={{ background: parseHex(color.hex, '#000000'), opacity: Math.max(0.15, color.opacity) }} />
                <span className="dev-color-text">
                  <b>{color.variable || value}</b>
                  <small>{color.variable ? `${color.label} · ${value}` : color.label}</small>
                </span>
                {copied === color.key ? <Check size={12} className="dev-row-icon" /> : null}
              </button>
            )
          })}
        </section>
      )}

      {effects.length > 0 && (
        <section className="dev-section">
          <h4>Effects</h4>
          {effects.map((fx, i) => {
            const isShadow = fx.type === 'DROP_SHADOW' || fx.type === 'INNER_SHADOW'
            const css = isShadow
              ? `${fx.type === 'INNER_SHADOW' ? 'inset ' : ''}${fx.offsetX ?? 0}px ${fx.offsetY ?? 4}px ${fx.radius ?? 4}px ${fx.spread ?? 0}px ${formatColor(fx.color || '#000000', fx.opacity ?? 0.25, 'rgb')}`
              : fx.type === 'LAYER_BLUR' || fx.type === 'BACKGROUND_BLUR'
                ? `blur(${round((fx.radius ?? 0) / 2)}px)`
                : fx.type.toLowerCase().replace(/_/g, ' ')
            const label = fx.type === 'DROP_SHADOW' ? 'Drop shadow' : fx.type === 'INNER_SHADOW' ? 'Inner shadow' : fx.type === 'LAYER_BLUR' ? 'Layer blur' : fx.type === 'BACKGROUND_BLUR' ? 'Background blur' : fx.type[0] + fx.type.slice(1).toLowerCase()
            return row(`fx${i}`, label, css)
          })}
        </section>
      )}

      {node.variableBindings && Object.keys(node.variableBindings).length > 0 && (
        <section className="dev-section">
          <h4>Variables</h4>
          {Object.keys(node.variableBindings).map((field) => {
            const name = variableName(field)
            return name ? row(`var-${field}`, field, name) : null
          })}
        </section>
      )}

      <McpSection />
    </div>
  )
}

/** MCP: just the Connect your agent button, the same as the design sidebar when nothing is selected. */
function McpSection() {
  return (
    <section className="prop-section prop-section-mcp dev-mcp">
      <div className="prop-section-head">MCP</div>
      <button type="button" className="prop-copy-link" onClick={() => window.dispatchEvent(new Event('scobe:open-mcp'))}>Connect your agent</button>
    </section>
  )
}
