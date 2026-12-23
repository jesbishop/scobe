import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, File, Folder, History, Layers, RotateCcw, Search, X } from 'lucide-react'
import { CURRENT_USER } from '../shared/comments'
import type { DesignNode, DesignPage } from '../shared/types'
import type { CanvasHistoryItem, ProjectFile } from './shell'
import { listDesignSystems, readSelectedSystem, resolveSelected, selectSystem } from './designSystems'
import { repositorySource } from './repositoryDesignSystem'
import { PageLibraryGrid, placeRepositoryPages, useRepositoryPages } from './RepositoryPages'
import { readVariables } from './variableStore'
import { readFileStyles } from './styleStore'
import { LayerThumbnail } from './LayerThumbnail'
import './workspaceSearch.css'
import './designSystemSetup.css'

export type SearchCategory = 'All' | 'Files' | 'Folders' | 'Layers' | 'Library' | 'History'
type Result = {
  id: string
  category: SearchCategory
  name: string
  detail: string
  image?: string
  node?: DesignNode
  previewNodes?: DesignNode[]
  currentUser?: boolean
  action: () => void
}
const categories: SearchCategory[] = ['Files', 'Folders', 'Layers', 'Library', 'History', 'All']
const icons = { All: Search, Files: File, Folders: Folder, Layers, Library: BookOpen, History }

function ResultPreview({ result }: { result: Result }) {
  const [failed, setFailed] = useState(false)
  const Icon = icons[result.category]
  return <span className={`workspace-search-art is-${result.category.toLowerCase()}`} aria-hidden="true">
    {result.image && !failed
      ? <img src={result.image} alt="" onError={() => setFailed(true)} />
      : result.node
        ? <LayerThumbnail node={result.node} nodes={result.previewNodes || [result.node]} />
        : <Icon size={17} />}
  </span>
}

