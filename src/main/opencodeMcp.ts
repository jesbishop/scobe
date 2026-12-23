import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser'
import type { AgentMcpLinkStatus } from '../shared/codingAgents'

export function opencodeConfigPath(): string {
  const root = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'opencode')
  const commented = join(root, 'opencode.jsonc')
  return existsSync(commented) ? commented : join(root, 'opencode.json')
}

export function editOpencodeMcpConfig(text: string, url: string, remove = false): string {
  const errors: ParseError[] = []
  const parsed = parse(text, errors, { allowTrailingComma: true, allowEmptyContent: true })
  const doc = parsed === undefined ? {} : parsed
  if (errors.length || !doc || typeof doc !== 'object' || Array.isArray(doc) || (doc.mcp != null && (typeof doc.mcp !== 'object' || Array.isArray(doc.mcp)))) throw Error('OpenCode configuration is invalid. Correct opencode.json or opencode.jsonc, then try again. Existing settings were preserved.')
  if (remove && doc.mcp?.scobe?.url !== url) return text
  const server = { type: 'remote', url, enabled: true, oauth: false }
  if (!remove && Object.entries(server).every(([key, value]) => doc.mcp?.scobe?.[key] === value)) return text
  const input = text.trim() ? text : '{}'
  return applyEdits(input, modify(input, ['mcp', 'scobe'], remove ? undefined : server, { formattingOptions: { insertSpaces: true, tabSize: 2, eol: text.includes('\r\n') ? '\r\n' : '\n' } }))
}

export function opencodeMcpStatus(url: string): AgentMcpLinkStatus {
  const path = opencodeConfigPath()
  let configured = false
  try { const server = parse(readFileSync(path, 'utf8'))?.mcp?.scobe; configured = server?.type === 'remote' && server.url === url && server.enabled !== false } catch { /* No configuration yet. */ }
  return { agentId: 'opencode', state: configured ? 'connected' : 'off', localUrl: url, detail: path,
    setupSnippet: JSON.stringify({ mcp: { scobe: { type: 'remote', url, enabled: true, oauth: false } } }, null, 2) }
}

export function configureOpencodeMcp(url: string, remove = false): AgentMcpLinkStatus {
  const path = opencodeConfigPath(), before = existsSync(path) ? readFileSync(path, 'utf8') : '{}'
  const after = editOpencodeMcpConfig(before, url, remove)
  if (after !== before) {
    mkdirSync(dirname(path), { recursive: true })
    if (existsSync(path)) writeFileSync(`${path}.scobe-backup-${Date.now()}`, before, { encoding: 'utf8', mode: 0o600 })
    writeFileSync(path, after, { encoding: 'utf8', mode: 0o600 })
  }
  return opencodeMcpStatus(url)
}
