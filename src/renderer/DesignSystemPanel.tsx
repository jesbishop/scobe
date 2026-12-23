import { PageStyles } from './PageStyles'
import { RepositoryPages } from './RepositoryPages'
import { AddToDesignSystem } from './AddToDesignSystem'
import {AnimatePresence,motion,useReducedMotion} from 'motion/react'
import {DesignSystemViewSwitch} from './DesignSystemViewSwitch'
import { FillPicker } from './FillPicker'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repositorySource } from './repositoryDesignSystem'
import { createPortal } from 'react-dom'
import { LayerThumbnail } from './LayerThumbnail'
import { X, ChevronDown, Grid2X2, ImagePlus, List, Plus, SlidersVertical, Trash2, Search, Download } from 'lucide-react'
import type { DesignNode } from '../shared/types'
import { moveVariableToGroup, addVariable, createVariableCollection, addVariableMode, resolveVariable, setVariableModeAppearance, setVariableValue, type Variable, type VariableState } from '../shared/variables'
import { readVariables, writeVariables } from './variableStore'
import { FILE_STYLES_EVENT, readFileStyles, writeFileStyles, type FileStyle } from './styleStore'
import './designSystemImport.css'
import './designSystemSetup.css'
import { primaryCollection } from '../shared/designSystemApply'
import { DesignSystemSetupChat } from './DesignSystemSetupChat'
import { clearImport, useImportProgress } from './importProgress'
import {
  DS_SELECTED_EVENT,
  LOCAL_SYSTEM,
  forgetSystem,
  listDesignSystems,
  readSelectedSystem,
  resolveSelected,
  scopedComponents,
  scopedStyles,
  scopedVariables,
  selectSystem,
  setSystemImage,
  type DesignSystemInfo
} from './designSystems'

export const PLACE_DESIGN_SYSTEM_EVENT = 'scobe:design-system-place'


