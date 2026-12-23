// Converts an ImportedDesignSystem into Scobe variables and page styles.
import type { ImportedDesignSystem, ImportedShadowLayer } from './designSystemImport'

// Mirrors src/shared/variables.ts
type VariableType = 'color' | 'number' | 'string' | 'boolean' | 'timing' | 'easing'
type VariableValue = string | number | boolean | { hex: string; opacity: number } | { aliasId: string }
type Variable = { id: string; name: string; type: VariableType; collectionId: string; group: string; values: Record<string, VariableValue>; description: string; scopes: string[]; codeSyntax: { web: string; android: string; ios: string } }
type VariableCollection = { id: string; name: string; modes: { id: string; name: string; appearance?: 'light' | 'dark' }[]; defaultModeId: string; activeModeId: string; groups: string[]; systemId?: string }
type VariableState = { version: 1; collections: VariableCollection[]; variables: Variable[] }
// Mirrors src/renderer/PageStyles.tsx
type DesignEffect = { id: string; type: 'DROP_SHADOW' | 'INNER_SHADOW'; visible: true; color: string; opacity: number; offsetX: number; offsetY: number; radius: number; spread: number; blendMode: 'Normal'; showShadowBehindNode: false }
type Style = { id: string; kind: 'text' | 'effect' | 'animation' | 'layout-guide' | 'shader'; name: string; description: string; values: Record<string, string | number>; effects?: DesignEffect[] }

export type { VariableState as ScobeVariableState, Style as ScobePageStyle, DesignEffect as ScobeDesignEffect }

const uuid = () => crypto.randomUUID()
const webSyntax = (cssVar?: string) => (!cssVar ? '' : cssVar.startsWith('--') ? `var(${cssVar})` : cssVar)
const describe = (source: string) => (source ? `Imported from ${source}` : '')

export function toVariableState(ds: ImportedDesignSystem, makeId: () => string = uuid): VariableState {
  const hasDark = ds.colors.some(c => c.dark)
  const modes: VariableCollection['modes'] = hasDark
    ? [{ id: makeId(), name: 'Light', appearance: 'light' }, { id: makeId(), name: 'Dark', appearance: 'dark' }]
    : [{ id: makeId(), name: 'Value' }]
  // One starter collection of tokens inside the design system — the system itself is not a collection.
  const systemId = makeId()
  const collection: VariableCollection = {
    id: makeId(),
    name: 'Collection',
    modes,
    defaultModeId: modes[0].id,
    activeModeId: modes[0].id,
    groups: [],
    systemId
  }
  const variables: Variable[] = []
  const taken = new Set<string>()
  const add = (name: string, type: VariableType, group: string, values: VariableValue[], source: string, cssVar?: string) => {
    let unique = name, i = 2
    while (taken.has(group + '/' + unique)) unique = `${name} ${i++}`
    taken.add(group + '/' + unique)
    if (!collection.groups.includes(group)) collection.groups.push(group)
    variables.push({
      id: makeId(), name: unique, type, collectionId: collection.id, group,
      values: Object.fromEntries(modes.map((m, idx) => [m.id, values[Math.min(idx, values.length - 1)]])),
      description: describe(source), scopes: ['All scopes'], codeSyntax: { web: webSyntax(cssVar), android: '', ios: '' },
    })
  }
  for (const c of ds.colors) add(c.name, 'color', c.group, [{ ...c.light }, { ...(c.dark ?? c.light) }], c.source, c.cssVar)
  for (const n of ds.numbers) add(n.name, 'number', n.group, [n.value], n.source, n.cssVar)
  for (const f of ds.fonts) add(f.name, 'string', 'Typography', [f.family], f.source, f.cssVar)
  return { version: 1, collections: [collection], variables }
}

/** System id stamped on the first collection of a freshly converted design system. */
export function systemIdOf(state: { collections: { systemId?: string; id: string }[] }): string | undefined {
  return state.collections[0]?.systemId || state.collections[0]?.id
}

export function mergeVariableState(existing: VariableState, imported: VariableState): VariableState {
  const names = new Set(existing.collections.map(c => c.name))
  const collections = imported.collections.map(c => {
    if (!names.has(c.name)) { names.add(c.name); return c }
    let i = 2
    while (names.has(`${c.name} (${i})`)) i++
    const name = `${c.name} (${i})`
    names.add(name)
    return { ...c, name }
  })
  return { version: 1, collections: [...existing.collections, ...collections], variables: [...existing.variables, ...imported.variables] }
}

function toEffect(layer: ImportedShadowLayer, makeId: () => string): DesignEffect {
  return {
    id: makeId(), type: layer.inset ? 'INNER_SHADOW' : 'DROP_SHADOW', visible: true, color: layer.hex, opacity: layer.opacity,
    offsetX: layer.x, offsetY: layer.y, radius: layer.blur, spread: layer.spread, blendMode: 'Normal', showShadowBehindNode: false,
  }
}

export function toPageStyles(ds: ImportedDesignSystem, makeId: () => string = uuid): Style[] {
  const typography = ds.textStyles.length > 0 ? ds.textStyles : ds.fonts.map(font => ({
    name: font.name,
    source: font.source,
    fontFamily: font.family,
    fontSize: 12,
    fontWeight: 400,
    lineHeight: 'Auto' as const,
    letterSpacing: 0
  }))
  const text: Style[] = typography.map(t => ({
    id: makeId(), kind: 'text', name: t.name, description: describe(t.source),
    values: { fontFamily: t.fontFamily, fontSize: t.fontSize, fontWeight: t.fontWeight, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing, letterSpacingUnit: 'px', fontStyle: 'normal' },
  }))
  const effects: Style[] = ds.shadows.map(s => ({
    id: makeId(), kind: 'effect', name: s.name, description: describe(s.source), values: {}, effects: s.layers.map(l => toEffect(l, makeId)),
  }))
  return [...text, ...effects]
}

export function summarize(ds: ImportedDesignSystem): { colors: number; numbers: number; fonts: number; textStyles: number; shadows: number } {
  return { colors: ds.colors.length, numbers: ds.numbers.length, fonts: ds.fonts.length, textStyles: ds.textStyles.length, shadows: ds.shadows.length }
}
