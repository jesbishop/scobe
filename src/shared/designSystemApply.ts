// Applies an imported design system to a file's variables with the user's choices from the import wizard.
import type { ImportedDesignSystem } from './designSystemImport'
import { mergeVariableState, toVariableState } from './designSystemToScobe'
import type { VariableState } from './variables'

export type ConflictResolution = 'keep' | 'replace' | 'both'
export type TokenKind = 'color' | 'number' | 'string'

export type ImportConflict = {
  key: string
  kind: TokenKind
  group: string
  name: string
  existingId: string
  existing: string
  incoming: string
}

type Imported = { kind: TokenKind; group: string; name: string; display: string }

const keyOf = (group: string, name: string) => `${group}/${name}`.toLowerCase()

function importedTokens(ds: ImportedDesignSystem): Imported[] {
  return [
    ...ds.colors.map((c) => ({ kind: 'color' as const, group: c.group, name: c.name, display: c.light.hex })),
    ...ds.numbers.map((n) => ({ kind: 'number' as const, group: n.group, name: n.name, display: String(n.value) })),
    ...ds.fonts.map((f) => ({ kind: 'string' as const, group: 'Typography', name: f.name, display: f.family }))
  ]
}

function displayValue(state: VariableState, variableId: string): string {
  const variable = state.variables.find((v) => v.id === variableId)
  const collection = state.collections.find((c) => c.id === variable?.collectionId)
  const raw = variable && collection ? variable.values[collection.defaultModeId] : undefined
  if (raw && typeof raw === 'object' && 'hex' in raw) return raw.hex
  if (raw && typeof raw === 'object' && 'aliasId' in raw) return 'Alias'
  return raw == null ? '' : String(raw)
}

/** The collection that holds the system: the one with the most variables. */
export function primaryCollection(state: VariableState): VariableState['collections'][number] | undefined {
  let best = state.collections[0]
  let bestCount = -1
  for (const collection of state.collections) {
    const count = state.variables.filter((v) => v.collectionId === collection.id).length
    if (count > bestCount) {
      best = collection
      bestCount = count
    }
  }
  return best
}

function targetVariables(existing: VariableState, targetCollectionId?: string) {
  return targetCollectionId ? existing.variables.filter((v) => v.collectionId === targetCollectionId) : []
}

/**
 * Imported tokens whose group/name already exists in the system being updated, with a different value.
 * A brand-new system has no conflicts: systems never collide with each other.
 */
export function findConflicts(existing: VariableState, ds: ImportedDesignSystem, targetCollectionId?: string): ImportConflict[] {
  const byKey = new Map(targetVariables(existing, targetCollectionId).map((v) => [keyOf(v.group || '', v.name), v]))
  const out: ImportConflict[] = []
  for (const token of importedTokens(ds)) {
    const match = byKey.get(keyOf(token.group, token.name))
    if (!match || match.type !== token.kind) continue
    const current = displayValue(existing, match.id)
    if (current.toLowerCase() === token.display.toLowerCase()) continue
    out.push({ key: keyOf(token.group, token.name), kind: token.kind, group: token.group, name: token.name, existingId: match.id, existing: current, incoming: token.display })
  }
  return out
}

/** Keys of imported tokens the updated system already has with the same value (nothing to write). */
export function identicalKeys(existing: VariableState, ds: ImportedDesignSystem, targetCollectionId?: string): Set<string> {
  const byKey = new Map(targetVariables(existing, targetCollectionId).map((v) => [keyOf(v.group || '', v.name), v]))
  const same = new Set<string>()
  for (const token of importedTokens(ds)) {
    const match = byKey.get(keyOf(token.group, token.name))
    if (match && match.type === token.kind && displayValue(existing, match.id).toLowerCase() === token.display.toLowerCase()) same.add(keyOf(token.group, token.name))
  }
  return same
}

/**
 * Writes the import. As a new system it becomes its own collection. When updating a system, identical
 * tokens are skipped, conflicts follow their resolution (keep, replace in place, or keep both with the
 * incoming one renamed) and new tokens join that system's collection.
 */
