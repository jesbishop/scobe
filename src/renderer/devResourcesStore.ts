/** Ready-for-development marks + Code Connect paths (per file). */

export const DEV_RESOURCES_EVENT = 'scobe:dev-resources'

export type CodeConnectLink = {
  nodeId: string
  /** Import path or component identifier in code, e.g. `@/components/Button` */
  path: string
  /** Optional language hint */
  language?: 'react' | 'vue' | 'svelte' | 'web' | 'swift' | 'kotlin'
  updatedAt: number
}

type FileDevResources = {
  readyIds: string[]
  codeConnect: CodeConnectLink[]
}

type Store = Record<string, FileDevResources>

function key(fileId: string) {
  return `scobe:dev-resources:${fileId || 'default'}`
}

function empty(): FileDevResources {
  return { readyIds: [], codeConnect: [] }
}

export function readDevResources(fileId: string): FileDevResources {
  try {
    const raw = localStorage.getItem(key(fileId))
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as Partial<FileDevResources>
    return {
      readyIds: Array.isArray(parsed.readyIds) ? parsed.readyIds.map(String) : [],
      codeConnect: Array.isArray(parsed.codeConnect)
        ? parsed.codeConnect.filter((item) => item && typeof item.nodeId === 'string' && typeof item.path === 'string')
        : []
    }
  } catch {
    return empty()
  }
}

function write(fileId: string, next: FileDevResources) {
  localStorage.setItem(key(fileId), JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(DEV_RESOURCES_EVENT, { detail: { fileId, ...next } }))
}

export function isReadyForDev(fileId: string, nodeId: string): boolean {
  return readDevResources(fileId).readyIds.includes(nodeId)
}

export function setReadyForDev(fileId: string, nodeId: string, ready: boolean): void {
  const current = readDevResources(fileId)
  const readyIds = ready
    ? current.readyIds.includes(nodeId)
      ? current.readyIds
      : [...current.readyIds, nodeId]
    : current.readyIds.filter((id) => id !== nodeId)
  write(fileId, { ...current, readyIds })
}

export function toggleReadyForDev(fileId: string, nodeId: string): boolean {
  const next = !isReadyForDev(fileId, nodeId)
  setReadyForDev(fileId, nodeId, next)
  return next
}

export function getCodeConnect(fileId: string, nodeId: string): CodeConnectLink | undefined {
  return readDevResources(fileId).codeConnect.find((item) => item.nodeId === nodeId)
}

export function setCodeConnect(
  fileId: string,
  nodeId: string,
  path: string,
  language?: CodeConnectLink['language']
): void {
  const current = readDevResources(fileId)
  const trimmed = path.trim()
  const without = current.codeConnect.filter((item) => item.nodeId !== nodeId)
  const codeConnect = trimmed
    ? [...without, { nodeId, path: trimmed, language, updatedAt: Date.now() }]
    : without
  write(fileId, { ...current, codeConnect })
}

export function clearCodeConnect(fileId: string, nodeId: string): void {
  setCodeConnect(fileId, nodeId, '')
}

export type DevInspectPrefs = {
  language: 'css' | 'tailwind' | 'react'
  unit: 'px' | 'rem'
}

export function readDevInspectPrefs(): DevInspectPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem('scobe:dev-inspect-prefs') || '{}') as Partial<DevInspectPrefs>
    return {
      language: raw.language === 'tailwind' || raw.language === 'react' ? raw.language : 'css',
      unit: raw.unit === 'rem' ? 'rem' : 'px'
    }
  } catch {
    return { language: 'css', unit: 'px' }
  }
}

export function writeDevInspectPrefs(prefs: Partial<DevInspectPrefs>): DevInspectPrefs {
  const next = { ...readDevInspectPrefs(), ...prefs }
  localStorage.setItem('scobe:dev-inspect-prefs', JSON.stringify(next))
  window.dispatchEvent(new CustomEvent('scobe:dev-inspect-prefs', { detail: next }))
  return next
}

/** Prompt builders for agent handoff / Scobe MCP. */
export function buildSelectionHandoffPrompt(input: {
  fileName: string
  nodeName: string
  nodeType: string
  size: string
  code: string
  codeConnectPath?: string
  ready?: boolean
}): string {
  const lines = [
    `Implement this Scobe design selection in code.`,
    ``,
    `File: ${input.fileName}`,
    `Layer: ${input.nodeName} (${input.nodeType})`,
    `Size: ${input.size}`,
    input.ready ? `Status: Ready for development` : null,
    input.codeConnectPath ? `Code Connect: ${input.codeConnectPath}` : null,
    ``,
    `Specs / generated code:`,
    '```',
    input.code || '(no code generated)',
    '```',
    ``,
    `Use the project's existing components and design tokens when possible.`,
    `If you need to push UI back into Scobe, use Scobe MCP tools only (get_basic_info → create_artboard / add_design_* → finish_working_on_nodes). Do not use Cursor canvas tools.`
  ]
  return lines.filter((line) => line != null).join('\n')
}

export function buildSendToScobePrompt(): string {
  return [
    `Please send / rebuild this UI in Scobe using Scobe MCP tools only.`,
    `Do NOT use Cursor canvas, read-canvas, or write-canvas.`,
    `Workflow: get_design_guide + get_tokens → get_basic_info → create_artboard / add_design_frame → add_design_* → set_layout / update_styles → render_node → finish_working_on_nodes.`,
    `If Scobe MCP is missing, stop and tell me.`
  ].join(' ')
}

export const DEV_SEND_AGENT_EVENT = 'scobe:dev-send-agent'

export type DevSendAgentDetail = {
  agentId: 'cursor' | 'claude-code' | 'codex' | 'v0'
  prompt: string
  openAgent?: boolean
}
