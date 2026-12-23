import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { LayoutGrid, Search, X } from 'lucide-react'
import { PLACE_REPOSITORY_PAGES, type RepositoryPage, type RepositoryPageCatalog } from '../shared/repositoryPages'
import type { RepositoryInput } from '../main/repositoryRunner'

const cache = new Map<string, RepositoryPageCatalog>()
const pending = new Map<string, Promise<RepositoryPageCatalog>>()

/** Asks the workspace search to open on a category ("Library" shows a repo's pages). */
export const OPEN_WORKSPACE_SEARCH = 'scobe:open-workspace-search'

/** Discovers a repo's pages once per file + design system; the panel, search and an import share the result. */
export function discoverRepositoryPages(key: string, repo: RepositoryInput | null, previewUrl?: string): Promise<RepositoryPageCatalog> {
  const done = cache.get(key)
  if (done) return Promise.resolve(done)
  let request = pending.get(key)
  if (!request) {
    request = window.vanta.repositoryPages(repo, previewUrl, key)
    pending.set(key, request)
    request.then((result) => cache.set(key, result)).finally(() => pending.delete(key)).catch(() => {})
  }
  return request
}

/**
 * The main flow: the start page, then pages it links to (following the first link of each page),
 * up to `length` pages (4 by default) — enough to show how the app flows without capturing every route.
 */
export function mainFlow(pages: RepositoryPage[], length = 4): RepositoryPage[] {
  const byPath = new Map(pages.map((page) => [page.path, page]))
  const start = byPath.get('/') || pages[0]
  if (!start) return []
  const flow = [start]
  let at = start
  while (flow.length < length) {
    const next = at.links.map((path) => byPath.get(path)).find((page): page is RepositoryPage => Boolean(page) && !flow.includes(page!))
      || pages.find((page) => !flow.includes(page) && start.links.includes(page.path))
    if (!next) break
    flow.push(next)
    at = next
  }
  return flow
}

/** A repo's pages for one file + design system: cached, streamed in as discovery finds them. */
export function useRepositoryPages(key: string, repo: RepositoryInput | null, previewUrl?: string, autoload = true) {
  const [catalog, setCatalog] = useState(() => cache.get(key))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => window.vanta.onRepositoryPage?.(value => {
    if (value.requestId === key) setCatalog(current => ({ pages: [...(current?.pages || []).filter(page => page.path !== value.page.path), value.page], skipped: current?.skipped || [], limited: false }))
  }), [key])
  const load = async () => {
    if (busy || (!repo && !previewUrl)) return
    setBusy(true); setError('')
    try { const result = await discoverRepositoryPages(key, repo, previewUrl); if (active.current) setCatalog(result) }
    catch (error) { if (active.current) setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Could not load pages.') }
    finally { if (active.current) setBusy(false) }
  }
  useEffect(() => { if (autoload && !cache.has(key)) void load() }, [key])
  return { pages: catalog?.pages || [], catalog, busy, error, load }
}

export const placeRepositoryPages = (fileId: string, repo: RepositoryInput | null, previewUrl: string | undefined, pages: RepositoryPage[], force = false) =>
  window.dispatchEvent(new CustomEvent(PLACE_REPOSITORY_PAGES, { detail: { fileId, repo, previewUrl, pages, force } }))

const sectionName = (category: string) => category.replace(/\b\w/g, (letter) => letter.toUpperCase())

/** Pages grouped by section ("Explore 2"), two to a row: preview, name, path. Click selects; Insert places it. */
export function PageLibraryGrid({ pages, query = '', onPick, limit, selectedPath, onSelect }: {
  pages: RepositoryPage[]
  query?: string
  onPick: (page: RepositoryPage) => void
  limit?: number
  selectedPath?: string | null
  onSelect?: (page: RepositoryPage, anchor: DOMRect) => void
}) {
  const groups = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const matched = pages.filter(page => words.every(word => `${page.name} ${page.path} ${page.category}`.toLowerCase().includes(word)))
    const shown = limit ? matched.slice(0, limit) : matched
    const map = new Map<string, RepositoryPage[]>()
    for (const page of shown) map.set(page.category, [...(map.get(page.category) || []), page])
    return [...map].map(([category, list]) => ({ category, list, total: matched.filter(page => page.category === category).length }))
  }, [pages, query, limit])
  if (!groups.length) return null
  return <div className="page-library">
    {groups.map(({ category, list, total }) => <section key={category} className="page-library-group">
      <h3>{sectionName(category)}<span>{total}</span></h3>
      <div className="page-library-grid">
        {list.map(page => <button type="button" key={page.path} className={`page-library-card${selectedPath === page.path ? ' is-active' : ''}`} title={`Select ${page.name}`}
          onClick={(event) => {
            if (onSelect) onSelect(page, event.currentTarget.getBoundingClientRect())
            else onPick(page)
          }}
          onDoubleClick={() => onPick(page)}>
          <span className="page-library-art">{page.thumbnail ? <img src={page.thumbnail} alt="" loading="lazy" draggable={false} /> : <LayoutGrid size={18} strokeWidth={1.5} />}</span>
          <span className="page-library-name">{page.name}</span>
          <span className="page-library-path">{page.path}</span>
        </button>)}
      </div>
    </section>)}
  </div>
}

