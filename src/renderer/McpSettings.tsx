import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Copy, Check } from 'lucide-react'
import { AgentFavicon, PICKER_AGENTS, useAgentSetup, type PickerAgentId } from './ConnectAgentModal'

/** One line under each tool: how Scobe connects it (mirrors the Connect your agent guide). */
const TOOL_NOTES: Record<string, string> = {
  'claude-code': 'Use Claude Code locally (CLI or desktop)',
  cursor: 'One-click install through a secure tunnel',
  codex: 'Configure the Codex app and CLI in one click',
  copilot: 'GitHub Copilot in VS Code, on this computer',
  opencode: 'Adds Scobe to your OpenCode configuration',
  vscode: 'One-click install or a terminal command',
  antigravity: 'Writes Antigravity’s MCP config for you',
  other: 'Any agent that supports Streamable HTTP'
}

/** A prompt you can paste into any coding agent: it adds the Scobe MCP server itself and checks it works. */
const setupPrompt = (url: string) => `Add an MCP server named "scobe" to this coding tool. It is a local Streamable HTTP server at:

${url}

Use this client's own MCP configuration (user or global scope, not a single project). Keep the name exactly "scobe".

When configuration is complete, verify that it points to the exact URL above and tell me whether this client needs a restart or a new chat before the Scobe tools become available. Once loaded, confirm that the server exposes the get_basic_info tool, and tell me the first thing to ask you: "In Scobe, create a Hello World frame". Scobe must stay open while you use it. If you cannot change MCP configuration from this environment, give me the shortest exact steps for this client instead.`

function CopyButton({ text, label = 'Copy', disabled }: { text: string; label?: string; disabled?: boolean }) {
  const [done, setDone] = useState(false)
  return <button type="button" className="mcp-copy" disabled={disabled} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); window.setTimeout(() => setDone(false), 1400) } catch {}
  }}>{done ? <Check size={15} strokeWidth={2} /> : <Copy size={15} strokeWidth={1.75} />}{done ? 'Copied' : label}</button>
}

/** The second page: one tool's setup steps (the same steps as the Connect your agent popup), right on the page. */
function ToolSetup({ agentId, onBack }: { agentId: PickerAgentId; onBack: () => void }) {
  const tool = PICKER_AGENTS.find(item => item.id === agentId)
  const setup = useAgentSetup(agentId, { onClose: onBack, onDone: () => onBack() })
  // Escape goes back to the list.
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onBack() }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key) }, [onBack])
  return <div className="mcp-setup">
    {/* A small, thin chip: the agent's favicon and name. Hover shows a back arrow; click returns to all tools. */}
    <button type="button" className="mcp-agent-chip" onClick={onBack} title="Back to all coding tools" aria-label={`${tool?.name || 'Agent'} — back to all coding tools`}>
      <span className="mcp-chip-back" aria-hidden><ArrowLeft size={13} strokeWidth={2} /></span>
      {tool?.favicon ? <AgentFavicon src={tool.favicon} fallback={tool.faviconFallback} size={14} /> : <span aria-hidden>⌘</span>}
      <span>{tool?.name}</span>
    </button>
    <div className="mcp-setup-steps">{setup.steps}</div>
    <div className="mcp-setup-foot">
      <span>Keep Scobe open while your agent works on the canvas.</span>
      <button type="button" className="mcp-done" disabled={!setup.ready || setup.busy} onClick={() => void setup.finish()}>Done</button>
    </div>
    {setup.toast}
  </div>
}

/**
 * Settings → MCP: a universal setup prompt, the server address, and "Choose your coding tool". Picking a tool
 * switches the page to that tool's setup steps (no popup); "All coding tools" comes back.
 */
export function McpSettings() {
  const [url, setUrl] = useState('')
  const [agent, setAgent] = useState<PickerAgentId | null>(null)
  useEffect(() => {
    let live = true
    void window.vanta.getAgentMcpLink?.('codex').then(status => { if (live) setUrl(status?.localUrl || '') }).catch(() => {})
    return () => { live = false }
  }, [])
  if (agent) return <ToolSetup agentId={agent} onBack={() => setAgent(null)} />
  const prompt = setupPrompt(url || 'http://127.0.0.1:…/mcp (open Scobe to see the address)')
  return <div className="mcp">
    <section className="mcp-block">
      <h3>Universal prompt</h3>
      <p className="mcp-sub">Paste this into any coding agent. It adds Scobe as an MCP server and checks the connection for you.</p>
      <div className="mcp-prompt">
        <header><span>Setup prompt</span><CopyButton text={prompt} disabled={!url} /></header>
        <pre>{prompt}</pre>
      </div>
    </section>

    <section className="mcp-block">
      <h3>Server address</h3>
      <div className="mcp-address"><code>{url || 'Loading…'}</code><CopyButton text={url} label="Copy URL" disabled={!url} /></div>
      <p className="mcp-sub">A local Streamable HTTP server named <code>scobe</code>. It only runs while Scobe is open.</p>
    </section>

    <section className="mcp-block">
      <h3>Choose your coding tool</h3>
      <div className="mcp-tools">
        {PICKER_AGENTS.map(tool => <button type="button" key={tool.id} className="mcp-tool" onClick={() => setAgent(tool.id as PickerAgentId)}>
          <span className="mcp-tool-icon">{tool.favicon ? <AgentFavicon src={tool.favicon} fallback={tool.faviconFallback} size={22} /> : <span aria-hidden>⌘</span>}</span>
          <span className="mcp-tool-text"><strong>{tool.name}</strong><span>{TOOL_NOTES[tool.id] || 'Guided setup'}</span></span>
          <ChevronRight className="mcp-tool-chevron" size={18} strokeWidth={1.75} />
        </button>)}
      </div>
    </section>

    <p className="mcp-foot">Keep Scobe open while your agent works on the canvas. Your files never leave this computer.</p>
  </div>
}
