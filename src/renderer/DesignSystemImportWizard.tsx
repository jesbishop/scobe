import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, ArrowRight, Braces, Check, ClipboardPaste, FileCode2, FolderGit2, LayoutTemplate, Package, X } from 'lucide-react'
import {
  parseDesignSystemFiles,
  type ImportedDesignSystem,
  type SourceFile
} from '../shared/designSystemImport'
import { toPageStyles } from '../shared/designSystemToScobe'
import { applyImportChoices, findConflicts, identicalKeys, type ConflictResolution } from '../shared/designSystemApply'
import { readVariables, writeVariables } from './variableStore'
import { readFileStyles, writeFileStyles, type FileStyle } from './styleStore'
import { importRepositoryProgressively } from './repositoryDesignSystem'
import { markImportedSystem, readSystemMeta, selectSystem } from './designSystems'
import './designSystemImport.css'

export type ImportSource = 'github' | 'paste'
type Step = 1 | 2 | 3 | 4
type Picked = { name: string; target: string; files: SourceFile[]; image?: string }
type Tab = 'colors' | 'type' | 'numbers' | 'effects'
type Result = {
  updated: boolean
  collection: string
  added: number
  replaced: number
  kept: number
  both: number
  styles: number
  components: number
  counts: Record<string, number>
  modes: number
  fonts: string[]
}

const FORMATS = ['shadcn/ui', 'Tailwind v3 / v4', 'CSS variables', 'DTCG', 'Tokens Studio', 'SCSS', 'Fontsource']

const SOURCES: Array<{ id: ImportSource; title: string; body: string; badge?: string }> = [
  { id: 'github', title: 'Repository', body: 'Add a public or private repository from GitHub or GitLab.', badge: 'Recommended' },
  { id: 'paste', title: 'Paste CSS', body: 'Paste a :root block, .dark overrides, a Tailwind v4 @theme or token JSON.' }
]

const STEPS: Array<[string, string]> = [
  ['Choose source', 'Repository or paste'],
  ['Detected files', 'What Scobe found'],
  ['Preview & map', 'Names, modes, conflicts'],
  ['Done', 'Place or open Variables']
]

/** Guess a file name for pasted text so the importer picks the right parser. */
export function pastedFile(text: string): SourceFile {
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed)) return { path: 'pasted.tokens.json', content: trimmed }
  if (/module\.exports|export default|theme\s*:/.test(trimmed) && !/[:;]\s*$/.test(trimmed.split('\n')[0] || '')) return { path: 'tailwind.config.js', content: trimmed }
  if (/^\s*\$[\w-]+\s*:/m.test(trimmed)) return { path: 'pasted.scss', content: trimmed }
  return { path: 'pasted.css', content: trimmed }
}

function kindOf(path: string, content: string): string {
  const name = path.split(/[\\/]/).pop() || path
  if (name === 'package.json') return 'Fontsource packages'
  if (/tailwind\.config/.test(name)) return 'Tailwind · theme'
  if (/\.tokens?\.json$|tokens.*\.json$/i.test(name) || /"\$value"|"\$type"/.test(content)) return 'Design tokens · JSON'
  if (/\.s[ac]ss$/.test(name)) return 'SCSS variables'
  if (/@theme/.test(content)) return 'Tailwind v4 @theme'
  if (/--(background|foreground|primary)\s*:/.test(content)) return `shadcn/ui · ${/\.dark\b/.test(content) ? 'Light + .dark' : 'Light'}`
  if (/\.css$/.test(name)) return 'CSS custom properties'
  return 'Source file'
}

