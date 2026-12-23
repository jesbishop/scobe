import { LayoutGuideStyleEditor } from './LayoutGuideStyleEditor'
import type { StyleLayoutGrid } from './styleStore'
import { defaultLayoutGrid } from '../shared/layoutGrids'
import { EffectStyleEditor, type StyleEffect } from './EffectStyleEditor'
import { defaultEffect } from '../shared/effects'
import { readVariables } from './variableStore'
import { resolveVariable } from '../shared/variables'
import { TextStyleEditor } from './TextStyleEditor'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Plus, X, Type, Zap, ChevronsRight, Grid2X2, Trash2, SlidersVertical, Sparkles, ChevronRight } from 'lucide-react'
import { currentVariableFile } from './VariableLibrary'
import { FILE_STYLES_EVENT, readFileStyles, writeFileStyles, type FileStyle, type FileStyleKind } from './styleStore'

type Style = Omit<FileStyle, 'effects' | 'layoutGrids'> & { effects?: StyleEffect[]; layoutGrids?: StyleLayoutGrid[] }

/** Group existing styles and limit the creation menu to supported choices. */
const kinds: Array<{ id: FileStyleKind; label: string; group: string; Icon: typeof Type }> = [
  { id: 'text', label: 'Text', group: 'Text styles', Icon: Type },
  { id: 'effect', label: 'Effect', group: 'Effect styles', Icon: Zap },
  { id: 'shader', label: 'Shader', group: 'Shader styles', Icon: Sparkles },
  { id: 'animation', label: 'Animation', group: 'Animation styles', Icon: ChevronsRight },
  { id: 'layout-guide', label: 'Layout guide', group: 'Layout guide styles', Icon: Grid2X2 }
]

const defaults: Record<FileStyleKind, Record<string, string | number>> = {
  text: { fontFamily: 'Inter', fontSize: 12, fontWeight: 400, lineHeight: 'Auto', letterSpacing: 0, letterSpacingUnit: '%', fontStyle: 'normal' },
  effect: {},
  shader: {},
  animation: { duration: 300, delay: 0, easing: 'ease-in-out' },
  'layout-guide': { type: 'Columns', count: 12, gutter: 20, margin: 24, color: '#0D99FF', opacity: 10 }
}

const labels: Record<string, string> = {
  duration: 'Duration (ms)',
  delay: 'Delay (ms)',
  easing: 'Easing'
}

/** "Headings/H1" sits in a "Headings" folder, like Figma's style folders. */
function splitName(name: string): { folder: string; leaf: string } {
  const at = name.lastIndexOf('/')
  return at > 0 ? { folder: name.slice(0, at).trim(), leaf: name.slice(at + 1).trim() || name } : { folder: '', leaf: name }
}

function glyph(kind: FileStyleKind): ReactNode {
  if (kind === 'text') return <span className="text-style-list-icon" aria-hidden="true">Ag</span>
  if (kind === 'effect')
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 13h10M4 14h8" stroke="currentColor" strokeOpacity=".4" />
        <rect x="2.5" y="2.5" width="11" height="10" rx="1" stroke="currentColor" />
      </svg>
    )
  if (kind === 'shader') return <Sparkles size={15} />
  if (kind === 'layout-guide')
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M2 1v14M7 1v14M13 1v14M1 3h14M1 13h14" stroke="currentColor" strokeWidth="1" />
      </svg>
    )
  return <ChevronsRight size={16} />
}

