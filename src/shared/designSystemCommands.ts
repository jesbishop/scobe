import type { VariableState, VariableType, VariableValue } from './variables'
import {
  addColorScale,
  aliasGroup,
  ensureCollection,
  ensureModes,
  findCollection,
  findVariable,
  normalizePath,
  renameMode,
  scopesFromWords,
  setHidden,
  setScopes,
  upsertVariable,
  variableMatcher,
  variablePath
} from './designSystemOps'

/**
 * Plain-language design-system requests → operations, so Jev (and agents) can build tokens and styles
 * by being told, the way a designer would describe it in Figma:
 *   "create a collection called Mapped with modes Light and Dark"
 *   "add a purple color scale from #7F56D9 in Brand"
 *   "create alias primary from purple in Alias"            (role group linked step by step)
 *   "set text/headings to neutral/800 in Mapped"            (alias or raw value, per mode with "in Dark")
 *   "create a number variable h1/font-size = 60 in Responsive for Desktop"
 *   "create a number scale called scale in Brand: 0=0, 25=1, 50=2, 100=4"
 *   "scope border-radius to corner radius" · "hide Brand from publishing"
 *   "create text style headings/h1 with font family font-family/headings, weight semi-bold, size h1/font-size, line height h1/line-height"
 *   "apply surface/action to the fill" (selection)
 */

export type TextStyleSpec = { name: string; values: Record<string, string | number>; bindings: Record<string, string> }
export type BindSpec = { field: string; variablePath: string }

export type DesignOp =
  | { kind: 'collection'; name: string; modes: string[] }
  | { kind: 'modes'; collection: string; modes: string[] }
  | { kind: 'rename-mode'; collection: string; from: string; to: string }
  | { kind: 'scale'; collection?: string; group: string; base: string; defaultName: boolean }
  | { kind: 'variable'; collection?: string; path: string; type: VariableType; value: string; mode?: string; scopes?: string }
  | { kind: 'number-scale'; collection?: string; group: string; steps: Array<[string, number]> }
  | { kind: 'alias-group'; collection?: string; role: string; source: string; mode?: string }
  | { kind: 'scope'; target: string; scopes: string }
  | { kind: 'hide'; target: string; hidden: boolean }
  | { kind: 'text-style'; spec: TextStyleSpec }
  | { kind: 'bind'; spec: BindSpec }

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i
const NAME = String.raw`["“]?([\w][\w ./-]*?)["”]?`

const listOf = (text: string) => text.split(/\s*(?:,|\band\b|&)\s*/i).map((s) => s.trim().replace(/^["“]|["”]$/g, '')).filter(Boolean)
const strip = (s: string) => s.trim().replace(/[.!?]+$/, '').replace(/^["“]|["”]$/g, '')

const typeWord = (text: string): VariableType | undefined => {
  const m = text.match(/\b(colou?r|number|numeric|string|text|boolean|bool)\b/i)?.[1].toLowerCase()
  if (!m) return undefined
  return m.startsWith('col') ? 'color' : m.startsWith('num') ? 'number' : m.startsWith('bool') ? 'boolean' : 'string'
}

/** Which layer property a phrase names, as a variableBindings key. */
export function bindingField(words: string): string | undefined {
  const t = words.toLowerCase()
  const table: Array<[RegExp, string]> = [
    [/text colou?r|font colou?r|\bfill\b|background|colou?r/, 'fill'],
    [/stroke colou?r|border colou?r|\bstroke\b|\bborder\b(?! (width|radius))/, 'stroke'],
    [/stroke width|border width|border thickness/, 'strokeWidth'],
    [/corner radius|border radius|\bradius\b|rounded corners?/, 'radius'],
    [/horizontal padding|padding (left and right|x)/, 'layout.paddingX'],
    [/vertical padding|padding (top and bottom|y)/, 'layout.paddingY'],
    [/padding top|top padding/, 'layout.padding.t'],
    [/padding bottom|bottom padding/, 'layout.padding.b'],
    [/padding left|left padding/, 'layout.padding.l'],
    [/padding right|right padding/, 'layout.padding.r'],
    [/\bpadding\b/, 'layout.padding'],
    [/\bgap\b|item spacing|spacing between/, 'layout.gap'],
    [/font size|text size/, 'fontSize'],
    [/line height/, 'lineHeight'],
    [/font weight|weight/, 'fontStyle'],
    [/font family|typeface|font/, 'fontFamily'],
    [/paragraph spacing/, 'paragraphSpacing'],
    [/letter spacing/, 'letterSpacing'],
    [/\bwidth\b/, 'width'],
    [/\bheight\b/, 'height'],
    [/opacity/, 'opacity'],
    [/visib|show|hide/, 'visible'],
    [/\btext\b|label|content/, 'text']
  ]
  // Specific phrases first: "border radius" must not read as a stroke.
  const ordered = [...table].sort((a, b) => b[0].source.length - a[0].source.length)
  return ordered.find(([pattern]) => pattern.test(t))?.[1]
}