export function RepositoryPages({ fileId, systemId, repo, previewUrl }: { fileId: string; systemId: string; repo: RepositoryInput | null; previewUrl?: string }) {
  const key = `${fileId}:${systemId}`
  const { pages, busy, error } = useRepositoryPages(key, repo, previewUrl)
  const [status, setStatus] = useState('Finding your pages…')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<RepositoryPage | null>(null)
  const [position, setPosition] = useState({ left: 0, top: 0 })
  const details = useRef<HTMLDivElement>(null)
  useEffect(() => busy ? window.vanta.onLiveStatus?.(setStatus) : undefined, [busy])
  useEffect(() => {
    if (!selected) return
    const pointer = (event: PointerEvent) => {
      if (!details.current?.contains(event.target as Node) && !(event.target as Element).closest('.page-library-card')) setSelected(null)
    }
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelected(null) }
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('keydown', keydown)
    return () => { window.removeEventListener('pointerdown', pointer); window.removeEventListener('keydown', keydown) }
  }, [selected])
  // The import only places the main flow; this adds every discovered page (already-placed ones are skipped).
  // Placement shows the same generating shimmer on the canvas frames (not a sidebar status line).
  const [generating, setGenerating] = useState(false)
  const [note, setNote] = useState('')
  const insert = (page: RepositoryPage) => {
    placeRepositoryPages(fileId, repo, previewUrl, [page], true)
    setSelected(null)
  }
  const generate = async () => {
    if (generating) return
    setGenerating(true); setNote('')
    try {
      const found = (await discoverRepositoryPages(key, repo, previewUrl)).pages
      const flow = found.length ? mainFlow(found, Math.max(4, found.length)) : [{ path: '/', name: 'Home', category: 'Home', thumbnail: '', links: [] }]
      const rest = found.filter(page => !flow.some(item => item.path === page.path))
      placeRepositoryPages(fileId, repo, previewUrl, [...flow, ...rest])
    } catch (error) {
      setNote(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Could not find the pages.')
    }
    finally { setGenerating(false) }
  }
  const PREVIEW = 6
  return <section className="repo-pages">
    <header><h2>Pages</h2>{pages.length > PREVIEW && <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_WORKSPACE_SEARCH, { detail: 'Library' }))}>See all {pages.length}</button>}</header>
    {pages.length > 0 && <label className="page-library-search"><Search size={14} /><input aria-label="Search pages" placeholder="Search pages…" value={query} onChange={event => setQuery(event.target.value)} /></label>}
    <PageLibraryGrid
      pages={pages}
      query={query}
      limit={query ? undefined : PREVIEW}
      selectedPath={selected?.path}
      onSelect={(page, rect) => {
        setPosition({
          left: Math.min(window.innerWidth - 280, rect.right + 12),
          top: Math.max(48, Math.min(window.innerHeight - 360, rect.top))
        })
        setSelected(page)
      }}
      onPick={insert}
    />
    {busy && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    {note && !busy && <p role="alert">{note}</p>}
    {(repo || previewUrl) && <button type="button" className="prop-copy-link repo-pages-generate" disabled={generating} onClick={() => void generate()}>{generating ? 'Finding every page…' : 'Generate full flow'}</button>}
    {createPortal(selected ? <div ref={details} className="page-library-details" data-chrome-overlay="" style={{ left: position.left, top: position.top }} role="dialog" aria-label="Page details">
      <header>
        <div>Details<small>{selected.path}</small></div>
        <button type="button" aria-label="Close page details" onClick={() => setSelected(null)}><X size={15} /></button>
      </header>
      <div className="page-library-details-preview">
        {selected.thumbnail ? <img src={selected.thumbnail} alt="" draggable={false} /> : <LayoutGrid size={28} strokeWidth={1.5} />}
      </div>
      <footer>
        <strong>{selected.name}</strong>
        <button type="button" className="component-insert-instance" onClick={() => insert(selected)}>Insert</button>
      </footer>
    </div> : null, document.body)}
  </section>
}
