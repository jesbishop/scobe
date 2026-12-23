import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowUpDown, Check, ChevronDown, Grip, LayoutGrid, List, ListFilter, Search } from 'lucide-react'

export type GridSize = 'small' | 'medium' | 'large'
export type HomeFilter = 'all' | 'starred'
export const GRID_COLUMNS: Record<GridSize, number> = { small: 6, medium: 5, large: 4 }

/** Home toolbar: grid (with grid size) / list, sort, filter and search — laid out like the selected design. */
export function HomeToolbar({ view, onView, gridSize, onGridSize, sortBy, onSort, filter, onFilter, search, onSearch }: {
  view: 'grid' | 'list'; onView: (view: 'grid' | 'list') => void
  gridSize: GridSize; onGridSize: (size: GridSize) => void
  sortBy: 'edited' | 'name'; onSort: (sort: 'edited' | 'name') => void
  filter: HomeFilter; onFilter: (filter: HomeFilter) => void
  search: string; onSearch: (value: string) => void
}) {
  const [menu, setMenu] = useState<'size' | 'filter' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    if (!menu) return
    const down = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setMenu(null) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null) }
    window.addEventListener('pointerdown', down); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key) }
  }, [menu])
  // [ and ] switch between grid and list, as the tooltips say.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.metaKey || event.ctrlKey || event.altKey || (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))) return
      if (event.key === '[') onView('grid')
      if (event.key === ']') onView('list')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onView])
  const pop = { initial: reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }, transition: { duration: 0.14, ease: [0.2, 0, 0, 1] as const } }
  const sortLabel = sortBy === 'name' ? 'Sort by: Name — A to Z' : 'Sort by: Last edited — Newest first'
  return <div ref={root} className="home-tools">
    <div className="home-view" role="group" aria-label="File view">
      <div className={`home-view-grid${view === 'grid' ? ' is-on' : ''}`}>
        <button type="button" className="home-tool" aria-pressed={view === 'grid'} aria-label="View as grid" data-tip="View as grid" data-key="[" onClick={() => onView('grid')}><LayoutGrid size={17} strokeWidth={1.8} /></button>
        <button type="button" className="home-tool is-chevron" aria-label="Set grid size" aria-haspopup="menu" aria-expanded={menu === 'size'} onClick={() => setMenu(menu === 'size' ? null : 'size')}><ChevronDown size={14} strokeWidth={2} style={{ transform: menu === 'size' ? 'rotate(180deg)' : undefined }} /></button>
      </div>
      <button type="button" className={`home-tool${view === 'list' ? ' is-on' : ''}`} aria-pressed={view === 'list'} aria-label="View as list" data-tip="View as list" data-key="]" onClick={() => onView('list')}><List size={18} strokeWidth={1.8} /></button>
      <AnimatePresence>{menu === 'size' && <motion.div className="home-menu" role="menu" {...pop}>
        <div className="home-menu-label">Set grid size</div>
        {(['small', 'medium', 'large'] as const).map(size => <button key={size} type="button" role="menuitemradio" aria-checked={gridSize === size} className={gridSize === size ? 'is-on' : ''}
          onClick={() => { onGridSize(size); onView('grid'); setMenu(null) }}>
          <Grip size={14} /><span>{size[0].toUpperCase() + size.slice(1)}</span>{gridSize === size && <Check size={14} strokeWidth={2.2} />}
        </button>)}
      </motion.div>}</AnimatePresence>
    </div>
    <button type="button" className="home-tool" aria-label={sortLabel} data-tip={sortLabel} onClick={() => onSort(sortBy === 'name' ? 'edited' : 'name')}><ArrowUpDown size={18} strokeWidth={1.8} /></button>
    <span className="home-tools-dots" aria-hidden="true" />
    <div className="home-filter">
      <button type="button" className={`home-tool${filter !== 'all' ? ' is-on' : ''}`} aria-label="Filter files" data-tip="Filter" aria-haspopup="menu" aria-expanded={menu === 'filter'} onClick={() => setMenu(menu === 'filter' ? null : 'filter')}><ListFilter size={18} strokeWidth={1.8} /></button>
      <AnimatePresence>{menu === 'filter' && <motion.div className="home-menu" role="menu" {...pop}>
        <div className="home-menu-label">Show</div>
        {([['all', 'All files'], ['starred', 'Starred']] as const).map(([value, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={filter === value} className={filter === value ? 'is-on' : ''}
          onClick={() => { onFilter(value); setMenu(null) }}><span>{label}</span>{filter === value && <Check size={14} strokeWidth={2.2} />}</button>)}
      </motion.div>}</AnimatePresence>
    </div>
    <label className="home-search"><Search size={16} strokeWidth={1.8} /><input aria-label="Search files" placeholder="Search" value={search} onChange={event => onSearch(event.target.value)} /></label>
  </div>
}
