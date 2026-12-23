import { createPortal } from 'react-dom'
import { WavingClaudePixels } from './WavingClaudePixels'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { CODING_AGENTS, VANTA_BUILD_PROMPT, type AgentMcpLinkStatus, type CodingAgentId, type McpAgentId } from '../shared/codingAgents'

const EXTRA_AGENTS = [
 {id:'other',name:'Other Agents',domain:''}
] as const
/** Desktop agents Scobe configures directly (no sidebar web app). */
const DESKTOP_AGENTS = [
  { id: 'copilot' as const, name: 'GitHub Copilot', favicon: 'https://github.githubassets.com/favicons/favicon.svg', faviconFallback: 'https://www.google.com/s2/favicons?domain=github.com&sz=32' },
  { id: 'opencode' as const, name: 'OpenCode', favicon: 'https://www.google.com/s2/favicons?domain=opencode.ai&sz=32', faviconFallback: 'https://opencode.ai/favicon.ico' },
  { id: 'vscode' as const, name: 'VS Code', favicon: 'https://code.visualstudio.com/favicon.ico', faviconFallback: 'https://www.google.com/s2/favicons?domain=code.visualstudio.com&sz=32' },
  {
    id: 'antigravity' as const,
    name: 'Antigravity',
    favicon: 'https://www.google.com/s2/favicons?domain=antigravity.google&sz=64',
    faviconFallback: 'https://www.google.com/s2/favicons?domain=google.com&sz=64'
  }
]
export const PICKER_AGENTS = [...CODING_AGENTS.filter(a => a.id !== 'v0'), ...DESKTOP_AGENTS, ...EXTRA_AGENTS.map(a => ({...a, favicon:a.domain ? 'https://www.google.com/s2/favicons?domain='+a.domain+'&sz=32' : '',faviconFallback:''}))]
export type PickerAgentId = McpAgentId | typeof EXTRA_AGENTS[number]['id']
/** Agents Scobe connects on this machine: config written locally, no tunnel. */
const LOCAL_AGENTS: McpAgentId[] = ['codex', 'antigravity', 'vscode', 'opencode', 'copilot']
const EXAMPLE_PROMPTS = [
  'Create a basic Hello World frame in Scobe',
  'Build a simple landing page hero on the Scobe design canvas',
  'Create a mobile app settings screen with auto-layout in Scobe'
] as const

export function AgentFavicon({
  src,
  fallback,
  size = 16
}: {
  src: string
  fallback: string
  size?: number
}) {
  return (
    <img
      className="ca-connect-favicon"
      src={src}
      alt=""
      width={size}
      height={size}
      onError={(event) => {
        event.currentTarget.src = fallback
      }}
    />
  )
}

/**
 * The setup for one agent — state, the numbered steps, the Done footer and the status toast — shared by the
 * Connect your agent popup and Settings → MCP (which shows the steps on its own page, without the popup).
 */
