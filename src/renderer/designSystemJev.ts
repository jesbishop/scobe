import { COURSE_TOKEN_STEPS } from '../shared/courseDesignSystem'
import { parseDesignRequest, resolveTextStyleBindings, runDesignOp, type DesignOp } from '../shared/designSystemCommands'
import { findVariable, variablePath } from '../shared/designSystemOps'
import { canBindVariable } from '../shared/variableBindings'
import type { DesignNode } from '../shared/types'
import type { VariableState } from '../shared/variables'
import { readFileStyles, writeFileStyles, type FileStyle } from './styleStore'
import { readVariables, writeVariables } from './variableStore'
import { buildComponentSet, type ComponentSpec } from './componentBuilder'
import { COURSE_COMPONENTS } from './courseComponents'

export type DesignJevResult = { summary?: string; error?: string }

const announce = (fileId: string) => {
  window.dispatchEvent(new CustomEvent('scobe:variables-updated', { detail: fileId }))
  window.dispatchEvent(new Event(`ds-file:${fileId}`))
}

function saveTextStyle(fileId: string, state: VariableState, op: Extract<DesignOp, { kind: 'text-style' }>): string {
  const bindings = resolveTextStyleBindings(state, op.spec)
  const styles = readFileStyles(fileId)
  const existing = styles.find((s) => s.kind === 'text' && s.name.toLowerCase() === op.spec.name.toLowerCase())
  // A bound value still needs a fallback number so the style renders before variables resolve.
  const fallback = (key: string) => {
    const id = bindings[key]
    if (!id) return undefined
    const variable = state.variables.find((v) => v.id === id)
    const collection = state.collections.find((c) => c.id === variable?.collectionId)
    let value = variable?.values[collection?.defaultModeId || '']
    for (let hops = 0; value && typeof value === 'object' && 'aliasId' in value && hops < 6; hops++) {
      const next = state.variables.find((v) => v.id === (value as { aliasId: string }).aliasId)
      const nextCollection = state.collections.find((c) => c.id === next?.collectionId)
      value = next?.values[nextCollection?.defaultModeId || '']
    }
    return typeof value === 'number' || typeof value === 'string' ? value : undefined
  }
  const values: Record<string, string | number> = { fontFamily: 'Inter', fontSize: 16, lineHeight: 20, ...op.spec.values }
  for (const key of Object.keys(bindings)) {
    const v = fallback(key)
    if (v !== undefined) values[key] = v
  }
  const style: FileStyle = {
    id: existing?.id || crypto.randomUUID(),
    kind: 'text',
    name: op.spec.name,
    description: existing?.description || '',
    values,
    variableBindings: bindings
  }
  writeFileStyles(existing ? styles.map((s) => (s.id === existing.id ? style : s)) : [...styles, style], fileId)
  return `Created the ${op.spec.name} text style${Object.keys(bindings).length ? ` (${Object.keys(bindings).length} values bound to variables)` : ''}`
}

/** Runs one design-system request against the file's variables and styles. */
export function runDesignRequest(fileId: string, request: string, bind?: (field: string, variableId: string) => DesignJevResult): DesignJevResult {
  const op = parseDesignRequest(request)
  if (!op) {
    return { error: 'I can build collections, modes, color scales, variables, aliases, scopes, text styles, or apply a variable to the selection. Try “add a purple color scale from #7F56D9 in Brand”.' }
  }
  try {
    const state = readVariables(fileId)
    if (op.kind === 'text-style') {
      const summary = saveTextStyle(fileId, state, op)
      announce(fileId)
      return { summary }
    }
    if (op.kind === 'bind') {
      const variable = findVariable(state, op.spec.variablePath)
      if (!variable) return { error: `I couldn't find a variable called “${op.spec.variablePath}”.` }
      if (!bind) return { error: 'Select a layer to apply the variable to.' }
      return bind(op.spec.field, variable.id)
    }
    const result = runDesignOp(state, op)
    writeVariables(fileId, result.state)
    announce(fileId)
    return { summary: result.summary }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

/** The whole course setup, one request at a time, exactly as Jev would run them. */
export async function buildCourseDesignSystem(fileId: string, onStep?: (index: number, total: number, step: string) => void): Promise<DesignJevResult> {
  const total = COURSE_TOKEN_STEPS.length
  for (const [index, step] of COURSE_TOKEN_STEPS.entries()) {
    const result = runDesignRequest(fileId, step)
    if (result.error) return { error: `Step ${index + 1} (“${step}”): ${result.error}` }
    onStep?.(index + 1, total, step)
    // Let the panels repaint between batches so the build is visible.
    if (index % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const state = readVariables(fileId)
  const styles = readFileStyles(fileId).filter((s) => s.kind === 'text')
  return { summary: `Built the design system: ${state.collections.map((c) => c.name).join(', ')} collections, ${state.variables.length} variables and ${styles.length} text styles` }
}

/** Which course components a request names ("the button", "label and field", "all components"). */
export function courseComponentsFor(request: string): ComponentSpec[] {
  const text = request.toLowerCase()
  if (/\b(all|every|each|whole|entire)\b.*\bcomponents?\b|\bcomponents? (library|kit|set)\b|\bdesign system\b/.test(text)) return COURSE_COMPONENTS
  return COURSE_COMPONENTS.filter((spec) => new RegExp(`\\b${spec.name.replace(/^\./, '').toLowerCase()}s?\\b`).test(text))
}

/**
 * Builds course components below whatever is on the page, each as a component set (or single main),
 * using the file's variables and text styles. Later components can use earlier ones as instances.
 */
export function buildCourseComponents(fileId: string, specs: ComponentSpec[], existing: DesignNode[], pageId: string, origin: { x: number; y: number }): { nodes: DesignNode[]; built: string[]; error?: string } {
  const vars = readVariables(fileId)
  const styles = readFileStyles(fileId)
  if (!vars.variables.some((v) => /^(surface|text|border)\//.test(variablePath(v)))) {
    return { nodes: [], built: [], error: 'Build the design system tokens first (“build the whole UI Collective design system”), so components have variables to use.' }
  }
  const added: DesignNode[] = []
  const built: string[] = []
  let y = origin.y
  for (const spec of specs) {
    // Rebuilding replaces the earlier copy of the same component set.
    const library = [...existing, ...added]
    try {
      const result = buildComponentSet(spec, { vars, styles, pageId, x: origin.x, y, library })
      added.push(...result.nodes)
      built.push(spec.name)
      const top = result.nodes.find((n) => n.id === (result.setId || result.mainIds[0]))
      y += (top?.height || 0) + 80
    } catch (error) {
      return { nodes: added, built, error: error instanceof Error ? error.message : String(error) }
    }
  }
  return { nodes: added, built }
}

/** Binds a variable to a field on the given layers, skipping layers the variable can't apply to. */
export function bindVariableToNodes(nodes: DesignNode[], ids: Set<string>, state: VariableState, field: string, variableId: string): { nodes: DesignNode[]; count: number; name: string } {
  const variable = state.variables.find((v) => v.id === variableId)
  if (!variable) return { nodes, count: 0, name: '' }
  let count = 0
  const next = nodes.map((node) => {
    if (!ids.has(node.id) || !canBindVariable(variable, field, node)) return node
    count++
    return { ...node, variableBindings: { ...node.variableBindings, [field]: variableId } }
  })
  return { nodes: next, count, name: variablePath(variable) }
}
