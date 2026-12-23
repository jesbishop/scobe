import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ClipboardPaste, CornerDownLeft, FlaskConical, Folder, Mic, Plus, Search, X } from 'lucide-react'
import { useVoiceCapture } from './useVoiceCapture'
import type { DesignNode } from '../shared/types'
import { LayerThumbnail } from './LayerThumbnail'
import { importLocalSystem, importRepositoryProgressively, type RepositoryProvider } from './repositoryDesignSystem'
import {
  beginImport,
  clearImport,
  failImport,
  importHeadline,
  readImport,
  useImportProgress,
  type ImportProgress
} from './importProgress'

type Source = 'github' | 'gitlab' | 'folder' | 'paste'
type Account = Awaited<ReturnType<typeof window.vanta.listGithubRepositories>>

function GithubRepositoryPicker({ account, onSetup }: {
  account: NonNullable<Account>
  onSetup: (repo: NonNullable<Account>['repositories'][number]) => void
}) {
  const [search, setSearch] = useState('')
  const [owner, setOwner] = useState('')
  const owners = [...new Set(account.repositories.map(repo => repo.full_name.split('/')[0]))]
  const scoped = account.repositories.filter(repo => !owner || repo.full_name.startsWith(owner + '/'))
  const query = search.trim().toLowerCase()
  const visible = scoped.filter(repo => repo.full_name.toLowerCase().includes(query))

  return (
    <section className="dsc-github-picker" aria-label="GitHub repositories">
      <div className="dsc-github-bar">
        <label className="dsc-github-profile">
          {account.avatar ? <img src={account.avatar} alt="" /> : <SourceIcon id="github" />}
          <span>{owner || account.login}</span>
          <ChevronDown size={12} aria-hidden="true" />
          <select aria-label="Filter repositories by owner" value={owner} onChange={event => setOwner(event.target.value)}>
            <option value="">All accessible repositories</option>
            {owners.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="dsc-github-search">
          <Search size={14} />
          <input aria-label="Search GitHub repositories" placeholder={`Search ${scoped.length} repositories`}
            value={search} onChange={event => setSearch(event.target.value)} />
        </label>
      </div>
      <ul className="dsc-github-repositories">
        {visible.map(repo => (
          <li key={repo.full_name}>
            <div className="dsc-github-repo-details">
              <strong title={repo.full_name}>{repo.full_name.split('/').at(-1)}</strong>
              <small>{[repo.language || repo.default_branch, repo.private ? 'Private' : ''].filter(Boolean).join(' · ')}</small>
            </div>
            <button type="button" aria-label={`Set up ${repo.full_name}`} onClick={() => onSetup(repo)}>Set up</button>
          </li>
        ))}
      </ul>
      {!visible.length && <p className="dsc-muted">{query ? 'No repositories match your search.' : 'No repositories available.'}</p>}
      <button className="dsc-inline dsc-github-access" type="button"
        onClick={() => void window.vanta.openExternal('https://github.com/settings/personal-access-tokens')}>
        Adjust GitHub access <ArrowRight size={12} />
      </button>
    </section>
  )
}

const SOURCES: Array<{ id: Source; label: string }> = [
  { id: 'github', label: 'GitHub' },
  { id: 'gitlab', label: 'GitLab' },
  { id: 'folder', label: 'Folder' },
  { id: 'paste', label: 'Paste CSS' }
]

export function SourceIcon({ id, size = 14 }: { id: Source; size?: number }) {
  if (id === 'folder') return <Folder size={size} strokeWidth={1.8} />
  if (id === 'paste') return <ClipboardPaste size={size} strokeWidth={1.8} />
  return <img src={`https://${id}.com/favicon.ico`} data-provider={id} alt="" width={size} height={size} />
}

/** Reads "owner/repo", a github.com or gitlab.com URL, and an optional "@branch" or "#branch". */
export function parseRepositoryInput(raw: string, fallback: RepositoryProvider): { provider: RepositoryProvider; repo: string; branch?: string } | null {
  const text = raw.trim()
  if (!text) return null
  const provider: RepositoryProvider = /gitlab\.com/i.test(text) ? 'gitlab' : /github\.com/i.test(text) ? 'github' : fallback
  let rest = text.replace(/^https?:\/\/(www\.)?(github|gitlab)\.com\//i, '').replace(/\.git$/i, '').replace(/\/$/, '')
  let branch: string | undefined
  const tree = rest.match(/^(.+?)\/(?:-\/)?tree\/(.+)$/)
  if (tree) [, rest, branch] = tree
  const at = rest.match(/^([^@#\s]+)[@#](\S+)$/)
  if (at) [, rest, branch] = at
  if (!/^[\w.-]+(\/[\w.-]+)+$/.test(rest)) return null
  return { provider, repo: rest, branch }
}

const looksLikeToken = (text: string) => /^(ghp_|github_pat_|gho_|glpat-)[\w-]{10,}$/.test(text.trim())

// Messages already typed out stay typed out when the panel re-renders or reopens.
const typedOut = new Set<string>()

/** Assistant text that streams in word by word, the way a chat reply does. */
function StreamText({ id, text, onGrow }: { id: string; text: string; onGrow?: () => void }) {
  const words = useMemo(() => text.split(/(\s+)/), [text])
  const [count, setCount] = useState(() => (typedOut.has(id) ? words.length : 0))
  useEffect(() => {
    if (count >= words.length) {
      typedOut.add(id)
      return
    }
    const timer = window.setTimeout(() => {
      setCount((value) => Math.min(words.length, value + 2))
      onGrow?.()
    }, 28)
    return () => window.clearTimeout(timer)
  }, [count, words.length, id, onGrow])
  const done = count >= words.length
  return <p className={done ? '' : 'is-streaming'}>{words.slice(0, count).join('')}</p>
}

function elapsed(progress: ImportProgress, now: number) {
  const seconds = Math.max(0, Math.round(((progress.finishedAt || now) - progress.startedAt) / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.round(seconds / 60)} min`
}

/** Small page screens under a message, captioned above, like the setup example. */
function PagePreviews({ names, systemId, nodes }: { names: string[]; systemId?: string; nodes: DesignNode[] }) {
  const screens = useMemo(() => names.map((name) => ({
    name,
    node: nodes.find((node) => node.systemId === systemId && node.name === name && !node.componentDefinition &&
      Boolean(node.repositoryComponentPath?.startsWith('rendered:')) && !node.repositoryComponentPath?.startsWith('rendered:category:'))
  })), [names, systemId, nodes])
  return (
    <div className="dsc-pages">
      {screens.map(({ name, node }) => (
        <figure key={name} className="dsc-page">
          <figcaption>{name.replace(/\s*[—–·-]\s*(Desktop|Tablet|Mobile)$/i, '')}</figcaption>
          <div className={`dsc-page-art${node ? '' : ' is-pending'}`}>{node && <LayerThumbnail node={node} nodes={nodes} />}</div>
        </figure>
      ))}
    </div>
  )
}

function Bot({ children }: { children: ReactNode }) {
  return <div className="dsc-msg is-assistant">{children}</div>
}

/**
 * Design system setup as a plain chat in the left sidebar: pick where the code lives, then read
 * along as Scobe explains each step while it reads the code, starts the app and builds the canvas.
 */
export function DesignSystemSetupChat({
  fileId,
  nodes,
  canClose,
  onClose,
  onDone,
  firstRun = false,
  onToggleFirstRun
}: {
  fileId: string
  nodes: DesignNode[]
  canClose: boolean
  onClose: () => void
  onDone: () => void
  /** Development only: behave as a brand-new user would see it (no account connected yet). */
  firstRun?: boolean
  onToggleFirstRun?: () => void
}) {
  const progress = useImportProgress(fileId)
  const [source, setSource] = useState<Source>('github')
  const [sourceChosen, setSourceChosen] = useState(false)
  const [account, setAccount] = useState<Account>(null)
  const [checking, setChecking] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [now, setNow] = useState(Date.now())
  const voice = useVoiceCapture(text => setDraft(current => current ? current.trimEnd() + ' ' + text : text))
  const stopVoice = voice.stop
  const threadRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const running = progress?.status === 'running'
  useEffect(() => { if (running) stopVoice() }, [running, stopVoice])
  const provider: RepositoryProvider = source === 'gitlab' ? 'gitlab' : 'github'
  const providerName = provider === 'gitlab' ? 'GitLab' : 'GitHub'
  const repository = source === 'github' || source === 'gitlab'

  const sourceRequest = useRef(0)
  useEffect(() => () => { sourceRequest.current += 1 }, [])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [running])

  const scrollDown = useRef(() => {
    const thread = threadRef.current
    if (thread) thread.scrollTop = thread.scrollHeight
  }).current
  useEffect(() => {
    if (!progress && threadRef.current) threadRef.current.scrollTop = 0
    else scrollDown()
  }, [progress?.messages.length, progress?.status, source, account, checking, scrollDown])

  // Finished cleanly: let the last message land, then hand over to the full design system.
  useEffect(() => {
    if (progress?.status !== 'done' || progress.error) return
    const timer = window.setTimeout(onDone, 4200)
    return () => window.clearTimeout(timer)
  }, [progress?.status, progress?.error, onDone])

  // Auto-size the composer like a chat input.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(160, input.scrollHeight)}px`
  }, [draft, source])

  const pageId = () => document.documentElement.dataset.pageId || 'page-1'

  const startRepository = async (target: { provider: RepositoryProvider; repo: string; branch?: string }) => {
    if (running) return
    setNotice('')
    setDraft('')
    const repo = target.repo.replace(/^https?:\/\/(github|gitlab)\.com\//i, '')
    beginImport(fileId, { name: repo.split('/').at(-1) || repo, source: target.provider, label: repo, branch: target.branch, userText: `${repo}${target.branch ? ` · ${target.branch}` : ''}` })
    try {
      await importRepositoryProgressively(fileId, pageId(), target, undefined, () => {})
    } catch (error) {
      // Most failures are already in the chat; anything thrown before the importer took over is not.
      if (readImport(fileId)?.status === 'running') failImport(fileId, error instanceof Error ? error.message : String(error))
    }
  }

  const startLocal = async (input: { kind: 'folder' } | { kind: 'paste'; text: string }) => {
    if (running) return
    setNotice('')
    try {
      await importLocalSystem(fileId, pageId(), input)
      if (input.kind === 'paste') setDraft('')
    } catch {
      /* Shown in the chat. */
    }
  }

  const openSetupPopup = async (target: RepositoryProvider) => {
    try {
      await window.vanta.openRepositorySetupPopup(target)
    } catch {
      setNotice('Could not open a browser popup. You can still paste an access token or a public repository link.')
    }
  }

  const chooseSource = async (next: Source) => {
    const request = ++sourceRequest.current
    setSource(next)
    setSourceChosen(true)
    setDraft('')
    setNotice('')
    setAccount(null)

    if (next === 'folder') {
      await startLocal({ kind: 'folder' })
      return
    }
    if (next === 'paste') {
      inputRef.current?.focus()
      return
    }

    setChecking(true)
    try {
      const list = next === 'gitlab' ? window.vanta.listGitLabRepositories : window.vanta.listGithubRepositories
      const result = firstRun ? null : await list()
      if (request !== sourceRequest.current) return
      setAccount(result)
      setChecking(false)
      if (!result) {
        await new Promise(resolve => window.setTimeout(resolve, 1800))
        if (request === sourceRequest.current) await openSetupPopup(next)
      }
    } catch {
      if (request === sourceRequest.current) {
        setNotice('Could not check your account. Use the setup button or enter a public repository.')
      }
    } finally {
      if (request === sourceRequest.current) setChecking(false)
    }
  }

  const connect = async (token: string) => {
    if (connecting) return
    setConnecting(true)
    setNotice('')
    try {
      const list = provider === 'gitlab' ? window.vanta.listGitLabRepositories : window.vanta.listGithubRepositories
      const result = await list(token.trim())
      if (!result) throw new Error(`That token didn't work with ${providerName}.`)
      setAccount(result)
      setSourceChosen(true)
      setDraft('')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `Couldn't connect to ${providerName}.`)
    } finally {
      setConnecting(false)
    }
  }

  const submit = () => {
    const text = draft.trim()
    if (running || checking) return
    if (source === 'folder') return void startLocal({ kind: 'folder' })
    if (!text) return
    if (source === 'paste') return void startLocal({ kind: 'paste', text })
    sourceRequest.current += 1
    if (looksLikeToken(text)) return void connect(text)
    const exact = account?.repositories.find((repo) => repo.full_name.toLowerCase() === text.toLowerCase())
    if (exact) return void startRepository({ provider, repo: exact.full_name, branch: exact.default_branch })
    const parsed = parseRepositoryInput(text, provider)
    if (!parsed) {
      const only = repos.length === 1 ? repos[0] : null
      if (only) return void startRepository({ provider, repo: only.full_name, branch: only.default_branch })
      setNotice('Type a repository as owner/name, or paste its link.')
      return
    }
    void startRepository(parsed)
  }

  const query = repository && !looksLikeToken(draft) ? draft.trim().toLowerCase() : ''
  const repos = (account?.repositories || []).filter((repo) => repo.full_name.toLowerCase().includes(query)).slice(0, 6)

  const intro = () => {
    if (source === 'folder') {
      return (
        <Bot>
          <StreamText id="intro-folder" text="Choose your project folder and I'll read its colors, type and spacing, then lay them out on the canvas." onGrow={scrollDown} />
          <button type="button" className="dsc-inline" onClick={() => void startLocal({ kind: 'folder' })}><Folder size={13} /> Choose a folder</button>
        </Bot>
      )
    }
    if (source === 'paste') {
      return <Bot><StreamText id="intro-paste" text="Paste a :root block, a Tailwind @theme, or token JSON into the box below and send it. I'll turn it into variables and styles." onGrow={scrollDown} /></Bot>
    }
    if (checking) return <Bot><p className="dsc-thinking">Checking your {providerName} account</p></Bot>
    if (!account) {
      return (
        <Bot>
          <p>Connect {providerName} with a read-only access token, or enter a public repository like owner/name.</p>
          <button type="button" className="dsc-inline" onClick={() => {
            sourceRequest.current += 1
            void openSetupPopup(provider)
          }}>Create an access token <ArrowRight size={12} /></button>
        </Bot>
      )
    }
    if (source === 'github') {
      return <GithubRepositoryPicker key={account.login} account={account}
        onSetup={repo => void startRepository({ provider, repo: repo.full_name, branch: repo.default_branch })} />
    }
    return (
      <Bot>
        <StreamText id={`intro-repos-${provider}-${account.login}`} text={`Pick a repository from ${account.login}, or paste a link below.`} onGrow={scrollDown} />
        <div className="dsc-repo-list">
          {repos.map((repo) => (
            <button type="button" key={repo.full_name} className="dsc-repo" onClick={() => void startRepository({ provider, repo: repo.full_name, branch: repo.default_branch })}>
              <span className="dsc-repo-name" title={repo.full_name}>{repo.full_name}</span>
              {repo.private && <span className="dsc-repo-tag">Private</span>}
            </button>
          ))}
          {!repos.length && <p className="dsc-muted">No repositories match “{draft.trim()}”. Press Enter to use it as a link.</p>}
        </div>
      </Bot>
    )
  }

  const placeholder = running
    ? 'Setting up your design system…'
    : source === 'paste' ? 'Paste CSS variables, a Tailwind theme or tokens…'
      : source === 'folder' ? 'Press Enter to choose a folder'
        : account ? (source === 'github' ? 'Paste a repository link…' : 'Search your repos, or paste a link…') : `owner/repo, a ${providerName} link, or an access token`

  const inConversation = sourceChosen || Boolean(progress)
  const resetSource = () => {
    sourceRequest.current += 1
    setChecking(false)
    setAccount(null)
    clearImport(fileId)
    setSourceChosen(false)
    setSource('github')
    setDraft('')
    setNotice('')
    stopVoice()
  }

  const header = (
    <header className="dsc-head">
        <h2>{inConversation ? 'Design system' : 'Where does your codebase live?'}</h2>
        {inConversation && !running && (
          <button type="button" className="dsc-icon" aria-label="Choose another source" title="Choose another source" onClick={resetSource}>
            <ArrowLeft size={15} />
          </button>
        )}
        {import.meta.env.DEV && onToggleFirstRun && !running && (
          <button type="button" className={`dsc-dev${firstRun ? ' is-on' : ''}`} title={firstRun ? 'Exit first-run preview' : 'Preview first run'} aria-label={firstRun ? 'Exit first-run preview' : 'Preview first run'}
            onClick={() => { clearImport(fileId); onToggleFirstRun() }}>
            <FlaskConical size={12} />
          </button>
        )}
        {canClose && !running && (
          <button type="button" className="dsc-icon" aria-label="Back to design system" onClick={() => { clearImport(fileId); onClose() }}><X size={15} /></button>
        )}
      </header>
  )

  return (
    <div className="dsc">
      {inConversation && header}
      <div className="dsc-thread" ref={threadRef}>
        {!progress && sourceChosen && (
          <>
            <div className="dsc-msg is-user"><span>{SOURCES.find(item => item.id === source)?.label}</span></div>
            {intro()}
          </>
        )}
        {progress?.messages.map((message) => message.role === 'user'
          ? <div key={message.id} className="dsc-msg is-user"><span>{message.text}</span></div>
          : (
            <Bot key={message.id}>
              <StreamText id={message.id} text={message.text} onGrow={scrollDown} />
              {message.pages?.length ? <PagePreviews names={message.pages} systemId={progress.systemId} nodes={nodes} /> : null}
            </Bot>
          ))}
        {running && progress && (
          <p className="dsc-thinking">{importHeadline(progress).replace(/…$/, '')} · {elapsed(progress, now)}</p>
        )}
        {progress?.status === 'done' && (
          <button type="button" className="dsc-inline is-strong" onClick={onDone}>View design system <ArrowRight size={13} /></button>
        )}
        {progress?.status === 'error' && (
          <button type="button" className="dsc-inline" onClick={resetSource}>Try another source</button>
        )}
      </div>

      {!inConversation && header}
      {!inConversation && <div className="dsc-sources" aria-label="Where your code lives">
        {SOURCES.map((item) => (
          <button key={item.id} type="button"
            className="dsc-source"
            onClick={() => void chooseSource(item.id)}>
            <span className="dsc-source-label">
              <SourceIcon id={item.id} size={15} />
              <span>{item.label}</span>
            </span>
            <CornerDownLeft size={14} className="dsc-source-hint" aria-hidden="true" />
          </button>
        ))}
      </div>}

      <form className="dsc-composer" onSubmit={(event) => { event.preventDefault(); submit() }}>
        {(notice || voice.error) && <p className="dsc-notice" role="alert">{notice || voice.error}</p>}
        <div className={`dsc-box${running ? ' is-busy' : ''}${voice.active ? ' is-dictating' : ''}`}>
          <textarea
            ref={inputRef}
            rows={3}
            aria-label="Design system import input"
            value={draft}
            disabled={running}
            spellCheck={false}
            placeholder={sourceChosen ? placeholder : 'Paste a repository link…'}
            onChange={(event) => { setDraft(event.target.value); setNotice('') }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && source !== 'paste') { event.preventDefault(); submit() }
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); submit() }
            }}
          />
          <div className="dsc-box-row">
            <button type="button" className="dsc-add" aria-label="Choose a project folder" title="Choose a project folder"
              disabled={running} onClick={() => void startLocal({ kind: 'folder' })}><Plus size={17} /></button>
            <button type="button" className="dsc-mic" aria-label={voice.active ? 'Stop dictation' : 'Start dictation'}
              aria-pressed={voice.active} disabled={running} onClick={() => {
                if (voice.active) stopVoice()
                else { inputRef.current?.focus(); void voice.start() }
              }}><Mic size={15} /></button>
            <button type="submit" className="dsc-send" aria-label="Send" disabled={running || checking || (source !== 'folder' && !draft.trim()) || connecting}>
              <ArrowUp size={15} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
