import { DEFAULT_PAGE, type DesignNode, type DesignPage, type FileDoc, type OpenFileMeta, type SavedFiles } from './types'

/** What a file's canvas holds: its layers and its own list of pages. */
export type FileContent = Pick<FileDoc, 'design' | 'pages' | 'activePageId'>

/** Where the saved copies live: one JSON file per canvas file on the desktop, one record each on the web. */
export type FileStorage = {
  read(id: string): Promise<unknown>
  write(id: string, doc: FileDoc): Promise<void>
  remove(id: string): Promise<void>
  list(): Promise<string[]>
}

export const FIRST_FILE_ID = 'file-1'
/** File ids become file names, so anything else is refused. */
export const isFileId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id)

export function cleanContent(value: Partial<FileContent> | null | undefined): FileContent {
  const pages = Array.isArray(value?.pages) && value.pages.length ? value.pages : [{ ...DEFAULT_PAGE }]
  const wanted = value?.activePageId
  return {
    design: Array.isArray(value?.design) ? value.design.filter((node) => node && node.id && node.type) : [],
    pages,
    activePageId: pages.some((page) => page.id === wanted) ? wanted! : pages[0].id
  }
}

function readDoc(value: unknown): FileDoc | null {
  const doc = value as FileDoc | null
  return doc && isFileId(doc.id) && Array.isArray(doc.design) ? { ...doc, ...cleanContent(doc) } : null
}

/**
 * Keeps every open file saved, not just the one on the canvas.
 *
 * The workspace holds the file on the canvas (so older versions of Scobe can still read it), and each other open
 * file has a saved copy of its own. Changes name the file they belong to, so one file can't overwrite another.
 */
export class OpenFiles {
  activeId = FIRST_FILE_ID
  files: OpenFileMeta[] = [{ id: FIRST_FILE_ID, name: 'Untitled' }]
  /** Copies not safely stored yet. They stay here until a write succeeds, so a failed save can be tried again. */
  private waiting = new Map<string, FileDoc>()
  private chain: Promise<void> = Promise.resolve()
  /** The canvas as it was when this file was opened, so switching away from an unchanged file writes nothing. */
  private opened: (FileContent & { id: string }) | null = null

  constructor(
    private storage: FileStorage,
    private live: { get(): FileContent; set(content: FileContent): void },
    private now: () => number = Date.now
  ) {}

  has(id: string): boolean {
    return this.files.some((file) => file.id === id)
  }

  /** The part of the workspace that describes the open files. */
  snapshot(): SavedFiles {
    return { activeFileId: this.activeId, openFiles: this.files, savedAt: this.now() }
  }

  /** Put another file on the canvas. The one leaving it is saved first. */
  activate(meta: OpenFileMeta, content: FileContent): Promise<void> {
    if (!isFileId(meta.id)) return Promise.reject(new Error('That file has an invalid id.'))
    const leaving = this.live.get(), before = this.opened
    const unchanged = before?.id === this.activeId && before.design === leaving.design && before.pages === leaving.pages && before.activePageId === leaving.activePageId
    if (meta.id !== this.activeId && !unchanged) this.queue(this.activeId, leaving)
    const fresh = !this.has(meta.id)
    this.upsert(meta)
    this.activeId = meta.id
    this.live.set(cleanContent(content))
    // A new or reopened file gets its own copy straight away.
    if (fresh) this.queue(meta.id, this.live.get())
    this.opened = { id: meta.id, ...this.live.get() }
    return this.flush()
  }

  /** Save a file that isn't on the canvas (a duplicate, or an import that finished after you switched). */
  save(meta: OpenFileMeta, content: Partial<FileContent>): Promise<void> {
    if (!isFileId(meta.id) || meta.id === this.activeId) return Promise.resolve()
    this.upsert(meta)
    this.queue(meta.id, cleanContent(content))
    return this.flush()
  }

  async load(id: string): Promise<FileDoc | null> {
    if (!isFileId(id)) return null
    const waiting = this.waiting.get(id)
    if (waiting) return waiting
    await this.chain.catch(() => {})
    return readDoc(await this.storage.read(id))
  }

  /** Names, folders and order. Files missing from the list are kept: only close() lets go of one. */
  setFiles(next: OpenFileMeta[]): void {
    const known = next.filter((file) => isFileId(file.id) && this.has(file.id)).map(cleanMeta)
    const listed = new Set(known.map((file) => file.id))
    this.files = [...known, ...this.files.filter((file) => !listed.has(file.id))]
  }

