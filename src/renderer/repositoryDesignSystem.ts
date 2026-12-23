import { streamRepositoryBuild } from '../shared/repositoryBuild'
import { PLACE_REPOSITORY_PAGES, type RepositoryPage } from '../shared/repositoryPages'
import type { RepositoryInput } from '../main/repositoryRunner'
import { discoverRepositoryPages, mainFlow } from './RepositoryPages'
import { buildRepositoryCatalog } from '../shared/repositoryCatalog'
import { parseDesignSystemFiles } from '../shared/designSystemImport'
import { importSnapshot, type RenderedRepositoryComponent } from '../shared/snapshot'
import type { DesignNode } from '../shared/types'
import { toPageStyles, toVariableState } from '../shared/designSystemToScobe'
import { markImportedSystem, readSystemMeta, selectSystem, type DesignSystemInfo } from './designSystems'
import { readFileStyles, writeFileStyles, type FileStyle } from './styleStore'
import { readVariables, writeVariables } from './variableStore'
import { attachSystem, beginImport, failImport, finishImport, readImport, say, sayPages, setBuildCount, setStep, stepState } from './importProgress'

/** "12 colors, 6 text styles and 2 fonts" — what the code defines, for the chat. */
export function foundationTotals(mapped: ReturnType<typeof parseDesignSystemFiles>): string {
  const parts = [
    mapped.colors.length && `${mapped.colors.length} ${mapped.colors.length === 1 ? 'color' : 'colors'}`,
    mapped.textStyles.length && `${mapped.textStyles.length} text ${mapped.textStyles.length === 1 ? 'style' : 'styles'}`,
    mapped.fonts.length && `${mapped.fonts.length} ${mapped.fonts.length === 1 ? 'font' : 'fonts'}`,
    mapped.numbers.length && `${mapped.numbers.length} spacing & radius ${mapped.numbers.length === 1 ? 'value' : 'values'}`,
    mapped.shadows.length && `${mapped.shadows.length} ${mapped.shadows.length === 1 ? 'shadow' : 'shadows'}`
  ].filter(Boolean) as string[]
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || ''
}

export type RepositoryProvider = 'github' | 'gitlab'

export function repositorySource(source?: string) {
  const match = source?.match(/^(github|gitlab):([^@]+)@(.+)$/)
  if (!match) return null
  return { provider: match[1] as RepositoryProvider, repo: match[2], branch: match[3] === 'HEAD' ? undefined : match[3] }
}

export async function fetchRepositorySystem(system: DesignSystemInfo) {
  const repository = repositorySource(system.source)
  if (!repository) throw new Error('This design system has no repository source.')
  return loadRenderedRepository(repository, system.previewUrl)
}

export function hasScobePreview(repository: { provider: RepositoryProvider; repo: string }) {
  return repository.provider === 'github' &&
    /^(?:https?:\/\/github\.com\/)?jesbishop\/scobe(?:\.git)?\/?$/i.test(repository.repo)
}

export async function loadRenderedRepository(
  repository: { provider: RepositoryProvider; repo: string; branch?: string },
  previewUrl?: string
) {
  const [files, rendered] = await Promise.all([
    window.vanta.importDesignSystemGithub({ ...repository, renderedOnly: true }),
    window.vanta.captureRepositoryPreview(previewUrl, undefined, !previewUrl && !hasScobePreview(repository) ? repository : undefined)
  ])
  if (!rendered.length) throw new Error('No visible components were captured. Open the application view with the components you want to import.')
  const mapped = parseDesignSystemFiles(files.files, files.name)
  return { files, mapped, rendered, previewUrl }
}

export function buildRenderedRepositoryComponents(
  components: RenderedRepositoryComponent[], systemId: string, pageId: string
): DesignNode[] {
  const nodes: DesignNode[] = []
  let x = 0, y = 0, rowHeight = 0
  for (const component of components) {
    const width = component.tree.width
    const height = component.tree.height
    if (x && x + width > 1600) {
      x = 0
      y += rowHeight + 40
      rowHeight = 0
    }
    const captured = importSnapshot(component.tree, { x, y, pageId }, () => crypto.randomUUID())
    const root = captured.nodes.find((node) => node.id === captured.rootId)
    if (!root) continue
    root.name = component.name
    root.repositoryComponentPath = `rendered:${component.key}`
    root.componentDefinition = { id: crypto.randomUUID(), properties: [] }
    for (const node of captured.nodes) node.systemId = systemId
    nodes.push(...captured.nodes)
    x += width + 40
    rowHeight = Math.max(rowHeight, height)
  }
  return nodes
}

const activeImports = new Set<string>()