export function PageStyles({ fileId, visibleStyleIds, designSystemId, onApplyStyle }: {
  fileId?: string
  visibleStyleIds?: ReadonlySet<string>
  onApplyStyle?: (style: Style) => void
  designSystemId?: string
} = {}) {
  const file = fileId ?? currentVariableFile()
  const [styles, setStyles] = useState<Style[]>(() => readFileStyles(file) as Style[])
  const visibleStyles = visibleStyleIds ? styles.filter(style => visibleStyleIds.has(style.id)) : styles
  const [menu, setMenu] = useState(false)
  const [draft, setDraft] = useState<Style | null>(null)
  const [error, setError] = useState('')
  const [position, setPosition] = useState({ left: 0, top: 0 })
  const [closedFolders, setClosedFolders] = useState<Set<string>>(() => new Set())
  const [rowMenu, setRowMenu] = useState<{ style: Style; left: number; top: number } | null>(null)
  const plus = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = popup.current
    if (!draft || !element) return
    const fit = () => {
      element.style.top = `${Math.max(46, Math.min(position.top, window.innerHeight - element.offsetHeight - 8))}px`
    }
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    window.addEventListener('resize', fit)
    fit()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [draft?.id, position.top])


  useEffect(() => {
    setStyles(readFileStyles(file) as Style[])
    setDraft(null)
    setMenu(false)
  }, [file])

  useEffect(() => {
    const sync = (event: Event) => {
      if ((event as CustomEvent).detail === file) setStyles(readFileStyles(file) as Style[])
    }
    window.addEventListener(FILE_STYLES_EVENT, sync)
    return () => window.removeEventListener(FILE_STYLES_EVENT, sync)
  }, [file])

  useEffect(() => {
    if (!menu && !draft && !rowMenu) return
    const pointer = (e: PointerEvent) => {
      const target = e.target as Element
      if (rowMenu && !target.closest('.page-style-row-menu')) setRowMenu(null)
      if (
        !popup.current?.contains(target) &&
        !plus.current?.contains(target) &&
        !target.closest(
          '.page-style-editor,.page-styles-menu,.page-style-row-menu,[data-text-style-overlay],.fill-picker,.shader-fills-popup,.variable-library,.fx-pop,.sh-select-menu,.prop-blend-menu'
        )
      ) {
        setMenu(false)
        setDraft(null)
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false)
        setDraft(null)
        setRowMenu(null)
      }
    }
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('keydown', key)
    }
  }, [menu, draft, rowMenu])

  const locate = (editor = false) => {
    const r = plus.current!.getBoundingClientRect()
    const sidebar = plus.current!.closest('.rightbar, .leftbar-panel')?.getBoundingClientRect()
    const openRight = Boolean(plus.current!.closest('.leftbar-panel'))
    const left = editor ? (openRight ? (sidebar?.right ?? r.right) + 8 : (sidebar?.left ?? r.left) - 308) : r.right - 190
    setPosition({
      left: Math.max(8, Math.min(innerWidth - (editor ? 308 : 198), left)),
      top: Math.max(48, Math.min(innerHeight - (editor ? 460 : 200), editor ? r.top - 8 : r.bottom + 5))
    })
  }

  const edit = (style: Style) => {
    locate(true)
    const next = structuredClone(style)
    if (next.kind === 'effect' && !next.effects) {
      next.effects = [
        {
          ...defaultEffect('DROP_SHADOW'),
          offsetX: Number(next.values.x ?? 0),
          offsetY: Number(next.values.y ?? 4),
          radius: Number(next.values.blur ?? 4),
          spread: Number(next.values.spread ?? 0),
          color: String(next.values.color || '#000000'),
          opacity: Number(next.values.opacity ?? 25) / 100
        }
      ]
    }
    if (next.kind === 'shader' && !next.effects?.length) next.effects = [{ ...defaultEffect('SHADER') }]
    if (next.kind === 'layout-guide' && !next.layoutGrids) {
      if (styles.some((s) => s.id === next.id)) {
        const pattern = next.values.type === 'Rows' ? 'ROWS' : next.values.type === 'Grid' ? 'GRID' : 'COLUMNS'
        next.layoutGrids = [
          {
            ...defaultLayoutGrid(pattern),
            count: Number(next.values.count) || 5,
            gutter: Number(next.values.gutter) || 0,
            offset: Number(next.values.margin) || 0,
            color: String(next.values.color || '#FF0000'),
            opacity: Number(next.values.opacity ?? 10) / 100
          }
        ]
      } else next.layoutGrids = [defaultLayoutGrid()]
    }
    setDraft(next)
    setError('')
    setMenu(false)
    setRowMenu(null)
  }

  const persist = (next: Style[]) => {
    writeFileStyles(next as FileStyle[], file)
    setStyles(next)
  }

  const save = () => {
    if (!draft) return
    if (!draft.name.trim()) {
      setError('Enter a style name.')
      return
    }
    if (visibleStyles.some((s) => s.id !== draft.id && s.kind === draft.kind && s.name.toLowerCase() === draft.name.trim().toLowerCase())) {
      setError('A style with this name already exists.')
      return
    }
    const invalid = Object.entries(draft.values).some(
      ([key, value]) =>
        typeof value === 'number' &&
        (!Number.isFinite(value) ||
          (['fontSize', 'lineHeight', 'count'].includes(key) ? value <= 0 : ['opacity', 'duration', 'delay', 'gutter', 'margin'].includes(key) && value < 0))
    )
    if (invalid || (typeof draft.values.opacity === 'number' && draft.values.opacity > 100)) {
      setError('Enter valid style values.')
      return
    }
    const next = { ...draft, name: draft.name.trim() }
    try {
      persist(styles.some((s) => s.id === draft.id) ? styles.map((s) => (s.id === draft.id ? next : s)) : [...styles, next])
      setDraft(null)
    } catch {
      setError('Could not save this style.')
    }
  }

  const remove = (id: string) => {
    persist(styles.filter((s) => s.id !== id))
    setDraft(null)
    setRowMenu(null)
  }

  const duplicate = (style: Style) => {
    const taken = new Set(styles.filter((s) => s.kind === style.kind).map((s) => s.name.toLowerCase()))
    let name = `${style.name} copy`
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${style.name} copy ${i}`
    persist([...styles, { ...structuredClone(style), id: crypto.randomUUID(), name }])
    setRowMenu(null)
  }

  const field = (key: string, value: string | number) => {
    const update = (next: string | number) => setDraft((d) => (d ? { ...d, values: { ...d.values, [key]: next } } : d))
    const choices = key === 'easing' ? ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] : null
    return (
      <label className="page-style-field" key={key}>
        <span>{labels[key] || key}</span>
        {choices ? (
          <select value={String(value)} onChange={(e) => update(e.target.value)}>
            {choices.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <input
            aria-label={labels[key] || key}
            type={typeof value === 'number' ? 'number' : 'text'}
            step="any"
            value={value}
            onChange={(e) => update(typeof value === 'number' ? Number(e.target.value) : e.target.value)}
          />
        )}
      </label>
    )
  }

  const create = (kind: FileStyleKind) => {
    const meta = kinds.find((k) => k.id === kind)!
    edit({ id: crypto.randomUUID(), kind, systemId: designSystemId, name: `${meta.label} style`, description: '', values: { ...defaults[kind] } })
  }

  const textSummary = (style: Style) => {
    const variables = readVariables(file)
    const bound = (key: string) =>
      style.variableBindings?.[key] ? String(resolveVariable(variables, style.variableBindings[key]) ?? style.values[key]) : style.values[key]
    return `${bound('fontSize')}/${bound('lineHeight')}`
  }

  const row = (style: Style, leaf: string, nested: boolean) => (
    <div
      className={`page-style-row${nested ? ' is-nested' : ''}`}
      key={style.id}
      onContextMenu={(e) => {
        e.preventDefault()
        setRowMenu({ style, left: Math.min(e.clientX, innerWidth - 200), top: Math.min(e.clientY, innerHeight - 140) })
      }}
    >
      <button type="button" className="page-style-row-main" title={`${onApplyStyle && style.kind !== 'animation' ? 'Apply' : 'Edit'} ${style.name}`}
        onClick={() => {
          if (onApplyStyle && style.kind !== 'animation') onApplyStyle(style)
          else edit(style)
        }}>
        {glyph(style.kind)}
        <span className="page-style-row-name">
          {leaf}
          {style.kind === 'text' && <small className="page-style-text-summary">{textSummary(style)}</small>}
        </span>
      </button>
      <button type="button" className="page-style-hover-action page-style-edit" aria-label={`Edit ${style.name} style`} title="Edit style" onClick={() => edit(style)}>
        <SlidersVertical size={16} />
      </button>
    </div>
  )

  const group = (kind: (typeof kinds)[number]) => {
    const rows = visibleStyles.filter((s) => s.kind === kind.id)
    if (!rows.length) return null
    const loose = rows.filter((s) => !splitName(s.name).folder)
    const folders = new Map<string, Style[]>()
    for (const style of rows) {
      const { folder } = splitName(style.name)
      if (folder) folders.set(folder, [...(folders.get(folder) || []), style])
    }
    return (
      <div key={kind.id} className="page-style-group">
        <div className="page-style-group-heading">
          <span>{kind.group}</span>
          <button
            type="button"
            className="page-style-hover-action"
            aria-label={`Create ${kind.label.toLowerCase()} style`}
            title={`Create ${kind.label.toLowerCase()} style`}
            onClick={() => create(kind.id)}
          >
            <Plus size={16} />
          </button>
        </div>
        {loose.map((style) => row(style, style.name, false))}
        {[...folders.entries()].map(([folder, items]) => {
          const key = `${kind.id}:${folder}`
          const open = !closedFolders.has(key)
          return (
            <div key={key} className="page-style-folder">
              <button
                type="button"
                className={`page-style-folder-head${open ? ' is-open' : ''}`}
                aria-expanded={open}
                onClick={() =>
                  setClosedFolders((prev) => {
                    const next = new Set(prev)
                    if (next.has(key)) next.delete(key)
                    else next.add(key)
                    return next
                  })
                }
              >
                <ChevronRight size={12} />
                <span>{folder}</span>
              </button>
              {open && items.map((style) => row(style, splitName(style.name).leaf, true))}
            </div>
          )
        })}
      </div>
    )
  }

  const existing = draft ? styles.some((s) => s.id === draft.id) : false
  const kindLabel = draft ? kinds.find((k) => k.id === draft.kind)?.label || '' : ''

  return (
    <section className="prop-section page-styles">
      <div className="prop-section-head page-styles-heading">
        <span>Styles</span>
        <button
          type="button"
          className="prop-head-ico"
          ref={plus}
          aria-label="Create style"
          title="Create style"
          aria-expanded={menu}
          onClick={() => {
            locate()
            setDraft(null)
            setMenu(!menu)
          }}
        >
          <Plus size={16} />
        </button>
      </div>
      {kinds.map(group)}
      {visibleStyleIds && !visibleStyles.length && <p className="ds2-list-empty">No styles yet.</p>}
      {createPortal(
        <AnimatePresence>
          {menu && (
            <motion.div
              key="menu"
              ref={popup}
              className="layer-menu page-styles-menu is-figma"
              data-chrome-overlay=""
              style={position}
              role="menu"
              aria-label="Create style"
              initial={{ opacity: 0, y: 3, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 3 }}
              transition={{ duration: 0.16 }}
            >
              {kinds.filter(kind => kind.id !== 'shader' && kind.id !== 'animation').map((kind) => (
                <button type="button" role="menuitem" className="layer-menu-item" key={kind.id} onClick={() => create(kind.id)}>
                  <kind.Icon size={14} />
                  <span>{kind.label}</span>
                </button>
              ))}
            </motion.div>
          )}
          {rowMenu && (
            <motion.div
              key="row-menu"
              className="layer-menu page-style-row-menu is-figma"
              data-chrome-overlay=""
              style={{ left: rowMenu.left, top: rowMenu.top }}
              role="menu"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              <button type="button" role="menuitem" className="layer-menu-item" onClick={() => edit(rowMenu.style)}>
                <span>Edit style</span>
              </button>
              <button type="button" role="menuitem" className="layer-menu-item" onClick={() => duplicate(rowMenu.style)}>
                <span>Duplicate style</span>
              </button>
              <div className="layer-menu-sep" />
              <button type="button" role="menuitem" className="layer-menu-item" onClick={() => remove(rowMenu.style.id)}>
                <span>Delete style</span>
              </button>
            </motion.div>
          )}
          {draft && (
            <motion.div
              key={draft.id}
              ref={popup}
              className={
                'page-style-editor' +
                (draft.kind === 'text'
                  ? ' text-style-editor'
                  : draft.kind === 'effect' || draft.kind === 'shader'
                    ? ' effect-style-editor'
                    : draft.kind === 'layout-guide'
                      ? ' layout-style-editor'
                      : '')
              }
              data-chrome-overlay=""
              style={position}
              role="dialog"
              aria-label={`${existing ? 'Edit' : 'Create'} ${kindLabel} style`}
              initial={{ opacity: 0, y: 3, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 3 }}
              transition={{ duration: 0.16 }}
            >
              {draft.kind === 'text' ? (
                <TextStyleEditor
                  value={draft}
                  onChange={(next) => setDraft({ ...draft, ...next })}
                  onClose={() => setDraft(null)}
                  onSave={save}
                  error={error}
                  existing={existing}
                  onDelete={existing ? () => remove(draft.id) : undefined}
                />
              ) : draft.kind === 'effect' || draft.kind === 'shader' ? (
                <EffectStyleEditor
                  value={draft}
                  kindLabel={draft.kind === 'shader' ? 'shader' : 'effect'}
                  onChange={(next) => setDraft({ ...draft, ...next })}
                  onClose={() => setDraft(null)}
                  onSave={save}
                  error={error}
                  existing={existing}
                  onDelete={existing ? () => remove(draft.id) : undefined}
                />
              ) : draft.kind === 'layout-guide' ? (
                <LayoutGuideStyleEditor
                  value={draft}
                  onChange={(next) => setDraft({ ...draft, ...next })}
                  onClose={() => setDraft(null)}
                  onSave={save}
                  error={error}
                  existing={existing}
                  onDelete={existing ? () => remove(draft.id) : undefined}
                />
              ) : (
                <>
                  <header>
                    <strong>
                      {existing ? 'Edit' : 'Create new'} {kindLabel.toLowerCase()} style
                    </strong>
                    <button type="button" aria-label="Close style editor" onClick={() => setDraft(null)}>
                      <X size={15} />
                    </button>
                  </header>
                  <div className="page-style-editor-body">
                    <label className="page-style-field">
                      <span>Name</span>
                      <input autoFocus aria-label="Style name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                    </label>
                    <label className="page-style-field">
                      <span>Description</span>
                      <input
                        aria-label="Style description"
                        placeholder="What’s it for?"
                        value={draft.description}
                        onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      />
                    </label>
                    {Object.entries(draft.values).map(([key, value]) => field(key, value))}
                    {error && <p role="alert">{error}</p>}
                  </div>
                  <footer>
                    {existing && (
                      <button type="button" aria-label="Delete style" onClick={() => remove(draft.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                    <button type="button" className="page-style-save" onClick={save}>
                      {existing ? 'Save changes' : 'Create style'}
                    </button>
                  </footer>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </section>
  )
}
