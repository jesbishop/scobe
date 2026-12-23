import type { RenderedRepositoryComponent, SnapshotNode } from '../shared/snapshot'
import { parseDesignSystemFiles } from '../shared/designSystemImport'
import { buildRepositoryCatalog } from '../shared/repositoryCatalog'
import { streamRepositoryBuild } from '../shared/repositoryBuild'
import { applyRepositoryRefresh, foundationTotals } from './repositoryDesignSystem'
import { attachSystem, beginImport, finishImport, say, sayPages, setBuildCount, setStep } from './importProgress'
import { readSystemMeta } from './designSystems'

/**
 * Development-only rehearsal of a repository import. It plays the same chat steps and the same
 * one-component-at-a-time canvas build with a small sample kit, without downloading or running
 * any repository, so the setup flow can be checked visually.
 */

const solid = (hex: string, opacity = 1) => ({ type: 'solid' as const, hex, opacity })
const box = (name: string, x: number, y: number, width: number, height: number, extra: Partial<SnapshotNode> = {}, children: SnapshotNode[] = []): SnapshotNode =>
  ({ kind: 'frame', tag: 'div', name, x, y, width, height, children, ...extra })
const label = (value: string, x: number, y: number, width: number, height: number, hex = '#1E1E1E', fontSize = 13, fontWeight = 500, extra: Partial<SnapshotNode> = {}): SnapshotNode =>
  ({ kind: 'text', tag: 'span', name: value, text: value, x, y, width, height, fontSize, fontWeight, fontFamily: 'Inter', color: { hex, opacity: 1 }, children: [], ...extra })

const button = (name: string, text: string, bg: string, ink: string, border?: string, width = 112): RenderedRepositoryComponent => ({
  key: `demo:${name}`, name,
  tree: box(name, 0, 0, width, 36, { tag: 'button', radius: 8, fill: bg === 'none' ? null : solid(bg), ...(border ? { stroke: { hex: border, opacity: 1 }, strokeWidth: 1 } : {}) },
    [label(text, 0, 9, width, 18, ink, 13, 600, { textAlign: 'center' })])
})

const input = (name: string, placeholder: string, width = 260): RenderedRepositoryComponent => ({
  key: `demo:${name}`, name,
  tree: box(name, 0, 0, width, 38, { tag: 'input', radius: 8, fill: solid('#FFFFFF'), stroke: { hex: '#D9D9DE', opacity: 1 }, strokeWidth: 1 },
    [label(placeholder, 12, 10, width - 24, 18, '#9A9AA3', 13, 400)])
})

const menu = (name: string, items: Array<[string, string] | '-'>): RenderedRepositoryComponent => {
  const children: SnapshotNode[] = []
  let y = 8
  for (const item of items) {
    if (item === '-') { children.push(box('Divider', 0, y + 4, 232, 1, { fill: solid('#FFFFFF', 0.1) })); y += 9; continue }
    children.push(label(item[0], 16, y + 5, 150, 18, '#FFFFFF', 12, 400))
    children.push(label(item[1], 168, y + 5, 48, 18, '#FFFFFF', 12, 400, { opacity: 0.5, textAlign: 'right' }))
    y += 28
  }
  return { key: `demo:${name}`, name, tree: box(name, 0, 0, 232, y + 8, { tag: 'menu', radius: 10, fill: solid('#2C2C2C'), shadow: null }, children) }
}

const toggle = (name: string, on: boolean): RenderedRepositoryComponent => ({
  key: `demo:${name}`, name,
  tree: box(name, 0, 0, 40, 24, { tag: 'button', radius: 12, fill: solid(on ? '#0D99FF' : '#D9D9DE') },
    [box('Knob', on ? 18 : 2, 2, 20, 20, { radius: 10, fill: solid('#FFFFFF') })])
})

const badge = (name: string, text: string, bg: string, ink: string): RenderedRepositoryComponent => ({
  key: `demo:${name}`, name,
  tree: box(name, 0, 0, text.length * 7 + 20, 22, { tag: 'span', radius: 11, fill: solid(bg) }, [label(text, 0, 3, text.length * 7 + 20, 16, ink, 11, 600, { textAlign: 'center' })])
})