  /** Forget a file once it is safely in the Archive. The file on the canvas can't be closed. */
  close(id: string): Promise<void> {
    if (!isFileId(id) || id === this.activeId || !this.has(id)) return Promise.resolve()
    this.files = this.files.filter((file) => file.id !== id)
    this.waiting.delete(id)
    return this.enqueue(() => this.storage.remove(id))
  }

  /** Write everything still waiting. Rejects if something could not be saved; it stays queued for the next try. */
  flush(): Promise<void> {
    return this.enqueue(async () => {
      let failure: unknown
      for (const [id, doc] of [...this.waiting]) {
        if (this.waiting.get(id) !== doc) continue
        try {
          await this.storage.write(id, doc)
          if (this.waiting.get(id) === doc) this.waiting.delete(id)
        } catch (error) {
          failure = error
        }
      }
      if (failure) throw failure
    })
  }

  /**
   * Work out what was open last time. `saved` is the workspace; it comes from an older Scobe (0.2.2 and before) when
   * it has no activeFileId, and then its canvas belongs to the first file.
   */
  async restore(saved: (FileContent & Partial<SavedFiles>) | null): Promise<FileContent> {
    const stored = new Set((await this.storage.list().catch(() => [] as string[])).filter(isFileId))
    let content = cleanContent(saved)
    if (isFileId(saved?.activeFileId)) {
      this.activeId = saved.activeFileId
      const listed = (saved.openFiles || []).filter((file) => isFileId(file?.id) && (file.id === this.activeId || stored.has(file.id))).map(cleanMeta)
      this.files = listed.some((file) => file.id === this.activeId) ? listed : [{ id: this.activeId, name: 'Untitled' }, ...listed]
      const copy = stored.has(this.activeId) ? await this.read(this.activeId) : null
      // Scobe was closed between saving the file and saving the workspace: the newer one wins.
      if (copy && copy.savedAt > (saved.savedAt || 0)) content = cleanContent(copy)
    } else {
      this.activeId = FIRST_FILE_ID
      this.files = [{ id: FIRST_FILE_ID, name: 'Untitled' }]
      const copy = stored.has(FIRST_FILE_ID) ? await this.read(FIRST_FILE_ID) : null
      if (copy && saved && copy.design.length && JSON.stringify(copy.design) !== JSON.stringify(content.design)) {
        // An older Scobe was used in between and saved something else here. Keep both.
        const id = crypto.randomUUID()
        await this.storage.write(id, { ...copy, id })
        stored.add(id)
      } else if (copy && !saved) content = cleanContent(copy)
    }
    // Any saved copy that isn't listed was open too (an older Scobe drops the list, or the app stopped mid-save).
    for (const id of stored) {
      if (this.has(id)) continue
      const doc = await this.read(id)
      if (doc) this.files = [...this.files, cleanMeta(doc)]
    }
    this.live.set(content)
    return content
  }

  private read(id: string): Promise<FileDoc | null> {
    return this.storage.read(id).then(readDoc, () => null)
  }

  private upsert(meta: OpenFileMeta): void {
    const next = cleanMeta(meta)
    this.files = this.has(next.id) ? this.files.map((file) => (file.id === next.id ? next : file)) : [...this.files, next]
  }

  private queue(id: string, content: FileContent): void {
    const meta = this.files.find((file) => file.id === id)
    if (meta) this.waiting.set(id, { version: 1, ...meta, ...content, savedAt: this.now() })
  }

  // One write at a time, in order.
  private enqueue(work: () => Promise<void>): Promise<void> {
    const next = this.chain.then(work, work)
    this.chain = next.catch(() => {})
    return next
  }
}

function cleanMeta(file: OpenFileMeta): OpenFileMeta {
  const meta: OpenFileMeta = { id: file.id, name: String(file.name || 'Untitled').slice(0, 200) }
  if (typeof file.folder === 'string') meta.folder = file.folder
  if (Number.isFinite(file.editedAt)) meta.editedAt = file.editedAt
  return meta
}

/** Pages for a file being archived: its own list, plus any page its layers sit on that the list is missing. */
export function pagesForArchive(design: DesignNode[], pages: DesignPage[], libraryPageId: string): DesignPage[] {
  const listed = new Set(pages.map((page) => page.id))
  const missing = [...new Set(design.map((node) => node.pageId || DEFAULT_PAGE.id))].filter((id) => !listed.has(id) && id !== libraryPageId)
  const all = [...pages, ...missing.map((id, index) => ({ ...DEFAULT_PAGE, id, name: `Page ${pages.length + index + 1}` }))]
  return all.length ? all : [{ ...DEFAULT_PAGE }]
}
