import { importSnapshot, type RenderedRepositoryComponent, type SnapshotNode } from './snapshot'
import type { DesignNode } from './types'

export function repositoryCategory(component: RenderedRepositoryComponent): string {
  if (component.kind === 'template') return 'Templates'
  if (component.tree.tag.toLowerCase() === 'svg' || /^(icon|lucide|heroicon)\b/i.test(component.name)) return 'Icons'
  const text = `${component.category || ''} ${component.name} ${component.tree.tag}`.toLowerCase()
  const rules: [RegExp, string][] = [
    [/chat|composer|conversation|assistant/, 'AI Chat'], [/avatar/, 'Avatars'],
    [/breadcrumb/, 'Breadcrumbs'], [/pagination|page.?control/, 'Pagination'],
    [/checkbox/, 'Checkboxes'], [/radio/, 'Radio'], [/switch|toggle/, 'Toggles'],
    [/badge|chip|tag\b/, 'Badges & Chips'], [/tooltip/, 'Tooltips'],
    [/alert|toast|notification|banner/, 'Alerts & Notifications'], [/progress|spinner|loader|skeleton/, 'Loaders & Progress'],
    [/dialog|modal|popup|pop-up|sheet/, 'Dialogs & Sheets'], [/dropdown|select|combobox/, 'Dropdowns'],
    [/tablist|tabs|tab\b/, 'Tabs'], [/toolbar|button.?group/, 'Toolbars & Button Groups'],
    [/sidebar|rail|inspector/, 'Sidebars'], [/menu|navbar|navigation|\bnav\b|header|footer/, 'Navigation'],
    [/button|\bbtn\b/, 'Buttons'], [/input|textarea|field|form|slider|range|search/, 'Inputs & Forms'],
    [/card|article/, 'Cards'], [/table|datagrid/, 'Tables'], [/list|tree|accordion|disclosure/, 'Lists & Accordions'],
    [/icon|\bsvg\b/, 'Icons'], [/image|video|media|\bimg\b/, 'Media'],
    [/calendar|date/, 'Date & Time'], [/chart|graph/, 'Charts'], [/divider|separator|\bhr\b/, 'Dividers']
  ]
  for (const [pattern, category] of rules) if (pattern.test(text)) return category
  // Preserve a meaningful custom family rather than dropping unfamiliar UI into a generic box.
  return component.category || component.name.replace(/\s*[—–].*$/, '').trim() || 'Application Components'
}

function iconFamily(name: string): string {
  if (/arrow|chevron|home|menu|navigation|compass|back|forward/i.test(name)) return 'Navigation'
  if (/pen|brush|pencil|crop|frame|align|design|shape|color|grid|layer/i.test(name)) return 'Design tools'
  if (/chat|message|mail|bell|comment|send|phone/i.test(name)) return 'Communication'
  if (/file|folder|image|video|photo|camera|document|download|upload/i.test(name)) return 'Files & media'
  if (/settings|gear|user|lock|key|search|check|close|plus|minus|trash|edit/i.test(name)) return 'System'
  return 'General'
}

const VARIANT_WORDS = /\s+(primary|secondary|tertiary|ghost|outline|outlined|link|text|solid|soft|subtle|small|medium|large|sm|md|lg|xl|xs|hover|hovered|active|disabled|focus|focused|pressed|selected|checked|unchecked|default|filled|empty|on|off|open|closed|dark|light|loading|error|success|warning|danger|destructive|\d+)$/i

/** "Button / Primary", "Button — Hover" or "Primary button" → "Button", so variants can be shown as one set. */
export function componentBase(name: string): string {
  const split = name.split(/\s*(?:\/|—|–|:|\s-\s)\s*/)
  if (split.length > 1 && split[0].trim()) return split[0].trim()
  let base = name.trim()
  for (let i = 0; i < 3 && VARIANT_WORDS.test(base); i++) base = base.replace(VARIANT_WORDS, '').trim()
  const leading = /^(primary|secondary|tertiary|ghost|outline|small|large|default|disabled|active)\s+/i
  for (let i = 0; i < 2 && leading.test(base); i++) base = base.replace(leading, '').trim()
  return base || name.trim()
}

function variantLabel(name: string, base: string): string {
  const rest = name.replace(new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/^[\s/—–:-]+|[\s/—–:-]+$/g, '').trim()
  return rest || 'Default'
}

