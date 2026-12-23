import {
  addVariableMode,
  createVariableCollection,
  type Variable,
  type VariableCollection,
  type VariableState,
  type VariableType,
  type VariableValue
} from './variables'

/**
 * Design-system building blocks, the way Figma's Variables panel works: collections with modes,
 * grouped variables ("group/name"), aliases between collections, scopes and publishing visibility.
 * Everything is a pure function over VariableState so Jev, agents and tests share one implementation.
 */

export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800] as const

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
const hexToRgb = (hex: string) => {
  const h = hex.replace('#', '').trim()
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const rgbToHex = (rgb: number[]) => '#' + rgb.map((v) => clamp(v).toString(16).padStart(2, '0')).join('').toUpperCase()
const over = (top: number[], alpha: number, bottom: number[]) => top.map((v, i) => v * alpha + bottom[i] * (1 - alpha))

/**
 * The course's scale method: the core color is 500 ("default"). Lighter steps are the core color at
 * 80/60/40/20% opacity over white (400→100) plus a 10% step named 50; darker steps lay black at
 * 20/40/60% over it (600→800). Each result is "color matched" so no step carries opacity.
 */
export function generateColorScale(base: string): Record<number, string> {
  const core = hexToRgb(base)
  const white = [255, 255, 255]
  const black = [0, 0, 0]
  return {
    50: rgbToHex(over(core, 0.1, white)),
    100: rgbToHex(over(core, 0.2, white)),
    200: rgbToHex(over(core, 0.4, white)),
    300: rgbToHex(over(core, 0.6, white)),
    400: rgbToHex(over(core, 0.8, white)),
    500: rgbToHex(core),
    600: rgbToHex(over(black, 0.2, core)),
    700: rgbToHex(over(black, 0.4, core)),
    800: rgbToHex(over(black, 0.6, core))
  }
}

/** "Primary 500", "primary-500", "Primary/500" → "primary/500"; spaces become dashes inside names. */
export function normalizePath(path: string): string {
  return path
    .trim()
    .replace(/\s*\/\s*/g, '/')
    .split('/')
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, '-'))
    .filter(Boolean)
    .join('/')
}

export function splitPath(path: string): { group: string; name: string } {
  const parts = normalizePath(path).split('/')
  const name = parts.pop() || ''
  return { group: parts.join('/'), name }
}

export function variablePath(variable: Variable): string {
  return variable.group ? `${variable.group}/${variable.name}` : variable.name
}

export function findCollection(state: VariableState, name: string): VariableCollection | undefined {
  const wanted = name.trim().toLowerCase()
  return state.collections.find((c) => c.name.toLowerCase() === wanted) ||
    state.collections.find((c) => c.name.toLowerCase().startsWith(wanted))
}

/**
 * Finds a variable by "collection/group/name", "group/name" or just a name. When a collection is
 * given it is searched first; a bare path is looked up in every collection.
 */
export function findVariable(state: VariableState, path: string, collection?: VariableCollection): Variable | undefined {
  const normal = normalizePath(path)
  const byPath = (list: Variable[], p: string) => list.find((v) => variablePath(v).toLowerCase() === p)
  if (collection) {
    const hit = byPath(state.variables.filter((v) => v.collectionId === collection.id), normal)
    if (hit) return hit
  }
  // "Brand/purple/500" — the first segment can name the collection.
  const [first, ...rest] = normal.split('/')
  const named = rest.length ? state.collections.find((c) => c.name.toLowerCase() === first) : undefined
  if (named) {
    const hit = byPath(state.variables.filter((v) => v.collectionId === named.id), rest.join('/'))
    if (hit) return hit
  }
  // "default" is an alias name for the 500 step of a scale, as in the course.
  const defaultAlias = normal.replace(/\/500$/, '/default')
  return byPath(state.variables, normal) || byPath(state.variables, defaultAlias) ||
    byPath(state.variables, normal.replace(/\/default$/, '/500'))
}

export function ensureCollection(state: VariableState, name: string, modes?: string[]): { state: VariableState; collection: VariableCollection } {
  let collection = findCollection(state, name)
  let next = state
  if (!collection || collection.name.toLowerCase() !== name.trim().toLowerCase()) {
    collection = { ...createVariableCollection(name.trim()), groups: [] }
    // The starter "Collection" with nothing in it is replaced rather than kept beside the new one.
    const blank = next.collections.length === 1 && next.collections[0].name === 'Collection' &&
      !next.variables.some((v) => v.collectionId === next.collections[0].id)
    next = { ...next, collections: [...(blank ? [] : next.collections), collection] }
  }
  if (modes?.length) {
    const result = ensureModes(next, collection.id, modes)
    next = result
    collection = next.collections.find((c) => c.id === collection!.id)!
  }
  return { state: next, collection }
}

