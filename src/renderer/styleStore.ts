import { newEffectId, syncLegacyEffectFields, type DesignEffect } from '../shared/effects'
import { newLayoutGridId, type LayoutGrid } from '../shared/layoutGrids'
import type { DesignNode } from '../shared/types'
import { resolveVariable, type VariableState } from '../shared/variables'
import { readVariables } from './variableStore'
import { currentVariableFile } from './VariableLibrary'

export type StyleLayoutGrid = LayoutGrid & { variableBindings?: Record<string, string>; colorOpacityOverride?: boolean }

export type FileStyleKind = 'text' | 'effect' | 'shader' | 'animation' | 'layout-guide'

/** A local style as the Styles panel stores it (per file, in localStorage). */
export type FileStyle = {
  id: string
  kind: FileStyleKind
  name: string
  description: string
  values: Record<string, string | number>
  variableBindings?: Record<string, string>
  effects?: Array<DesignEffect & { variableBindings?: Record<string, string>; colorOpacityOverride?: boolean }>
  layoutGrids?: StyleLayoutGrid[]
  /** Collection id of the imported design system this style came with; unset for the file's own styles. */
  systemId?: string
}

export const FILE_STYLES_EVENT = 'scobe:file-styles-updated'
const KINDS: FileStyleKind[] = ['text', 'effect', 'shader', 'animation', 'layout-guide']

const storageKey = (file: string) => 'scobe:file-styles:' + file

export function readFileStyles(file = currentVariableFile()): FileStyle[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(file)) || '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter(
      (style): style is FileStyle =>
        Boolean(style) &&
        KINDS.includes(style.kind) &&
        typeof style.id === 'string' &&
        typeof style.name === 'string' &&
        Boolean(style.values) &&
        typeof style.values === 'object'
    )
  } catch {
    return []
  }
}

export function writeFileStyles(next: FileStyle[], file = currentVariableFile()): void {
  localStorage.setItem(storageKey(file), JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(FILE_STYLES_EVENT, { detail: file }))
}

/** Styles that can be applied to a layer's effect stack (effect and shader styles). */
export function isEffectStyle(style: FileStyle): boolean {
  return style.kind === 'effect' || style.kind === 'shader'
}

/** Effect values with any variable bindings resolved, ready to put on a layer. */
export function resolveStyleEffects(style: FileStyle, variables: VariableState = readVariables(currentVariableFile())): DesignEffect[] {
  return (style.effects || []).map((effect) => {
    const { variableBindings, colorOpacityOverride, ...rest } = effect
    const next: DesignEffect = { ...rest }
    const color = variableBindings?.color && resolveVariable(variables, variableBindings.color)
    if (color && typeof color === 'object' && 'hex' in color) {
      next.color = color.hex
      if (!colorOpacityOverride) next.opacity = color.opacity
    }
    for (const [field, id] of Object.entries(variableBindings || {})) {
      if (field === 'color') continue
      const value = resolveVariable(variables, id)
      if (typeof value === 'number') (next as Record<string, unknown>)[field] = field === 'opacity' ? (value > 1 ? value / 100 : value) : value
    }
    return next
  })
}

/** Patch that puts an effect style on a layer (fresh effect ids so later edits stay per-layer). */
export function effectStylePatch(style: FileStyle): Partial<DesignNode> {
  const effects = resolveStyleEffects(style).map((effect) => ({ ...effect, id: newEffectId() }))
  return { ...(syncLegacyEffectFields(effects) as Partial<DesignNode>), effectStyleId: style.id }
}

export function resolveStyleLayoutGrid(grid: StyleLayoutGrid, variables: VariableState): LayoutGrid {
  const { variableBindings, colorOpacityOverride, ...next } = grid
  const color = variableBindings?.color && resolveVariable(variables, variableBindings.color)
  if (color && typeof color === 'object' && 'hex' in color) {
    next.color = color.hex
    if (!colorOpacityOverride) next.opacity = color.opacity
  }
  for (const field of ['size', 'count', 'sectionSize', 'offset', 'gutter', 'opacity'] as const) {
    const id = variableBindings?.[field]
    if (!id) continue
    const value = resolveVariable(variables, id)
    if (typeof value !== 'number') continue
    next[field] = field === 'opacity' && value > 1 ? value / 100
      : field === 'count' ? Math.max(1, Math.round(value)) : value
  }
  return next
}