export function useAgentSetup(agentId: PickerAgentId, { active = true, onClose, onDone }: { active?: boolean; onClose?: () => void; onDone?: (agentId: CodingAgentId, openUrl?: string) => void } = {}) {
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(false)
  const [link, setLink] = useState<AgentMcpLinkStatus | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null)

  useEffect(() => { setAdded(false); setToast(null); setLink(null) }, [agentId])

  const manualAgent = EXTRA_AGENTS.some(a => a.id === agentId)
  const backendAgent = agentId as McpAgentId
  const meta = PICKER_AGENTS.find((item) => item.id === agentId) || CODING_AGENTS[0]
  const localCodex = agentId === 'codex'
  const antigravity = agentId === 'antigravity'
  const copilot = agentId === 'copilot'
  const vscode = agentId === 'vscode' || copilot
  const opencode = agentId === 'opencode'
  const localAgent = LOCAL_AGENTS.includes(backendAgent)
  const ready = manualAgent ? true : localAgent ? link?.state === 'connected' : Boolean(link?.publicUrl && (link.tunnelOk !== false || added))



  useEffect(() => {
    if (!active) return
    let cancelled = false
    void window.vanta.getAgentMcpLink?.(manualAgent ? 'codex' : backendAgent).then((status) => {
      if (!cancelled) setLink(status)
    }).catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, agentId])


  const onAdd = async () => {
    if (busy || typeof window.vanta.connectAgentMcp !== 'function') return
    setBusy(true)
    setToast(null)
    try {
      const status = await window.vanta.connectAgentMcp(backendAgent)
      setLink(status)
      if (opencode) {
        setAdded(status.state === 'connected')
        setToast(status.state === 'connected' ? 'Scobe added to OpenCode' : 'Could not configure OpenCode')
        return
      }
      if (vscode) {
        setAdded(status.state === 'connected')
        setToast(status.state === 'connected' ? (copilot ? 'Scobe added to GitHub Copilot in VS Code' : 'Scobe added to VS Code') : 'Could not configure VS Code')
        return
      }
      if (localCodex) { setAdded(status.state === 'connected'); setToast('Scobe configured. Restart Codex and start a local chat.'); return }
      if (antigravity) {
        setAdded(status.state === 'connected')
        setToast(status.state === 'connected' ? 'Scobe added to Antigravity' : 'Could not write the Antigravity config')
        return
      }
      const ok = Boolean(status.publicUrl && status.tunnelOk !== false)
      setAdded(ok || Boolean(status.publicUrl))
      if (status.publicUrl) {
        try {
          await navigator.clipboard.writeText(status.publicUrl)
        } catch {
          /* ignore */
        }
      }
      if (status.deeplinkUrl && typeof window.vanta.openExternal === 'function') {
        void window.vanta.openExternal(status.deeplinkUrl).catch(() => undefined)
      }
      setToast(
        ok
          ? `Scobe MCP live — ${meta.name}`
          : status.publicUrl
            ? 'Tunnel URL ready — verifying…'
            : 'Connect failed'
      )
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Connect failed — try again')
    } finally {
      setBusy(false)
    }
  }

  const copyPrompt = async (text: string) => {
    const instructions = localAgent ? 'Use Scobe MCP to build editable UI on the Scobe canvas. Start with get_basic_info and use auto-layout frames. If Scobe tools are unavailable, explain how to reconnect.' : VANTA_BUILD_PROMPT
    const full = `${instructions}\n\nTask: ${text}`
    try {
      await navigator.clipboard.writeText(full)
      setCopiedPrompt(text)
      window.setTimeout(() => setCopiedPrompt(null), 1400)
    } catch {
      /* ignore */
    }
  }

  const finish = async () => {
    if (!ready) return
    if (localAgent || manualAgent) { onClose?.(); return }
    if (typeof window.vanta.confirmCloudAgentMcp === 'function') {
      try {
        await window.vanta.confirmCloudAgentMcp(backendAgent)
      } catch {
        /* ignore */
      }
    }
    // Cursor: open install-mcp so Scobe is registered under Connectors / MCP.
    onDone?.(backendAgent as CodingAgentId, link?.openUrl || link?.installUrl || undefined)
  }

  const addLabel =
    copilot ? 'Add Scobe to GitHub Copilot' : opencode ? 'Add Scobe to OpenCode' : vscode ? 'Add Scobe to VS Code' : agentId === 'claude-code'
      ? 'Add Scobe to Claude Code'
      : agentId === 'cursor'
        ? 'Add Scobe to Cursor'
        : agentId === 'codex'
          ? 'Add Scobe to Codex'
          : antigravity
            ? 'Add Scobe to Antigravity'
            : 'Add Scobe to v0'

  const steps = (
            <div className="ca-connect-steps" key={agentId}>
              <div className="ca-connect-intro"><span className="agent-dialog-eyebrow">YOUR CANVAS, CONNECTED</span><h3>Build with {meta.name}</h3><p>Give your agent the tools to create and edit directly in Scobe.</p></div>
              <div className="ca-connect-step">
                <span className="ca-connect-check" aria-hidden>
                  ✓
                </span>
                <div>
                  <strong>Keep Scobe open</strong>
                  <p>Your agent uses Scobe’s MCP server to work on the canvas.</p>
                </div>
              </div>
  
              <div className="ca-connect-step">
                <span className={`ca-connect-num${added ? ' is-done' : ''}`}>{added ? '✓' : '2'}</span>
                <div className="ca-connect-step-main">
                  <strong>Connect to {meta.name}</strong>
                  <div className="ca-connect-add-row" style={manualAgent ? { display: 'none' } : undefined}>
                    <span>
                      {agentId === 'cursor'
                        ? 'Starts a public tunnel and registers Scobe so it can show under Connectors / MCP.'
                        : localAgent ? 'Configure the bundled MCP server. No separate download needed.' : `Add Scobe MCP for ${meta.name}.`}
                    </span>
                    <button type="button" className="ca-connect-add-btn" disabled={busy} onClick={() => void onAdd()}>
                      <span>{busy ? 'Connecting…' : (added || (localAgent && ready)) ? 'Configured' : addLabel}</span>
                      {/* Shown only on the Settings page: slides in (and widens the button) on hover. */}
                      <span className="ca-connect-add-arrow" aria-hidden><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg></span>
                    </button>
                  </div>
                  {manualAgent && <div className="ca-connect-manual">
                    <p>Add Scobe in your agent’s MCP settings as a local Streamable HTTP server.</p>
                    <div className="ca-connect-command"><code>{link?.localUrl || 'Loading…'}</code><button type="button" disabled={!link?.localUrl} onClick={async () => {
                      try { await navigator.clipboard.writeText(link!.localUrl!); setToast('Server URL copied') }
                      catch { setToast('Could not copy URL') }
                    }}>Copy URL</button></div>
                    <p>Name the server Scobe and keep Scobe open. Follow your agent’s MCP configuration format. This does not configure it automatically.</p>
                  </div>}
                  {!manualAgent && <details className="ca-connect-advanced"><summary>Manual setup &amp; connection details</summary>
                  {localCodex && <div className="ca-connect-manual">
                    <p>Or add manually with the Codex CLI:</p>
                    <div className="ca-connect-command"><code>{link?.setupSnippet || 'Loading…'}</code>
                      <button type="button" disabled={!link?.setupSnippet} onClick={async () => {
                        try { await navigator.clipboard.writeText(link!.setupSnippet!); setToast('Command copied') }
                        catch { setToast('Could not copy. Select the command and copy manually.') }
                      }}>Copy command</button></div>
                    <p>Keep Scobe open. Restart Codex after setup and use a local chat. Cloud tasks cannot use this local connection.</p>
                    <button type="button" onClick={async () => {
                      try { setLink(await window.vanta.getAgentMcpLink(backendAgent)) }
                      catch { setToast('Could not check configuration') }
                    }}>Check configuration</button>
                  </div>}
                  {opencode && <div className="ca-connect-manual">
                    <p>Adds Scobe to your OpenCode user configuration. Keep Scobe open, restart OpenCode, and start a new conversation.</p>
                    {link?.detail && <p>Configuration: <code>{link.detail}</code></p>}
                    <p>Or merge this into your OpenCode configuration manually:</p>
                    <div className="ca-connect-command"><code>{link?.setupSnippet || 'Loading…'}</code><button type="button" disabled={!link?.setupSnippet} onClick={async () => { try { await navigator.clipboard.writeText(link!.setupSnippet!); setToast('OpenCode configuration copied') } catch { setToast('Could not copy configuration') } }}>Copy config</button></div>
                    <p>Run <code>opencode mcp list</code> to check that Scobe is available. A project configuration can override user settings.</p>
                    <button type="button" className="ca-connect-link" onClick={async () => { try { setLink(await window.vanta.getAgentMcpLink('opencode')) } catch { setToast('Could not check OpenCode configuration') } }}>Check configuration</button>
                  </div>}
                  {vscode && <div className="ca-connect-manual">
                    <p>{copilot ? 'Connects GitHub Copilot in VS Code to your local Scobe canvas.' : 'Adds Scobe to your VS Code user MCP settings.'} Keep Scobe open, then use Copilot Chat in Agent mode and enable the Scobe tools.</p>
                    {copilot && <p>This setup is for Copilot in VS Code on this computer. GitHub.com cloud tasks cannot access this local connection.</p>}
                    {link?.detail && <p>Configuration: <code>{link.detail}</code></p>}
                    <p>Or add it manually in a terminal:</p>
                    <div className="ca-connect-command"><code>{link?.setupSnippet || 'Loading…'}</code><button type="button" disabled={!link?.setupSnippet} onClick={async () => { try { await navigator.clipboard.writeText(link!.setupSnippet!); setToast('Command copied') } catch { setToast('Could not copy command') } }}>Copy</button></div>
                    <p>For a custom or portable VS Code profile, use its install dialog:</p>
                    <button type="button" className="ca-connect-link" disabled={!link?.deeplinkUrl} onClick={() => { if (link?.deeplinkUrl) void window.vanta.openExternal(link.deeplinkUrl).catch(() => setToast('Could not open VS Code. Use the manual command.')) }}>Open VS Code setup</button>
                    <button type="button" className="ca-connect-link" onClick={async () => { try { setLink(await window.vanta.getAgentMcpLink(backendAgent)) } catch { setToast('Could not check VS Code configuration') } }}>Check configuration</button>
                  </div>}
                  {antigravity && <div className="ca-connect-manual">
                    <p>
                      Writes Scobe into Antigravity’s MCP config
                      {link?.detail ? <> (<code>{link.detail.replace(/^.*[\\/]\.gemini[\\/]/, '~/.gemini/')}</code>)</> : null}.
                      Then in Antigravity open … → MCP Servers → Manage MCP Servers and press Refresh.
                    </p>
                    <p>Or paste this into View raw config yourself:</p>
                    <div className="ca-connect-command"><code>{link?.setupSnippet || 'Loading…'}</code>
                      <button type="button" disabled={!link?.setupSnippet} onClick={async () => {
                        try { await navigator.clipboard.writeText(link!.setupSnippet!); setToast('Config copied') }
                        catch { setToast('Could not copy. Select the config and copy manually.') }
                      }}>Copy config</button></div>
                    <p><strong>Stop the approval prompts.</strong> Antigravity asks before every MCP tool call unless a rule allows it. Scobe adds this rule for the Antigravity CLI. In the Antigravity app, add it once under Settings → General → Global Permissions → Allow:</p>
                    <div className="ca-connect-command"><code>{link?.allowRule || 'mcp(scobe/*)'}</code>
                      <button type="button" onClick={async () => {
                        try { await navigator.clipboard.writeText(link?.allowRule || 'mcp(scobe/*)'); setToast('Rule copied') }
                        catch { setToast('Could not copy the rule') }
                      }}>Copy rule</button></div>
                    <p>Keep Scobe open while Antigravity uses it.</p>
                    <button type="button" onClick={async () => {
                      try { setLink(await window.vanta.getAgentMcpLink(backendAgent)) }
                      catch { setToast('Could not check configuration') }
                    }}>Check configuration</button>
                  </div>}
                  </details>}
                  {!manualAgent && link?.publicUrl && (
                    <p className="ca-connect-hint">
                      Live tunnel: <code>{link.publicUrl}</code>
                      {link.tunnelOk === false ? ' (waiting for tunnel…)' : ''}
                    </p>
                  )}
                  {!localAgent && !manualAgent && !link?.publicUrl && added && (
                    <p className="ca-connect-hint">Tunnel failed — click Connect again.</p>
                  )}
                </div>
              </div>
  
              <div className="ca-connect-step">
                <span className="ca-connect-num">3</span>
                <div className="ca-connect-step-main">
                  <strong>Run your first prompt</strong>
                  <p>
                    {agentId === 'cursor'
                      ? 'Enable Scobe in your agent, then paste a prompt:'
                      : `After enabling Scobe MCP, run one of these in ${meta.name}:`}
                  </p>
                  <div className="ca-connect-prompts">
                    {EXAMPLE_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="ca-connect-prompt"
                        onClick={() => void copyPrompt(prompt)}
                      >
                        <span className="ca-connect-prompt-copy" aria-hidden>
                          {copiedPrompt === prompt ? '✓' : '⧉'}
                        </span>
                        <span>{prompt}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
  )
  const foot = (
          <div className="ca-connect-foot">
            <span className="ca-connect-learn">
              {localAgent ? `Keep Scobe open while using ${meta.name}.` : 'Connect Scobe to your preferred agent.'}
            </span>
            <button
              type="button"
              className="ca-connect-done"
              disabled={!ready || busy}
              onClick={() => void finish()}
            >
              Done
            </button>
          </div>
  
  )
  const toastNode = toast ? (
          <div className="ca-connect-toast" role="status">
            <strong>{toast}</strong>
            <span>
              {agentId === 'cursor'
                ? 'Next: Install page → then enable scobe under Connectors / MCP'
                : opencode ? 'Next: restart OpenCode, then start a new conversation with Scobe tools' : vscode ? 'Next: VS Code → Copilot Chat → Agent mode → enable Scobe tools' : antigravity
                  ? 'Next: Antigravity → MCP Servers → Refresh, then start a new chat'
                  : 'Confirm in the agent, then continue'}
            </span>
          </div>
  ) : null
  return { steps, foot, toast: toastNode, ready, busy, finish }
}