/** Renames the first mode and adds the rest, so a collection ends up with exactly these modes in order. */
export function ensureModes(state: VariableState, collectionId: string, modes: string[]): VariableState {
  let next = state
  for (const [index, name] of modes.entries()) {
    const collection = next.collections.find((c) => c.id === collectionId)!
    if (collection.modes.some((m) => m.name.toLowerCase() === name.toLowerCase())) continue
    if (index === 0 && collection.modes.length === 1 && /^(value|mode 1)$/i.test(collection.modes[0].name)) {
      next = renameMode(next, collectionId, collection.modes[0].id, name)
      continue
    }
    next = addVariableMode(next, collectionId, name)
  }
  return applyModeAppearance(next, collectionId)
}

export function renameMode(state: VariableState, collectionId: string, modeId: string, name: string): VariableState {
  return applyModeAppearance({
    ...state,
    collections: state.collections.map((c) => c.id !== collectionId ? c : { ...c, modes: c.modes.map((m) => m.id === modeId ? { ...m, name } : m) })
  }, collectionId)
}

/** Light/Dark-named modes drive the app's appearance switch, as in Figma's mode picker. */
function applyModeAppearance(state: VariableState, collectionId: string): VariableState {
  return {
    ...state,
    collections: state.collections.map((c) => c.id !== collectionId ? c : {
      ...c,
      modes: c.modes.map((m) => /^dark\b/i.test(m.name) ? { ...m, appearance: 'dark' as const } : /^light\b/i.test(m.name) ? { ...m, appearance: 'light' as const } : m)
    })
  }
}

export function modeId(collection: VariableCollection, name?: string): string {
  if (!name) return collection.defaultModeId
  const wanted = name.trim().toLowerCase()
  return collection.modes.find((m) => m.name.toLowerCase() === wanted)?.id ||
    collection.modes.find((m) => m.name.toLowerCase().startsWith(wanted))?.id || collection.defaultModeId
}

const DEFAULT_SCOPES = ['All scopes']

/**
 * Creates or updates "group/name" in a collection. `values` maps mode names (or "*" for every mode)
 * to a value; a string starting with "alias:" links to another variable by path.
 */
export function upsertVariable(
  state: VariableState,
  collection: VariableCollection,
  path: string,
  type: VariableType,
  values: Record<string, VariableValue | string>,
  extra: Partial<Pick<Variable, 'scopes' | 'hiddenFromPublishing' | 'description'>> = {}
): { state: VariableState; variable: Variable } {
  const { group, name } = splitPath(path)
  const live = state.collections.find((c) => c.id === collection.id) || collection
  const existing = state.variables.find((v) => v.collectionId === live.id && v.group === group && v.name === name)
  const resolveValue = (value: VariableValue | string): VariableValue => {
    if (typeof value === 'string' && value.startsWith('alias:')) {
      const target = findVariable(state, value.slice(6))
      if (!target) throw new Error(`I couldn't find a variable called “${value.slice(6)}” to link to.`)
      return { aliasId: target.id }
    }
    if (type === 'color' && typeof value === 'string') return { hex: value.toUpperCase(), opacity: 1 }
    return value as VariableValue
  }
  const modeValues: Record<string, VariableValue> = { ...(existing?.values || {}) }
  for (const [mode, value] of Object.entries(values)) {
    const resolved = resolveValue(value)
    if (mode === '*') for (const m of live.modes) modeValues[m.id] = resolved
    else modeValues[modeId(live, mode)] = resolved
  }
  // Every mode needs a value; new modes start as a copy of the default mode.
  const fallback = modeValues[live.defaultModeId] ?? Object.values(modeValues)[0]
  for (const m of live.modes) if (modeValues[m.id] === undefined && fallback !== undefined) modeValues[m.id] = fallback
  const variable: Variable = existing
    ? { ...existing, type, values: modeValues, ...extra }
    : {
        id: crypto.randomUUID(),
        name,
        type,
        collectionId: live.id,
        group,
        values: modeValues,
        description: extra.description || '',
        scopes: extra.scopes || DEFAULT_SCOPES,
        codeSyntax: { web: `var(--${[group, name].filter(Boolean).join('-').replace(/\//g, '-')})`, android: '', ios: '' },
        ...(extra.hiddenFromPublishing ? { hiddenFromPublishing: true } : {})
      }
  const groups = new Set(live.groups)
  if (group) group.split('/').forEach((_, i, parts) => groups.add(parts.slice(0, i + 1).join('/')))
  return {
    variable,
    state: {
      ...state,
      collections: state.collections.map((c) => (c.id === live.id ? { ...c, groups: [...groups] } : c)),
      variables: existing ? state.variables.map((v) => (v.id === existing.id ? variable : v)) : [...state.variables, variable]
    }
  }
}

/** A whole color scale ("purple/50" … "purple/800") in one collection. */
export function addColorScale(state: VariableState, collection: VariableCollection, group: string, base: string, opts: { defaultName?: boolean } = {}): VariableState {
  const scale = generateColorScale(base)
  let next = state
  for (const step of SCALE_STEPS) {
    const name = step === 500 && opts.defaultName ? 'default' : String(step)
    next = upsertVariable(next, collection, `${group}/${name}`, 'color', { '*': scale[step] }).state
  }
  return next
}

