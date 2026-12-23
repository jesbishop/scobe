import type { PageStyleGuide } from '../shared/pageStyleGuide'
import type { Variable, VariableState } from '../shared/variables'
import type { FileStyle } from './styleStore'
import type { DesignSystemSource } from './designSystemFrame'

/**
 * A live page's styles as a small design system (colors, type, spacing and radius variables plus
 * text styles), so the browser's Style guide button draws the same Typography / Color / Spacing
 * board as an imported repository. Nothing is written to the file's variables.
 */
export function pageGuideAsSystem(guide: PageStyleGuide): DesignSystemSource {
  const modeId = 'page-mode'
  const collectionId = 'page-collection'
  const variables: Variable[] = []
  const add = (group: string, name: string, type: Variable['type'], value: Variable['values'][string]) => {
    variables.push({ id: crypto.randomUUID(), name, type, collectionId, group, values: { [modeId]: value }, description: '', scopes: ['All scopes'], codeSyntax: { web: '', android: '', ios: '' } })
  }
  const roleLabel: Record<string, string> = { background: 'Background', surface: 'Surface', text: 'Text', accent: 'Accent', border: 'Border' }
  const counts = new Map<string, number>()
  const seenColor = new Set<string>()
  for (const color of guide.colors) {
    const key = `${color.hex}:${color.opacity}`
    if (seenColor.has(key)) continue
    seenColor.add(key)
    const group = roleLabel[color.role] || 'Colors'
    const index = (counts.get(group) || 0) + 1
    counts.set(group, index)
    const name = color.cssVar ? color.cssVar.replace(/^--/, '') : `${color.role}-${index}`
    add(group, name, 'color', { hex: color.hex.toUpperCase(), opacity: color.opacity })
  }
  const families = [...new Set(guide.fonts.map((f) => f.family.split(',')[0].replace(/["']/g, '').trim()).filter(Boolean))]
  if (families[0]) add('Typography', 'heading', 'string', families[0])
  if (families[1] || families[0]) add('Typography', 'body', 'string', families[1] || families[0])
  // Spacing and radius scales, smallest first, as the page actually uses them.
  const spacing = [...new Set(guide.spacing.map((s) => Math.round(s.value)).filter((v) => v > 0))].sort((a, b) => a - b).slice(0, 18)
  for (const value of spacing) add('Spacing', `space-${value}`, 'number', value)
  const radii = [...new Set(guide.radii.map((r) => Math.round(r.value)).filter((v) => v >= 0))].sort((a, b) => a - b).slice(0, 10)
  for (const value of radii) add('Radius', value >= 999 ? 'radius-full' : `radius-${value}`, 'number', value)

  const state: VariableState = {
    version: 1,
    collections: [{ id: collectionId, name: guide.host, modes: [{ id: modeId, name: 'Page' }], defaultModeId: modeId, activeModeId: modeId, groups: [...new Set(variables.map((v) => v.group))] }],
    variables
  }
  const usedNames = new Set<string>()
  const styles: FileStyle[] = guide.textStyles.slice(0, 10).map((t) => {
    let name = t.role || t.tag || 'Text'
    for (let i = 2; usedNames.has(name); i++) name = `${t.role || t.tag} ${i}`
    usedNames.add(name)
    return {
      id: crypto.randomUUID(),
      kind: 'text',
      name,
      description: '',
      values: { fontFamily: t.fontFamily.split(',')[0].replace(/["']/g, '').trim(), fontSize: t.fontSize, fontWeight: t.fontWeight, lineHeight: Math.round(t.lineHeight), letterSpacing: t.letterSpacing }
    }
  })
  return { name: guide.title || guide.host, variables: state, styles, components: [], allNodes: [] }
}
