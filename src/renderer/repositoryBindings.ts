import type { DesignNode } from '../shared/types'
import { resolveVariable, type Variable, type VariableState } from '../shared/variables'
import type { FileStyle } from './styleStore'

/**
 * Captured repository layers carry raw values (a hex fill, 16px text, a 12px gap). This links them to
 * the design system's own library: a fill or stroke whose color equals a color variable is bound to
 * it, text matching a text style uses that style, and gaps, padding and radii use the matching spacing
 * and radius variables. Values that match nothing are left as they are; existing bindings are kept.
 */
export function bindToDesignSystem(nodes: DesignNode[], state: VariableState, styles: FileStyle[], systemId: string): DesignNode[] {
  const collections = new Set(state.collections.filter((c) => c.systemId === systemId || c.id === systemId).map((c) => c.id))
  if (!collections.size && !styles.some((style) => style.systemId === systemId)) return nodes
  const mine = state.variables.filter((v) => collections.has(v.collectionId))
  const defaultMode = (v: Variable) => state.collections.find((c) => c.id === v.collectionId)?.defaultModeId

  // Color variables by "HEX:opacity" in their default (light) mode; semantic names win over raw scale steps.
  const colors = new Map<string, string>()
  const rank = (v: Variable) => (/text|surface|background|border|primary|accent|brand|foreground|muted|success|warning|danger|error/i.test(`${v.group} ${v.name}`) ? 0 : 1)
  for (const v of mine.filter((item) => item.type === 'color').sort((a, b) => rank(a) - rank(b))) {
    const value = resolveVariable(state, v.id, defaultMode(v))
    if (!value || typeof value !== 'object' || !('hex' in value)) continue
    const key = colorKey(value.hex, value.opacity)
    if (!colors.has(key)) colors.set(key, v.id)
  }
  // Number variables split into spacing and radius by name, group or scope.
  const numbers = (pattern: RegExp, scope: string) => {
    const map = new Map<number, string>()
    for (const v of mine.filter((item) => item.type === 'number')) {
      const value = resolveVariable(state, v.id, defaultMode(v))
      if (typeof value !== 'number') continue
      const named = pattern.test(`${v.group} ${v.name}`) || v.scopes?.includes(scope as never)
      if (named && !map.has(value)) map.set(value, v.id)
    }
    return map
  }
  const spacing = numbers(/space|spacing|gap|padding|gutter|inset/i, 'Gap')
  const radii = numbers(/radius|radii|rounded|corner/i, 'Corner radius')
  const textStyles = styles.filter((style) => style.kind === 'text' && style.systemId === systemId)
  const family = (value: unknown) => String(value || '').split(',')[0].replace(/["']/g, '').trim().toLowerCase()

  return nodes.map((node) => {
    if (node.systemId !== systemId) return node
    const bindings: Record<string, string> = { ...(node.variableBindings || {}) }
    const bind = (field: string, id: string | undefined) => { if (id && !bindings[field]) bindings[field] = id }
    const solid = node.fills?.find((paint) => paint.type === 'solid' && paint.visible !== false)
    if (solid?.type === 'solid') bind('fill', colors.get(colorKey(solid.color, solid.opacity ?? node.fillOpacity ?? 1)))
    else if (!node.fills?.length && node.fill && node.fill !== 'transparent') bind('fill', colors.get(colorKey(node.fill, node.fillOpacity ?? 1)))
    if (node.stroke && (node.strokeWidth ?? 1) > 0) bind('stroke', colors.get(colorKey(node.stroke, node.strokeOpacity ?? 1)))
    if (node.radius && node.radius > 0) bind('radius', radii.get(Math.round(node.radius)))
    if (node.layout && node.layout.mode !== 'none') {
      if (typeof node.layout.gap === 'number' && node.layout.gap > 0) bind('layout.gap', spacing.get(Math.round(node.layout.gap)))
      const pad = node.layout.padding
      if (typeof pad === 'number') { if (pad > 0) bind('layout.padding', spacing.get(Math.round(pad))) }
      else if (pad) {
        const sides = [pad.t, pad.r, pad.b, pad.l]
        if (sides.every((side) => side === sides[0])) { if (sides[0] > 0) bind('layout.padding', spacing.get(Math.round(sides[0]))) }
        else (['t', 'r', 'b', 'l'] as const).forEach((side) => { if (pad[side] > 0) bind(`layout.padding.${side}`, spacing.get(Math.round(pad[side]))) })
      }
    }
    let textStyleId = node.textStyleId
    if (node.type === 'text' && !textStyleId && textStyles.length) {
      const size = Math.round(Number(node.fontSize) || 0), weight = Number(node.fontWeight) || 400
      const candidates = textStyles.filter((style) => Math.round(Number(style.values.fontSize)) === size && Math.abs((Number(style.values.fontWeight) || 400) - weight) < 50)
      const match = candidates.find((style) => family(style.values.fontFamily) === family(node.fontFamily)) || candidates[0]
      if (match) textStyleId = match.id
    }
    const changed = Object.keys(bindings).length !== Object.keys(node.variableBindings || {}).length || textStyleId !== node.textStyleId
    return changed ? { ...node, variableBindings: Object.keys(bindings).length ? bindings : undefined, textStyleId } : node
  })
}

function colorKey(hex: string, opacity = 1): string {
  let value = hex.trim().toUpperCase()
  if (/^#[0-9A-F]{3}$/.test(value)) value = '#' + value.slice(1).split('').map((c) => c + c).join('')
  return `${value.slice(0, 7)}:${Math.round(opacity * 100)}`
}
