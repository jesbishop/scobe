import { useEffect, useState } from 'react'

/**
 * Live state of a design system import, per file. The importer reports real milestones here
 * (code read, app started, components captured, layers built) and the sidebar chat renders them.
 */
export type ImportSourceKind = 'github' | 'gitlab' | 'folder' | 'paste'
export type ImportStepId = 'read' | 'foundations' | 'install' | 'start' | 'find' | 'build'
export type ImportStepState = 'pending' | 'active' | 'done' | 'skipped' | 'error'
export type ImportStep = { id: ImportStepId; label: string; state: ImportStepState; detail?: string }
/** `pages` names captured page screens to preview under the message, like a run of small thumbnails. */
export type ImportMessage = { id: string; role: 'assistant' | 'user'; text: string; at: number; pages?: string[] }
export type ImportProgress = {
  fileId: string
  systemId?: string
  name: string
  source: ImportSourceKind
  label: string
  branch?: string
  startedAt: number
  finishedAt?: number
  status: 'running' | 'done' | 'error'
  steps: ImportStep[]
  messages: ImportMessage[]
  built: number
  total: number
  error?: string
}

export const IMPORT_PROGRESS_EVENT = 'scobe:import-progress'

const LABELS: Record<ImportStepId, string> = {
  read: 'Reading your code',
  foundations: 'Adding colors & type',
  install: 'Installing dependencies',
  start: 'Starting your app',
  find: 'Finding components',
  build: 'Building on the canvas'
}

const imports = new Map<string, ImportProgress>()

function emit(fileId: string) {
  window.dispatchEvent(new CustomEvent(IMPORT_PROGRESS_EVENT, { detail: fileId }))
}

export function readImport(fileId: string): ImportProgress | null {
  return imports.get(fileId) || null
}

export function beginImport(fileId: string, init: { name: string; source: ImportSourceKind; label: string; branch?: string; userText?: string }) {
  const repository = init.source === 'github' || init.source === 'gitlab'
  const ids: ImportStepId[] = repository ? ['read', 'foundations', 'install', 'start', 'find', 'build'] : ['read', 'foundations']
  const now = Date.now()
  const progress: ImportProgress = {
    fileId,
    name: init.name,
    source: init.source,
    label: init.label,
    branch: init.branch,
    startedAt: now,
    status: 'running',
    steps: ids.map((id) => ({ id, label: id === 'read' && !repository ? 'Reading your files' : LABELS[id], state: id === 'read' ? 'active' : 'pending' })),
    messages: [],
    built: 0,
    total: 0
  }
  if (init.userText) progress.messages.push({ id: crypto.randomUUID(), role: 'user', text: init.userText, at: now })
  imports.set(fileId, progress)
  emit(fileId)
  return progress
}

function update(fileId: string, change: (progress: ImportProgress) => void) {
  const progress = imports.get(fileId)
  if (!progress) return
  change(progress)
  imports.set(fileId, { ...progress, steps: progress.steps.map((step) => ({ ...step })), messages: [...progress.messages] })
  emit(fileId)
}

export function say(fileId: string, text: string) {
  update(fileId, (progress) => {
    if (progress.messages.at(-1)?.text === text) return
    progress.messages.push({ id: crypto.randomUUID(), role: 'assistant', text, at: Date.now() })
  })
}

/** An assistant message with previews of the page screens it names. */
export function sayPages(fileId: string, text: string, pages: string[]) {
  update(fileId, (progress) => {
    progress.messages.push({ id: crypto.randomUUID(), role: 'assistant', text, at: Date.now(), pages })
  })
}

/** Marks a step; finishing a later step also finishes every earlier one that was still open. */
export function setStep(fileId: string, id: ImportStepId, state: ImportStepState, detail?: string) {
  update(fileId, (progress) => {
    const index = progress.steps.findIndex((step) => step.id === id)
    if (index < 0) return
    const step = progress.steps[index]
    step.state = state
    if (detail !== undefined) step.detail = detail
    if (state === 'active' || state === 'done') {
      for (const earlier of progress.steps.slice(0, index)) {
        if (earlier.state === 'pending' || earlier.state === 'active') earlier.state = earlier.id === 'install' && earlier.state === 'pending' ? 'skipped' : 'done'
      }
    }
  })
}

