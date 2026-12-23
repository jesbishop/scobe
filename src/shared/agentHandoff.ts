/**
 * "Open in Claude Code / Codex / Cursor": a prompt that hands a live page on the Scobe canvas to a
 * coding agent, and the places it can be opened. The agent works through Scobe's MCP server, so it
 * can see the page, read the design edits made on the canvas, and drive the live browser itself.
 */
export type AgentTarget =
  | 'claude-app' | 'claude-terminal' | 'claude-vscode' | 'claude-web'
  | 'codex-app' | 'codex-terminal'
  | 'cursor-app' | 'cursor-terminal'
  | 'copy'

export type AgentTargetInfo = { id: AgentTarget; agent: 'claude' | 'codex' | 'cursor'; label: string; detail: string }

export const AGENT_TARGETS: AgentTargetInfo[] = [
  { id: 'claude-app', agent: 'claude', label: 'Claude app', detail: 'A new session in its Code tab, prompt filled in' },
  { id: 'claude-terminal', agent: 'claude', label: 'Terminal', detail: 'Starts claude in Terminal; the command is copied too' },
  { id: 'claude-vscode', agent: 'claude', label: 'VS Code', detail: 'Claude Code’s panel in VS Code, prompt filled in' },
  { id: 'claude-web', agent: 'claude', label: 'Web', detail: 'A session on claude.ai/code, in a new tab; the prompt is copied' },
  { id: 'codex-app', agent: 'codex', label: 'Codex app', detail: 'A new thread in the Codex app, prompt filled in' },
  { id: 'codex-terminal', agent: 'codex', label: 'Terminal', detail: 'Copies a codex command to run in your checkout' },
  { id: 'cursor-app', agent: 'cursor', label: 'Cursor app', detail: 'Cursor’s agent chat, prompt filled in' },
  { id: 'cursor-terminal', agent: 'cursor', label: 'Terminal', detail: 'Copies an agent command to run in your checkout' }
]
export const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor' } as const

export type AgentHandoff = {
  /** owner/name, or a folder name for a local codebase. */
  repo: string
  /** A local folder for the checkout, when Scobe knows it. */
  folder?: string
  frame: { browserId: string; title: string; url: string; path: string; width: number; height: number }
  /** The design version of the page on the canvas, if one has been captured. */
  designNodeId?: string
  /** Canvas edits not yet in code: one line each (selector and what changed). */
  edits: string[]
  mcpUrl: string
}

/** The skill Scobe installs for agents that support skills; the prompt points at it. */
export const SCOBE_SKILL_NAME = 'scobe-canvas'

/**
 * Hand the current page design to an agent and ask it to invent the next screen(s) in the flow
 * (checkout, empty state, settings, …) as progressive prototypes on the Scobe canvas.
 */
export function buildExpandFlowPrompt(input: AgentHandoff & { productName?: string }): string {
  const { repo, frame, designNodeId, edits, mcpUrl, productName } = input
  const name = productName || repo
  const lines: string[] = []
  lines.push(`Expand the product flow for ${name} on the Scobe canvas. Run this from your ${repo} checkout when you need the codebase; the design work happens in Scobe.`)
  lines.push('')
  lines.push(
    `Use the Scobe MCP. First call get_design_guide (and get_tokens if the file already has a system). ` +
    `Then list_browsers and find browser ${frame.browserId}: "${frame.title}" at ${frame.path} (${frame.url}), ${frame.width}×${frame.height}. ` +
    `Screenshot that browserId. ` +
    (designNodeId
      ? `Its design on the canvas is node ${designNodeId}: render_node it and read get_tree_summary / get_node_info so you match its type, color, spacing and voice.`
      : `Match the live page’s type, color, spacing and voice from the screenshot.`)
  )
  lines.push('')
  if (edits.length) {
    lines.push('Pending canvas edits on this page (treat them as part of the design direction):')
    for (const edit of edits.slice(0, 24)) lines.push(`- ${edit}`)
    if (edits.length > 24) lines.push(`- …and ${edits.length - 24} more`)
    lines.push('')
  }
  lines.push(
    'Propose 2–4 next screens that naturally follow this one in the product flow (for example: detail, empty state, checkout, success, settings — pick what fits).'
  )
  lines.push('')
  lines.push(
    'Expand flow has two deliverables that work together:'
  )
  lines.push(
    '1) MAIN PAGE (clickable product): update_prototype on THIS source browserId so the main frame becomes a multi-view app. ' +
    'Users must click through the whole flow inside that one frame (landing CTAs, nav, buttons → studio / empty / checkout / success, etc.). ' +
    'Keep brand, type and accent. Real copy. Working in-page navigation between views — not separate windows for the primary experience.'
  )
  lines.push(
    '2) SIDE LAYOUT (Record-flow style): also create_prototype each step as its own frame (shell → update_prototype section by section). ' +
    'Then call layout_browser_flow with sourceBrowserId = this main browserId and stepBrowserIds in order (optional labels rename each step). ' +
    'That places the step screens in a row to the right of the main page — no arrows — a map of the flow, while clicking still happens on the main screen.'
  )
  lines.push('')
  lines.push(
    'Prefer create_prototype / update_prototype / layout_browser_flow over static design frames. ' +
    'When done, screenshot the main browserId, click through the flow there, screenshot the laid-out steps, and briefly name the flow.'
  )
  lines.push('')
  lines.push(`No Scobe tools here? Scobe must be open. Add the HTTP MCP server "scobe" at ${mcpUrl} (for Claude Code: claude mcp add --transport http scobe ${mcpUrl}), then call get_design_guide.`)
  return lines.join('\n')
}

