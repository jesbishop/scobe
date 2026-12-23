import type { DesignNode } from '../shared/types'
import { createVariableCollection, type VariableState } from '../shared/variables'
import type { FileStyle } from './styleStore'
import { readVariables, writeVariables } from './variableStore'

/**
 * A design system is a container for collections, styles, and components — not a collection itself.
 * Imported systems are tracked in meta; collections opt in via `systemId`.
 */
export type DesignSystemInfo = {
  id: string
  name: string
  imported: boolean
  source?: string
  previewUrl?: string
  variableCount: number
  styleCount: number
  componentCount: number
  image?: string
}

export const LOCAL_SYSTEM = 'local'
export const DS_SELECTED_EVENT = 'scobe:design-system-selected'

type SystemMeta = Record<string, { source: string; importedAt: number; image?: string; name?: string; previewUrl?: string; manual?: boolean }>

const metaKey = (fileId: string) => `scobe:ds-systems:${fileId}`
const selectedKey = (fileId: string) => `scobe:ds-selected:${fileId}`

export function readSystemMeta(fileId: string): SystemMeta {
  try {
    const saved = JSON.parse(localStorage.getItem(metaKey(fileId)) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

export function markImportedSystem(fileId: string, systemId: string, source: string, name?: string, image?: string, refresh = false, previewUrl?: string): void {
  const meta = readSystemMeta(fileId)
  const previous = meta[systemId]
  meta[systemId] = {
    source,
    previewUrl: previewUrl || previous?.previewUrl,
    importedAt: refresh ? previous?.importedAt ?? Date.now() : Date.now(),
    ...(name ? { name } : previous?.name ? { name: previous.name } : {}),
    ...((previous?.image || image) ? { image: previous?.image || image } : {})
  }
  localStorage.setItem(metaKey(fileId), JSON.stringify(meta))
}

export function createDesignSystem(fileId: string): void {
  const id = crypto.randomUUID()
  const meta = readSystemMeta(fileId)
  const names = new Set(Object.values(meta).map(system => system.name))
  let name = 'Untitled design system'
  for (let suffix = 2; names.has(name); suffix++) name = `Untitled design system ${suffix}`
  const state = readVariables(fileId)
  meta[id] = { source: '', importedAt: Date.now(), name, manual: true }
  localStorage.setItem(metaKey(fileId), JSON.stringify(meta))
  try {
    writeVariables(fileId, { ...state, collections: [...state.collections, createVariableCollection('Collection 1', id)] })
  } catch (error) {
    forgetSystem(fileId, id)
    throw error
  }
  selectSystem(fileId, id)
}

export function forgetSystem(fileId: string, systemId: string): void {
  const meta = readSystemMeta(fileId)
  delete meta[systemId]
  localStorage.setItem(metaKey(fileId), JSON.stringify(meta))
}

export function setSystemImage(fileId: string, systemId: string, image: string | null): void {
  const meta = readSystemMeta(fileId)
  const previous = meta[systemId] || { source: '', importedAt: 0 }
  if (image) meta[systemId] = { ...previous, image }
  else {
    const next = { ...previous }
    delete next.image
    if (next.source || next.manual) meta[systemId] = next
    else delete meta[systemId]
  }
  localStorage.setItem(metaKey(fileId), JSON.stringify(meta))
  window.dispatchEvent(new CustomEvent(DS_SELECTED_EVENT, { detail: { fileId, systemId } }))
}

export function readSystemImage(fileId: string, systemId: string): string | undefined {
  return readSystemMeta(fileId)[systemId]?.image
}

export function readSelectedSystem(fileId: string): string | null {
  return localStorage.getItem(selectedKey(fileId))
}

export function selectSystem(fileId: string, systemId: string): void {
  localStorage.setItem(selectedKey(fileId), systemId)
  window.dispatchEvent(new CustomEvent(DS_SELECTED_EVENT, { detail: { fileId, systemId } }))
}

/** Collections that belong to one design system. */
export function collectionsForSystem(state: VariableState, systemId: string | null | undefined, fileId?: string): VariableState['collections'] {
  const meta = fileId ? readSystemMeta(fileId) : {}
  if (!systemId || systemId === LOCAL_SYSTEM) {
    return state.collections.filter((collection) => {
      const sid = collection.systemId
      if (!sid) return true
      // Legacy: system id was the collection id and lives in meta.
      if (sid === collection.id && meta[sid]?.source) return false
      return !meta[sid]?.source && !meta[sid]?.manual
    })
  }
  return state.collections.filter((collection) => collection.systemId === systemId || collection.id === systemId)
}

/** Every design system in the file, imported ones first in import order. */
export function listDesignSystems(variables: VariableState, styles: FileStyle[], components: DesignNode[], fileId: string, fileName: string): DesignSystemInfo[] {
  const meta = readSystemMeta(fileId)
  const systems: DesignSystemInfo[] = []
  const seen = new Set<string>()

  for (const [id, info] of Object.entries(meta)) {
    if (!info.source && !info.manual) continue
    seen.add(id)
    const cols = collectionsForSystem(variables, id, fileId)
    const variableCount = variables.variables.filter((v) => cols.some((c) => c.id === v.collectionId)).length
    const system: DesignSystemInfo = {
      id,
      name: info.name || cols[0]?.name || 'Design system',
      imported: Boolean(info.source),
      source: info.source,
      previewUrl: info.previewUrl,
      image: info.image,
      variableCount,
      styleCount: styles.filter((style) => style.systemId === id).length,
      componentCount: 0
    }
    system.componentCount = scopedComponents(components, system).length
    systems.push(system)
  }

  // Legacy imports: collection id stored in meta without systemId on the collection.
  for (const collection of variables.collections) {
    if (seen.has(collection.id) || !meta[collection.id]?.source) continue
    if (collection.systemId && collection.systemId !== collection.id && seen.has(collection.systemId)) continue
    seen.add(collection.id)
    const info = meta[collection.id]
    const system: DesignSystemInfo = {
      id: collection.id,
      name: info?.name || collection.name,
      imported: true,
      source: info?.source,
      image: info?.image,
      variableCount: variables.variables.filter((v) => v.collectionId === collection.id).length,
      styleCount: styles.filter((style) => style.systemId === collection.id).length,
      componentCount: 0
    }
    system.componentCount = scopedComponents(components, system).length
    systems.push(system)
  }

  systems.sort((a, b) => (meta[a.id]?.importedAt ?? 0) - (meta[b.id]?.importedAt ?? 0))

  const localCollections = collectionsForSystem(variables, LOCAL_SYSTEM, fileId)
  const localVars = variables.variables.filter((v) => localCollections.some((c) => c.id === v.collectionId)).length
  const localStyles = styles.filter((style) => !style.systemId || (!meta[style.systemId]?.source && !meta[style.systemId]?.manual))
  const localComponents = components.filter((node) => node.componentDefinition && !node.componentInstance && (!node.systemId || node.systemId === LOCAL_SYSTEM))
  if (localCollections.length || localStyles.length || localComponents.length || localVars) {
    const local: DesignSystemInfo = {
      id: LOCAL_SYSTEM,
      name: fileName || 'This file',
      imported: false,
      image: meta[LOCAL_SYSTEM]?.image,
      variableCount: localVars,
      styleCount: localStyles.length,
      componentCount: localComponents.length
    }
    systems.push(local)
  }
  return systems
}

/** The selected system, falling back to the most recent import, then the first system. */
export function resolveSelected(systems: DesignSystemInfo[], selected: string | null): DesignSystemInfo | undefined {
  return systems.find((system) => system.id === selected) || [...systems].reverse().find((system) => system.imported) || systems[0]
}

/** Only the variables of one system (its collections). */
export function scopedVariables(state: VariableState, system: DesignSystemInfo | undefined, fileId?: string): VariableState {
  if (!system) return { ...state, collections: [], variables: [] }
  const collections = collectionsForSystem(state, system.id, fileId)
  const ids = new Set(collections.map((c) => c.id))
  return { ...state, collections, variables: state.variables.filter((v) => ids.has(v.collectionId)) }
}

/** Styles that belong to one system: tagged ones for imports, untagged ones for the file's own. */
export function scopedStyles(styles: FileStyle[], system: DesignSystemInfo | undefined, _variables: VariableState, fileId?: string): FileStyle[] {
  if (!system) return []
  if (system.id !== LOCAL_SYSTEM) return styles.filter((style) => style.systemId === system.id)
  const meta = fileId ? readSystemMeta(fileId) : {}
  return styles.filter((style) => !style.systemId || (!meta[style.systemId]?.source && !meta[style.systemId]?.manual))
}

/** Component masters scoped to one design system (imported or local). */
export function scopedComponents(components: DesignNode[], system: DesignSystemInfo | undefined): DesignNode[] {
  if (!system) return []
  const masters = components.filter((node) => node.componentDefinition && !node.componentInstance)
  if (system.id !== LOCAL_SYSTEM) return masters.filter((node) => node.systemId === system.id)
  return masters.filter((node) => !node.systemId || node.systemId === system.id || node.systemId === LOCAL_SYSTEM)
}
