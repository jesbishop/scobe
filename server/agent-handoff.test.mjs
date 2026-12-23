import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAgentPrompt, agentDeepLink, agentCommand, AGENT_TARGETS } from '../src/shared/agentHandoff.ts'

const handoff = {
  repo: 'jesbishop/keepr',
  frame: { browserId: 'tab-1', title: 'Keepr — Library', url: 'http://localhost:5173/library', path: '/library', width: 1280, height: 800 },
  designNodeId: 'node-9',
  edits: ['`.hero h1`: color #111111 → #2F6FE0'],
  mcpUrl: 'http://127.0.0.1:29980/mcp'
}

test('the prompt names the repo, the live browser, the design, the edits and the MCP fallback', () => {
  const prompt = buildAgentPrompt(handoff)
  assert.match(prompt, /^Run this in your jesbishop\/keepr checkout/)
  assert.match(prompt, /get_design_guide/)
  assert.match(prompt, /scobe-canvas skill/)
  assert.match(prompt, /browser tab-1/)
  assert.match(prompt, /render_node it/)
  assert.match(prompt, /\.hero h1`: color #111111 → #2F6FE0/)
  assert.match(prompt, /claude mcp add --transport http scobe http:\/\/127\.0\.0\.1:29980\/mcp/)
})

test('without edits the agent asks what to change', () => {
  assert.match(buildAgentPrompt({ ...handoff, edits: [] }), /ask me what to change/)
})

test('each app gets its documented deep link with the prompt encoded', () => {
  const prompt = 'Fix & ship'
  assert.equal(agentDeepLink('claude-app', prompt, 'C:\\repo'), 'claude://code/new?q=Fix%20%26%20ship&folder=C%3A%5Crepo')
  assert.equal(agentDeepLink('claude-vscode', prompt), 'vscode://anthropic.claude-code/open?prompt=Fix%20%26%20ship')
  assert.equal(agentDeepLink('codex-app', prompt), 'codex://new?prompt=Fix%20%26%20ship')
  assert.equal(agentDeepLink('cursor-app', prompt), 'cursor://anysphere.cursor-deeplink/prompt?text=Fix%20%26%20ship')
  assert.equal(agentDeepLink('codex-terminal', prompt), null)
  assert.equal(AGENT_TARGETS.length, 8)
})

test('terminal commands read the prompt from a file and quote paths', () => {
  assert.equal(agentCommand('claude', "C:\\p\\it's.md", 'C:\\repo'), "Set-Location 'C:\\repo'; claude (Get-Content -Raw 'C:\\p\\it''s.md')")
  assert.equal(agentCommand('cursor', 'p.md'), "cursor-agent (Get-Content -Raw 'p.md')")
})
