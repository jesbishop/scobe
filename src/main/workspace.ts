import { copyFile, mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { FileDoc, Workspace } from '../shared/types'
import type { FileStorage } from '../shared/openFiles'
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
  activeFileId?: string
  openFiles?: Workspace['openFiles']
  savedAt?: number
}

export async function loadWorkspace(file: string): Promise<Workspace | null> {
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    // Only a missing file means "nothing saved yet". Anything else must not be saved over with an empty canvas.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  try {
    const data = JSON.parse(raw) as LegacyWorkspace
    if (!data?.camera || !Array.isArray(data.browsers)) throw new Error('This is not a Scobe workspace.')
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
      activePageId: data.activePageId || data.pages?.[0]?.id || DEFAULT_PAGE.id,
      activeFileId: data.activeFileId,
      openFiles: Array.isArray(data.openFiles) ? data.openFiles : undefined,
      savedAt: data.savedAt
    }
  } catch {
    // Unreadable: keep a copy, because the next save replaces it.
    await copyFile(file, `${file}.damaged-${Date.now()}`)
    return null
  }
}

/** Write beside the file, then swap it in: the previous save stays whole until the new one is complete. */
export async function writeFileSafely(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  try {
    const handle = await open(temp, 'w')
    try {
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    // Windows refuses the swap for a moment while a backup or antivirus tool reads the old file.
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temp, file)
        return
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (attempt >= 5 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY')) throw error
        await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)))
      }
    }
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

/** Each open file's own copy, in a folder beside the workspace. */
export function fileStorage(folder: string): FileStorage {
  const path = (id: string) => join(folder, `${id}.json`)
  return {
    read: async (id) => {
      try {
        return JSON.parse(await readFile(path(id), 'utf8')) as FileDoc
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
    write: (id, doc) => writeFileSafely(path(id), JSON.stringify(doc)),
    remove: (id) => rm(path(id), { force: true }),
    list: async () => {
      try {
        return (await readdir(folder)).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
    }
  }
}

// Saves run one at a time: a large canvas can take longer to write than the save debounce,
// and overlapping writes to the same file waste work and can leave it half-written.
let saveChain: Promise<void> = Promise.resolve()

export function saveWorkspace(file: string, workspace: Workspace): Promise<void> {
  // Serialize now so the file reflects the state at the moment the save was requested.
  const text = JSON.stringify(workspace)
  const run = () => writeFileSafely(file, text)
  const saved = saveChain.then(run, run)
  saveChain = saved.catch(() => {})
  return saved
}