const tabs = (): RenderedRepositoryComponent => ({
  key: 'demo:tabs', name: 'Tabs',
  tree: box('Tabs', 0, 0, 320, 40, { tag: 'nav', radius: 10, fill: solid('#F2F2F4') }, [
    box('Active tab', 4, 4, 100, 32, { radius: 7, fill: solid('#FFFFFF') }, [label('Overview', 0, 7, 100, 18, '#1E1E1E', 13, 600, { textAlign: 'center' })]),
    label('Activity', 108, 11, 100, 18, '#6E6E78', 13, 500, { textAlign: 'center' }),
    label('Settings', 212, 11, 100, 18, '#6E6E78', 13, 500, { textAlign: 'center' })
  ])
})

const card = (): RenderedRepositoryComponent => ({
  key: 'demo:card', name: 'Pricing card',
  tree: box('Pricing card', 0, 0, 280, 220, { tag: 'article', radius: 14, fill: solid('#FFFFFF'), stroke: { hex: '#E4E4E8', opacity: 1 }, strokeWidth: 1 }, [
    label('Pro', 24, 24, 200, 20, '#6E6E78', 13, 600),
    label('$24', 24, 48, 200, 44, '#111111', 36, 700),
    label('per editor / month', 24, 96, 200, 18, '#6E6E78', 12, 400),
    box('Button', 24, 156, 232, 40, { radius: 8, fill: solid('#0D99FF') }, [label('Start free trial', 0, 11, 232, 18, '#FFFFFF', 13, 600, { textAlign: 'center' })])
  ])
})

const screen = (name: string, tint: string): RenderedRepositoryComponent => {
  const tiles: SnapshotNode[] = []
  for (let i = 0; i < 8; i++) {
    const hue = ['#3B2F4A', '#5A3E2B', '#23404A', '#4A2335', '#2F4A30', '#4A4123', '#2B3A5A', '#3E2B5A'][i]
    tiles.push(box(`Tile ${i + 1}`, 256 + (i % 4) * 236, 120 + Math.floor(i / 4) * 300, 220, 284, { radius: 10, fill: solid(i % 3 === 0 ? tint : hue) }))
  }
  return {
    key: `demo:page:${name}`, name, kind: 'template', pageName: name,
    tree: box(name, 0, 0, 1280, 800, { tag: 'main', fill: solid('#0E0E10') }, [
      box('Sidebar', 0, 0, 220, 800, { fill: solid('#17171A') }, [label('lumina', 24, 28, 160, 22, '#FFFFFF', 16, 700)]),
      label(name, 256, 48, 400, 36, '#FFFFFF', 28, 700),
      ...tiles
    ])
  }
}

export function demoComponents(): RenderedRepositoryComponent[] {
  return [
    screen('Explore', '#7A5CFF'),
    screen('Create', '#E0702F'),
    screen('Library', '#12A150'),
    button('Button / Primary', 'Continue', '#0D99FF', '#FFFFFF'),
    button('Button / Secondary', 'Cancel', '#F2F2F4', '#1E1E1E'),
    button('Button / Outline', 'Share', '#FFFFFF', '#1E1E1E', '#D9D9DE'),
    button('Button / Ghost', 'Learn more', 'none', '#0D99FF'),
    button('Button / Destructive', 'Delete', '#E5484D', '#FFFFFF'),
    input('Text field', 'Email address'),
    input('Search input', 'Search files…', 300),
    toggle('Switch / On', true),
    toggle('Switch / Off', false),
    badge('Badge / Success', 'Live', '#E3F7EA', '#12A150'),
    badge('Badge / Neutral', 'Draft', '#F2F2F4', '#55555E'),
    badge('Badge / Warning', 'Review', '#FFF4DB', '#B7791F'),
    tabs(),
    menu('Context menu', [['Copy as', '›'], ['Hide UI', '⌘\\'], '-', ['Bring forward', '⌘]'], ['Send backward', '⌘['], '-', ['Group', '⌘G'], ['Rename', '⌘R'], ['Flatten', '⌘E']]),
    menu('Dropdown menu', [['Zoom in', '+'], ['Zoom out', '−'], '-', ['Zoom to fit', '⇧1'], ['Zoom to 100%', '⇧0']]),
    card()
  ]
}