export function parseDesignRequest(raw: string): DesignOp | null {
  const text = raw.trim().replace(/\s+/g, ' ')
  const inCollection = text.match(/\b(?:in|to|inside|within) (?:the )?["“]?([\w-]+)["”]? collection\b/i)?.[1] ||
    text.match(/\bin (?:the )?["“]?(brand|alias|mapped|responsive|primitives?|semantic|tokens?)["”]?\b/i)?.[1]
  // A mode name is at most two words right before "mode" ("for Brand 2 mode", "in Dark mode").
  const forMode = text.match(/\b(?:for|in) (?:the )?["“]?([\w-]+(?: [\w-]+)?)["”]? mode\b/i)?.[1] ||
    text.match(/\bfor (?:the )?(light|dark|desktop|tablet|mobile|brand \d+)\b/i)?.[1] ||
    text.match(/\bin (light|dark|desktop|tablet|mobile|brand \d+)\b(?! collection)/i)?.[1]

  // Collections and modes
  let m = text.match(new RegExp(String.raw`\b(?:create|add|make|new)\b.*?\bcollection (?:called|named)? ?${NAME}(?: with (?:the )?modes? (.+))?$`, 'i'))
  if (m && !/\bvariable|scale|alias\b/i.test(text.split(/collection/i)[0])) return { kind: 'collection', name: strip(m[1]), modes: m[2] ? listOf(strip(m[2])) : [] }
  m = text.match(/\brename (?:the )?["“]?([\w -]+?)["”]? mode (?:to|as) ["“]?([\w -]+?)["”]?(?: in (?:the )?["“]?([\w-]+)["”]?(?: collection)?)?[.!]?$/i)
  if (m) return { kind: 'rename-mode', collection: m[3] || '', from: m[1], to: m[2] }
  m = text.match(/\badd (?:a |an )?(?:new )?modes? (?:called |named )?(.+?) (?:to|in) (?:the )?["“]?([\w-]+)["”]?(?: collection)?[.!]?$/i)
  if (m) return { kind: 'modes', collection: m[2], modes: listOf(m[1]) }

  // Color scale: "add a purple color scale from #7F56D9"
  m = text.match(/\b(?:create|add|make|build|generate)\b (?:an? )?(?:new )?["“]?([\w-]+)["”]? colou?r scale\b.*?(#[0-9a-f]{3,6})/i) ||
    text.match(/\bcolou?r scale (?:called|named|for) ["“]?([\w-]+)["”]?.*?(#[0-9a-f]{3,6})/i)
  if (m) return { kind: 'scale', collection: inCollection, group: normalizePath(m[1]), base: m[2], defaultName: /\bdefault\b/i.test(text) }

  // Number scale: "create a number scale called scale in Brand: 0=0, 25=1, 50=2"
  if (/\bnumber scale\b|\bscale\b.*\d+\s*=\s*\d+/i.test(text)) {
    const group = text.match(/\b(?:called|named) ["“]?([\w/-]+)["”]?/i)?.[1] || 'scale'
    // "name=value" pairs only; a colon ("in Brand: 0=0") introduces the list rather than a step.
    const steps = [...text.matchAll(/(?:^|[\s,:])([\w-]+)\s*(?:=|→|->)\s*(-?\d+(?:\.\d+)?)/g)].map((s) => [s[1], Number(s[2])] as [string, number])
    if (steps.length) return { kind: 'number-scale', collection: inCollection, group: normalizePath(group), steps }
  }

  // Alias group: "create alias primary from purple in Alias"
  m = text.match(/\b(?:create|add|make|link|map|connect|alias)\b (?:an? )?(?:alias|role)?(?: group)? ?(?:called |named )?["“]?([\w-]+)["”]? (?:from|to|linked to|linking to|that links to|pointing to|based on) (?:the )?["“]?([\w/-]+)["”]? (?:scale|group|colors?)\b/i) ||
    text.match(/\b(?:create|add|make)\b (?:an? )?alias (?:group )?(?:called |named )?["“]?([\w-]+)["”]? (?:from|to|linked to|linking to|pointing to|based on) (?:the )?["“]?([\w/-]+)["”]?/i)
  if (m && !/\//.test(m[1])) return { kind: 'alias-group', collection: inCollection, role: m[1], source: m[2], mode: forMode }

  // Scopes and publishing visibility
  m = text.match(/\b(?:scope|limit|restrict) (?:the )?["“]?([\w /-]+?)["”]? (?:variables? )?(?:to|for) (.+)$/i)
  if (m) return { kind: 'scope', target: strip(m[1]), scopes: strip(m[2]) }
  m = text.match(/\b(hide|show|unhide)\b (?:the )?["“]?([\w /-]+?)["”]? (?:variables? )?(?:from|in|when) .*?(?:publish|picker|librar|apply)/i)
  if (m) return { kind: 'hide', target: strip(m[2]), hidden: m[1].toLowerCase() === 'hide' }

  // Text style
  m = text.match(/\b(?:create|add|make)\b (?:a |an )?(?:new )?text style (?:called |named )?["“]?([\w/ -]+?)["”]?(?: with| using|:)(.+)$/i)
  if (m) return { kind: 'text-style', spec: parseTextStyle(strip(m[1]), m[2]) }

  // Apply a variable to the selection: "apply surface/action to the fill"
  m = text.match(/\b(?:apply|bind|use|set|connect)\b (?:the )?(?:variable )?["“]?([\w-]+\/[\w/-]+)["”]? (?:variable )?(?:to|as|for|on) (?:the |its |this |my )?(?:selection'?s? |layer'?s? )?(.+)$/i)
  if (m) {
    const field = bindingField(m[2])
    if (field) return { kind: 'bind', spec: { field, variablePath: m[1] } }
  }

  // Single variable: "create a color variable primary/500 = #7F56D9" or "set text/headings to neutral/800"
  m = text.match(/\b(?:create|add|make|set|link|point|alias|change|update)\b (?:a |an |the )?(?:new )?(?:(colou?r|number|numeric|string|text|boolean) )?(?:variable )?(?:called |named )?["“]?([\w-]+(?:\/[\w-]+)*)["”]?(?: variable)?(?: in (?:the )?(?:[\w -]+?) mode)?\s*(?:=|:|to|as|with(?: (?:a |the )?value(?: of)?)?|equal to|value)\s*(.+?)(?:\s+(?:in|inside|for)\s+(?:the\s+)?(?:[\w -]+?)(?: collection| mode)?)*[.!]?$/i)
  if (m && (/\//.test(m[2]) || typeWord(text))) {
    const value = strip(m[3]).replace(/\s+(in|for)\s+.*$/i, '')
    const type = typeWord(m[1] || '') || (HEX.test(value) ? 'color' : /^-?\d+(\.\d+)?(px)?$/.test(value) ? 'number' : /^(true|false|on|off|yes|no)$/i.test(value) ? 'boolean' : /\//.test(value) ? 'color' : 'string')
    return { kind: 'variable', collection: inCollection, path: m[2], type, value, mode: forMode }
  }
  return null
}

function parseTextStyle(name: string, rest: string): TextStyleSpec {
  const values: Record<string, string | number> = {}
  const bindings: Record<string, string> = {}
  const part = (pattern: RegExp) => rest.match(pattern)?.[1]?.trim().replace(/[,.]$/, '')
  const put = (key: string, raw?: string) => {
    if (!raw) return
    if (/\//.test(raw)) bindings[key] = raw
    else values[key] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw
  }
  put('fontFamily', part(/(?:font family|family|typeface)\s+(?:of\s+)?([\w/ -]+?)(?=,| and |$| weight| size| line)/i))
  put('fontStyle', part(/(?:font weight|weight)\s+(?:of\s+)?([\w/ -]+?)(?=,| and |$| size| line| family)/i))
  put('fontSize', part(/(?:font size|size)\s+(?:of\s+)?([\w/.-]+)/i))
  put('lineHeight', part(/line height\s+(?:of\s+)?([\w/.-]+)/i))
  put('paragraphSpacing', part(/paragraph spacing\s+(?:of\s+)?([\w/.-]+)/i))
  if (/\bunderlin/i.test(rest)) values.textDecoration = 'underline'
  return { name: normalizePath(name), values, bindings }
}

/** Applies a parsed op to the variable state. Styles and layers are returned as follow-up work. */
export function runDesignOp(state: VariableState, op: DesignOp): { state: VariableState; summary: string } {
  const collectionFor = (name?: string) => {
    if (name) {
      const found = findCollection(state, name)
      if (found) return found
      return ensureCollection(state, name).collection
    }
    return state.collections.at(-1) || ensureCollection(state, 'Collection').collection
  }
  const withCollection = (name?: string) => {
    if (name && !findCollection(state, name)) {
      const made = ensureCollection(state, name)
      return { state: made.state, collection: made.collection }
    }
    return { state, collection: collectionFor(name) }
  }
  switch (op.kind) {
    case 'collection': {
      const made = ensureCollection(state, op.name, op.modes)
      return { state: made.state, summary: `Created the ${made.collection.name} collection${op.modes.length ? ` with ${op.modes.join(', ')} modes` : ''}` }
    }
    case 'modes': {
      const collection = findCollection(state, op.collection)
      if (!collection) throw new Error(`There's no collection called “${op.collection}”.`)
      return { state: ensureModes(state, collection.id, [...collection.modes.map((m) => m.name), ...op.modes]), summary: `Added ${op.modes.join(', ')} to ${collection.name}` }
    }
    case 'rename-mode': {
      const collection = op.collection ? findCollection(state, op.collection) : state.collections.find((c) => c.modes.some((m) => m.name.toLowerCase() === op.from.toLowerCase()))
      const mode = collection?.modes.find((m) => m.name.toLowerCase() === op.from.toLowerCase())
      if (!collection || !mode) throw new Error(`I couldn't find a mode called “${op.from}”.`)
      return { state: renameMode(state, collection.id, mode.id, op.to), summary: `Renamed ${op.from} to ${op.to}` }
    }
    case 'scale': {
      const { state: base, collection } = withCollection(op.collection)
      return { state: addColorScale(base, collection, op.group, op.base, { defaultName: op.defaultName }), summary: `Added a ${op.group} scale (50–800) to ${collection.name}` }
    }
    case 'number-scale': {
      let { state: next, collection } = withCollection(op.collection)
      for (const [name, value] of op.steps) next = upsertVariable(next, collection, `${op.group}/${name}`, 'number', { '*': value }).state
      return { state: next, summary: `Added ${op.steps.length} ${op.group} values to ${collection.name}` }
    }
    case 'alias-group': {
      const { state: base, collection } = withCollection(op.collection)
      return { state: aliasGroup(base, collection, op.role, op.source, { mode: op.mode }), summary: `Linked ${op.role} to ${op.source} in ${collection.name}${op.mode ? ` (${op.mode})` : ''}` }
    }
    case 'variable': {
      const { state: base, collection } = withCollection(op.collection)
      const target = findVariable(base, op.value)
      let value: VariableValue | string
      if (target && /[a-z]/i.test(op.value) && !/^#/.test(op.value)) value = { aliasId: target.id }
      else if (op.type === 'color') {
        const hex = op.value.match(HEX)?.[0]
        if (!hex) throw new Error(`I need a hex color or another variable for ${op.path}.`)
        value = hex
      } else if (op.type === 'number') value = Number(op.value.replace(/px$/i, ''))
      else if (op.type === 'boolean') value = /^(true|on|yes)$/i.test(op.value)
      else value = op.value
      const type = target && typeof value === 'object' && 'aliasId' in value ? target.type : op.type
      const result = upsertVariable(base, collection, op.path, type, { [op.mode || '*']: value })
      const shown = typeof value === 'object' && 'aliasId' in value ? `→ ${target ? variablePath(target) : op.value}` : `= ${op.value}`
      return { state: result.state, summary: `${collection.name}: ${normalizePath(op.path)} ${shown}${op.mode ? ` (${op.mode})` : ''}` }
    }
    case 'scope': {
      const match = variableMatcher(state, op.target)
      const hit = state.variables.find(match)
      if (!hit) throw new Error(`I couldn't find variables matching “${op.target}”.`)
      const scopes = scopesFromWords(op.scopes, hit.type)
      if (!scopes.length) throw new Error(`I couldn't tell which properties “${op.scopes}” means.`)
      return { state: setScopes(state, match, scopes), summary: `Scoped ${op.target} to ${scopes.join(', ')}` }
    }
    case 'hide': {
      const match = variableMatcher(state, op.target)
      if (!state.variables.some(match)) throw new Error(`I couldn't find variables matching “${op.target}”.`)
      return { state: setHidden(state, match, op.hidden), summary: `${op.hidden ? 'Hid' : 'Showed'} ${op.target} ${op.hidden ? 'from' : 'in'} publishing and pickers` }
    }
    default:
      return { state, summary: '' }
  }
}

/** Resolves a text style spec's variable paths to ids; throws on a path that doesn't exist. */
export function resolveTextStyleBindings(state: VariableState, spec: TextStyleSpec): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, path] of Object.entries(spec.bindings)) {
    const variable = findVariable(state, path)
    if (!variable) throw new Error(`I couldn't find a variable called “${path}” for the ${key}.`)
    out[key] = variable.id
  }
  return out
}

/** True when the words read like a design-system request, for Jev's local trigger. */
export const DESIGN_REQUEST = /\b(collection|variables?|colou?r scale|number scale|alias|modes?|scope|text style|tokens?|design system|publish(ing)?)\b|\b(apply|bind)\b.*\/|\b[\w-]+\/[\w-]+\b.*\b(to|=)\b/i