export function ConnectAgentModal({
  open,
  initialAgentId = 'codex',
  onClose,
  onDone
}: {
  open: boolean
  /** Any agent in the picker (Settings → MCP opens it on a specific tool). */
  initialAgentId?: PickerAgentId
  onClose: () => void
  /** Called when user finishes setup — unlocks the coding agent browser. */
  onDone: (agentId: CodingAgentId, openUrl?: string) => void
}) {
  const [agentId, setAgentId] = useState<PickerAgentId>(initialAgentId)
  const panel = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const setup = useAgentSetup(agentId, { active: open, onClose, onDone })

  useEffect(() => {
    if (!open) return
    setAgentId(initialAgentId)
  }, [open, initialAgentId])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose() }
      if (event.key !== 'Tab') return
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary') || []).filter(node => node.getClientRects().length > 0)
      const first = controls[0], last = controls[controls.length - 1]
      if (!first) return
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); previous?.focus() }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
    {open && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="ca-connect-backdrop"
      data-chrome-overlay=""
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <motion.div ref={panel} tabIndex={-1} initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 5, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 3, scale: 0.995 }}
        transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }} className="ca-connect-modal ca-connect-guide" role="dialog" aria-modal="true" aria-labelledby="ca-connect-title">
        <button type="button" className="ca-connect-x ca-connect-guide-close" onClick={onClose} aria-label="Close">×</button>
        <div className="ca-connect-body">
          <nav className="ca-connect-agents" aria-label="Coding agents">
            <div className="ca-connect-nav-heading"><span className="agent-dialog-eyebrow">SCOBE MCP</span><h2 id="ca-connect-title">Connect your<br />agent</h2><p>Your tools. Your canvas.</p></div>
            {PICKER_AGENTS.map((agent) => (
              <button
                aria-pressed={agentId === agent.id}
                key={agent.id}
                type="button"
                className={`ca-connect-agent${agentId === agent.id ? ' is-active' : ''}`}
                onClick={() => setAgentId(agent.id)}
              >
                {agent.favicon ? <AgentFavicon src={agent.favicon} fallback={agent.faviconFallback} /> : <span aria-hidden>⌘</span>}
                <span>{agent.name}</span>
              </button>
            ))}
          </nav>
          <div className="ca-connect-content">
            <div className="ca-connect-preview"><WavingClaudePixels withCursor /><span className="ca-connect-preview-caption">FROM PROMPT TO CANVAS</span></div>
          {setup.steps}
        </div>
          </div>
        {setup.foot}
      </motion.div>
      {setup.toast}
    </motion.div>}
    </AnimatePresence>, document.body
  )
}