export function applyImportChoices(
  existing: VariableState,
  ds: ImportedDesignSystem,
  opts: { collectionName: string; resolutions: Record<string, ConflictResolution>; targetCollectionId?: string; targetSystemId?: string }
): { state: VariableState; collectionId?: string; systemId?: string; added: number; replaced: number; kept: number; both: number } {
  const target = opts.targetCollectionId ? existing.collections.find((c) => c.id === opts.targetCollectionId) : undefined
  const conflicts = new Map(findConflicts(existing, ds, target?.id).map((c) => [c.key, c]))
  const same = identicalKeys(existing, ds, target?.id)
  let replaced = 0
  let kept = 0
  let both = 0
  let state: VariableState = { ...existing, collections: existing.collections.map((c) => ({ ...c })), variables: existing.variables.map((v) => ({ ...v, values: { ...v.values } })) }
  const modesOf = (variableId: string) => {
    const variable = state.variables.find((v) => v.id === variableId)
    return state.collections.find((c) => c.id === variable?.collectionId)?.modes || []
  }
  const isDark = (mode: { name: string; appearance?: string }) => mode.appearance === 'dark' || /dark/i.test(mode.name)
  const writeExisting = (variableId: string, light: unknown, dark: unknown) => {
    const variable = state.variables.find((v) => v.id === variableId)
    if (!variable) return
    for (const mode of modesOf(variableId)) variable.values[mode.id] = (isDark(mode) && dark != null ? dark : light) as never
  }
  const decide = (group: string, name: string): 'skip' | 'add' | 'rename' => {
    const key = keyOf(group, name)
    if (same.has(key)) return 'skip'
    const conflict = conflicts.get(key)
    if (!conflict) return 'add'
    const choice = opts.resolutions[key] || 'keep'
    if (choice === 'keep') {
      kept++
      return 'skip'
    }
    if (choice === 'both') {
      both++
      return 'rename'
    }
    replaced++
    return 'skip'
  }
  const filtered: ImportedDesignSystem = { ...ds, name: opts.collectionName.trim() || ds.name, colors: [], numbers: [], fonts: [] }
  for (const c of ds.colors) {
    const action = decide(c.group, c.name)
    const conflict = conflicts.get(keyOf(c.group, c.name))
    if (action === 'skip' && conflict && opts.resolutions[conflict.key] === 'replace') writeExisting(conflict.existingId, { ...c.light }, c.dark ? { ...c.dark } : null)
    if (action === 'add') filtered.colors.push(c)
    if (action === 'rename') filtered.colors.push({ ...c, name: `${c.name} (imported)` })
  }
  for (const n of ds.numbers) {
    const action = decide(n.group, n.name)
    const conflict = conflicts.get(keyOf(n.group, n.name))
    if (action === 'skip' && conflict && opts.resolutions[conflict.key] === 'replace') writeExisting(conflict.existingId, n.value, null)
    if (action === 'add') filtered.numbers.push(n)
    if (action === 'rename') filtered.numbers.push({ ...n, name: `${n.name} (imported)` })
  }
  for (const f of ds.fonts) {
    const action = decide('Typography', f.name)
    const conflict = conflicts.get(keyOf('Typography', f.name))
    if (action === 'skip' && conflict && opts.resolutions[conflict.key] === 'replace') writeExisting(conflict.existingId, f.family, null)
    if (action === 'add') filtered.fonts.push(f)
    if (action === 'rename') filtered.fonts.push({ ...f, name: `${f.name} (imported)` })
  }
  const added = filtered.colors.length + filtered.numbers.length + filtered.fonts.length
  const incoming = toVariableState(filtered)
  if (opts.targetSystemId) {
    for (const collection of incoming.collections) collection.systemId = opts.targetSystemId
  }
  const source = incoming.collections[0]
  if (target) {
    // New tokens join the updated system, mapped onto its modes (dark values go to dark modes).
    const collection = state.collections.find((c) => c.id === target.id)!
    const [lightId, darkId] = [source?.modes[0]?.id, source?.modes[1]?.id]
    for (const variable of incoming.variables) {
      const light = lightId ? variable.values[lightId] : undefined
      const dark = darkId ? variable.values[darkId] : undefined
      state.variables.push({
        ...variable,
        collectionId: collection.id,
        values: Object.fromEntries(collection.modes.map((mode) => [mode.id, (isDark(mode) && dark != null ? dark : light) as never]))
      } as never)
      if (variable.group && !collection.groups.includes(variable.group)) collection.groups = [...collection.groups, variable.group]
    }
    return { state, collectionId: target.id, systemId: target.systemId || target.id, added, replaced, kept, both }
  }
  // A fresh file starts with an empty default collection; the new system replaces it.
  const used = new Set(state.variables.map((v) => v.collectionId))
  const inUse = state.collections.filter((c) => used.has(c.id))
  state = mergeVariableState({ ...state, collections: inUse } as never, incoming as never) as unknown as VariableState
  const created = state.collections.find((c) => c.id === source?.id) || state.collections.at(-1)
  return { state, collectionId: created?.id, systemId: created?.systemId || created?.id, added, replaced, kept, both }
}
