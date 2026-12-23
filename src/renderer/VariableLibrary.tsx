import { IconApplyVariable as VariableIcon } from './icons'
import { createContext, useContext, useEffect, useLayoutEffect, useState, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { Search, X, Unlink2, Grid2X2, List, ChevronDown, Check } from 'lucide-react'
import type { DesignNode } from '../shared/types'
import { resolveVariable, type VariableType } from '../shared/variables'
import { canBindVariable } from '../shared/variableBindings'
import { readVariables } from './variableStore'
import { listDesignSystems, readSystemMeta } from './designSystems'
import { readFileStyles } from './styleStore'

const Context = createContext<{ node: DesignNode | null; patch: (patch: Partial<DesignNode>) => void }>({ node: null, patch: () => {} })

export function VariableInspectorProvider({ node, patch, children }: { node: DesignNode | null; patch: (p: Partial<DesignNode>) => void; children: ReactNode }) {
  return <Context.Provider value={{ node, patch }}>{children}</Context.Provider>
}

export function useVariableInspector() {
  return useContext(Context)
}

export function currentVariableFile() {
  return document.documentElement.dataset.variableFileId || 'default'
}

function initials(name: string) {
  return (
    name
      .replace(/[^A-Za-z0-9 ]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || 'DS'
  )
}

export function VariableLibrary({
  type,
  field,
  onSelect,
  onClose,
  position,
  embedded = false,
  modeId,
  currentId
}: {
  type: VariableType
  field?: string
  onSelect: (id: string) => void
  onClose?: () => void
  position?: { left: number; top: number }
  embedded?: boolean
  modeId?: string
  currentId?: string
}) {
  const [query, setQuery] = useState('')
  const [, refresh] = useState(0)
  const { node } = useContext(Context)
  const [view, setView] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('scobe.variable-library.view') === 'grid' ? 'grid' : 'list'
    } catch {
      return 'list'
    }
  })
  const [scope, setScope] = useState('file')
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const sourcesRef = useRef<HTMLDivElement>(null)
  const sourcesMenu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const update = () => refresh((v) => v + 1)
    window.addEventListener('scobe:variables-updated', update)
    window.addEventListener('scobe:design-system-selected', update)
    return () => {
      window.removeEventListener('scobe:variables-updated', update)
      window.removeEventListener('scobe:design-system-selected', update)
    }
  }, [])

  useLayoutEffect(() => {
    const trigger = sourcesRef.current
    const menu = sourcesMenu.current
    if (!sourcesOpen || !trigger || !menu) return
    const place = () => {
      const anchor = trigger.getBoundingClientRect()
      const width=Math.min(260,window.innerWidth-16)
      const top=anchor.bottom+5
      menu.style.width=`${width}px`
      menu.style.left=`${Math.max(8,Math.min(anchor.left,window.innerWidth-width-8))}px`
      menu.style.top=`${top}px`
      menu.style.maxHeight=`${Math.max(60,window.innerHeight-top-8)}px`
    }
    const close = (event: PointerEvent) => {
      const target = event.target as Node
      if (!trigger.contains(target) && !menu.contains(target)) setSourcesOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setSourcesOpen(false)
      trigger.querySelector('button')?.focus()
    }
    const observer = new ResizeObserver(place)
    observer.observe(menu)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    window.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape, true)
    place()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape, true)
    }
  }, [sourcesOpen])

  const fileId = currentVariableFile()
  const state = readVariables(fileId)
  const styles = readFileStyles(fileId)
  const meta = readSystemMeta(fileId)
  const systems = listDesignSystems(state, styles, [], fileId, document.documentElement.dataset.fileName || 'This file')
  const eligible = state.variables.filter((v) => v.type === type && (!field || !node || canBindVariable(v, field, node)))
  const collections = state.collections.filter((c) => eligible.some((v) => v.collectionId === c.id))
  const rows = eligible.filter(
    (v) =>
      (scope === 'file' || v.collectionId === scope) &&
      [v.name, v.group, state.collections.find((c) => c.id === v.collectionId)?.name].join('/').toLowerCase().includes(query.toLowerCase())
  )

  const sections: Array<{ key: string; title: string; rows: typeof rows }> = []
  for (const c of collections) {
    const inCollection = rows.filter((v) => v.collectionId === c.id)
    for (const group of [...new Set(['', ...c.groups, ...inCollection.map((v) => v.group)])]) {
      const grouped = inCollection.filter((v) => v.group === group)
      if (!grouped.length) continue
      const title = group
        ? scope === 'file' && collections.length > 1
          ? `${c.name} / ${group}`
          : group
        : scope === 'file' && collections.length > 1
          ? c.name
          : ''
      sections.push({ key: `${c.id}:${group}`, title, rows: grouped })
    }
  }

  const grid = type === 'color' && view === 'grid'
  const scopeLabel =
    scope === 'file' ? 'All design systems' : systems.find((s) => s.id === scope)?.name || state.collections.find((c) => c.id === scope)?.name || 'Design system'
  const sourceOptions = [
    { id: 'file', name: 'All design systems', image: undefined as string | undefined, detail: 'Every collection in this file' },
    ...collections.map((c) => {
      const system = systems.find((s) => s.id === (c.systemId || c.id))
      return {
        id: c.id,
        name: system?.name || c.name,
        image: system?.image || meta[c.id]?.image,
        detail: system?.imported ? 'Imported design system' : 'This file'
      }
    })
  ]

  return (
    <motion.div
      className={`variable-library${embedded ? ' is-embedded' : ''}${grid ? ' is-grid' : ' is-list'}`}
      data-chrome-overlay=""
      style={position ? { position: 'fixed', ...position, zIndex: 20000 } : undefined}
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      role="dialog"
      aria-label={`${type} variables`}
    >
      {!embedded && (
        <header>
          <strong>Libraries</strong>
          {onClose && (
            <button type="button" aria-label="Close variables" onClick={onClose}>
              <X size={14} />
            </button>
          )}
        </header>
      )}
      <label className="variable-library-search">
        <Search size={12} />
        <input autoFocus aria-label="Search variables" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        {query && (
          <button type="button" aria-label="Clear variable search" onClick={() => setQuery('')}>
            <X size={11} />
          </button>
        )}
      </label>
      <div className="variable-library-toolbar">
        <div className="variable-library-source" ref={sourcesRef}>
          <button type="button" aria-label="Design system source" aria-expanded={sourcesOpen} onClick={() => setSourcesOpen((v) => !v)}>
            <span className="variable-library-source-label">{scopeLabel}</span>
            <ChevronDown size={11} />
          </button>
          {sourcesOpen && createPortal(
            <div ref={sourcesMenu} className="variable-library-sources layer-menu is-beside" role="menu"
              aria-label="Design systems" data-chrome-overlay="" data-text-style-overlay=""
              onPointerDown={event => event.stopPropagation()}>
              <div className="variable-library-sources-header">
                <span className="variable-library-sources-label">Design system</span>
                <button type="button" aria-label="Close design system sources" onClick={() => setSourcesOpen(false)}><X size={14} /></button>
              </div>
              {sourceOptions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={scope === c.id}
                  className={scope === c.id ? 'is-on' : undefined}
                  onClick={() => {
                    setScope(c.id)
                    setSourcesOpen(false)
                  }}
                >
                  {c.image ? (
                    <span className="variable-library-source-logo has-image">
                      <img src={c.image} alt="" />
                    </span>
                  ) : (
                    <span className="variable-library-source-logo">{initials(c.name)}</span>
                  )}
                  <span className="variable-library-source-text">
                    <b>{c.name}</b>
                    <small>{c.detail}</small>
                  </span>
                  {scope === c.id && <Check size={12} />}
                </button>
              ))}
            </div>, document.body
          )}
        </div>
        {type === 'color' && (
          <button
            type="button"
            className="variable-library-view"
            aria-label={grid ? 'Switch to list view' : 'Switch to grid view'}
            title={grid ? 'List view' : 'Grid view'}
            onClick={() => {
              const next = grid ? 'list' : 'grid'
              setView(next)
              try {
                localStorage.setItem('scobe.variable-library.view', next)
              } catch {
                /* ignore */
              }
            }}
          >
            {grid ? <List size={14} /> : <Grid2X2 size={14} />}
          </button>
        )}
      </div>
      <div className="variable-library-list">
        {sections.map((section) => (
          <section className="variable-library-group" key={section.key}>
            {section.title && <h4>{section.title}</h4>}
            <div className="variable-library-items">
              {section.rows.map((v) => {
                const value = resolveVariable(state, v.id, modeId)
                return (
                  <button
                    type="button"
                    key={v.id}
                    className={`variable-library-item${currentId === v.id ? ' is-current' : ''}`}
                    aria-label={v.name}
                    onClick={() => onSelect(v.id)}
                    title={
                      currentId === v.id
                        ? 'A variable cannot reference itself.'
                        : [state.collections.find((c) => c.id === v.collectionId)?.name, v.group, v.name].filter(Boolean).join(' / ')
                    }
                  >
                    {typeof value === 'object' && 'hex' in value ? (
                      <span className="variable-color-swatch" style={{ backgroundColor: value.hex }}>
                        <span
                          style={{
                            background: `linear-gradient(135deg, ${value.hex} 50%, transparent 50%), linear-gradient(color-mix(in srgb, ${value.hex} ${value.opacity * 100}%, transparent),color-mix(in srgb, ${value.hex} ${value.opacity * 100}%, transparent)), repeating-conic-gradient(#ddd 0% 25%,#fff 0% 50%) 50% / 6px 6px`
                          }}
                        />
                      </span>
                    ) : (
                      <span className="variable-type-mark">{type === 'number' ? '#' : type === 'string' ? 'T' : '◈'}</span>
                    )}
                    <span className="variable-library-item-name">{v.name}</span>
                    <em>{typeof value === 'object' ? '' : String(value ?? '')}</em>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        {!rows.length && <p className="panel-empty">No {type} variables found.</p>}
      </div>
    </motion.div>
  )
}

export function VariableField({ field, type = 'number' }: { field: string; type?: VariableType }) {
  const { node, patch } = useContext(Context)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  if (!node) return null
  const state = readVariables(currentVariableFile())
  const id = node.variableBindings?.[field]
  const variable = state.variables.find((v) => v.id === id)
  const bind = (nextId?: string) => {
    const bindings = { ...node.variableBindings }
    if (nextId) bindings[field] = nextId
    else delete bindings[field]
    patch({ variableBindings: bindings })
    setPosition(null)
  }
  return (
    <span className={`variable-field${variable ? ' is-bound' : ''}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={variable ? 'variable-bound-chip' : 'variable-field-trigger'}
        title={variable ? `Variable: ${variable.name}` : `Apply ${type} variable`}
        aria-label={`Apply variable to ${field}`}
        aria-expanded={Boolean(position)}
        onClick={(e) => {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          setPosition(position ? null : { left: Math.max(8, r.left - 275), top: Math.max(48, Math.min(innerHeight - 380, r.top)) })
        }}
      >
        {variable ? (
          <>
            <span className="variable-type-mark">{type === 'number' ? '#' : type === 'color' ? '◈' : 'T'}</span>
            <span className="variable-chip-name">{variable.name}</span>
          </>
        ) : (
          <VariableIcon size={13} />
        )}
      </button>
      {variable && (
        <button
          type="button"
          className="variable-detach"
          title="Detach variable"
          onClick={(e) => {
            e.preventDefault()
            bind()
          }}
        >
          <Unlink2 size={12} strokeWidth={1.6} />
        </button>
      )}
      {position &&
        createPortal(
          <>
            <div className="variable-picker-dismiss" onPointerDown={() => setPosition(null)} />
            <VariableLibrary type={type} field={field} position={position} onClose={() => setPosition(null)} onSelect={bind} />
          </>,
          document.body
        )}
    </span>
  )
}