export function WorkspaceSearch({ initialCategory, fileId, files, nodes, pages, history, theme, onOpenFile, onSelectLayer, onOpenSystem, onRestore, onClose }: {
  initialCategory: SearchCategory
  fileId: string
  files: ProjectFile[]
  nodes: DesignNode[]
  pages: DesignPage[]
  history: Array<CanvasHistoryItem & { snapshot?: DesignNode[] }>
  theme: 'light' | 'dark'
  onOpenFile: (id: string) => void
  onSelectLayer: (id: string) => void
  onOpenSystem: () => void
  onRestore: (id: string) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [category, setCategory] = useState(initialCategory)
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [limit, setLimit] = useState(100)
  useEffect(() => {
    dialog.current?.showModal()
    input.current?.focus()
    return () => dialog.current?.close()
  }, [])
  const entries = useMemo(() => {
    const all: Result[] = files.map(file => ({ id: `file:${file.id}`, category: 'Files', name: file.name,
      image: theme === 'dark' ? file.thumbnailDarkUrl || file.thumbnailUrl : file.thumbnailUrl,
      node: file.id === fileId ? nodes.find(node => !node.parentId && node.visible !== false) : undefined,
      previewNodes: nodes,
      detail: file.id === fileId ? 'Current file' : 'Design file', action: () => onOpenFile(file.id) }))
    const currentName = files.find(file => file.id === fileId)?.name || 'Untitled'
    for (const file of files) {
      const systems = listDesignSystems(readVariables(file.id), readFileStyles(file.id), file.id === fileId ? nodes : [], file.id, file.name)
      for (const system of systems) {
        if (!system.source) continue
        all.push({ id: `system:${file.id}:${system.id}`, category: 'Folders', name: system.name,
          image: system.image || (/^github:/i.test(system.source) ? 'https://github.com/favicon.ico'
            : /^gitlab:/i.test(system.source) ? 'https://gitlab.com/favicon.ico' : undefined),
          node: file.id === fileId ? nodes.find(node => node.systemId === system.id && !!node.componentDefinition) : undefined,
          previewNodes: nodes,
          detail: `${file.name} · ${system.source}`, action: () => {
            if (file.id !== fileId) onOpenFile(file.id)
            selectSystem(file.id, system.id)
            onOpenSystem()
          } })
      }
    }
    for (const node of nodes) {
      const page = pages.find(page => page.id === node.pageId)
      all.push({ id: `layer:${node.id}`, category: 'Layers', name: node.name || node.type,
        node, previewNodes: nodes,
        detail: [currentName, page?.name, node.type, node.type === 'text' ? node.text : ''].filter(Boolean).join(' · '),
        action: () => onSelectLayer(node.id) })
    }
    for (const entry of history) {
      all.push({ id: `history:${entry.id}`, category: 'History', name: entry.label,
        node: entry.snapshot?.find(node => !node.parentId && node.visible !== false), previewNodes: entry.snapshot,
        detail: `${new Date(entry.at).toLocaleString()}${entry.source === 'you' ? '' : ` · ${entry.source}`}`,
        currentUser: entry.source === 'you',
        action: () => onRestore(entry.id) })
    }
    return all
  }, [files, fileId, nodes, pages, history, theme, onOpenFile, onSelectLayer, onOpenSystem, onRestore])
  // Library: the pages of the file's selected repository design system, as a grid.
  const system = useMemo(() => {
    const systems = listDesignSystems(readVariables(fileId), readFileStyles(fileId), nodes, fileId, 'Design system')
    return resolveSelected(systems, readSelectedSystem(fileId))
  }, [fileId, nodes])
  const repo = repositorySource(system?.source) || null
  const library = useRepositoryPages(`${fileId}:${system?.id || 'local'}`, repo, system?.previewUrl, category === 'Library')
  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return entries.filter(result => (category === 'All' || result.category === category) &&
      words.every(word => `${result.name} ${result.detail} ${result.category}`.toLowerCase().includes(word)))
  }, [entries, category, query])
  const active = results.find(result => result.id === activeId) || results[0]
  const choose = (result: Result) => { onClose(); result.action() }
  return <dialog ref={dialog} className="workspace-search" data-chrome-overlay="" aria-label="Search workspace" onCancel={onClose}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose()
    }}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Escape') { event.preventDefault(); onClose() }
      if (event.key === 'Enter' && event.target === input.current && active) { event.preventDefault(); choose(active) }
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && results.length) {
        event.preventDefault()
        const index = active ? results.indexOf(active) : 0
        const next = results[(index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length]
        setLimit(value => Math.max(value, results.indexOf(next) + 1))
        setActiveId(next.id)
        dialog.current?.querySelector(`[data-result-id="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: 'nearest' })
      }
    }}>
    <div className="workspace-search-surface">
      <header><Search size={16} />
        {category !== 'All' && <button type="button" className="workspace-search-category" aria-label={`Clear ${category} filter`}
          onClick={() => { setCategory('All'); setActiveId(null); setLimit(100); input.current?.focus() }}>
          {category}<X size={11} />
        </button>}
        <input ref={input} value={query} aria-label="Search files, folders, layers and history"
        placeholder={category === 'All' ? 'Search files, folders, layers, history…' : category === 'Library' ? 'Search pages…' : `Search ${category.toLowerCase()}…`}
        onKeyDown={event => {
          if (event.key === 'Backspace' && !query && category !== 'All') {
            event.preventDefault()
            setCategory('All'); setActiveId(null); setLimit(100)
          }
        }}
        onChange={event => { setQuery(event.target.value); setActiveId(null); setLimit(100) }} />
        <button type="button" aria-label="Close search" onClick={onClose}><span className="workspace-search-escape">Esc</span><X size={17} /></button></header>
      <nav aria-label="Search categories">{categories.map(item => <button type="button" key={item} aria-pressed={category === item}
        onClick={() => { setCategory(item); setActiveId(null); setLimit(100); input.current?.focus() }}>{item}</button>)}</nav>
      <div className="workspace-search-content">
        {category === 'Library' ? <div className="workspace-search-library" aria-label="Design library">
          <div className="workspace-search-library-head"><b>Design library</b>
            <button type="button" onClick={() => { onClose(); onOpenSystem() }}>Open library</button></div>
          <PageLibraryGrid pages={library.pages} query={query} onPick={page => { onClose(); placeRepositoryPages(fileId, repo, system?.previewUrl, [page], true) }} />
          {library.busy && <p role="status">Finding your pages…</p>}
          {library.error && <p role="alert">{library.error}</p>}
          {!library.busy && !library.error && !library.pages.length && <p>{repo || system?.previewUrl ? 'No pages found yet.' : 'Connect a repository in the Design system panel to see its pages here.'}</p>}
        </div> :
        <div className="workspace-search-results" aria-label="Search results">
          <div className="workspace-search-section-label">{query ? 'Results' : category === 'All' ? 'In your workspace' : category}</div>
          {results.slice(0, limit).map(result => <div key={result.id}
            data-result-id={result.id} className={`workspace-search-result-row${result.id === active?.id ? ' is-active' : ''}${result.category === 'History' ? ' is-history' : ''}`}
            onMouseEnter={() => setActiveId(result.id)}>
            <button type="button" className="workspace-search-result" onFocus={() => setActiveId(result.id)} onClick={() => choose(result)}>
              <ResultPreview key={result.id} result={result} />
              <span className="workspace-search-result-copy"><b>{result.name}</b><small>
                {result.detail}
                {result.currentUser && <span className="workspace-search-author" title={CURRENT_USER.name} aria-label={CURRENT_USER.name}
                  style={{ background: CURRENT_USER.color }}>
                  {CURRENT_USER.avatarUrl ? <img src={CURRENT_USER.avatarUrl} alt="" /> : CURRENT_USER.initial}
                </span>}
              </small></span>
              <em>{result.category === 'Files' && result.id === `file:${fileId}` ? 'Current' : result.category}</em>
            </button>
            {result.category === 'History' && <button type="button" className="workspace-search-restore"
              title="Restore this point" aria-label={`Restore ${result.name}`} onFocus={() => setActiveId(result.id)} onClick={() => choose(result)}>
              <RotateCcw size={16} strokeWidth={1.4} />
            </button>}
          </div>)}
          {results.length > limit && <button type="button" onClick={() => setLimit(value => value + 100)}>Show more results</button>}
          {!results.length && <p>No {query ? 'matching results' : category.toLowerCase()}.</p>}
        </div>}
      </div>
      <footer><span>↑ ↓ Navigate</span><span>Enter Open</span><span>Esc Close</span><span>{category === 'Library' ? `${library.pages.length} pages` : `${results.length} results`}</span></footer>
    </div>
  </dialog>
}