export function buildAgentPrompt(input: AgentHandoff): string {
  const { repo, frame, designNodeId, edits, mcpUrl } = input
  const lines: string[] = []
  lines.push(`Run this in your ${repo} checkout (cd into it first); if this folder isn't one, ask me where it is.`)
  lines.push('')
  lines.push(
    `Use the Scobe MCP to work on this page with me on the Scobe canvas. First call get_design_guide for the workflow (Scobe's ${SCOBE_SKILL_NAME} skill has the same, when you have it). ` +
    `Then call list_browsers and find browser ${frame.browserId}: the live page "${frame.title}" at ${frame.path} (${frame.url}), shown at ${frame.width}×${frame.height}. ` +
    `Call screenshot with that browserId to see the page as it runs now.` +
    (designNodeId ? ` Its design on the canvas is node ${designNodeId}: render_node it to see the design (the visual target, never an asset to paste in), and get_tree_summary / get_node_info on it for exact values.` : '')
  )
  lines.push('')
  if (edits.length) {
    lines.push('Design edits made on the canvas that aren\'t in the code yet:')
    for (const edit of edits.slice(0, 40)) lines.push(`- ${edit}`)
    if (edits.length > 40) lines.push(`- …and ${edits.length - 40} more (get_node_info on the design shows them all)`)
    lines.push('')
    lines.push('Make those changes in this codebase on a new branch, and commit before you change anything else.')
  } else {
    lines.push('There are no canvas edits for this page yet, so ask me what to change, then make it on a new branch.')
  }
  lines.push('')
  lines.push(
    'Then make it right for this codebase: its components, styles and tokens, its formatter and lint, its real data in place of anything canvas-only. ' +
    'What matters is getting the design right: when it builds, reload the page in Scobe (navigate browser ' + frame.browserId + ' to its URL), screenshot it' +
    (designNodeId ? ' and compare against render_node of the design' : '') + ', and fix what differs. Say in your answer which branch and commits you made.'
  )
  lines.push('')
  lines.push(
    'You can work on the canvas directly the whole time: navigate, click, type_text, scroll and press_key drive the live browsers; ' +
    'snapshot_browser_to_frame brings a region of a page onto the canvas as editable layers; create_prototype builds a new screen as a clickable prototype. Do not use chat-thread or other canvas tools for this.'
  )
  lines.push('')
  lines.push(`No Scobe tools here? Scobe must be open. Add the HTTP MCP server "scobe" at ${mcpUrl} (for Claude Code: claude mcp add --transport http scobe ${mcpUrl}), then call get_design_guide.`)
  return lines.join('\n')
}

/** A PowerShell command that starts an agent CLI with the prompt read from a file (no quoting trouble). */
export function agentCommand(agent: 'claude' | 'codex' | 'cursor', promptFile: string, folder?: string): string {
  const bin = agent === 'claude' ? 'claude' : agent === 'codex' ? 'codex' : 'cursor-agent'
  const quoted = (value: string) => `'${value.replace(/'/g, "''")}'`
  return `${folder ? `Set-Location ${quoted(folder)}; ` : ''}${bin} (Get-Content -Raw ${quoted(promptFile)})`
}

/** The deep link that opens an app with the prompt filled in, or null for targets that aren't links. */
export function agentDeepLink(target: AgentTarget, prompt: string, folder?: string): string | null {
  const q = encodeURIComponent
  if (target === 'claude-app') return `claude://code/new?q=${q(prompt.slice(0, 13500))}${folder ? `&folder=${q(folder)}` : ''}`
  if (target === 'claude-vscode') return `vscode://anthropic.claude-code/open?prompt=${q(prompt)}`
  if (target === 'codex-app') return `codex://new?prompt=${q(prompt)}${folder ? `&path=${q(folder)}` : ''}`
  if (target === 'cursor-app') return `cursor://anysphere.cursor-deeplink/prompt?text=${q(prompt.slice(0, 7000))}`
  if (target === 'claude-web') return 'https://claude.ai/code'
  return null
}