export function layoutGuideStylePatch(style: FileStyle, variables = readVariables(currentVariableFile())): Partial<DesignNode> {
  return {
    layoutGrids: (style.layoutGrids || []).map(grid => ({ ...resolveStyleLayoutGrid(grid, variables), id: newLayoutGridId() }))
  }
}

/** Text style values (with font size / line height variables resolved) as layer fields. */
export function textStylePatch(style: FileStyle, variables: VariableState = readVariables(currentVariableFile())): Partial<DesignNode> {
  const value = (key: string): string | number | undefined => {
    const bound = style.variableBindings?.[key]
    if (bound) {
      const resolved = resolveVariable(variables, bound)
      if (typeof resolved === 'number' || typeof resolved === 'string') return resolved
    }
    return style.values[key]
  }
  const size = Number(value('fontSize')) || 12
  const rawLine = value('lineHeight')
  const lineHeight = typeof rawLine === 'number' ? rawLine : /^\d+(\.\d+)?$/.test(String(rawLine ?? '')) ? Number(rawLine) : 0
  const spacing = Number(value('letterSpacing')) || 0
  // Figma binds weight as a font style name ("Semi Bold", "Bold Italic"); read it as weight + italic.
  const styleName = String(value('fontStyle') ?? '')
  const namedWeight = ([[/thin|hairline/i, 100], [/extra.?light|ultra.?light/i, 200], [/light/i, 300], [/semi.?bold|demi.?bold/i, 600], [/extra.?bold|ultra.?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700], [/medium/i, 500], [/regular|normal|book/i, 400]] as Array<[RegExp, number]>)
    .find(([pattern]) => pattern.test(styleName))?.[1]
  const decoration = value('textDecoration')
  const paragraphSpacing = Number(value('paragraphSpacing')) || 0
  return {
    fontFamily: String(value('fontFamily') || 'Inter'),
    fontSize: size,
    fontWeight: Number(value('fontWeight')) || namedWeight || 400,
    fontStyle: style.values.fontStyle === 'italic' || /italic/i.test(styleName) ? 'italic' : 'normal',
    lineHeight,
    letterSpacing: spacing,
    letterSpacingUnit: style.values.letterSpacingUnit === 'px' ? 'px' : 'percent',
    ...(decoration === 'underline' || decoration === 'line-through' ? { textDecoration: decoration } : {}),
    ...(paragraphSpacing ? { paragraphSpacing } : {}),
    textStyleId: style.id
  }
}

/** Re-apply edited styles to every layer linked to them; layers whose style was deleted keep their look and unlink. */
export function syncStyledNodes(nodes: DesignNode[], styles: FileStyle[]): DesignNode[] | null {
  const byId = new Map(styles.map((style) => [style.id, style]))
  const variables = readVariables(currentVariableFile())
  let changed = false
  const next = nodes.map((node) => {
    let out = node
    if (node.effectStyleId) {
      const style = byId.get(node.effectStyleId)
      if (!style || !isEffectStyle(style)) {
        const { effectStyleId: _drop, ...rest } = out
        out = rest
      } else {
        const fresh = resolveStyleEffects(style, variables)
        const current = (out.effects || []).map(({ id: _id, ...fx }) => fx)
        const wanted = fresh.map(({ id: _id, ...fx }) => fx)
        if (JSON.stringify(current) !== JSON.stringify(wanted)) out = { ...out, ...effectStylePatch(style) }
      }
    }
    if (node.textStyleId) {
      const style = byId.get(node.textStyleId)
      if (!style || style.kind !== 'text') {
        const { textStyleId: _drop, ...rest } = out
        out = rest
      } else {
        const patch = textStylePatch(style, variables)
        const differs = Object.entries(patch).some(([key, value]) => (out as Record<string, unknown>)[key] !== value)
        if (differs) out = { ...out, ...patch }
      }
    }
    if (out !== node) changed = true
    return out
  })
  return changed ? next : null
}
