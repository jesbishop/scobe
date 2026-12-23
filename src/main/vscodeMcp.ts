import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser'
import type { AgentMcpLinkStatus } from '../shared/codingAgents'

export function vscodeConfigPath(): string {
  const root = process.platform === 'win32' ? process.env.APPDATA || join(homedir(), 'AppData', 'Roaming')
    : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support')
      : process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
  return join(root, 'Code', 'User', 'mcp.json')
}

export function editVscodeMcpConfig(text: string, url: string, remove = false): string {
  const errors: ParseError[] = []
  const doc = parse(text, errors, { allowTrailingComma: true, allowEmptyContent: true }) || {}
  if (errors.length || typeof doc !== 'object' || Array.isArray(doc) || (doc.servers != null && (typeof doc.servers !== 'object' || Array.isArray(doc.servers)))) throw Error('VS Code MCP configuration is invalid. Correct mcp.json in VS Code, then try again. Existing settings were preserved.')
  if (remove && doc.servers?.scobe?.url !== url) return text
  if (!remove && doc.servers?.scobe?.type === 'http' && doc.servers.scobe.url === url) return text
  return applyEdits(text.trim() ? text : '{}', modify(text.trim() ? text : '{}', ['servers', 'scobe'], remove ? undefined : { type: 'http', url }, { formattingOptions: { insertSpaces: true, tabSize: 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } }))
}

export function vscodeMcpStatus(url: string, agentId: 'vscode' | 'copilot' = 'vscode'): AgentMcpLinkStatus {
  const path = vscodeConfigPath()
  let configured = false
  try { const doc = parse(readFileSync(path, 'utf8')); configured = doc?.servers?.scobe?.type === 'http' && doc.servers.scobe.url === url } catch { /* Not installed yet. */ }
  const configuration = { name: 'scobe', type: 'http', url }
  return { agentId, state: configured ? 'connected' : 'off', localUrl: url, detail: path,
    setupSnippet: `code --add-mcp '${JSON.stringify(configuration)}'`,
    deeplinkUrl: `vscode:mcp/install?${encodeURIComponent(JSON.stringify(configuration))}` }
}

export function configureVscodeMcp(url: string, remove = false, agentId: 'vscode' | 'copilot' = 'vscode'): AgentMcpLinkStatus {
  const path = vscodeConfigPath(), before = existsSync(path) ? readFileSync(path, 'utf8') : '{}'
  const after = editVscodeMcpConfig(before, url, remove)
  if (before !== after) {
    mkdirSync(dirname(path), { recursive: true })
    if (existsSync(path)) writeFileSync(`${path}.scobe-backup-${Date.now()}`, before, { encoding: 'utf8', mode: 0o600 })
    writeFileSync(path, after, { encoding: 'utf8', mode: 0o600 })
  }
  return vscodeMcpStatus(url, agentId)
}
