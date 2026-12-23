import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Workspace } from '../shared/types'
import { DEFAULT_PAGE } from '../shared/types'

type LegacyWorkspace = {
  version?: number
  camera?: Workspace['camera']
  browsers?: Array<{
    liveRepository?: Workspace['browsers'][number]['liveRepository']
    repositoryFolder?: string
    id: string
    url?: string
    x: number
    y: number
    width: number
    height: number
    activeTabId?: string
    tabs?: Array<{ id: string; url: string }>
  }>
      design?: Workspace['design']
  pages?: Workspace['pages']
  activePageId?: string
}

export async function loadWorkspace(file: string): Promise<Workspace | null> {
  try {
    const raw = await readFile(file, 'utf8')
    const data = JSON.parse(raw) as LegacyWorkspace
    if (!data?.camera || !Array.isArray(data.browsers)) return null
    return {
      version: 2,
      camera: data.camera,
      browsers: data.browsers.map((browser) => {
        const tabs =
          browser.tabs?.length ?
            browser.tabs
          : [{ id: browser.id, url: browser.url || 'https://www.google.com' }]
        return {
          liveRepository: browser.liveRepository,
          repositoryFolder: browser.repositoryFolder,
          id: browser.id,
          x: browser.x,
          y: browser.y,
          width: browser.width,
          height: browser.height,
          activeTabId: browser.activeTabId || tabs[0].id,
          tabs
        }
      }),
      design: Array.isArray(data.design) ? data.design.filter((node) => node && node.id && node.type) : [],
      pages: data.pages?.length ? data.pages : [{ ...DEFAULT_PAGE }],
      activePageId: data.activePageId || data.pages?.[0]?.id || DEFAULT_PAGE.id
    }
  } catch {
    return null
  }
}

// Saves run one at a time: a large canvas can take longer to write than the save debounce,
// and overlapping writes to the same file waste work and can leave it half-written.
let saveChain: Promise<void> = Promise.resolve()

export function saveWorkspace(file: string, workspace: Workspace): Promise<void> {
  // Serialize now so the file reflects the state at the moment the save was requested.
  const text = JSON.stringify(workspace)
  const run = async () => {
    await mkdir(dirname(file), { recursive: true })
    // Write beside the file, then swap it in, so a crash mid-write never corrupts the workspace.
    const temp = `${file}.tmp`
    await writeFile(temp, text, 'utf8')
    await rename(temp, file)
  }
  saveChain = saveChain.then(run, run)
  return saveChain
}