function useFresh<T>(read: () => T, events: string[]): T {
  const [value, setValue] = useState(read)
  useEffect(() => {
    const update = () => setValue(read())
    for (const name of events) window.addEventListener(name, update)
    update()
    return () => {
      for (const name of events) window.removeEventListener(name, update)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, events)
  return value
}

function SystemLogo({
  name,
  accent,
  image,
  size = 'md',
  editable,
  onPick
}: {
  name: string
  accent: string
  image?: string
  size?: 'sm' | 'md'
  editable?: boolean
  onPick?: (dataUrl: string | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const initials = name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase() || 'DS'
  const body = image ? <img src={image} alt="" /> : <span>{initials}</span>
  if (!editable || !onPick) {
    return (
      <span className={`ds-system-logo${size === 'sm' ? ' is-small' : ''}${image ? ' has-image' : ''}`} style={image ? undefined : { background: accent }}>
        {body}
      </span>
    )
  }
  return (
    <span
      role="button"
      tabIndex={0}
      className={`ds-system-logo is-editable${size === 'sm' ? ' is-small' : ''}${image ? ' has-image' : ''}`}
      style={image ? undefined : { background: accent }}
      title="Add photo or favicon"
      aria-label="Add design system photo"
      onClick={(event) => {
        event.stopPropagation()
        inputRef.current?.click()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (image) onPick(null)
      }}
    >
      {body}
      {!image && <ImagePlus size={size === 'sm' ? 11 : 13} className="ds-system-logo-add" />}
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.ico,.png,.jpg,.jpeg,.webp,.svg"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          const reader = new FileReader()
          reader.onload = () => {
            if (typeof reader.result === 'string') onPick(reader.result)
          }
          reader.readAsDataURL(file)
        }}
      />
    </span>
  )
}

/**
 * Design system rail panel. With nothing imported (or while an import runs) it is a setup chat that
 * narrates the import; afterwards it shows the system: components by category, colors, type and layout.
 */
export function DesignSystemPanel({ onOpenRepository, fileId, fileName, nodes, onInsert, onOpenVariables, hasCanvasSelection, onApplyVariable, onApplyStyle }: {
  onOpenRepository?: (repo: import('../main/repositoryRunner').RepositoryInput | null) => Promise<void>
  fileId: string
  fileName: string
  nodes: DesignNode[]
  onInsert?: (id: string) => void
  onOpenVariables: () => void
  hasCanvasSelection: boolean
  onApplyVariable?: (id: string, field: string) => void
  onApplyStyle?: (style: FileStyle) => void
}) {
  const reducedMotion=useReducedMotion()
  const [colorEditor, setColorEditor] = useState<{ variableId: string; appearance: 'light' | 'dark'; anchor: DOMRect } | null>(null)
  const [colorGrid, setColorGrid] = useState(false)
  const [dragGroup,setDragGroup] = useState<string|null>(null)
  const [knownColorGroups,setKnownColorGroups] = useState<string[]>([])
  const [searchOpen,setSearchOpen] = useState(false)
  const [query,setQuery] = useState('')
  const matches=(name:string)=>name.toLowerCase().includes(query.trim().toLowerCase())
  const allVariables = useFresh<VariableState>(() => readVariables(fileId), ['scobe:variables-updated', `ds-file:${fileId}`])
  const allStyles = useFresh<FileStyle[]>(() => readFileStyles(fileId), [FILE_STYLES_EVENT, `ds-file:${fileId}`])
  const selectedId = useFresh<string | null>(() => readSelectedSystem(fileId), [DS_SELECTED_EVENT, `ds-file:${fileId}`])
  useEffect(()=>{setKnownColorGroups([]);setDragGroup(null)},[fileId,selectedId])
  const progress = useImportProgress(fileId)
  const [setup, setSetup] = useState(false)
  /** Development only: show setup as a new user sees it, ignoring what this file already has. */
  const [firstRun, setFirstRun] = useState(false)
  const [menu, setMenu] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const [details, setDetails] = useState<{ id: string; left: number; top: number } | null>(null)
  const detailsRef = useRef<HTMLDivElement>(null)
  const [libraryShownFor, setLibraryShownFor] = useState<number | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSetup(false)
    setRefreshError('')
  }, [fileId])

  // Development only: rehearse an import with a sample kit (nothing is downloaded or run).
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const host = window as unknown as { __scobeDesignSystemDemo?: () => Promise<void> }
    host.__scobeDesignSystemDemo = () => import('./designSystemDemo').then((module) => module.runDesignSystemDemo(fileId, document.documentElement.dataset.pageId || 'page-1'))
    return () => { delete host.__scobeDesignSystemDemo }
  }, [fileId])

  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const allComponents = useMemo(() => nodes.filter((node) => node.componentDefinition && !node.componentInstance), [nodes])
  const systems = useMemo(() => listDesignSystems(allVariables, allStyles, allComponents, fileId, fileName), [allVariables, allStyles, allComponents, fileId, fileName])
  const system = resolveSelected(systems, selectedId)
  const variables = useMemo(() => scopedVariables(allVariables, system, fileId), [allVariables, system, fileId])
  const styles = useMemo(() => scopedStyles(allStyles, system, allVariables, fileId), [allStyles, system, allVariables, fileId])
  const components = useMemo(() => scopedComponents(allComponents, system).filter(node=>(node.name||'Component').toLowerCase().includes(query.trim().toLowerCase())), [allComponents, system, query])

  useEffect(() => {
    if (!menu) return
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', key)
    }
  }, [menu])

  const detailNode = components.find((node) => node.id === details?.id)
  useEffect(() => {
    if (!details) return
    const close = (event: PointerEvent) => {
      const element = event.target as Element
      if (!detailsRef.current?.contains(element) && !element.closest('.ds2-comp')) setDetails(null)
    }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setDetails(null) }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', key)
    }
  }, [details])

  const collection = primaryCollection(variables)
  const darkMode = collection?.modes.find((mode) => mode.appearance === 'dark' || /dark/i.test(mode.name))
  const colors = variables.variables.filter((v) => v.type === 'color' && matches(`${v.group} ${v.name}`))
  const numbers = variables.variables.filter((v) => v.type === 'number' && matches(`${v.group} ${v.name}`))
  // The file's own system exists even when it holds nothing; that still counts as "no design system yet".
  const empty = !systems.some((item) => item.id !== LOCAL_SYSTEM || item.variableCount > 0 || item.styleCount > 0 || item.componentCount > 0)

  const colorGroups = useMemo(() => {
    const groups = new Map<string, Variable[]>()
    for(const group of knownColorGroups)groups.set(group,[])
    for (const variable of colors) groups.set(variable.group || 'Colors', [...(groups.get(variable.group || 'Colors') || []), variable])
    return [...groups.entries()]
  }, [colors,knownColorGroups])
  const moveColor=(id:string,group:string)=>{
    const state=readVariables(fileId),variable=state.variables.find(item=>item.id===id&&item.type==='color')
    if(!variable)return
    const target=group==='Colors'?'':group
    try{writeVariables(fileId,moveVariableToGroup(state,id,target))}catch(error){setRefreshError(error instanceof Error?error.message:'Could not move this color.');return}
    setRefreshError('');setDragGroup(null)
  }

  // Components grouped by the category board they were built on.
  const componentGroups = useMemo(() => {
    const groups = new Map<string, DesignNode[]>()
    for (const node of components) {
      const board = node.parentId ? byId.get(node.parentId) : undefined
      const name = board && !board.parentId && board.repositoryComponentPath?.startsWith('rendered:category:') ? board.name || 'Components' : 'Components'
      groups.set(name, [...(groups.get(name) || []), node])
    }
    return [...groups.entries()]
  }, [components, byId])

  const swatch = (variable: Variable, modeId?: string) => {
    const value = resolveVariable(allVariables, variable.id, modeId)
    return value && typeof value === 'object' && 'hex' in value ? value : null
  }

  const editableColor = colorEditor && colors.find(variable => variable.id === colorEditor.variableId)
  const colorMode = (state: VariableState, variable: Variable, appearance: 'light' | 'dark') => {
    const own = state.collections.find(entry => entry.id === variable.collectionId)
    if (!own) return undefined
    const dark = own.modes.find(mode => mode.appearance === 'dark' || /dark/i.test(mode.name))
    if (appearance === 'dark') return dark?.id
    return (own.modes.find(mode => mode.appearance === 'light') ?? own.modes.find(mode => mode !== dark))?.id ?? own.defaultModeId
  }
  const lightModeId = editableColor ? colorMode(allVariables, editableColor, 'light') : undefined
  const editModeId = editableColor && colorEditor ? colorMode(allVariables, editableColor, colorEditor.appearance) : undefined
  const editedSwatch = editableColor && swatch(editableColor, editModeId ?? lightModeId)

  const commitColor = (hexRaw: string, opacity: number) => {
    if (!editableColor || !colorEditor) return
    let hex = hexRaw.replace('#', '').trim()
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split('').map(ch => ch + ch).join('')
    if (!/^[0-9a-f]{6}$/i.test(hex)) return
    try {
      let state = readVariables(fileId)
      const collectionId = editableColor.collectionId
      let modeId = colorMode(state, editableColor, colorEditor.appearance)
      if (!modeId && colorEditor.appearance === 'dark') {
        state = addVariableMode(state, collectionId, 'Dark')
        const dark = state.collections.find(entry => entry.id === collectionId)?.modes.at(-1)
        if (!dark) return
        state = setVariableModeAppearance(state, collectionId, dark.id, 'dark')
        modeId = dark.id
      }
      if (!modeId) return
      writeVariables(fileId, setVariableValue(state, editableColor.id, modeId, { hex: `#${hex.toUpperCase()}`, opacity }))
      window.dispatchEvent(new Event(`ds-file:${fileId}`))
    } catch {
      return
    }
  }

  const systemName = system?.name || fileName || 'Design system'
  const accentOf = (state: VariableState) => {
    const list = state.variables.filter((v) => v.type === 'color')
    const pick = list.find((v) => /primary|brand|accent|action/i.test(`${v.group}/${v.name}`) && !/foreground|fg|text/i.test(v.name)) || list[0]
    const value = pick ? resolveVariable(state, pick.id) : null
    return value && typeof value === 'object' && 'hex' in value ? value.hex : '#0D99FF'
  }
  const accent = accentOf(variables)
  const repoOf = (item?: DesignSystemInfo | null) => repositorySource(item?.source)
  const sourceLabel = (item?: DesignSystemInfo | null) => {
    const repo = repoOf(item)
    if (repo) return repo.repo
    if (item?.imported && item.source) return item.source.split(/[\\/]/).filter(Boolean).pop() || item.source
    return 'Made in this file'
  }
  const systemLabel = (item?: DesignSystemInfo | null) => repoOf(item)?.repo || item?.name || systemName
  const isProviderFavicon = (url?: string) => !!url && /favicon|google\.com\/s2\/favicons/i.test(url)
  const showSystemLogo = (item?: DesignSystemInfo | null) => {
    if (repoOf(item) && (!item?.image || isProviderFavicon(item.image))) return false
    return true
  }

  const pickSystem = (item: DesignSystemInfo) => {
    setMenu(false)
    selectSystem(fileId, item.id)
  }
  const removeSystem = (target: DesignSystemInfo) => {
    if (target.id === LOCAL_SYSTEM) return
    if (!window.confirm(`Remove “${target.name}” from this file? Its variables, styles and imported components are deleted. Other layers keep their current look.`)) return
    const doomed = new Set(
      allVariables.collections.filter((c) => c.systemId === target.id || c.id === target.id).map((c) => c.id)
    )
    writeVariables(fileId, {
      ...allVariables,
      collections: allVariables.collections.filter((c) => !doomed.has(c.id)),
      variables: allVariables.variables.filter((v) => !doomed.has(v.collectionId))
    })
    writeFileStyles(allStyles.filter((style) => style.systemId !== target.id), fileId)
    window.dispatchEvent(new CustomEvent('scobe:design-system-remove-components', { detail: { fileId, systemId: target.id } }))
    forgetSystem(fileId, target.id)
    const next = systems.find((item) => item.id !== target.id)
    if (next) selectSystem(fileId, next.id)
    window.dispatchEvent(new Event(`ds-file:${fileId}`))
    setMenu(false)
  }

  const finishSetup = useCallback(() => {
    clearImport(fileId)
    setSetup(false)
  }, [fileId])


  const [launchStatus, setLaunchStatus] = useState('')
  const openLive = async (local: boolean) => {
    if (!onOpenRepository || launchStatus) return
    setLaunchStatus(local ? 'Choose a repository folder…' : 'Preparing live page…')
    setRefreshError('')
    const off = window.vanta.onLiveStatus(setLaunchStatus)
    try { await onOpenRepository(local ? null : repoOf(system)) }
    catch (error) { setRefreshError(error instanceof Error ? error.message : 'Could not open the live page.') }
    finally { off(); setLaunchStatus('') }
  }
  const liveActions = onOpenRepository && <>
    {launchStatus && <small role="status">{launchStatus}</small>}
    {repoOf(system) && <button className="prop-copy-link ds2-rebuild" disabled={!!launchStatus} onClick={() => void openLive(false)}>Open live repository page</button>}
    <button className="prop-copy-link ds2-rebuild" disabled={!!launchStatus} onClick={() => void openLive(true)}>Import codebase from folder</button>
  </>
  const viewSwitch=<DesignSystemViewSwitch view="design" onChange={view=>{if(view==='variables')onOpenVariables()}}/>

  // The chat owns the panel while there is nothing to show yet, while an import runs or has just
  // finished (until the person moves on), or when they ask to add another system.
  // Once components start arriving the library is shown, with a note while the rest are generated.
  const generating = progress?.status === 'running' && progress.steps.some(step => step.id === 'build' && step.state !== 'pending')
  // Once an import has switched to the library it stays there: component counts dip while a build
  // replaces layers, and the import finishing shouldn't bring the chat back.
  const showLibrary = Boolean(progress && (libraryShownFor === progress.startedAt || (generating && allComponents.length > 0)))
  useEffect(() => { if (progress && showLibrary && libraryShownFor !== progress.startedAt) setLibraryShownFor(progress.startedAt) }, [progress, showLibrary, libraryShownFor])
  if (setup || firstRun || (progress ? !showLibrary : empty)) {
    return (
      <div className="leftbar-body ds-panel ds2-panel is-chat">
        <DesignSystemSetupChat key={firstRun ? 'first-run' : 'chat'} fileId={fileId} nodes={nodes} canClose={!empty && !firstRun}
          onClose={() => { clearImport(fileId); setSetup(false) }} onDone={() => { setFirstRun(false); finishSetup() }}
          firstRun={firstRun} onToggleFirstRun={() => { setFirstRun(!firstRun); setSetup(false) }} />
      </div>
    )
  }

  const numberValue = (variable: Variable) => Number(resolveVariable(variables, variable.id)) || 0
  const isRadius = (variable: Variable) => /radius|rounded|corner/i.test(`${variable.group} ${variable.name}`)

  return (
    <div className="leftbar-body ds-panel ds2-panel ds2-enter">
      {viewSwitch}
      <div className="ds2-top" ref={menuRef}>
        <button type="button" className={`prop-copy-link ds2-system${menu ? ' is-open' : ''}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {showSystemLogo(system) && (
            <SystemLogo name={systemName} accent={accent} image={system?.image} size="sm" editable onPick={(dataUrl) => { if (system) setSystemImage(fileId, system.id, dataUrl) }} />
          )}
          <span className="ds2-system-text">
            <b title={sourceLabel(system)}>{systemLabel(system)}</b>
          </span>
          <ChevronDown size={14} className="ds2-chevron" />
        </button>
        <AnimatePresence>
        {menu && (
          <motion.div className="ds2-menu" role="menu" data-chrome-overlay="" style={{ transformOrigin: 'top center' }}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}>
            <div className="ds2-menu-label">Design systems</div>
            <div className="ds2-menu-list">
              {systems.map((item, index) => (
                <motion.div key={item.id} className={`ds2-menu-item${item.id === system?.id ? ' is-on' : ''}`}
                  initial={reducedMotion ? false : { opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, delay: reducedMotion ? 0 : Math.min(index, 8) * 0.018 }}>
                  <button type="button" role="menuitemradio" aria-checked={item.id === system?.id} className="ds2-menu-pick" onClick={() => pickSystem(item)}>
                    <span className="ds2-menu-text"><b title={sourceLabel(item)}>{systemLabel(item)}</b></span>
                  </button>
                  {item.id !== LOCAL_SYSTEM && (
                    <button type="button" className="ds2-menu-remove" title={`Remove ${item.name}`} aria-label={`Remove ${item.name}`} onClick={() => removeSystem(item)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </motion.div>
              ))}
            </div>
            <button type="button" className="ds2-menu-add" onClick={() => { setMenu(false); clearImport(fileId); setSetup(true) }}>
              <Plus size={14} />
              Add another design system…
            </button>
          </motion.div>
        )}
        </AnimatePresence>
      </div>

      <div className="ds2-token-toolbar"><span>{variables.variables.length} {variables.variables.length===1?'token':'tokens'}</span><div><button type="button" title="Search tokens and styles" aria-label="Search tokens and styles" aria-expanded={searchOpen} onClick={()=>{setSearchOpen(open=>!open);setQuery('')}}><Search size={17}/></button><button type="button" title="Export tokens" aria-label="Export tokens" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({name:systemName,variables,styles},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`${systemName.replace(/[^a-z0-9_-]/gi,'-')}-tokens.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}><Download size={17}/></button><AddToDesignSystem fileId={fileId} systemId={system && system.id !== LOCAL_SYSTEM ? system.id : undefined} collectionId={collection?.id} fontFamily={String(styles.find(style=>style.kind==='text')?.values.fontFamily||'').split(',')[0].replace(/["']/g,'').trim()||undefined}/></div></div>
      {searchOpen&&<input className="ds2-token-search" autoFocus placeholder="Search tokens, styles, components…" aria-label="Search design system" value={query} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Escape'){setQuery('');setSearchOpen(false)}}}/>}
      {refreshError && <p className="ds2-error" role="alert">{refreshError}</p>}

      <motion.div className="ds2-body" initial={reducedMotion?false:{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:.2,ease:'easeOut'}}>
        <RepositoryPages key={`${fileId}:${system?.id}`} fileId={fileId} systemId={system?.id || 'local'} repo={repoOf(system)} previewUrl={system?.previewUrl}/>
        <div className="ds2-list-header">
          <h2 className="ds2-list-heading">Colors</h2>
          {colors.length > 0 && <button type="button" aria-pressed={colorGrid} className="ds2-view-toggle"
            title={colorGrid ? 'Show color list' : 'Show color grid'}
            aria-label={colorGrid ? 'Show color list' : 'Show color grid'} onClick={() => setColorGrid(grid => !grid)}>
            {colorGrid ? <List size={15} /> : <Grid2X2 size={15} />}
          </button>}
          <button type="button" className="ds2-view-toggle ds2-add-color" title="Add color token" aria-label="Add color token" onClick={event=>{let state=readVariables(fileId);let target=state.collections.find(item=>item.id===collection?.id);if(!target){target=createVariableCollection('Colors',system?.id===LOCAL_SYSTEM?undefined:system?.id);state={...state,collections:[...state.collections,target]}}const next=addVariable(state,target.id,'color');writeVariables(fileId,next);setQuery('');setColorEditor({variableId:next.variables.at(-1)!.id,appearance:'light',anchor:event.currentTarget.getBoundingClientRect()})}}><Plus size={15}/></button>
        </div>
        {!colors.length && <p className="ds2-list-empty">No colors yet.</p>}
        {colorGroups.map(([group, list]) => (
          <section key={group} className={`ds2-group ds2-color-group${dragGroup===group?' is-drop-target':''}`} onDragOver={event=>{if(event.dataTransfer.types.includes('application/x-scobe-color')){event.preventDefault();event.dataTransfer.dropEffect='move';setDragGroup(group)}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setDragGroup(null)}} onDrop={event=>{event.preventDefault();try{const data=JSON.parse(event.dataTransfer.getData('application/x-scobe-color'));if(data.fileId===fileId)moveColor(data.id,group)}catch{}setDragGroup(null)}}>
            <header><span>{group}</span><em>{list.length}</em></header>
            <div className={`ds2-swatches${colorGrid ? ' is-grid' : ''}`}>
              {list.map((variable) => {
                const modeId = colorMode(allVariables, variable, 'light')
                const darkId = colorMode(allVariables, variable, 'dark')
                const light = swatch(variable, modeId)
                const dark = darkId && darkId !== modeId ? swatch(variable, darkId) : null
                const editColor = (target: HTMLElement) => {
                  const box = target.getBoundingClientRect()
                  const panel = target.closest('.leftbar-panel')?.getBoundingClientRect()
                  setColorEditor({ variableId: variable.id, appearance: 'light', anchor: new DOMRect((panel?.right ?? box.right) + 8, box.top, 0, 0) })
                }
                return (
                  <div key={variable.id} className="ds2-swatch-shell" draggable onDragStart={event=>{event.dataTransfer.setData('application/x-scobe-color',JSON.stringify({fileId,id:variable.id}));event.dataTransfer.effectAllowed='move';setKnownColorGroups(colorGroups.map(([name])=>name));setColorEditor(null)}} onDragEnd={()=>setDragGroup(null)}>
                    <button type="button" className="ds2-swatch" aria-label={`${hasCanvasSelection ? 'Apply' : 'Edit'} ${variable.name}`}
                      aria-expanded={hasCanvasSelection ? undefined : colorEditor?.variableId === variable.id}
                      onClick={event => {
                        if (hasCanvasSelection) onApplyVariable?.(variable.id, 'fill')
                        else editColor(event.currentTarget)
                      }} title={variable.codeSyntax?.web || `${group}/${variable.name}`}>
                      <span className="ds2-chip" aria-hidden="true"
                        style={{ ['--light' as string]: light?.hex || 'transparent', ['--dark' as string]: dark?.hex || 'transparent', opacity: light?.opacity ?? 1 }}>
                        <span className={dark ? 'is-split' : ''} />
                      </span>
                      <b>{variable.name}</b>
                      <small>{(light?.hex || '').toUpperCase()}</small>
                    </button>
                    {hasCanvasSelection && <button type="button" className="ds2-swatch-edit" aria-label={`Edit ${variable.name}`}
                      title="Edit color" aria-expanded={colorEditor?.variableId === variable.id}
                      onClick={event => editColor(event.currentTarget)}>
                      <SlidersVertical size={11} />
                    </button>}
                  </div>
                )
              })}
            </div>
          </section>
        ))}

        <PageStyles key={system?.id ?? fileId} fileId={fileId}
          onApplyStyle={hasCanvasSelection ? onApplyStyle : undefined}
          visibleStyleIds={new Set(styles.filter(style=>matches(style.name)).map(style => style.id))}
          designSystemId={system && system.id !== LOCAL_SYSTEM ? system.id : undefined} />

        <h2 className="ds2-list-heading">Components</h2>
        {components.length ? componentGroups.map(([group, list]) => (
          <section key={group} className="ds2-group">
            <header><span>{group}</span><em>{list.length}</em></header>
            <div className="ds2-comps">
              {list.map((node) => (
                <button type="button" key={node.id} className="ds2-comp" aria-expanded={details?.id === node.id} onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setDetails({ id: node.id, left: Math.max(8, Math.min(innerWidth - 288, rect.right + 8)), top: Math.max(8, Math.min(innerHeight - 520, rect.top)) })
                }}>
                  <span className="ds2-comp-art"><LayerThumbnail node={node} nodes={nodes} complete /></span>
                  <span className="ds2-comp-name">{node.name || 'Component'}</span>
                </button>
              ))}
            </div>
          </section>
        )) : (
          <div className="ds2-empty">
            <p>No components yet.</p>
            <span>{repoOf(system) ? 'Add a repository page to the canvas to explore its live interface.' : 'Connect the repository to capture components from your running app.'}</span>
            {!repoOf(system) && <button type="button" className="ds2-btn" onClick={() => { clearImport(fileId); setSetup(true) }}>Connect a repository</button>}
          </div>
        )}

        {numbers.length > 0 && (
          <>
            <h2 className="ds2-list-heading">Layout</h2>
            {numbers.filter((v) => !isRadius(v)).length > 0 && (
              <section className="ds2-group">
                <header><span>Spacing</span><em>{numbers.filter((v) => !isRadius(v)).length}</em></header>
                {numbers.filter((v) => !isRadius(v)).sort((a, b) => numberValue(a) - numberValue(b)).map((variable) => (
                  <button type="button" key={variable.id} className="ds2-space-row" disabled={!hasCanvasSelection}
                    title={`Apply ${variable.name} spacing`}
                    onClick={() => onApplyVariable?.(variable.id, variable.scopes.includes('Padding') && !variable.scopes.includes('Gap') ? 'layout.padding' : 'layout.gap')}>
                    <span className="ds2-space-name">{variable.name}</span>
                    <span className="ds2-space-bar"><i style={{ width: Math.max(2, Math.min(120, numberValue(variable) * 2)) }} /></span>
                    <span className="ds2-space-value">{numberValue(variable)}</span>
                  </button>
                ))}
              </section>
            )}
            {numbers.filter(isRadius).length > 0 && (
              <section className="ds2-group">
                <header><span>Corner radius</span><em>{numbers.filter(isRadius).length}</em></header>
                <div className="ds2-radii">
                  {numbers.filter(isRadius).sort((a, b) => numberValue(a) - numberValue(b)).map((variable) => (
                    <button type="button" key={variable.id} className="ds2-radius" disabled={!hasCanvasSelection}
                      title={`Apply ${variable.name} corner radius`} onClick={() => onApplyVariable?.(variable.id, 'radius')}>
                      <span style={{ borderTopLeftRadius: Math.min(28, numberValue(variable)) }} />
                      <b>{variable.name}</b>
                      <small>{numberValue(variable) >= 999 ? 'Pill' : `${numberValue(variable)}px`}</small>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </motion.div>

      {colorEditor && editableColor && editedSwatch && createPortal(
        <FillPicker key={editableColor.id} variableMode solidOnly canvasHandles={false}
          anchor={colorEditor.anchor}
          libraryModeId={editModeId ?? lightModeId} libraryVariableId={editableColor.id}
          colorModeControl={<div className="ds2-picker-modes" role="group" aria-label="Color mode">
            {(['light', 'dark'] as const).map(appearance => (
              <button type="button" key={appearance} aria-pressed={colorEditor.appearance === appearance}
                onClick={() => setColorEditor(current => current && { ...current, appearance })}>
                {appearance === 'light' ? 'Light mode' : 'Dark mode'}
              </button>
            ))}
          </div>}
          paint={{ type: 'solid', color: editedSwatch.hex, opacity: editedSwatch.opacity }}
          onChange={paint => {
            if (paint.type === 'solid') commitColor(paint.color, paint.opacity)
          }}
          onVariableSelect={id => {
            const candidate = resolveVariable(allVariables, id, editModeId ?? lightModeId)
            if (candidate && typeof candidate === 'object' && 'hex' in candidate) {
              commitColor(candidate.hex, candidate.opacity)
            }
            setColorEditor(null)
          }}
          onClose={() => setColorEditor(null)}
        />, document.body)}
      {detailNode && details && createPortal(
        <div className="component-asset-details ds2-component-details" data-chrome-overlay="" ref={detailsRef} role="dialog" aria-label="Component details" style={{ left: details.left, top: details.top, maxHeight: Math.max(100,innerHeight-details.top-8) }}>
          <header><div>Details<small>{system?.name} / Components</small></div>
            <button type="button" aria-label="Close component details" onClick={() => setDetails(null)}><X size={15} /></button>
          </header>
          <div className="component-details-preview"><LayerThumbnail node={detailNode} nodes={nodes} complete /></div>
          <footer><strong>{detailNode.name || 'Component'}</strong>
            {onInsert && <button type="button" className="component-insert-instance" onClick={() => {
              onInsert(detailNode.componentDefinition!.id)
              setDetails(null)
            }}>Insert instance</button>}
          </footer>
          <section className="ds2-component-properties"><h3>Properties</h3>
            {(detailNode.componentDefinition?.properties||[]).map(property=><div className="ds2-component-property" key={property.id}><span>{property.name}</span><span>{typeof property.value==='boolean'?(property.value?'On':'Off'):property.value || '—'}</span></div>)}
            {!detailNode.componentDefinition?.properties?.length&&<small>No component properties defined.</small>}
            <h3>Variable modes</h3>
            {variables.collections.map(collection=>{const modeId=detailNode.variableModes?.[collection.id];const mode=collection.modes.find(mode=>mode.id===(modeId||collection.activeModeId||collection.defaultModeId));return <div className="ds2-component-property" key={collection.id}><span>{collection.name}</span><span>{modeId?'':'Auto '}{mode?.name||'Default'}</span></div>})}
            {!variables.collections.length&&<small>No variable modes defined.</small>}
          </section>
        </div>, document.body)}

      {generating && progress && <footer className="ds2-rebuild-footer ds2-generating" role="status">
        <span className="ds2-generating-dot" aria-hidden="true"/>
        <span>More components are still being generated{progress.total ? ` · ${progress.built} of ${progress.total}` : '…'}</span>
      </footer>}
    </div>
  )
}