/**
 * Brings every page of the repository onto the canvas: the start page and the next pages along its links go down
 * first (with arrows), as soon as discovery reaches them; when discovery finishes, every other page it found is added
 * to the same row. Pages already on the canvas are skipped.
 */
function placeMainFlow(fileId: string, systemId: string, repo: RepositoryInput | null, previewUrl?: string) {
  if (!repo && !previewUrl) return
  const key = `${fileId}:${systemId}`
  const seen: RepositoryPage[] = []
  let placed = false
  const send = (pages: RepositoryPage[]) => window.dispatchEvent(new CustomEvent(PLACE_REPOSITORY_PAGES, { detail: { fileId, repo, previewUrl, pages, nearSystemId: systemId, quiet: true } }))
  const place = () => {
    if (placed) return
    placed = true
    // If no pages could be read, the running app is still shown as the start of the flow.
    send(seen.length ? mainFlow(seen) : [{ path: '/', name: 'Home', category: 'Home', thumbnail: '', links: [] }])
  }
  const stop = window.vanta.onRepositoryPage?.((value) => {
    if (value.requestId !== key) return
    seen.push(value.page)
    if (mainFlow(seen).length >= 4) place()
  })
  discoverRepositoryPages(key, repo, previewUrl).then((catalog) => {
    stop?.()
    if (!placed) { seen.splice(0, seen.length, ...catalog.pages); place() }
    const flow = new Set(mainFlow(catalog.pages).map(page => page.path))
    const rest = catalog.pages.filter(page => !flow.has(page.path))
    if (rest.length) send(rest)
  }, () => { stop?.(); place() })
}
// The canvas status banner. When the design system chat is narrating the import it says all of this
// already, so the banner is cleared instead of repeating it.
const message = (fileId: string, text: string) =>
  window.dispatchEvent(new CustomEvent('scobe:repository-import-status', { detail: { fileId, text: readImport(fileId) ? '' : text } }))

function publishComponents(fileId: string, systemId: string, pageId: string, rendered: RenderedRepositoryComponent[], placeOnCanvas: boolean, partial = false) {
  const nodes = buildRepositoryCatalog(rendered, systemId, pageId)
  const componentCount = nodes.filter((node) => node.componentDefinition).length
  if (componentCount) window.dispatchEvent(new CustomEvent('scobe:design-system-components', {
    detail: { fileId, systemId, nodes, refresh: true, placeOnCanvas, partial, libraryPage: 'Components' }
  }))
  return componentCount
}

