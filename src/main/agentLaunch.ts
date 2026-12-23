import { app, clipboard, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { AGENT_TARGETS, SCOBE_SKILL_NAME, agentCommand, agentDeepLink, type AgentTarget } from '../shared/agentHandoff'
import { DESIGN_GUIDE } from '../shared/designGuide'

const MARKER = '<!-- installed by Scobe; edits are replaced when Scobe updates it -->'

/** The scobe-canvas skill: the same workflow as get_design_guide, for agents that load skills. */
function skillText(mcpUrl: string) {
  return `---
name: ${SCOBE_SKILL_NAME}
description: Work with the Scobe design canvas over its MCP server — implement a canvas page's design edits in code, drive the live browsers on the canvas, and build new screens as clickable prototypes. Use when a prompt mentions Scobe, a Scobe browser id, or the Scobe MCP.
---
${MARKER}

# Working with the Scobe canvas

Scobe is a desktop design canvas with live browsers on it. Its MCP server (HTTP, ${mcpUrl}, available while Scobe is open) is how you see and change it.

## Implementing a canvas page in code
1. get_design_guide, then list_browsers to find the page's browserId.
2. screenshot the browser to see it running; render_node the page's design node (if one is named) to see the target. get_tree_summary / get_node_info give exact colors, sizes and text.
3. Make the change in the codebase on a new branch, in its own components, tokens and conventions. Commit before anything else.
4. Reload the page in Scobe (navigate the browser to its URL), screenshot, compare with the design, fix what differs.
5. Report the branch and commits.

## Driving live browsers
navigate, screenshot (gives click coordinates), click, type_text, scroll, press_key. snapshot_browser_to_frame turns a page region into editable canvas layers.

## New screens
Prototypes open as repository pages (same toolbar as imported repos: live/design, snapshot, device sizes, compare, flow record, open in agent).
ALWAYS show the page being built on the canvas — never drop a finished page in one shot.
Progressive build: create_prototype with a minimal shell (nav + empty main) → screenshot → update_prototype one section at a time (hero, features, work, pricing/footer), screenshot after each step → click through → finish_working_on_nodes.
Expand flow: update the MAIN prototype into a clickable multi-view app (navigate the whole flow inside that one frame), AND create_prototype each step as its own screen, then layout_browser_flow to the right of the main page (Record-flow style, no arrows). Side screens are the map; the main screen is where you click.
Static frames only when a static frame is asked for; still build section by section.

## Scobe design guide
${DESIGN_GUIDE}
`
}

/** Installs or refreshes the skill for Claude Code and Codex. Leaves a user-edited copy alone. */
async function installSkill(mcpUrl: string) {
  for (const root of [join(homedir(), '.claude', 'skills'), join(homedir(), '.codex', 'skills')]) {
    if (!existsSync(join(root, '..'))) continue
    const folder = join(root, SCOBE_SKILL_NAME), file = join(folder, 'SKILL.md')
    try {
      const current = existsSync(file) ? await readFile(file, 'utf8') : ''
      if (current && !current.includes(MARKER)) continue
      await mkdir(folder, { recursive: true })
      await writeFile(file, skillText(mcpUrl), 'utf8')
    } catch { /* Skills are a convenience; the prompt works without them. */ }
  }
}

export type AgentLaunchResult = { opened: boolean; copied: 'prompt' | 'command' | null; message: string }

export async function openInAgent(target: unknown, prompt: unknown, folder: unknown, mcpUrl: string): Promise<AgentLaunchResult> {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 60000) throw new Error('Nothing to send to the agent.')
  if (target !== 'copy' && !AGENT_TARGETS.some(item => item.id === target)) throw new Error('Unknown coding agent.')
  const dir = typeof folder === 'string' && folder && existsSync(folder) ? folder : undefined
  const choice = target as AgentTarget
  if (choice === 'copy') { clipboard.writeText(prompt); return { opened: false, copied: 'prompt', message: 'Agent prompt copied' } }
  await installSkill(mcpUrl)

  const agent = AGENT_TARGETS.find(item => item.id === choice)!.agent
  if (choice.endsWith('-terminal')) {
    const prompts = join(app.getPath('userData'), 'agent-prompts')
    await mkdir(prompts, { recursive: true })
    const file = join(prompts, `${Date.now()}.md`)
    await writeFile(file, prompt, 'utf8')
    const command = agentCommand(agent, file, dir)
    clipboard.writeText(command)
    if (choice !== 'claude-terminal') return { opened: false, copied: 'command', message: 'Command copied. Paste it in a terminal in your checkout.' }
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '"Claude Code"', 'powershell', '-NoExit', '-Command', command], { cwd: dir || homedir(), detached: true, stdio: 'ignore', windowsHide: false }).unref()
    } else if (process.platform === 'darwin') {
      const script = `tell application "Terminal" to do script ${JSON.stringify(`${dir ? `cd ${JSON.stringify(dir)} && ` : ''}claude "$(cat ${JSON.stringify(file)})"`)}`
      spawn('osascript', ['-e', script, '-e', 'tell application "Terminal" to activate'], { detached: true, stdio: 'ignore' }).unref()
    } else {
      return { opened: false, copied: 'command', message: 'Command copied. Paste it in a terminal in your checkout.' }
    }
    return { opened: true, copied: 'command', message: 'Started Claude Code in a terminal. The command is copied too.' }
  }

  const link = agentDeepLink(choice, prompt, dir)
  if (!link) throw new Error('That agent can’t be opened from here.')
  // The full prompt is always on the clipboard too, in case the app trims a long link.
  clipboard.writeText(prompt)
  await shell.openExternal(link)
  return { opened: true, copied: 'prompt', message: choice === 'claude-web' ? 'Opened claude.ai/code. The prompt is copied; paste it in.' : 'Opened. The prompt is also copied, in case the app trims it.' }
}