const INK = '#1E1E1E'
const QUIET = '#737373'
/** Boards are a soft gray so the captured components read clearly on them. */
const BOARD = '#F5F5F5'
const FONT = 'Inter'
const SET = '#B3B3B3'

const text = (name: string, value: string, width: number, height: number, fontSize: number, fontWeight: number, hex: string, lineHeight?: number): SnapshotNode => ({
  kind: 'text', tag: 'p', name, text: value, x: 0, y: 0, width, height, fontFamily: FONT, fontSize, fontWeight, ...(lineHeight ? { lineHeight } : {}),
  color: { hex, opacity: 1 }, children: []
})

const describe = (name: string, count: number, template: boolean) => template
  ? `${count} ${count === 1 ? 'screen' : 'screens'} captured from ${name.replace(/^Templates —\s*/, '')}. Use them as a starting point for new pages.`
  : `${count} ${count === 1 ? 'component' : 'components'} captured from the running app. Each one is a main component, so instances you place stay in sync with it.`

/**
 * Lays captured components out as UI kit pages: one white board per category with a bold title and a
 * short description on the left, components on the open board with small labels, and variants of the
 * same component grouped in a dashed purple set.
 */
export function buildRepositoryCatalog(components: RenderedRepositoryComponent[], systemId: string, pageId: string): DesignNode[] {
  const groups = new Map<string, RenderedRepositoryComponent[]>()
  for (const component of components) {
    const category = repositoryCategory(component)
    const key = category === 'Templates' ? `Templates — ${component.pageName || 'Application'}` : category
    groups.set(key, [...(groups.get(key) || []), component])
  }
  const order = ['Buttons', 'Toolbars & Button Groups', 'Inputs & Forms', 'Checkboxes', 'Radio', 'Toggles',
    'Dropdowns', 'Tabs', 'Cards', 'Avatars', 'Badges & Chips', 'Navigation', 'Sidebars', 'Breadcrumbs',
    'Pagination', 'Alerts & Notifications', 'Dialogs & Sheets', 'Tooltips', 'Loaders & Progress',
    'Lists & Accordions', 'Tables', 'Date & Time', 'Charts', 'Media', 'Dividers', 'AI Chat', 'Icons']
  const rank = (name: string) => order.includes(name) ? order.indexOf(name) : 100
  const ordered = [...groups].sort(([a], [b]) => Number(a.startsWith('Templates —')) - Number(b.startsWith('Templates —')) || rank(a) - rank(b) || a.localeCompare(b))
  const nodes: DesignNode[] = []
  const newId = () => crypto.randomUUID()
  // UI kit page geometry: a header band (title, then a short note), then a strict grid of
  // equal-width cells, then anything too large for the grid in its own rows.
  const PAD = 56
  const HEADER = 156
  const GAP_X = 40
  const GAP_Y = 48
  const LABEL = 26
  const MAX_CONTENT = 1180
  let column = 0, top = 0, rowHeight = 0, wasTemplate = false

  for (const [name, originalItems] of ordered) {
    const iconKeys = new Set<string>()
    const items = name === 'Icons' ? originalItems.filter(c => { const key = c.key.replace(/:(Desktop|Tablet|Mobile)$/, ''); if (iconKeys.has(key)) return false; iconKeys.add(key); return true }) : originalItems
    const template = name.startsWith('Templates —')
    const icons = name === 'Icons'
    if (template && !wasTemplate && column) { top += rowHeight + 200; column = 0; rowHeight = 0 }
    wasTemplate = template

    // Everything is placed relative to the board.
    type Piece = { kind: 'label' | 'set' | 'setTitle' | 'subhead' | 'component'; x: number; y: number; width: number; height: number; text?: string; component?: RenderedRepositoryComponent }
    const pieces: Piece[] = []
    const left = PAD
    let contentWidth = 0
    let contentBottom = HEADER

    if (icons) {
      // Icons sit centered in identical square cells, grouped by family.
      items.sort((a, b) => iconFamily(a.name).localeCompare(iconFamily(b.name)) || a.name.localeCompare(b.name))
      const CELL = 56
      const cols = 14
      let y = HEADER - 40, index = 0, family = ''
      for (const component of items) {
        const group = iconFamily(component.name)
        if (group !== family) {
          if (family) y += Math.ceil(index / cols) * CELL + 28
          pieces.push({ kind: 'subhead', x: left, y, width: cols * CELL, height: 20, text: group })
          y += 32
          family = group
          index = 0
        }
        const cx = left + (index % cols) * CELL, cy = y + Math.floor(index / cols) * CELL
        pieces.push({ kind: 'component', x: cx + Math.round((CELL - component.tree.width) / 2), y: cy + Math.round((CELL - component.tree.height) / 2),
          width: component.tree.width, height: component.tree.height, component })
        index++
      }
      contentWidth = cols * CELL
      contentBottom = y + Math.ceil(index / cols) * CELL
    } else if (template) {
      // Screens in a row, each captioned underneath.
      let x = left, y = HEADER, line = 0
      for (const component of items) {
        const w = component.tree.width
        if (x > left && x + w > left + 3200) { x = left; y += line + 96; line = 0 }
        // The caption sits under the screen but is listed first so it arrives with it during the build.
        pieces.push({ kind: 'label', x, y: y + component.tree.height + 16, width: Math.max(w, 160), height: 24, text: component.viewport ? `${component.pageName || component.name} · ${component.viewport}` : component.name, component })
        pieces.push({ kind: 'component', x, y, width: w, height: component.tree.height, component })
        x += w + 96
        line = Math.max(line, component.tree.height + 40)
        contentWidth = Math.max(contentWidth, x - 96 - left)
      }
      contentBottom = y + line
    } else {
      // Group variants that share a base name; everything else stands alone.
      const byBase = new Map<string, RenderedRepositoryComponent[]>()
      for (const component of items) {
        const base = componentBase(component.name)
        byBase.set(base, [...(byBase.get(base) || []), component])
      }
      const singles: RenderedRepositoryComponent[] = []
      const wide: RenderedRepositoryComponent[] = []
      const sets: Array<[string, RenderedRepositoryComponent[]]> = []
      for (const [base, members] of byBase) {
        if (members.length > 1) sets.push([base, members])
        else if (members[0].tree.width <= 420 && members[0].tree.height <= 420) singles.push(members[0])
        else wide.push(members[0])
      }

      // 1. The grid: every cell the same width, label on top, component under it.
      let y = HEADER
      if (singles.length) {
        const cell = Math.max(140, Math.min(420, ...singles.map(c => c.tree.width)))
        const cols = Math.max(1, Math.min(singles.length, Math.floor((MAX_CONTENT + GAP_X) / (cell + GAP_X))))
        for (let row = 0; row * cols < singles.length; row++) {
          const rowItems = singles.slice(row * cols, row * cols + cols)
          rowItems.forEach((component, col) => {
            const x = left + col * (cell + GAP_X)
            pieces.push({ kind: 'label', x, y, width: cell, height: 16, text: component.name, component })
            pieces.push({ kind: 'component', x, y: y + LABEL, width: component.tree.width, height: component.tree.height, component })
          })
          y += LABEL + Math.max(...rowItems.map(c => c.tree.height)) + GAP_Y
        }
        contentWidth = Math.max(contentWidth, cols * cell + (cols - 1) * GAP_X)
      }

      // 2. Variant sets: purple title, dashed frame, each variant captioned inside, one set per row.
      for (const [base, members] of sets) {
        const inner = 24
        const limit = Math.max(480, Math.min(MAX_CONTENT, members.reduce((sum, m) => sum + Math.max(m.tree.width, 96) + 32, inner * 2)))
        let x = inner, iy = inner, line = 0, widest = 0
        const placed: Array<{ component: RenderedRepositoryComponent; x: number; y: number }> = []
        for (const component of members) {
          const w = Math.max(component.tree.width, 96)
          if (x > inner && x + w > limit - inner) { x = inner; iy += line + 32; line = 0 }
          placed.push({ component, x, y: iy })
          x += w + 32
          widest = Math.max(widest, x - 32 + inner)
          line = Math.max(line, LABEL + component.tree.height)
        }
        const boxHeight = iy + line + inner
        pieces.push({ kind: 'setTitle', x: left, y, width: widest, height: 18, text: base })
        pieces.push({ kind: 'set', x: left, y: y + 28, width: widest, height: boxHeight, text: base })
        for (const item of placed) {
          pieces.push({ kind: 'label', x: left + item.x, y: y + 28 + item.y, width: Math.max(item.component.tree.width, 96), height: 16, text: variantLabel(item.component.name, base), component: item.component })
          pieces.push({ kind: 'component', x: left + item.x, y: y + 28 + item.y + LABEL, width: item.component.tree.width, height: item.component.tree.height, component: item.component })
        }
        y += 28 + boxHeight + GAP_Y
        contentWidth = Math.max(contentWidth, widest)
      }

      // 3. Large pieces (sidebars, panels) side by side at their real size.
      let x = left, line = 0
      for (const component of wide) {
        if (x > left && x + component.tree.width > left + Math.max(MAX_CONTENT, component.tree.width)) { x = left; y += line + GAP_Y; line = 0 }
        pieces.push({ kind: 'label', x, y, width: Math.max(component.tree.width, 160), height: 16, text: component.name, component })
        pieces.push({ kind: 'component', x, y: y + LABEL, width: component.tree.width, height: component.tree.height, component })
        x += component.tree.width + GAP_X * 2
        line = Math.max(line, LABEL + component.tree.height)
        contentWidth = Math.max(contentWidth, x - GAP_X * 2 - left)
      }
      if (wide.length) y += line + GAP_Y
      contentBottom = y - GAP_Y
    }

    const width = Math.max(PAD * 2 + contentWidth, 640)
    const title = template ? name.replace(/^Templates —\s*/, '') : name
    const description = icons ? '' : describe(name, items.length, template)
    const height = Math.max(contentBottom + PAD, HEADER + 80)

    // Gray board, title band at the top. The title lives in "Category header" so the build shows it
    // together with the board.
    const board: SnapshotNode = { kind: 'frame', tag: 'section', name, x: 0, y: 0, width, height, fill: { type: 'solid', hex: BOARD, opacity: 1 }, radius: 0,
      children: [{ kind: 'frame', tag: 'header', name: 'Category header', x: PAD, y: 44, width: width - PAD * 2, height: 40, fill: null, radius: 0,
        children: [{ ...text(name, title, width - PAD * 2, 36, 28, 600, '#111111'), tag: 'h2' }] }] }
    const shell = importSnapshot(board, { x: column, y: top, pageId }, newId)
    const root = shell.nodes.find(n => n.id === shell.rootId)!
    root.repositoryComponentPath = `rendered:category:${name}`
    root.clipsContent = false
    nodes.push(...shell.nodes)
    const place = (snapshot: SnapshotNode, x: number, y: number, nodeName: string) => {
      const made = importSnapshot(snapshot, { x, y, pageId }, newId)
      made.nodes[0].parentId = root.id
      made.nodes[0].name = nodeName
      nodes.push(...made.nodes)
      return made.nodes[0]
    }
    if (description) place(text('Description', description, Math.min(560, width - PAD * 2), 40, 13, 400, QUIET, 20), PAD, 92, 'Description')

    for (const piece of pieces) {
      if (piece.kind === 'subhead') place(text(piece.text!, piece.text!, piece.width, piece.height, 13, 600, INK), piece.x, piece.y, piece.text!)
      else if (piece.kind === 'setTitle') place(text(piece.text!, `❖ ${piece.text}`, piece.width, piece.height, 12, 500, SET), piece.x, piece.y, `${piece.text} set title`)
      else if (piece.kind === 'set') {
        const set = place({ kind: 'frame', tag: 'div', name: `${piece.text} set`, x: 0, y: 0, width: piece.width, height: piece.height, radius: 5, fill: null,
          stroke: { hex: SET, opacity: 1 }, strokeWidth: 1, children: [] }, piece.x, piece.y, `${piece.text} set`)
        set.strokeDash = 6
        set.strokeGap = 4
        set.strokeAlign = 'inside'
      } else if (piece.kind === 'label') {
        place(text(piece.text!, piece.text!, piece.width, piece.height, template ? 15 : 12, template ? 600 : 500, template ? INK : QUIET), piece.x, piece.y,
          `${piece.component?.name || piece.text} label`)
      } else if (piece.component) {
        const component = piece.component
        const captured = importSnapshot(component.tree, { x: piece.x, y: piece.y, pageId }, newId)
        const master = captured.nodes.find(n => n.id === captured.rootId)!
        master.name = component.name
        master.parentId = root.id
        master.repositoryComponentPath = `rendered:${component.key}`
        if (!template) master.componentDefinition = { id: newId(), properties: [] }
        nodes.push(...captured.nodes)
      }
    }

    rowHeight = Math.max(rowHeight, height)
    column += width + 200
    if (column >= 4000 || template) { top += rowHeight + 200; column = 0; rowHeight = 0 }
  }
  for (const node of nodes) node.systemId = systemId
  return nodes
}