export function stepState(fileId: string, id: ImportStepId): ImportStepState | undefined {
  return imports.get(fileId)?.steps.find((step) => step.id === id)?.state
}

export function setBuildCount(fileId: string, built: number, total: number) {
  update(fileId, (progress) => {
    progress.built = built
    progress.total = total
    const step = progress.steps.find((item) => item.id === 'build')
    if (step && step.state !== 'done') step.detail = `${built} of ${total}`
  })
}

export function attachSystem(fileId: string, systemId: string, name?: string) {
  update(fileId, (progress) => {
    progress.systemId = systemId
    if (name) progress.name = name
  })
}

export function finishImport(fileId: string, text: string) {
  update(fileId, (progress) => {
    for (const step of progress.steps) if (step.state === 'pending' || step.state === 'active') step.state = step.state === 'pending' && step.id === 'install' ? 'skipped' : 'done'
    progress.status = 'done'
    progress.finishedAt = Date.now()
    progress.messages.push({ id: crypto.randomUUID(), role: 'assistant', text, at: Date.now() })
  })
}

export function failImport(fileId: string, error: string, kept = false) {
  update(fileId, (progress) => {
    const active = progress.steps.find((step) => step.state === 'active')
    if (active) active.state = kept ? 'done' : 'error'
    progress.status = kept ? 'done' : 'error'
    progress.error = error
    progress.finishedAt = Date.now()
    progress.messages.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      text: kept ? `I kept everything I'd built so far, but the rest didn't finish: ${error}` : `I had to stop: ${error}`,
      at: Date.now()
    })
  })
}

export function clearImport(fileId: string) {
  imports.delete(fileId)
  emit(fileId)
}

/** Headline for the progress card, from whichever step is running. */
export function importHeadline(progress: ImportProgress): string {
  if (progress.status === 'done') return `${progress.name} is ready`
  if (progress.status === 'error') return 'Setup stopped'
  const active = progress.steps.find((step) => step.state === 'active')
  switch (active?.id) {
    case 'read': return progress.source === 'folder' || progress.source === 'paste' ? 'Reading your files…' : 'Reading your code…'
    case 'foundations': return 'Adding colors & type…'
    case 'install': return 'Installing dependencies…'
    case 'start': return 'Starting your app…'
    case 'find': return 'Finding components…'
    case 'build': return progress.total ? `Building ${progress.built} of ${progress.total} components…` : 'Building on the canvas…'
    default: return 'Working…'
  }
}

/** 0–1 across the checklist, with the build step filling in as components land. */
export function importFraction(progress: ImportProgress): number {
  if (progress.status === 'done') return 1
  const weight: Record<ImportStepId, number> = { read: 1, foundations: 1, install: 2, start: 1.5, find: 1.5, build: 3 }
  const steps = progress.steps
  const total = steps.reduce((sum, step) => sum + weight[step.id], 0)
  let value = 0
  for (const step of steps) {
    if (step.state === 'done' || step.state === 'skipped') value += weight[step.id]
    else if (step.state === 'active') value += weight[step.id] * (step.id === 'build' && progress.total ? progress.built / progress.total : 0.35)
  }
  return Math.max(0.03, Math.min(0.98, value / total))
}

export function useImportProgress(fileId: string): ImportProgress | null {
  const [value, setValue] = useState(() => readImport(fileId))
  useEffect(() => {
    const onChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail === fileId) setValue(readImport(fileId))
    }
    setValue(readImport(fileId))
    window.addEventListener(IMPORT_PROGRESS_EVENT, onChange)
    return () => window.removeEventListener(IMPORT_PROGRESS_EVENT, onChange)
  }, [fileId])
  return value
}