function countBySource(ds: ImportedDesignSystem, path: string) {
  const from = (source: string) => source === path || source.startsWith(`${path}:`)
  return {
    colors: ds.colors.filter((c) => from(c.source)).length,
    type: ds.textStyles.filter((t) => from(t.source)).length,
    numbers: ds.numbers.filter((n) => from(n.source)).length,
    shadows: ds.shadows.filter((s) => from(s.source)).length,
    fonts: ds.fonts.filter((f) => from(f.source)).length
  }
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`
}

function totalsLine(ds: ImportedDesignSystem): string {
  return [
    ds.colors.length && plural(ds.colors.length, 'color'),
    ds.textStyles.length && plural(ds.textStyles.length, 'text style'),
    ds.numbers.length && plural(ds.numbers.length, 'number'),
    ds.fonts.length && plural(ds.fonts.length, 'font'),
    ds.shadows.length && plural(ds.shadows.length, 'shadow')
  ]
    .filter(Boolean)
    .join(', ')
}

function shadowCss(ds: ImportedDesignSystem['shadows'][number]): string {
  return ds.layers.map((l) => `${l.inset ? 'inset ' : ''}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${l.hex}${Math.round(l.opacity * 255).toString(16).padStart(2, '0')}`).join(', ')
}

/**
 * Direction 5 onboarding: a four-step import of a design system built outside Scobe — choose a
 * source, confirm the detected files, review names and conflicts, then place it or open Variables.
 */
export function DesignSystemImportWizard({
  fileId,
  initialSource = 'github',
  initialProvider = 'github',
  onClose,
  onPlace
}: {
  fileId: string
  initialSource?: ImportSource
  initialProvider?: 'github' | 'gitlab'
  onClose: () => void
  onPlace: () => void
}) {
  const [step, setStep] = useState<Step>(1)
  const [source, setSource] = useState<ImportSource>(initialSource === 'paste' ? 'paste' : 'github')
  const [picked, setPicked] = useState<Picked | null>(null)
  const [paste, setPaste] = useState('')
  const [repoInput, setRepoInput] = useState('')
  const [branchInput, setBranchInput] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')
  const [tokenInput, setTokenInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scanLog, setScanLog] = useState<string[]>([])
  const [scanDone, setScanDone] = useState(false)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [preview, setPreview] = useState(0)
  const [github, setGithub] = useState<Awaited<ReturnType<typeof window.vanta.listGithubRepositories>>>(null)
  const [provider, setProvider] = useState<'github' | 'gitlab'>(initialProvider)
  const [connectOpen, setConnectOpen] = useState(false)
  const [connectionError, setConnectionError] = useState('')
  const [checkingAccount, setCheckingAccount] = useState(true)
  const providerName = provider === 'github' ? 'GitHub' : 'GitLab'
  const [repoSearch, setRepoSearch] = useState('')
  const [repoOwner, setRepoOwner] = useState('')
  const matchingRepos = github?.repositories.filter((repo) =>
    (!repoOwner || repo.full_name.startsWith(repoOwner + '/')) &&
    repo.full_name.toLowerCase().includes(repoSearch.trim().toLowerCase())) || []
  useEffect(() => {
    let active = true
    if (source === 'github') {
      setCheckingAccount(true)
      const list = provider === 'github' ? window.vanta?.listGithubRepositories : window.vanta?.listGitLabRepositories
      void Promise.resolve().then(() => list?.()).then((account) => {
        if (active) setGithub(account ?? null)
      }).catch((error: unknown) => {
        if (active) setConnectionError(error instanceof Error ? error.message : 'Could not load your account.')
      }).finally(() => {
        if (active) setCheckingAccount(false)
      })
    }
    return () => { active = false }
  }, [source, provider])
  const connect = async () => {
    if (!tokenInput.trim() || busy) return
    setBusy(true)
    setConnectionError('')
    try {
      const list = provider === 'github' ? window.vanta.listGithubRepositories : window.vanta.listGitLabRepositories
      const account = await list(tokenInput.trim())
      if (!account) throw new Error(`Could not connect to ${providerName}.`)
      setGithub(account)
      setRepoOwner('')
      setTokenInput('')
      setConnectOpen(false)
    } catch (cause) {
      setConnectionError(cause instanceof Error ? cause.message : `Could not connect to ${providerName}.`)
    } finally {
      setBusy(false)
    }
  }
  const [tab, setTab] = useState<Tab>('colors')
  const [collectionName, setCollectionName] = useState('')
  const [renames, setRenames] = useState<Record<string, string>>({})
  const [resolutions, setResolutions] = useState<Record<string, ConflictResolution>>({})
  const [result, setResult] = useState<Result | null>(null)
  /** Collection id of the imported system this updates; empty means a new design system. */
  const [target, setTarget] = useState('')
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const selectedFiles = useMemo(() => (picked ? picked.files.filter((f) => !off.has(f.path)) : []), [picked, off])
  const parsed = useMemo(() => (picked ? parseDesignSystemFiles(selectedFiles, picked.name) : null), [picked, selectedFiles])
  const allParsed = useMemo(() => (picked ? parseDesignSystemFiles(picked.files, picked.name) : null), [picked])

  // Renames from the mapping table, applied before conflicts are computed and before writing.
  const mapped = useMemo<ImportedDesignSystem | null>(() => {
    if (!parsed) return null
    const name = (key: string, fallback: string) => (renames[key]?.trim() ? renames[key].trim() : fallback)
    return {
      ...parsed,
      colors: parsed.colors.map((c, i) => ({ ...c, name: name(`color:${i}`, c.name) })),
      numbers: parsed.numbers.map((n, i) => ({ ...n, name: name(`number:${i}`, n.name) })),
      fonts: parsed.fonts.map((f, i) => ({ ...f, name: name(`font:${i}`, f.name) })),
      textStyles: parsed.textStyles.map((t, i) => ({ ...t, name: name(`text:${i}`, t.name) })),
      shadows: parsed.shadows.map((s, i) => ({ ...s, name: name(`shadow:${i}`, s.name) }))
    }
  }, [parsed, renames])
  const existing = useMemo(() => readVariables(fileId), [fileId, step])
  const importedSystems = useMemo(() => {
    const meta = readSystemMeta(fileId)
    return Object.entries(meta)
      .filter(([, info]) => info.source)
      .map(([id, info]) => {
        const collection =
          existing.collections.find((c) => c.systemId === id) || existing.collections.find((c) => c.id === id)
        return { id, name: info.name || collection?.name || 'Design system', source: info.source, collectionId: collection?.id }
      })
  }, [existing, fileId])
  const targetCollectionId = target ? importedSystems.find((s) => s.id === target)?.collectionId || target : ''
  const conflicts = useMemo(() => (mapped && targetCollectionId ? findConflicts(existing, mapped, targetCollectionId) : []), [existing, mapped, targetCollectionId])
  const same = useMemo(() => (mapped && targetCollectionId ? identicalKeys(existing, mapped, targetCollectionId) : new Set<string>()), [existing, mapped, targetCollectionId])
  const conflictKeys = useMemo(() => new Set(conflicts.map((c) => c.key)), [conflicts])
  const hasDark = Boolean(mapped?.colors.some((c) => c.dark))

  const close = () => onClose()

  const startScan = (next: Picked) => {
    setPicked(next)
    setOff(new Set())
    setPreview(0)
    setRenames({})
    setResolutions({})
    setCollectionName(next.name)
    // Re-importing the same folder or file updates that system instead of adding a duplicate.
    const meta = readSystemMeta(fileId)
    const variables = readVariables(fileId)
    const match =
      Object.entries(meta).find(([, info]) => info.source === next.target)?.[0] ||
      variables.collections.find((c) => meta[c.id]?.source === next.target)?.id ||
      ''
    setTarget(match)
    setScanDone(false)
    setScanLog([])
    setStep(2)
    timers.current.forEach((t) => window.clearTimeout(t))
    const ds = parseDesignSystemFiles(next.files, next.name)
    const lines = [
      `Reading ${plural(next.files.length, 'file')} from ${next.name}`,
      ...next.files.slice(0, 7).map((file) => {
        const counts = countBySource(ds, file.path)
        const found = [counts.colors && plural(counts.colors, 'color'), counts.type && plural(counts.type, 'type style'), counts.numbers && plural(counts.numbers, 'number'), counts.fonts && plural(counts.fonts, 'font'), counts.shadows && plural(counts.shadows, 'shadow')].filter(Boolean)
        return `Parsing ${file.path} — ${found.length ? found.join(', ') : 'no tokens'}`
      }),
      ds.colors.some((c) => c.dark) ? 'Paired light and dark values' : 'Single color mode',
      `Found ${totalsLine(ds) || 'no tokens'}`
    ]
    lines.forEach((line, i) => timers.current.push(window.setTimeout(() => setScanLog((log) => [...log, line]), 160 * (i + 1))))
    timers.current.push(window.setTimeout(() => setScanDone(true), 160 * (lines.length + 1) + 200))
  }

  const pickFromGithub = async (repository = repoInput, branch = branchInput) => {
    if (typeof window.vanta.importDesignSystemGithub !== 'function') {
      setError('Restart Scobe to enable GitHub importing.')
      return
    }
    if (!repository.trim()) {
      setError(`Enter a ${providerName} repository (namespace/name or URL).`)
      return
    }
    setBusy(true)
    setError('')
    try {
      await importRepositoryProgressively(fileId, document.documentElement.dataset.pageId || 'page-1', {
        provider, repo: repository.trim(), branch: branch.trim() || undefined
      }, previewUrl.trim() || undefined, onClose)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  const primary = () => {
    if (step === 1) {
      if (source === 'paste') {
        if (!paste.trim()) return
        startScan({ name: 'Pasted design system', target: 'Pasted text', files: [pastedFile(paste)] })
      } else void pickFromGithub()
      return
    }
    if (step === 2) {
      setStep(3)
      return
    }
    if (step === 3 && mapped) {
      const targetName = importedSystems.find((system) => system.id === target)?.name
      const existing = readVariables(fileId)
      const applied = tokenCount ? applyImportChoices(existing, mapped, {
        collectionName: collectionName || mapped.name,
        resolutions,
        targetCollectionId: targetCollectionId || undefined,
        targetSystemId: target || undefined
      }) : { state: existing, collectionId: undefined, systemId: undefined, added: 0, replaced: 0, kept: 0, both: 0 }
      if (tokenCount) writeVariables(fileId, applied.state)
      const systemId = target || applied.systemId || applied.collectionId || crypto.randomUUID()
      if (systemId && picked) markImportedSystem(fileId, systemId, picked.target, collectionName || mapped.name, picked.image)
      // Styles belong to their system, so two systems can both have "Heading/H1".
      const current = readFileStyles(fileId)
      const styleKey = (style: FileStyle) => `${style.systemId || ''}:${style.kind}:${style.name.toLowerCase()}`
      const taken = new Set(current.map(styleKey))
      const additions = (toPageStyles(mapped) as unknown as FileStyle[]).map((style) => ({ ...style, systemId })).filter((style) => !taken.has(styleKey(style)))
      if (additions.length) writeFileStyles([...current, ...additions], fileId)
      if (systemId) selectSystem(fileId, systemId)
      const componentMasters = 0
      window.dispatchEvent(new Event(`ds-file:${fileId}`))
      window.dispatchEvent(new CustomEvent('scobe:variables-updated', { detail: fileId }))
      setResult({
        updated: Boolean(target),
        collection: targetName || collectionName || mapped.name,
        ...applied,
        styles: additions.length,
        components: componentMasters,
        counts: {
          colors: mapped.colors.length,
          type: mapped.textStyles.length,
          numbers: mapped.numbers.length,
          fonts: mapped.fonts.length,
          shadows: mapped.shadows.length,
          components: componentMasters
        },
        modes: hasDark ? 2 : 1,
        fonts: [...new Set(mapped.fonts.map((f) => f.family.split(',')[0].replace(/["']/g, '').trim()))].slice(0, 3)
      })
      setStep(4)
    }
  }

  const tokenCount = mapped ? mapped.colors.length + mapped.textStyles.length + mapped.numbers.length + mapped.fonts.length + mapped.shadows.length : 0
  const primaryLabel =
    step === 1
      ? source === 'github'
        ? busy
          ? 'Fetching…'
          : 'Add repository'
        : 'Read pasted text'
      : step === 2
        ? 'Continue'
        : `Import ${plural(tokenCount, 'token')}`
  const primaryDisabled =
    busy ||
    (step === 1 && source === 'github' && !repoInput.trim()) ||
    (step === 1 && source === 'paste' && !paste.trim()) ||
    (step === 2 && (!scanDone || !tokenCount)) ||
    (step === 3 && !tokenCount)
  const footInfo =
    step === 1
      ? 'Nothing is written until you import'
      : step === 2
        ? scanDone ? `${selectedFiles.length} of ${plural(picked?.files.length || 0, 'file')} selected` : 'Scanning…'
        : step === 3
          ? `${conflicts.length ? `${plural(conflicts.length, 'conflict')} · ` : ''}${mapped ? totalsLine(mapped) : ''}`
          : `Imported into ${result?.collection}`

  const titles: Record<Step, [string, string]> = {
    1: ['Add repository', 'Import components, colors, typography, spacing, and effects into this file.'],
    2: ['Here’s what we found', 'Untick anything you don’t want. Click a file to preview it.'],
    3: ['Preview & mapping', 'Rename tokens, check both modes and resolve conflicts before anything is written.'],
    4: ['', '']
  }

  const sw = (hex?: string, opacity = 1) => (hex ? <span className="dsi-sw" style={{ background: hex, opacity }} /> : <span className="dsi-sw is-empty" />)
  const status = (key: string) =>
    conflictKeys.has(key) ? <span className="dsi-tag is-amber">Conflict</span> : same.has(key) ? <span className="dsi-tag">Exists</span> : <span className="dsi-tag is-green">New</span>
  const nameInput = (key: string, value: string) => (
    <input className="dsi-map" value={renames[key] ?? value} spellCheck={false} onChange={(event) => setRenames((r) => ({ ...r, [key]: event.target.value }))} />
  )
  const previewFile = picked?.files[preview]

  return createPortal(
    <div className="dsi-overlay" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="dsi-modal" role="dialog" aria-label="Import design system">
        <aside className="dsi-stepper">
          <div className="dsi-stepper-head">
            <span className="dsi-mark"><Braces size={14} /></span>
            Import design system
          </div>
          <ol>
            {STEPS.map(([title, hint], i) => {
              const n = (i + 1) as Step
              const state = n === step ? 'is-current' : n < step ? 'is-done' : ''
              return (
                <li key={title} className={`dsi-step ${state}`}>
                  <span className="dsi-num">{n < step ? <Check size={12} strokeWidth={3} /> : n}</span>
                  <div>
                    <b>{title}</b>
                    <small>{hint}</small>
                  </div>
                </li>
              )
            })}
          </ol>
          <div className="dsi-reads">
            <b>Reads</b>
            <div className="dsi-formats">
              {FORMATS.map((format) => (
                <span key={format} className="dsi-tag">{format}</span>
              ))}
            </div>
          </div>
        </aside>

        <section className="dsi-content">
          {step !== 4 && (
            <header className="dsi-head">
              <div>
                <h2>{titles[step][0]}</h2>
                <p>{titles[step][1]}</p>
              </div>
              <button type="button" className="dsi-icon" aria-label="Close" onClick={close}>
                <X size={16} />
              </button>
            </header>
          )}

          <div className="dsi-body" key={step}>
            {step === 1 && (
              <>
                <div className="dsi-sources dsi-sources-2">
                  {SOURCES.map((item) => {
                    const Icon = item.id === 'github' ? FolderGit2 : ClipboardPaste
                    return (
                      <button key={item.id} type="button" className={`dsi-source${source === item.id ? ' is-on' : ''}`} onClick={() => setSource(item.id)}>
                        <span className="dsi-source-icon"><Icon size={16} /></span>
                        <b>{item.title}</b>
                        <small>{item.body}</small>
                        {item.badge && <span className="dsi-tag is-blue dsi-badge">{item.badge}</span>}
                      </button>
                    )
                  })}
                </div>
                <div className="dsi-detail">
                  {source === 'github' && (
                    <>
                      <div className="dsi-provider-bar">
                        <select aria-label="Repository provider" value={provider} disabled={busy} onChange={(event) => {
                          setProvider(event.target.value === 'gitlab' ? 'gitlab' : 'github')
                          setGithub(null)
                          setRepoOwner('')
                          setRepoSearch('')
                          setRepoInput('')
                          setBranchInput('')
                          setPreviewUrl('')
                          setConnectionError('')
                          setError('')
                          setTokenInput('')
                        }}>
                          <option value="github">GitHub</option>
                          <option value="gitlab">GitLab</option>
                        </select>
                        {github && <span className="dsi-connected-account"><img src={github.avatar} alt="" />{github.login}</span>}
                        <button className="dsi-btn" type="button" disabled={busy || checkingAccount} onClick={() => {
                          setTokenInput('')
                          setConnectOpen(true)
                        }}>{checkingAccount ? 'Checking account…' : github ? 'Change account' : `Connect to ${providerName}`}</button>
                      </div>
                      {connectionError && !connectOpen && <p role="status" className="dsi-muted">{connectionError}</p>}
                      {github && (
                        <div className="dsi-repo-picker">
                          <div className="dsi-repo-toolbar">
                            <select aria-label="Repository owner" value={repoOwner} onChange={(event) => setRepoOwner(event.target.value)}>
                              <option value="">All owners</option>
                              {[...new Set(github.repositories.map((repo) => repo.full_name.split('/')[0]))].sort().map((owner) => <option key={owner}>{owner}</option>)}
                            </select>
                            <input aria-label="Search repositories" placeholder={`Search ${github.login}`} value={repoSearch} onChange={(event) => setRepoSearch(event.target.value)} />
                          </div>
                          <div className="dsi-repo-list">
                            {!matchingRepos.length && <p className="dsi-muted">No repositories match.</p>}
                            {matchingRepos.map((repo) => (
                              <div className="dsi-repo-item" key={repo.full_name}>
                                <FolderGit2 size={14} />
                                <span title={repo.full_name}>{repoOwner ? repo.full_name.split('/').slice(1).join('/') : repo.full_name}</span>
                                <small>{repo.private ? 'Private' : ''}</small>
                                <button type="button" disabled={busy} onClick={() => void pickFromGithub(repo.full_name, repo.default_branch)}>Add repository</button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <label className="dsi-option dsi-preview-url">
                        Preview URL (optional override)
                        <input className="dsi-field" type="url" value={previewUrl} placeholder="https://your-app.example or http://localhost:3000"
                          onChange={(event) => setPreviewUrl(event.target.value)} />
                        <small className="dsi-muted">Leave blank to build and start the repository automatically. Electron apps open their screens in a browser, with desktop features stood in. First-time dependency setup can take a few minutes.</small>
                      </label>
                      {busy && <p role="status" className="dsi-muted">Capturing the running interface and placing components on the canvas…</p>}
                      <details className="dsi-url-fallback" open={!github || undefined}>
                        <summary>Add by URL</summary>
                        <label className="dsi-option">
                          Repository
                          <input className="dsi-field" spellCheck={false} value={repoInput} placeholder={`https://${provider}.com/owner/repository`}
                            onChange={(event) => setRepoInput(event.target.value)}
                            onKeyDown={(event) => { if (event.key === 'Enter' && repoInput.trim() && !busy) void pickFromGithub() }} />
                        </label>
                        <label className="dsi-option">
                          Branch
                          <input className="dsi-field" spellCheck={false} value={branchInput} placeholder="Default branch" onChange={(event) => setBranchInput(event.target.value)} />
                        </label>
                      </details>
                      {connectOpen && (
                        <div className="dsi-connect-backdrop" onMouseDown={(event) => {
                          if (event.target === event.currentTarget && !busy) setConnectOpen(false)
                        }}>
                          <section className="dsi-connect-modal" role="dialog" aria-modal="true" aria-label={`Connect to ${providerName}`} onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                              event.stopPropagation()
                              if (!busy) setConnectOpen(false)
                            }
                          }}>
                            <header>
                              <button type="button" className="dsi-btn" disabled={busy} onClick={() => setConnectOpen(false)}>Back</button>
                              <button type="button" className="dsi-icon" aria-label="Close connection" disabled={busy} onClick={() => setConnectOpen(false)}><X size={16} /></button>
                            </header>
                            <form onSubmit={(event) => { event.preventDefault(); void connect() }}>
                              <div className="dsi-connect-brands" aria-hidden="true">
                                <span><Braces size={22} /></span><span><img src={`https://${provider}.com/favicon.ico`} alt="" /></span>
                              </div>
                              <h2>Connect to {providerName}</h2>
                              <p>Scobe needs read access to your account and the repositories you want to add.</p>
                              <button type="button" className="dsi-btn" onClick={() => void window.vanta.openExternal(provider === 'github'
                                ? 'https://github.com/settings/personal-access-tokens/new'
                                : 'https://gitlab.com/-/user_settings/personal_access_tokens')}>
                                Open {providerName} access settings
                              </button>
                              <label className="dsi-option">
                                {provider === 'github' ? 'Access token with read-only Contents access' : 'Access token with read_api scope'}
                                <input className="dsi-field" autoFocus value={tokenInput} type="password" autoComplete="off" spellCheck={false}
                                  onChange={(event) => setTokenInput(event.target.value)} />
                              </label>
                              {connectionError && <p role="alert">{connectionError}</p>}
                              <button className="dsi-btn is-primary" type="submit" disabled={busy || !tokenInput.trim()}>
                                {busy ? 'Connecting…' : 'Connect account'}
                              </button>
                            </form>
                          </section>
                        </div>
                      )}
                    </>
                  )}
                  {source === 'paste' && (
                    <>
                      <label className="dsi-label">Paste CSS, a Tailwind theme or token JSON</label>
                      <textarea
                        className="dsi-paste"
                        autoFocus
                        spellCheck={false}
                        value={paste}
                        placeholder={':root {\n  --background: 0 0% 100%;\n  --primary: 222 47% 11%;\n  --radius: 0.5rem;\n}\n.dark {\n  --background: 222 47% 7%;\n}'}
                        onChange={(event) => setPaste(event.target.value)}
                      />
                    </>
                  )}
                </div>
                {error && <p className="dsi-error" role="alert">{error}</p>}
              </>
            )}

            {step === 2 && picked && parsed && (
              !scanDone ? (
                <div className="dsi-scan">
                  <div className="dsi-scan-top">
                    <span>Scanning {picked.name}…</span>
                    <span>{Math.min(100, Math.round((scanLog.length / (Math.min(picked.files.length, 7) + 3)) * 100))}%</span>
                  </div>
                  <div className="dsi-bar"><i style={{ width: `${Math.min(100, (scanLog.length / (Math.min(picked.files.length, 7) + 3)) * 100)}%` }} /></div>
                  <div className="dsi-log">
                    {scanLog.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="dsi-files">
                    <div className="dsi-file-list">
                      {picked.files.map((file, i) => {
                        const counts = allParsed ? countBySource(allParsed, file.path) : null
                        const isOff = off.has(file.path)
                        const tags = counts
                          ? ([
                              counts.colors && [plural(counts.colors, 'color'), 'is-blue'],
                              counts.type && [plural(counts.type, 'type style'), ''],
                              counts.numbers && [plural(counts.numbers, 'number'), ''],
                              counts.fonts && [plural(counts.fonts, 'font'), 'is-green'],
                              counts.shadows && [plural(counts.shadows, 'shadow'), '']
                            ].filter(Boolean) as Array<[string, string]>)
                          : []
                        return (
                          <div key={file.path} className={`dsi-file${i === preview ? ' is-current' : ''}${isOff ? ' is-off' : ''}`} onClick={() => setPreview(i)}>
                            <button
                              type="button"
                              className={`dsi-check${isOff ? '' : ' is-on'}`}
                              aria-label={isOff ? `Include ${file.path}` : `Skip ${file.path}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                setOff((current) => {
                                  const next = new Set(current)
                                  if (next.has(file.path)) next.delete(file.path)
                                  else next.add(file.path)
                                  return next
                                })
                              }}
                            >
                              <Check size={10} strokeWidth={3.5} />
                            </button>
                            <span className="dsi-file-icon">{/package\.json$/.test(file.path) ? <Package size={15} /> : <FileCode2 size={15} />}</span>
                            <div className="dsi-file-text">
                              <div className="dsi-file-path">{file.path}</div>
                              <div className="dsi-file-kind">{kindOf(file.path, file.content)}</div>
                            </div>
                            <span className="dsi-file-tags">
                              {tags.length ? tags.slice(0, 3).map(([label, tone]) => <span key={label} className={`dsi-tag ${tone}`}>{label}</span>) : <span className="dsi-tag is-muted">No tokens</span>}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <pre className="dsi-code">
                      <span className="dsi-code-comment">{`// ${previewFile?.path || ''}\n`}</span>
                      {(previewFile?.content || '').split('\n').slice(0, 80).join('\n')}
                    </pre>
                  </div>
                  <div className={`dsi-summary${tokenCount ? '' : ' is-empty'}`}>
                    {tokenCount ? <Check size={14} strokeWidth={2.4} /> : <AlertTriangle size={14} />}
                    <span>{tokenCount ? <>Will import <b>{totalsLine(parsed)}</b>{hasDark ? ' with light and dark values' : ''}.</> : 'Nothing to import from the selected files.'}</span>
                  </div>
                </>
              )
            )}

            {step === 3 && mapped && (
              <>
                <div className="dsi-options">
                  <label className="dsi-option is-wide">
                    <span>Import as</span>
                    <select value={target} onChange={(event) => setTarget(event.target.value)}>
                      <option value="">New design system</option>
                      {importedSystems.map((system) => (
                        <option key={system.id} value={system.id}>
                          Update {system.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!target && (
                    <label className="dsi-option is-wide">
                      <span>Name</span>
                      <input value={collectionName} onChange={(event) => setCollectionName(event.target.value)} spellCheck={false} />
                    </label>
                  )}
                  <div className="dsi-option">
                    <span className={`dsi-dot${hasDark ? ' is-on' : ''}`} />
                    {hasDark ? 'Light & Dark modes' : 'Single mode'}
                  </div>
                </div>
                {target ? (
                  <p className="dsi-note">Updating keeps this system’s variables and the layers bound to them. New tokens are added, and anything that changed is listed below.</p>
                ) : (
                  <p className="dsi-note">This becomes its own design system. It won’t mix with other systems in this file, and you can switch between them from the Design system panel.</p>
                )}
                {conflicts.length > 0 && (
                  <div className="dsi-conflicts">
                    <div className="dsi-conflicts-head">
                      <AlertTriangle size={14} />
                      {plural(conflicts.length, 'conflict')} with variables already in this file
                      <span className="dsi-conflicts-all">
                        <button type="button" onClick={() => setResolutions(Object.fromEntries(conflicts.map((c) => [c.key, 'replace'])))}>Replace all</button>
                        <button type="button" onClick={() => setResolutions(Object.fromEntries(conflicts.map((c) => [c.key, 'keep'])))}>Keep all</button>
                      </span>
                    </div>
                    {conflicts.slice(0, 6).map((conflict) => {
                      const choice = resolutions[conflict.key] || 'keep'
                      const color = conflict.kind === 'color'
                      return (
                        <div key={conflict.key} className="dsi-conflict">
                          <code>{conflict.group}/{conflict.name}</code>
                          <span className="dsi-val">{color && sw(conflict.existing)}{conflict.existing}<small>in this file</small></span>
                          <span className="dsi-val">{color && sw(conflict.incoming)}{conflict.incoming}<small>incoming</small></span>
                          <div className="dsi-seg">
                            {(['keep', 'replace', 'both'] as const).map((option) => (
                              <button key={option} type="button" className={choice === option ? `is-on is-${option}` : ''} onClick={() => setResolutions((r) => ({ ...r, [conflict.key]: option }))}>
                                {option === 'both' ? 'Keep both' : option[0].toUpperCase() + option.slice(1)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                    {conflicts.length > 6 && <small className="dsi-more">+{conflicts.length - 6} more follow “Keep” unless you pick Replace all</small>}
                  </div>
                )}
                <div className="dsi-tabs">
                  {([
                    ['colors', 'Colors', mapped.colors.length],
                    ['type', 'Typography', mapped.textStyles.length + mapped.fonts.length],
                    ['numbers', 'Numbers', mapped.numbers.length],
                    ['effects', 'Effects', mapped.shadows.length]
                  ] as Array<[Tab, string, number]>).map(([id, label, count]) => (
                    <button key={id} type="button" className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
                      {label}
                      <span>{count}</span>
                    </button>
                  ))}
                </div>
                <div className="dsi-table-wrap">
                  <table className="dsi-table">
                    {tab === 'colors' && (
                      <>
                        <thead><tr><th>Source</th><th /><th>Scobe variable</th><th>Light</th>{hasDark && <th>Dark</th>}<th>Status</th></tr></thead>
                        <tbody>
                          {parsed!.colors.map((color, i) => {
                            const now = mapped.colors[i]
                            return (
                              <tr key={i}>
                                <td className="dsi-src">{color.cssVar || color.name}</td>
                                <td className="dsi-arrow"><ArrowRight size={12} /></td>
                                <td><span className="dsi-group">{color.group}/</span>{nameInput(`color:${i}`, color.name)}</td>
                                <td><span className="dsi-val">{sw(color.light.hex, color.light.opacity)}{color.light.hex}</span></td>
                                {hasDark && <td>{color.dark ? <span className="dsi-val">{sw(color.dark.hex, color.dark.opacity)}{color.dark.hex}</span> : <span className="dsi-muted">same</span>}</td>}
                                <td>{status(`${now.group}/${now.name}`.toLowerCase())}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </>
                    )}
                    {tab === 'type' && (
                      <>
                        <thead><tr><th>Source</th><th /><th>Name</th><th>Preview</th><th>Size / line</th><th>Status</th></tr></thead>
                        <tbody>
                          {parsed!.textStyles.map((style, i) => (
                            <tr key={`t${i}`}>
                              <td className="dsi-src">{style.source.split(/[\\/]/).pop()}</td>
                              <td className="dsi-arrow"><ArrowRight size={12} /></td>
                              <td>{nameInput(`text:${i}`, style.name)}</td>
                              <td><span style={{ fontFamily: style.fontFamily, fontWeight: style.fontWeight, fontSize: 13 }}>{style.fontFamily.split(',')[0].replace(/["']/g, '')} {style.fontWeight}</span></td>
                              <td className="dsi-mono">{style.fontSize}/{style.lineHeight}</td>
                              <td><span className="dsi-tag is-green">Text style</span></td>
                            </tr>
                          ))}
                          {parsed!.fonts.map((font, i) => {
                            const now = mapped.fonts[i]
                            return (
                              <tr key={`f${i}`}>
                                <td className="dsi-src">{font.cssVar || font.source.split(/[\\/]/).pop()}</td>
                                <td className="dsi-arrow"><ArrowRight size={12} /></td>
                                <td><span className="dsi-group">Typography/</span>{nameInput(`font:${i}`, font.name)}</td>
                                <td><span style={{ fontFamily: font.family, fontSize: 14 }}>Aa — {font.family.split(',')[0].replace(/["']/g, '')}</span></td>
                                <td className="dsi-mono">font</td>
                                <td>{status(`typography/${now.name}`.toLowerCase())}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </>
                    )}
                    {tab === 'numbers' && (
                      <>
                        <thead><tr><th>Source</th><th /><th>Scobe variable</th><th>Value</th><th /><th>Status</th></tr></thead>
                        <tbody>
                          {parsed!.numbers.map((number, i) => {
                            const now = mapped.numbers[i]
                            return (
                              <tr key={i}>
                                <td className="dsi-src">{number.cssVar || number.name}</td>
                                <td className="dsi-arrow"><ArrowRight size={12} /></td>
                                <td><span className="dsi-group">{number.group}/</span>{nameInput(`number:${i}`, number.name)}</td>
                                <td className="dsi-mono">{number.value}px</td>
                                <td>{number.group === 'Radius' ? <span className="dsi-radius" style={{ borderRadius: Math.min(10, number.value) }} /> : <span className="dsi-space" style={{ width: Math.max(2, Math.min(120, number.value * 1.5)) }} />}</td>
                                <td>{status(`${now.group}/${now.name}`.toLowerCase())}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </>
                    )}
                    {tab === 'effects' && (
                      <>
                        <thead><tr><th>Source</th><th /><th>Effect style</th><th>Preview</th><th>Layers</th><th>Status</th></tr></thead>
                        <tbody>
                          {parsed!.shadows.map((shadow, i) => (
                            <tr key={i}>
                              <td className="dsi-src">{shadow.cssVar || shadow.name}</td>
                              <td className="dsi-arrow"><ArrowRight size={12} /></td>
                              <td>{nameInput(`shadow:${i}`, shadow.name)}</td>
                              <td><span className="dsi-shadow" style={{ boxShadow: shadowCss(shadow) }} /></td>
                              <td className="dsi-mono">{shadow.layers.length}</td>
                              <td><span className="dsi-tag is-green">Effect style</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </>
                    )}
                  </table>
                  {((tab === 'colors' && !mapped.colors.length) ||
                    (tab === 'type' && !mapped.textStyles.length && !mapped.fonts.length) ||
                    (tab === 'numbers' && !mapped.numbers.length) ||
                    (tab === 'effects' && !mapped.shadows.length)) && <p className="dsi-empty-tab">Nothing in this category.</p>}
                </div>
              </>
            )}

            {step === 4 && result && (
              <div className="dsi-done">
                <button type="button" className="dsi-icon dsi-done-close" aria-label="Close" onClick={close}>
                  <X size={16} />
                </button>
                <div className="dsi-done-hero">
                  <span className="dsi-ok"><Check size={26} strokeWidth={2.5} /></span>
                  <h3>{result.updated ? `${result.collection} updated` : `${result.collection} imported`}</h3>
                  <p>{mapped ? totalsLine(mapped) : ''}</p>
                </div>
                <div className="dsi-stats">
                  {mapped &&
                    ([
                      ['Colors', result.counts.colors, <span key="c" className="dsi-vis">{mapped.colors.slice(0, 6).map((c, i) => <i key={i} style={{ background: c.light.hex }} />)}</span>],
                      ['Text styles', result.counts.type, <span key="t" className="dsi-vis is-type" style={{ fontFamily: mapped.textStyles[0]?.fontFamily || mapped.fonts[0]?.family }}>Aa</span>],
                      ['Numbers', result.counts.numbers, <span key="n" className="dsi-vis is-bars">{[4, 7, 10, 13, 18].map((h) => <i key={h} style={{ height: h }} />)}</span>],
                      ['Fonts', result.counts.fonts, <span key="f" className="dsi-vis is-type" style={{ fontFamily: mapped.fonts[1]?.family || mapped.fonts[0]?.family }}>Ag</span>],
                      ['Effects', result.counts.shadows, <span key="e" className="dsi-vis is-shadows">{mapped.shadows.slice(0, 3).map((s, i) => <i key={i} style={{ boxShadow: shadowCss(s) }} />)}</span>],
                      ...(result.counts.components
                        ? ([['Components', result.counts.components, <span key="cmp" className="dsi-vis is-type"><LayoutTemplate size={18} /></span>]] as Array<
                            [string, number, ReactElement]
                          >)
                        : [])
                    ] as Array<[string, number, ReactElement]>).map(([label, count, vis]) => (
                      <div key={label} className="dsi-stat">
                        {vis}
                        <b>{count}</b>
                        <span>{label}</span>
                      </div>
                    ))}
                </div>
                <div className="dsi-created">
                  <div>
                    <Check size={14} strokeWidth={2.4} />
                    <span>{result.updated ? <>Design system <b>{result.collection}</b> updated</> : <>Design system <b>{result.collection}</b> with {result.modes === 2 ? <><b>Light</b> and <b>Dark</b> modes</> : <b>one mode</b>}</>}</span>
                    <span className="dsi-tag">{result.updated ? `${plural(result.added, 'new variable')}` : plural(result.added, 'variable')}</span>
                  </div>
                  {result.styles > 0 && (
                    <div>
                      <Check size={14} strokeWidth={2.4} />
                      <span>Text and effect styles added to this file</span>
                      <span className="dsi-tag">{plural(result.styles, 'style')}</span>
                    </div>
                  )}
                  {result.components > 0 && (
                    <div>
                      <Check size={14} strokeWidth={2.4} />
                      <span>UI component masters placed on the canvas</span>
                      <span className="dsi-tag">{plural(result.components, 'component')}</span>
                    </div>
                  )}
                  {result.fonts.length > 0 && (
                    <div>
                      <Check size={14} strokeWidth={2.4} />
                      <span>Fonts {result.fonts.map((family, i) => <b key={family} style={{ fontFamily: family }}>{i ? `, ${family}` : family}</b>)}</span>
                      <span className="dsi-tag">from the project</span>
                    </div>
                  )}
                  {result.replaced + result.kept + result.both > 0 && (
                    <div>
                      <Check size={14} strokeWidth={2.4} />
                      <span>{plural(result.replaced + result.kept + result.both, 'conflict')} resolved</span>
                      <span className="dsi-tag">{result.replaced} replaced · {result.kept} kept · {result.both} kept both</span>
                    </div>
                  )}
                </div>
                <div className="dsi-done-actions">
                  <button
                    type="button"
                    className="dsi-btn is-primary is-xl"
                    onClick={() => {
                      onPlace()
                      close()
                    }}
                  >
                    <LayoutTemplate size={15} />
                    Place design system on canvas
                  </button>
                  <button
                    type="button"
                    className="dsi-btn is-xl"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('scobe:open-rail', { detail: 'variables' }))
                      close()
                    }}
                  >
                    <Braces size={15} />
                    Open Variables
                  </button>
                </div>
              </div>
            )}
          </div>

          {step !== 4 && (
            <footer className="dsi-foot">
              <span className="dsi-info">{footInfo}</span>
              {step > 1 && (
                <button type="button" className="dsi-btn is-ghost" onClick={() => setStep((step - 1) as Step)}>
                  Back
                </button>
              )}
              <button type="button" className="dsi-btn is-primary" disabled={primaryDisabled} onClick={primary}>
                {primaryLabel}
              </button>
            </footer>
          )}
        </section>
      </div>
    </div>,
    document.body
  )
}