export async function importRepositoryProgressively(
  fileId: string, pageId: string,
  repository: { provider: RepositoryProvider; repo: string; branch?: string },
  previewUrl: string | undefined, onFirst: () => void, existingSystem?: DesignSystemInfo
) {
  const automaticRepository = !previewUrl && !hasScobePreview(repository) ? repository : undefined
  if (activeImports.has(fileId)) throw new Error('A repository import is already in progress for this file.')
  const repo = repository.repo.replace(/^https?:\/\/(github|gitlab)\.com\//i, '').replace(/\/$/, '').replace(/\.git$/i, '')
  const prior = Object.entries(readSystemMeta(fileId)).filter(([, entry]) => {
    const source = repositorySource(entry.source)
    return source?.provider === repository.provider && source.repo.toLowerCase() === repo.toLowerCase() &&
      (!repository.branch || source.branch === repository.branch)
  })
  const matched = prior.length === 1 ? prior[0] : undefined
  const id = existingSystem?.id || matched?.[0] || crypto.randomUUID()
  const source = matched?.[1].source || `${repository.provider}:${repo}@${repository.branch || 'HEAD'}`
  const name = matched?.[1].name || repo.split('/').at(-1) || repo
  const system = { id, source, name, imported: true, variableCount: 0, styleCount: 0, componentCount: 0 }
  const fallbackImage = `https://${repository.provider}.com/favicon.ico`
  let shown = false
  let count = 0
  let revision = 0
  let announcedBuild = false
  let announcedTotal = false
  const show = async (components: RenderedRepositoryComponent[], partial: boolean) => {
    const version = ++revision
    const buildId = crypto.randomUUID()
    const nodes = buildRepositoryCatalog(components, id, pageId)
    count = nodes.filter(node => node.componentDefinition).length
    if (!nodes.length) return
    if (!shown) {
      markImportedSystem(fileId, id, source, name, fallbackImage, true, previewUrl)
      selectSystem(fileId, id)
      window.dispatchEvent(new Event(`ds-file:${fileId}`))
    }
    // The capture can arrive in two passes: a first batch while the app is still being explored, then
    // the full set. Only the full set's numbers are announced as totals.
    const found = components.filter(c => c.kind !== 'template').length
    const pageNames = [...new Set(components.filter(c => c.kind === 'template').map(c => c.name))]
    if (!announcedBuild) {
      announcedBuild = true
      setStep(fileId, 'build', 'active')
      if (partial) say(fileId, "I'm finding your components now. I'll start building the first ones on the canvas while I look for the rest.")
    }
    if (!partial && !announcedTotal) {
      announcedTotal = true
      setStep(fileId, 'find', 'done', `${found} found${pageNames.length ? ` · ${pageNames.length} ${pageNames.length === 1 ? 'page' : 'pages'}` : ''}`)
      if (pageNames.length) sayPages(fileId, `I found ${pageNames.length} ${pageNames.length === 1 ? 'page' : 'pages'} in your app.`, pageNames)
      say(fileId, `I found ${found} ${found === 1 ? 'component' : 'components'} in total. They're going into the Design system panel on the left as they're ready, so you can start building right away.`)
    }
    await streamRepositoryBuild(nodes, (layers, done, progress) => {
      window.dispatchEvent(new CustomEvent('scobe:design-system-components', {
        detail: { fileId, systemId: id, nodes: layers, refresh: true, placeOnCanvas: !shown, partial: partial || !done, buildId, buildDone: done, fullNodes: nodes, replaceAll: !partial, focusPath: progress.latest?.repositoryComponentPath, libraryPage: 'Components' }
      }))
      shown = true
      setBuildCount(fileId, progress.built, progress.total)
      message(fileId, done ? 'Captured layers are on the canvas. Finishing the import…'
        : `Building on canvas · ${progress.built} / ${progress.total} components`)
    }, () => version === revision)
  }
  activeImports.add(fileId)
  if (readImport(fileId)?.status !== 'running') beginImport(fileId, { name, source: repository.provider, label: repo, branch: repository.branch })
  attachSystem(fileId, id, name)
  if (!automaticRepository) {
    const reason = previewUrl ? 'Using your preview URL' : 'Using the open editor'
    setStep(fileId, 'install', 'skipped', reason)
    setStep(fileId, 'start', 'skipped', reason)
  }
  say(fileId, `I'm reading ${repo}${repository.branch ? ` on ${repository.branch}` : ''} now. I'll keep you posted here as I go.`)
  markImportedSystem(fileId, id, source, name, fallbackImage, true, previewUrl)
  selectSystem(fileId, id)
  onFirst()
  window.dispatchEvent(new CustomEvent('scobe:repository-foundations', { detail: { fileId, systemId: id } }))
  message(fileId, 'Starting ' + name + ' — reading repository styles…')
  let stage = 'reading repository and preparing components'
  const started = Date.now()
  const heartbeat = window.setInterval(() => message(fileId,
    name + ' — ' + (shown ? 'components added; finishing repository import' : stage) +
    ' · ' + Math.round((Date.now() - started) / 1000) + 's'), 3000)
  const onStage = (text: string) => {
    stage = text
    message(fileId, text)
    if (/^Installing/i.test(text)) {
      setStep(fileId, 'install', 'active')
      say(fileId, 'Installing your dependencies. The first run of a project can take a few minutes.')
    } else if (/^Starting the application/i.test(text)) {
      setStep(fileId, 'start', 'active')
      say(fileId, "Dependencies are in. I'm starting your app now.")
    } else if (/^Opening the HTML/i.test(text)) {
      setStep(fileId, 'install', 'skipped', 'Static site')
      setStep(fileId, 'start', 'done', 'Static site')
      setStep(fileId, 'find', 'active')
      say(fileId, "This is a static site, so I'm opening it directly and looking for components.")
    } else if (/^Application is running/i.test(text)) {
      setStep(fileId, 'find', 'active')
      say(fileId, "Your app is running. I'm going through it to find your components.")
    }
  }
  if (!automaticRepository) setStep(fileId, 'find', 'active')
  try {
    const archive = window.vanta.importDesignSystemGithub({ ...repository, renderedOnly: true }).then(
      (files) => {
        const mapped = parseDesignSystemFiles(files.files, files.name)
        const found = foundationTotals(mapped)
        if (stepState(fileId, 'read') !== 'done') setStep(fileId, 'read', 'done', found || 'No tokens found')
        setStep(fileId, 'foundations', 'active')
        applyRepositoryRefresh(fileId, system, pageId, { files, mapped, rendered: [], previewUrl }, false, false)
        window.dispatchEvent(new CustomEvent('scobe:repository-foundations', { detail: { fileId, systemId: id } }))
        setStep(fileId, 'foundations', 'done', found ? 'On the canvas' : 'Nothing to add')
        say(fileId, found
          ? `I read your code and found ${found}. Those are on the canvas now while I get your components.`
          : "I read your code. I didn't find color or type tokens, so I'll take the look straight from your running app.")
        if (stepState(fileId, 'install') === 'pending' && automaticRepository) setStep(fileId, 'install', 'active')
        return files
      }
    ).then(
      (files) => ({ files, error: undefined }),
      (error: unknown) => ({ files: undefined, error })
    )
    const rendered = await window.vanta.captureRepositoryPreview(previewUrl, (first) => { void show(first, true).catch(error => message(fileId, 'Preview update failed: ' + String(error))) },
      automaticRepository && { ...automaticRepository, repo }, onStage)
    if (!rendered.length) throw new Error('No visible components were captured. Open the application view you want to import.')
    // The app is running now, so its start page and the pages it links to can be put on the canvas
    // as a small flow while the components keep building. The full flow is a button in the panel.
    placeMainFlow(fileId, id, { provider: repository.provider, repo, branch: repository.branch }, previewUrl)
    await show(rendered, false)
    if (!count) throw new Error('Scobe couldn’t build any layers from the captured page.')
    const { files, error } = await archive
    if (!files) throw error
    files.image ||= fallbackImage
    const mapped = parseDesignSystemFiles(files.files, files.name)
    applyRepositoryRefresh(fileId, system, pageId, { files, mapped, rendered, previewUrl }, false, false)
    window.dispatchEvent(new CustomEvent('scobe:repository-foundations', { detail: { fileId, systemId: id } }))
    const templates = rendered.filter(c => c.kind === 'template').length
    message(fileId, `Imported ${count} components in categories, ${templates} page templates, and repository design tokens`)
    finishImport(fileId, `All done. ${name} has ${count} ${count === 1 ? 'component' : 'components'}${templates ? ` and ${templates} page ${templates === 1 ? 'template' : 'templates'}` : ''}. They're all in the Design system panel on the left.`)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    if (!shown) {
      message(fileId, 'Import stopped: ' + detail)
      failImport(fileId, detail)
      throw error
    }
    message(fileId, `Captured components were kept. ${detail || 'The remaining import didn’t finish.'}`)
    failImport(fileId, detail || 'The remaining import didn’t finish.', true)
  } finally {
    revision++
    window.clearInterval(heartbeat)
    activeImports.delete(fileId)
  }
}

export function applyRepositoryRefresh(
  fileId: string,
  system: DesignSystemInfo,
  pageId: string,
  { files, mapped, rendered, previewUrl }: Awaited<ReturnType<typeof fetchRepositorySystem>>,
  placeOnCanvas = false,
  publish = true
) {
  const systemId = system.id
  const componentCount = publish ? publishComponents(fileId, systemId, pageId, rendered, placeOnCanvas) : rendered.length
  if (publish && !componentCount) throw new Error('The captured components could not be placed on the canvas.')
  const current = readVariables(fileId)
  const oldCollections = current.collections.filter((entry) => entry.systemId === systemId || entry.id === systemId)
  const oldIds = new Set(oldCollections.map((entry) => entry.id))
  const oldCollection = oldCollections[0]
  const incoming = toVariableState(mapped)
  const generated = incoming.collections[0]
  const previousDefault = oldCollection?.modes.find((mode) => mode.id === oldCollection.defaultModeId)
  const canReuseDefault = previousDefault && !generated.modes.some((mode) => mode.name === previousDefault.name)
  const modes = generated.modes.map((mode, index) => {
    const sameMode = oldCollection?.modes.find((old) => old.name === mode.name)
    return { ...mode, id: sameMode?.id || (index === 0 && canReuseDefault ? previousDefault.id : undefined) || mode.id }
  })
  const collection = {
    ...generated, id: oldCollection?.id || generated.id, systemId,
    name: oldCollection?.name || generated.name, modes, defaultModeId: modes[0].id,
    activeModeId: modes.find((mode) => mode.id === oldCollection?.activeModeId)?.id || modes[0].id
  }
  const key = (token: typeof current.variables[number]) => JSON.stringify([token.type, token.group, token.name])
  const oldVariables = new Map(current.variables.filter((token) => oldIds.has(token.collectionId)).map((token) => [key(token), token]))
  const variables = incoming.variables.map((token) => ({
    ...token, id: oldVariables.get(key(token))?.id || token.id, collectionId: collection.id,
    values: Object.fromEntries(modes.map((mode, i) => [mode.id, token.values[generated.modes[i].id]]))
  }))

  const styleKey = (style: FileStyle) => JSON.stringify([style.kind, style.name])
  const allStyles = readFileStyles(fileId)
  const oldStyles = new Map(allStyles.filter((style) => style.systemId === systemId).map((style) => [styleKey(style), style]))
  const styles = (toPageStyles(mapped) as unknown as FileStyle[]).map((style) => ({
    ...style, id: oldStyles.get(styleKey(style))?.id || style.id, systemId
  }))

  writeVariables(fileId, {
    ...current,
    collections: [...current.collections.filter((entry) => !oldIds.has(entry.id)), ...(variables.length ? [collection] : [])],
    variables: [...current.variables.filter((token) => !oldIds.has(token.collectionId)), ...variables]
  })
  writeFileStyles([...allStyles.filter((style) => style.systemId !== systemId), ...styles], fileId)
  markImportedSystem(fileId, systemId, files.target, system.name, files.image, true, previewUrl)
  selectSystem(fileId, systemId)
  window.dispatchEvent(new Event(`ds-file:${fileId}`))
  return { componentCount }
}


/** Guess a file name for pasted text so the parser picks the right reader. */
function pastedSource(text: string) {
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed)) return { path: 'pasted.tokens.json', content: trimmed }
  if (/module\.exports|export default|theme\s*:/.test(trimmed) && !/[:;]\s*$/.test(trimmed.split('\n')[0] || '')) return { path: 'tailwind.config.js', content: trimmed }
  if (/^\s*\$[\w-]+\s*:/m.test(trimmed)) return { path: 'pasted.scss', content: trimmed }
  return { path: 'pasted.css', content: trimmed }
}

