import * as z from 'zod'

/** Tools that only read the canvas or browsers; agents can treat them as safe to auto-approve. */
const READ_ONLY_TOOLS = new Set([
  'get_basic_info',
  'list_design',
  'get_tree_summary',
  'get_node_info',
  'get_screenshot',
  'list_browsers',
  'get_design_guide',
  'get_tokens',
  'render_node',
  'search_icons',
  'screenshot'
])
/** Tools that reach the internet (Iconify, SVG URLs, live pages). */
const OPEN_WORLD_TOOLS = new Set(['add_icon', 'add_svg', 'search_icons', 'open_browser', 'navigate', 'click', 'type_text', 'scroll', 'press_key', 'snapshot_browser_to_frame', 'snapshot_to_canvas'])

export function toolAnnotations(name: string) {
  const readOnly = READ_ONLY_TOOLS.has(name)
  return {
    readOnlyHint: readOnly,
    ...(readOnly ? {} : { destructiveHint: name === 'delete_nodes', idempotentHint: false }),
    openWorldHint: OPEN_WORLD_TOOLS.has(name)
  }
}

export type CanvasToolDefinition = { name: string; description: string; schema: z.ZodRawShape }

export const CANVAS_TOOLS: CanvasToolDefinition[] = []
const layoutSchema = z.object({ mode: z.enum(['none', 'horizontal', 'vertical']), gap: z.union([z.number(), z.literal('auto')]).optional(), padding: z.union([z.number(), z.object({ t: z.number(), r: z.number(), b: z.number(), l: z.number() })]).optional(), alignItems: z.enum(['start','center','end','stretch']).optional(), justifyContent: z.enum(['start','center','end','space-between']).optional(), wrap: z.boolean().optional(), sizingH: z.enum(['fixed','hug']).optional(), sizingV: z.enum(['fixed','hug']).optional() })
function tool(name: string, description: string, schema: z.ZodRawShape): void { CANVAS_TOOLS.push({ name, description, schema }) }
tool('get_basic_info', 'Compact file overview: node count and top-level artboards with sizes. Start here; inspect specific subtrees with get_tree_summary and get_node_info.', { offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(100).optional() })
tool('list_design', 'Paged design nodes with parentId, layout, and world bounds. Prefer get_basic_info first. Returns nextOffset when more nodes exist.', { id: z.string().optional().describe('Optional subtree root'), offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(100).optional() })
tool(
  'get_tree_summary',
  'Compact hierarchy summary of the canvas or a subtree.',
  {
    id: z.string().optional().describe('Root node id; omit for whole canvas'),
    depth: z.number().int().min(1).max(8).optional().describe('Max depth (default 2)'), offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(200).optional()
  }
)
tool(
  'get_node_info',
  'Details for a design node by id.',
  { id: z.string().describe('Node id') }
)
tool(
  'get_screenshot',
  'Screenshot a live browser tab by id (base64 PNG).',
  { id: z.string().describe('Browser tab id'), browserId: z.string().optional() }
)
tool('list_browsers', 'List live browsers/tabs on the Scobe canvas.', {})
tool(
  'get_design_guide',
  'The Scobe design guide: process, spacing and type scales, color, components, what to avoid, and the review checklist. Read it before designing.',
  {}
)
tool(
  'get_tokens',
  'Current file variables (all types, modes, aliases, IDs) and main component definitions, plus existing style usage. Read before building; reuse the user’s named variables and component set. Bind variables through update_styles variableBindings.',
  {}
)
tool(
  'build_style_guide',
  'Read the live page in a canvas browser (colors weighted by use, type scale and fonts, radii, shadows, spacing, CSS variables, and its buttons/inputs) and build a compact style guide frame to the right of that browser. Use when asked for the design system or style guide of a website or app open on the canvas.',
  { browserId: z.string().describe('Browser id from list_browsers') }
)
tool(
  'use_as_mask',
  'Figma “Use as mask”. One id toggles that layer as a mask (it clips the siblings above it and is not painted). Several ids are wrapped in a “Mask group” masked by the bottom-most one.',
  { ids: z.array(z.string()).min(1) }
)
tool(
  'flatten',
  'Figma “Flatten”: merge the layers into one vector layer (SVG) in place of the first one.',
  { ids: z.array(z.string()).min(1) }
)
tool(
  'outline_stroke',
  'Figma “Outline stroke”: turn each layer’s stroke into a filled vector. Filled layers keep their fill and get the outline above them.',
  { ids: z.array(z.string()).min(1) }
)
tool(
  'combine_as_variants',
  'Figma “Combine as variants”: put two or more main components into a component set. Name mains like “Size=Small, State=Hover” to set variant properties.',
  { ids: z.array(z.string()).min(2) }
)
tool('add_variant', 'Add a variant to a component set (duplicates its last variant).', { id: z.string().describe('Component set id') })
tool(
  'swap_instance',
  'Swap a component instance to another main component (componentId), or change one variant property (property + value). Overrides on matching layers are kept.',
  {
    id: z.string().describe('Instance root id'),
    componentId: z.string().optional().describe('Target componentDefinition.id'),
    property: z.string().optional(),
    value: z.string().optional()
  }
)
tool(
  'place_design_system',
  'Build one design system on the current page as an editable documentation frame (like Figma’s “build my design system on this page”): color foundations with light/dark values, typography from text styles, spacing and radius, effect and shader styles, and live component instances. A file can hold several design systems (one per imported project); only the chosen one is placed. Use when asked to show, document or lay out the design system. Then render_node the returned rootId.',
  { system: z.string().optional().describe('Design system name (e.g. the imported project’s name). Omit for the one selected in the Design system panel.') }
)
tool(
  'render_node',
  'Render a design layer (usually the top-level frame you built) to a PNG so you can see it. Use after building, review against the design guide checklist, fix issues, and render again. Omit id to render the newest top-level frame on the current page.',
  {
    id: z.string().optional().describe('Layer id to render; omit for the newest top-level frame'),
    maxEdge: z.number().optional().describe('Longest edge of the image in px (default 1568)')
  }
)
tool(
  'create_artboard',
  'Create a design frame (artboard). Prefer auto-layout for UI builds.',
  {
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    name: z.string().optional(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    fill: z.string().optional(),
    autoLayout: z.boolean().optional(),
    layout: layoutSchema.optional()
  }
)
tool(
  'add_design_frame',
  'Add a design frame. x/y default to world coordinates; set coordinateSpace=parent with parentId for local coordinates.',
  {
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    name: z.string().optional(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    fill: z.string().optional(),
    layout: layoutSchema.optional()
  }
)
tool(
  'add_design_rect',
  'Add a rectangle.',
  {
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    name: z.string().optional(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    fill: z.string().optional()
  }
)
tool(
  'add_design_ellipse',
  'Add an ellipse.',
  {
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    name: z.string().optional(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    fill: z.string().optional()
  }
)
tool(
  'add_design_text',
  'Add text on the canvas.',
  {
    x: z.number(),
    y: z.number(),
    text: z.string(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    fontSize: z.number().optional(),
    fill: z.string().optional()
  }
)
tool(
  'add_icon',
  'Add an icon as a vector layer. Any Lucide icon by name ("settings", "arrow-right", "chevron-down"), or any Iconify id ("mdi:home", "tabler:bolt", "ph:house", "simple-icons:github" for brand logos). Use search_icons to find names. Recolor later with set_svg_color.',
  {
    name: z.string().describe('Lucide name or Iconify prefix:name'),
    x: z.number(),
    y: z.number(),
    size: z.number().optional().describe('Width and height in px (default 24; 16-20 next to text)'),
    color: z.string().optional().describe('Hex color (default #0a0a0a); match the text it sits with'),
    strokeWidth: z.number().optional().describe('Lucide stroke width (default 2; 1.5 for a lighter look)'),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.'),
    layerName: z.string().optional()
  }
)
tool(
  'search_icons',
  'Find icon names for add_icon. Returns Lucide names (preferred, one consistent outline style) and Iconify ids from 150+ other sets.',
  {
    query: z.string().describe('What the icon shows, e.g. "settings", "upload cloud", "credit card"'),
    limit: z.number().optional().describe('Max results per library (default 24)'),
    library: z.enum(['lucide', 'all']).optional().describe('lucide = offline Lucide only; all (default) also searches Iconify')
  }
)
tool(
  'add_svg',
  'Add SVG artwork (logos, illustrations, custom icons, charts) as a vector layer, from markup or from a URL to an .svg file. Size defaults to the drawing\'s own size; pass width or height to scale it proportionally.',
  {
    svg: z.string().optional().describe('Full <svg>…</svg> markup'),
    url: z.string().optional().describe('http(s) URL of an .svg file, used when svg is omitted'),
    x: z.number(),
    y: z.number(),
    width: z.number().optional(),
    height: z.number().optional(),
    color: z.string().optional().describe('Recolor every fill and stroke to this hex (single-color art)'),
    name: z.string().optional(),
    parentId: z.string().optional(),
    coordinateSpace: z.enum(['world', 'parent']).optional().describe('Default world; use parent for coordinates relative to parentId.')
  }
)
tool(
  'set_svg_color',
  'Recolor a vector layer (icon, SVG, or a vector from Snapshot): every fill and stroke becomes the given color.',
  { id: z.string(), color: z.string().describe('Hex color, e.g. #2563eb') }
)
tool(
  'set_text_content',
  'Set text on an existing text node, or create text if only x/y/text are given.',
  {
    id: z.string().optional(),
    text: z.string(),
    x: z.number().optional(),
    y: z.number().optional(),
    parentId: z.string().optional(),
    fontSize: z.number().optional(),
    fill: z.string().optional()
  }
)
tool(
  'update_design',
  'Patch fields on a design node.',
  { id: z.string(), patch: z.record(z.string(), z.unknown()) }
)
tool(
  'update_styles',
  'Update style-like fields on a node (fill, opacity, radius, etc).',
  { id: z.string(), styles: z.record(z.string(), z.unknown()).optional(), fill: z.string().optional() }
)
tool(
  'set_layout',
  'Set auto-layout properties on a frame. Omitted properties are preserved. Supports per-side padding and hug sizing.',
  {
    id: z.string(),
    mode: z.enum(['none', 'horizontal', 'vertical']).optional(),
    gap: z.union([z.number(), z.literal('auto')]).optional(),
    padding: z.union([z.number(), z.object({ t: z.number(), r: z.number(), b: z.number(), l: z.number() })]).optional(),
    sizingH: z.enum(['fixed', 'hug']).optional(),
    sizingV: z.enum(['fixed', 'hug']).optional(),
    alignItems: z.enum(['start', 'center', 'end', 'stretch']).optional(),
    justifyContent: z.enum(['start', 'center', 'end', 'space-between']).optional(),
    wrap: z.boolean().optional()
  }
)
tool(
  'set_parent',
  'Reparent a node under a frame/section (or null).',
  { id: z.string(), parentId: z.string().nullable().optional() }
)
tool(
  'move_design',
  'Move a node. World coords unless relative=true.',
  { id: z.string(), x: z.number(), y: z.number(), relative: z.boolean().optional() }
)
tool(
  'resize_design',
  'Resize a node.',
  { id: z.string(), width: z.number(), height: z.number() }
)
tool(
  'rename_nodes',
  'Rename a layer.',
  { id: z.string(), name: z.string() }
)
tool(
  'duplicate_nodes',
  'Duplicate a node.',
  { id: z.string() }
)
tool(
  'delete_nodes',
  'Delete nodes. keepChildren unparents instead of cascading.',
  { ids: z.array(z.string()).optional(), id: z.string().optional(), keepChildren: z.boolean().optional() }
)
tool(
  'snapshot_browser_to_frame',
  'Bring a live browser region into the canvas using Scobe’s real Snapshot tool (DOM → editable layers, not a flat PNG). Prefer selector for sidebars (e.g. ytd-guide-renderer). Place beside the browser by default.',
  {
    browserId: z.string().describe('Browser window id or tab id from list_browsers'),
    selector: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe('CSS selector(s) to snapshot. Defaults to common nav/sidebar landmarks.'),
    pointX: z.number().optional().describe('Optional CSS viewport X to pick an element'),
    pointY: z.number().optional().describe('Optional CSS viewport Y to pick an element'),
    x: z.number().optional().describe('Canvas X for the pasted root'),
    y: z.number().optional().describe('Canvas Y for the pasted root'),
    name: z.string().optional()
  }
)
tool(
  'snapshot_to_canvas',
  'Alias of snapshot_browser_to_frame — use Scobe Snapshot (layered) to paste a browser region onto the design canvas.',
  {
    browserId: z.string(),
    selector: z.union([z.string(), z.array(z.string())]).optional(),
    pointX: z.number().optional(),
    pointY: z.number().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    name: z.string().optional()
  }
)
tool(
  'open_browser',
  'Open a live browser on the canvas.',
  { url: z.string() }
)
tool(
  'navigate',
  'Navigate a browser tab.',
  { browserId: z.string(), url: z.string() }
)
tool(
  'screenshot',
  'Screenshot a browser for click coordinates.',
  { browserId: z.string() }
)
tool('click', 'Click inside a live browser at viewport pixel coordinates (take a screenshot first to find them).', { browserId: z.string(), x: z.number(), y: z.number() })
tool('type_text', 'Type text into the focused field of a live browser (click the field first).', { browserId: z.string(), text: z.string() })
tool('scroll', 'Scroll a live browser vertically by deltaY pixels (positive scrolls down).', { browserId: z.string(), deltaY: z.number() })
tool('press_key', 'Press a key in a live browser (Enter, Tab, Escape, ArrowDown, …).', { browserId: z.string(), key: z.string() })
tool(
  'create_prototype',
  'Open a new screen as a repository page on the canvas (same toolbar as imported repos: live/design, snapshot, device sizes, compare, flow record, open in agent). Pass a MINIMAL first shell only — nav + empty main — so the page appears while it is still being built. Never ship the finished page in this call. One self-contained HTML document (inline CSS/JS; fonts and images allowed). Then screenshot, then update_prototype one section at a time. Use add_design_frame only when a static frame is asked for. Returns browserId and prototypeId.',
  {
    name: z.string().describe('Short name for the frame, e.g. "Checkout flow"'),
    html: z.string().describe('Minimal first HTML shell for the prototype (nav + empty main). Full page comes via update_prototype.'),
    width: z.number().int().min(320).max(2560).optional().describe('Viewport width (default 1280; 390 for mobile)'),
    height: z.number().int().min(320).max(2400).optional().describe('Viewport height (default 800; 844 for mobile)')
  }
)
tool(
  'update_prototype',
  'Replace a prototype’s HTML and reload its frame so the user sees the page grow on the canvas. Send the whole document (not a diff). Add one section per call (hero, then features, then work, then pricing/footer); screenshot after each update.',
  { browserId: z.string().describe('browserId returned by create_prototype'), prototypeId: z.string(), html: z.string() }
)
tool(
  'move_browser',
  'Move a live browser / prototype frame on the canvas. Use after create_prototype to arrange Expand-flow screens under the main page (Record-flow layout).',
  {
    browserId: z.string().describe('Frame id or tab id from list_browsers / create_prototype'),
    x: z.number(),
    y: z.number()
  }
)
tool(
  'layout_browser_flow',
  'Lay out Expand-flow step screens to the right of a main browser like Record flow (no arrows). Marks steps as flowDesign. Pass the main browserId and ordered step browserIds (optional labels rename each step).',
  {
    sourceBrowserId: z.string().describe('Main clickable product page (frame or tab id)'),
    stepBrowserIds: z.array(z.string()).min(1).describe('Ordered step screens to place to the right of the main page'),
    labels: z.array(z.string()).optional().describe('Optional names for each step frame (same order as stepBrowserIds)'),
    gap: z.number().optional().describe('Space between frames (default 160)')
  }
)
tool(
  'finish_working_on_nodes',
  'Clear Paper-like working indicators after a build pass. Call when done building.',
  { ids: z.array(z.string()).optional() }
)
tool(
  'open_coding_agent',
  'Open a coding agent in the Scobe left sidebar (cursor, claude-code, codex, or v0). When the user asks to send UI into Scobe from an agent chat, prefer building with Scobe design tools in this file instead of only opening an agent.',
  {
    agentId: z.enum(['cursor', 'claude-code', 'codex', 'v0']).describe('Which agent to open'),
    projectName: z.string().optional()
  }
)
tool('add_design_comment', 'Pin a comment on the design canvas.', { x: z.number(), y: z.number(), text: z.string() })

export function validateCanvasTool(name: string, input: unknown): Record<string, unknown> {
  const definition = CANVAS_TOOLS.find(tool => tool.name === name)
  if (!definition) throw new Error('Unknown canvas tool: ' + name)
  return z.object(definition.schema).parse(input)
}

export function chatCanvasTools() {
  return CANVAS_TOOLS.map(tool => ({ name: tool.name, description: tool.description, input_schema: z.toJSONSchema(z.object(tool.schema), { target: 'draft-7', io: 'input' }) as { type: 'object'; [key: string]: unknown } }))
}

tool('insert_component','Insert a linked instance of a main component in the current file. Read get_tokens to find component definition IDs. Changes to the main component propagate to instances.',{componentId:z.string(),x:z.number().optional(),y:z.number().optional(),pageId:z.string().optional()})