const DEMO_CSS = `:root {
  --background: #ffffff; --foreground: #111111; --primary: #0d99ff; --primary-foreground: #ffffff;
  --secondary: #f2f2f4; --muted: #6e6e78; --border: #e4e4e8; --destructive: #e5484d; --success: #12a150;
  --radius: 8px; --font-sans: Inter, sans-serif;
}
.dark { --background: #111113; --foreground: #f4f4f5; --primary: #3aa7ff; --secondary: #232327; --muted: #9a9aa3; --border: #2e2e33; }
h1 { font-size: 32px; line-height: 40px; font-weight: 700; }
h2 { font-size: 24px; line-height: 32px; font-weight: 600; }
p { font-size: 14px; line-height: 22px; }`

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export async function runDesignSystemDemo(fileId: string, pageId: string) {
  // Re-running the demo rebuilds the same sample system in place.
  const id = Object.entries(readSystemMeta(fileId)).find(([, info]) => info.source === 'demo:lumina')?.[0] || crypto.randomUUID()
  const name = 'lumina'
  beginImport(fileId, { name, source: 'github', label: 'jesbishop/lumina (demo)', userText: 'jesbishop/lumina' })
  attachSystem(fileId, id, name)
  say(fileId, "I'm reading jesbishop/lumina now. I'll keep you posted here as I go.")
  await wait(1600)
  const files = { root: '', target: 'demo:lumina', name, skipped: 0, files: [{ path: 'app/globals.css', content: DEMO_CSS }], components: [], image: undefined }
  const mapped = parseDesignSystemFiles(files.files, name)
  const found = foundationTotals(mapped)
  setStep(fileId, 'read', 'done', found)
  setStep(fileId, 'foundations', 'active')
  applyRepositoryRefresh(fileId, { id, name, source: 'github:jesbishop/lumina@HEAD', imported: true, variableCount: 0, styleCount: 0, componentCount: 0 }, pageId,
    { files: files as never, mapped, rendered: [], previewUrl: undefined }, false, false)
  window.dispatchEvent(new CustomEvent('scobe:repository-foundations', { detail: { fileId, systemId: id } }))
  setStep(fileId, 'foundations', 'done', 'On the canvas')
  say(fileId, `I read your code and found ${found}. Those are on the canvas now while I get your components.`)
  setStep(fileId, 'install', 'active')
  say(fileId, 'Installing your dependencies. The first run of a project can take a few minutes.')
  await wait(2400)
  setStep(fileId, 'start', 'active')
  say(fileId, "Dependencies are in. I'm starting your app now.")
  await wait(2000)
  setStep(fileId, 'find', 'active')
  say(fileId, "Your app is running. I'm going through it to find your components.")
  await wait(1800)
  const components = demoComponents()
  const pages = components.filter((c) => c.kind === 'template').map((c) => c.name)
  const parts = components.length - pages.length
  setStep(fileId, 'find', 'done', `${parts} found`)
  setStep(fileId, 'build', 'active')
  sayPages(fileId, `I found ${pages.length} pages in your app.`, pages)
  await wait(1400)
  say(fileId, `I found ${parts} components across those pages. Building them on the canvas now, one at a time.`)
  const nodes = buildRepositoryCatalog(components, id, pageId)
  const buildId = crypto.randomUUID()
  let shown = false
  await streamRepositoryBuild(nodes, (layers, done, progress) => {
    window.dispatchEvent(new CustomEvent('scobe:design-system-components', {
      detail: { fileId, systemId: id, nodes: layers, refresh: true, placeOnCanvas: !shown, partial: !done, buildId, buildDone: done, fullNodes: nodes, replaceAll: true, focusPath: progress.latest?.repositoryComponentPath }
    }))
    shown = true
    setBuildCount(fileId, progress.built, progress.total)
  })
  finishImport(fileId, `All done. ${name} has ${parts} components and ${pages.length} pages, laid out on the canvas by category. I'll open your full design system next.`)
}
