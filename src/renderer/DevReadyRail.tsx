import { useEffect, useMemo, useState } from 'react'
import { Code2, Diamond, Link2, Sparkles } from 'lucide-react'
import type { DesignNode } from '../shared/types'
import { CODING_AGENTS, type CodingAgentId } from '../shared/codingAgents'
import {
  DEV_RESOURCES_EVENT,
  DEV_SEND_AGENT_EVENT,
  buildSelectionHandoffPrompt,
  buildSendToScobePrompt,
  readDevResources,
  type DevSendAgentDetail
} from './devResourcesStore'
import { layerCode, nodesToReact } from './codeExport'
import { resolveWorldRect } from '../shared/layoutEngine'
import { readDevMode, DEV_MODE_EVENT } from './devModeStore'

/**
 * Left-rail "Ready for development" list — shown only in Dev Mode on the File tab.
 * Click a row to select that layer; send to an agent from the row menu.
 */
export function DevReadyRail({
  fileId,
  fileName,
  nodes,
  onSelectLayer
}: {
  fileId: string
  fileName: string
  nodes: DesignNode[]
  onSelectLayer: (id: string, additive?: boolean) => void
}) {
  const [devMode, setDevMode] = useState(readDevMode)
  const [resources, setResources] = useState(() => readDevResources(fileId))
  const [agentMenu, setAgentMenu] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    const syncDev = (event: Event) => setDevMode(Boolean((event as CustomEvent<{ on: boolean }>).detail?.on))
    window.addEventListener(DEV_MODE_EVENT, syncDev)
    return () => window.removeEventListener(DEV_MODE_EVENT, syncDev)
  }, [])

  useEffect(() => {
    setResources(readDevResources(fileId))
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ fileId?: string }>).detail
      if (detail?.fileId && detail.fileId !== fileId) return
      setResources(readDevResources(fileId))
    }
    window.addEventListener(DEV_RESOURCES_EVENT, sync)
    return () => window.removeEventListener(DEV_RESOURCES_EVENT, sync)
  }, [fileId])

  const readyNodes = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]))
    return resources.readyIds.map((id) => byId.get(id)).filter(Boolean) as DesignNode[]
  }, [nodes, resources.readyIds])

  const codeConnected = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]))
    return resources.codeConnect
      .map((link) => ({ link, node: byId.get(link.nodeId) }))
      .filter((item): item is { link: (typeof resources.codeConnect)[0]; node: DesignNode } => Boolean(item.node))
  }, [nodes, resources.codeConnect])

  if (!devMode) return null

  const flash = (key: string) => {
    setCopied(key)
    window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1400)
  }

  const promptFor = (node: DesignNode) => {
    const world = resolveWorldRect(node, nodes)
    const link = resources.codeConnect.find((item) => item.nodeId === node.id)
    const { decls, tailwind } = layerCode(node, nodes)
    const code = decls.map(([prop, value]) => `${prop}: ${value};`).join('\n') || tailwind.join(' ') || nodesToReact([node], nodes, { tailwind: false })
    return buildSelectionHandoffPrompt({
      fileName,
      nodeName: node.name || node.type,
      nodeType: node.type,
      size: `${Math.round(world.width)} × ${Math.round(world.height)}`,
      code,
      codeConnectPath: link?.path,
      ready: true
    })
  }

  const sendToAgent = (agentId: CodingAgentId, prompt: string, openAgent = true) => {
    const detail: DevSendAgentDetail = { agentId, prompt, openAgent }
    window.dispatchEvent(new CustomEvent(DEV_SEND_AGENT_EVENT, { detail }))
    void navigator.clipboard.writeText(prompt).catch(() => undefined)
    flash(`sent-${agentId}`)
    setAgentMenu(null)
  }

  return (
    <div className="dev-ready-rail">
      <div className="dev-ready-rail-head">
        <Sparkles size={13} />
        <span>Ready for development</span>
        <b>{readyNodes.length}</b>
      </div>

      {readyNodes.length === 0 ? (
        <p className="dev-ready-empty">Mark frames or components as ready in the Inspect panel to collect them here.</p>
      ) : (
        <ul className="dev-ready-list">
          {readyNodes.map((node) => {
            const link = resources.codeConnect.find((item) => item.nodeId === node.id)
            const isComponent = Boolean(node.componentDefinition || node.componentInstance)
            return (
              <li key={node.id} className="dev-ready-row">
                <button type="button" className="dev-ready-select" onClick={() => onSelectLayer(node.id)} title={node.name || node.type}>
                  {isComponent ? <Diamond size={12} /> : <Code2 size={12} />}
                  <span>{node.name || node.type}</span>
                  {link ? <span className="dev-ready-link-icon" title={link.path}><Link2 size={11} /></span> : null}
                </button>
                <div className="dev-ready-actions">
                  <button
                    type="button"
                    className="dev-ready-mini"
                    title="Copy handoff prompt"
                    onClick={() => {
                      void navigator.clipboard.writeText(promptFor(node)).then(() => flash(node.id)).catch(() => undefined)
                    }}
                  >
                    {copied === node.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    className={`dev-ready-mini${agentMenu === node.id ? ' is-on' : ''}`}
                    title="Send to agent"
                    onClick={() => setAgentMenu((current) => (current === node.id ? null : node.id))}
                  >
                    Agent
                  </button>
                  {agentMenu === node.id ? (
                    <div className="dev-ready-agent-menu" role="menu">
                      {CODING_AGENTS.map((agent) => (
                        <button
                          key={agent.id}
                          type="button"
                          role="menuitem"
                          onClick={() => sendToAgent(agent.id, promptFor(node))}
                        >
                          <img src={agent.favicon} alt="" width={14} height={14} onError={(event) => { (event.target as HTMLImageElement).src = agent.faviconFallback }} />
                          {agent.name}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {codeConnected.length > 0 ? (
        <div className="dev-ready-connect">
          <div className="dev-ready-rail-head is-sub">
            <Link2 size={12} />
            <span>Code Connect</span>
          </div>
          <ul className="dev-ready-list">
            {codeConnected.map(({ node, link }) => (
              <li key={link.nodeId} className="dev-ready-row">
                <button type="button" className="dev-ready-select" onClick={() => onSelectLayer(node.id)}>
                  <Diamond size={12} />
                  <span>{node.name || node.type}</span>
                </button>
                <code className="dev-ready-path" title={link.path}>{link.path}</code>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="dev-ready-scobe">
        <p>Tell any connected agent to send UI into this file via Scobe MCP.</p>
        <button
          type="button"
          className="dev-ready-scobe-btn"
          onClick={() => {
            const prompt = buildSendToScobePrompt()
            void navigator.clipboard.writeText(prompt).then(() => flash('scobe')).catch(() => undefined)
          }}
        >
          {copied === 'scobe' ? 'Copied prompt' : 'Copy “send to Scobe” prompt'}
        </button>
      </div>
    </div>
  )
}