/**
 * Imports tokens from a local folder or pasted CSS: there is no app to run, so this reads the files,
 * writes the colors, type and spacing as a design system, and lays the foundations out on the canvas.
 * Returns false when the person closed the folder picker.
 */
export async function importLocalSystem(fileId: string, pageId: string, input: { kind: 'folder' } | { kind: 'paste'; text: string }): Promise<boolean> {
  if (activeImports.has(fileId)) throw new Error('An import is already running for this file.')
  let picked: Awaited<ReturnType<typeof window.vanta.importDesignSystem>>
  if (input.kind === 'folder') {
    picked = await window.vanta.importDesignSystem('folder')
    if (!picked) return false
  } else {
    picked = { root: '', target: 'Pasted CSS', name: 'Pasted design system', skipped: 0, files: [pastedSource(input.text)], components: [] }
  }
  activeImports.add(fileId)
  try {
    const name = picked.name
    beginImport(fileId, { name, source: input.kind, label: input.kind === 'folder' ? picked.target : 'Pasted CSS', userText: input.kind === 'folder' ? picked.target : 'Pasted CSS' })
    say(fileId, input.kind === 'folder'
      ? `Reading ${picked.files.length} ${picked.files.length === 1 ? 'file' : 'files'} from ${name}.`
      : 'Reading what you pasted.')
    const prior = Object.entries(readSystemMeta(fileId)).find(([, entry]) => entry.source === picked!.target)
    const id = prior?.[0] || crypto.randomUUID()
    attachSystem(fileId, id, prior?.[1].name || name)
    const mapped = parseDesignSystemFiles(picked.files, name)
    const found = foundationTotals(mapped)
    if (!found) throw new Error(input.kind === 'folder'
      ? 'I couldn’t find colors, type or spacing tokens in that folder. Try the project root, or connect the repository so I can capture components from the running app.'
      : 'I couldn’t read any tokens from that text. Paste a :root block, a Tailwind theme, or token JSON.')
    setStep(fileId, 'read', 'done', found)
    setStep(fileId, 'foundations', 'active')
    say(fileId, `Found ${found}. Laying them out on the canvas.`)
    const system: DesignSystemInfo = { id, source: picked.target, name: prior?.[1].name || name, imported: true, variableCount: 0, styleCount: 0, componentCount: 0 }
    await new Promise(resolve => setTimeout(resolve, 450))
    applyRepositoryRefresh(fileId, system, pageId, { files: { ...picked, image: undefined } as never, mapped, rendered: [], previewUrl: undefined }, false, false)
    window.dispatchEvent(new CustomEvent('scobe:repository-foundations', { detail: { fileId, systemId: id } }))
    setStep(fileId, 'foundations', 'done', 'On the canvas')
    finishImport(fileId, `All done. ${system.name} is set up with ${found}. Connect the repository too if you want its components built from the running app.`)
    return true
  } catch (error) {
    failImport(fileId, error instanceof Error ? error.message : String(error))
    throw error
  } finally {
    activeImports.delete(fileId)
  }
}