/**
 * Links every step of a source group to a new role group, e.g. Alias "primary/100" → Brand
 * "purple/100". The 500 step is named "default" in the role group, as the course does.
 */
export function aliasGroup(state: VariableState, collection: VariableCollection, role: string, sourceGroup: string, opts: { mode?: string; steps?: (string | number)[] } = {}): VariableState {
  const source = normalizePath(sourceGroup)
  const sources = state.variables.filter((v) => v.type === 'color' && (v.group.toLowerCase() === source || `${state.collections.find((c) => c.id === v.collectionId)?.name.toLowerCase()}/${v.group.toLowerCase()}` === source))
  if (!sources.length) throw new Error(`I couldn't find a color group called “${sourceGroup}”.`)
  let next = state
  for (const v of sources) {
    if (opts.steps && !opts.steps.map(String).includes(v.name)) continue
    const name = v.name === '500' ? 'default' : v.name
    next = upsertVariable(next, collection, `${normalizePath(role)}/${name}`, 'color', { [opts.mode || '*']: { aliasId: v.id } }).state
  }
  return next
}

/** Sets which Figma-style scopes a variable (or every variable in a group) may be applied to. */
export function setScopes(state: VariableState, match: (v: Variable) => boolean, scopes: string[]): VariableState {
  return { ...state, variables: state.variables.map((v) => (match(v) ? { ...v, scopes: scopes.length ? scopes : DEFAULT_SCOPES } : v)) }
}

export function setHidden(state: VariableState, match: (v: Variable) => boolean, hidden: boolean): VariableState {
  return { ...state, variables: state.variables.map((v) => (match(v) ? { ...v, hiddenFromPublishing: hidden || undefined } : v)) }
}

/** Matches "border-radius", "brand", "brand/purple", "primary/100" against variables. */
export function variableMatcher(state: VariableState, target: string): (v: Variable) => boolean {
  const t = normalizePath(target)
  const collection = state.collections.find((c) => c.name.toLowerCase() === t)
  if (collection) return (v) => v.collectionId === collection.id
  const [first, ...rest] = t.split('/')
  const named = rest.length ? state.collections.find((c) => c.name.toLowerCase() === first) : undefined
  const path = named ? rest.join('/') : t
  return (v) => {
    if (named && v.collectionId !== named.id) return false
    const p = variablePath(v).toLowerCase()
    return p === path || p.startsWith(path + '/') || v.group.toLowerCase() === path
  }
}

/** Figma's scope names, as Scobe stores them, from everyday words. */
export const SCOPE_WORDS: Array<[RegExp, string]> = [
  [/\ball\b/, 'All scopes'],
  [/frame fill/, 'Frame fill'],
  [/shape fill/, 'Shape fill'],
  [/text fill|text colou?r/, 'Text fill'],
  [/stroke colou?r|border colou?r/, 'Stroke color'],
  [/effect colou?r|shadow colou?r/, 'Effect color'],
  [/width and height|\bsize\b|dimensions?/, 'Width and height'],
  [/corner|radius|radii/, 'Corner radius'],
  [/\bgap\b|spacing between/, 'Gap'],
  [/padding/, 'Padding'],
  [/stroke( width)?|border( width)?/, 'Stroke width'],
  [/effect radius|blur/, 'Effect radius'],
  [/opacity/, 'Opacity'],
  [/font size|text size/, 'Font size'],
  [/font weight/, 'Font weight'],
  [/line height/, 'Line height'],
  [/letter spacing/, 'Letter spacing'],
  [/paragraph spacing/, 'Paragraph spacing'],
  [/font family|typeface/, 'Font family'],
  [/font style/, 'Font style'],
  [/text content|\btext\b/, 'Text content'],
  [/visib/, 'Visibility']
]

export function scopesFromWords(words: string, type: VariableType): string[] {
  const allowed: Record<VariableType, string[]> = {
    color: ['All scopes', 'Frame fill', 'Shape fill', 'Text fill', 'Stroke color', 'Effect color'],
    number: ['All scopes', 'Width and height', 'Corner radius', 'Gap', 'Padding', 'Stroke width', 'Effect radius', 'Opacity', 'Font size', 'Font weight', 'Line height', 'Letter spacing', 'Paragraph spacing', 'Paragraph indent'],
    string: ['All scopes', 'Text content', 'Font family', 'Font style'],
    boolean: ['All scopes', 'Visibility'],
    timing: ['All scopes'],
    easing: ['All scopes']
  }
  const text = words.toLowerCase()
  const found: string[] = []
  // "fill" alone means every fill scope.
  if (/\bfills?\b/.test(text) && !/(frame|shape|text) fill/.test(text)) found.push('Frame fill', 'Shape fill', 'Text fill')
  for (const [pattern, scope] of SCOPE_WORDS) if (pattern.test(text) && !found.includes(scope)) found.push(scope)
  const valid = found.filter((s) => allowed[type].includes(s))
  return valid.includes('All scopes') ? ['All scopes'] : valid
}
