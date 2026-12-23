// Design system import for the browser build: a picked folder or file, a GitHub repository (read
// through the GitHub API and raw.githubusercontent.com, which allow cross-origin reads), or a
// GitLab repository (its archive endpoint allows cross-origin downloads). Mirrors the rules of
// src/main/designSystemScan.ts, which reads from disk and so cannot run here.
import type { ScannedComponent } from '../shared/designSystemImport'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.vercel', 'coverage', '.turbo', 'vendor', 'release'])
const MAX_DEPTH = 20
const MAX_FILES = 600
const MAX_BYTES = 600 * 1024
const MAX_ENTRIES = 50_000
/** Remote imports fetch each file separately, so cap how many component sources they read. */
const MAX_REMOTE_COMPONENTS = 250
const FAVICON_TYPES: Record<string, string> = { ico: 'image/x-icon', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' }
const COMPONENT_EXT = /\.(tsx|jsx?)$/i
const SKIP_COMPONENT_FILE = /^(.*\.(stories|story|test|spec|config)\.[^/]+|.*\.d\.ts)$/i

function isCandidate(rel: string): boolean {
  const lower = rel.toLowerCase()
  const base = lower.slice(lower.lastIndexOf('/') + 1)
  if (base === 'package.json') return true
  if (base === 'components.json') return true
  if (/\.(css|scss|sass|less)$/.test(base)) return !base.endsWith('.min.css')
  if (/^tailwind\.config\.(js|cjs|mjs|ts|cts|mts)$/.test(base)) return true
  if (base.endsWith('.json') && (base.endsWith('.tokens.json') || base === 'tokens.json' || /^design-tokens.*\.json$/.test(base) || /(^|\/)tokens\//.test(lower))) return true
  if (/^theme\.(ts|js|mjs|json)$/.test(base)) return true
  return /^(tokens|colors)\.(ts|js)$/.test(base)
}

function isComponentCandidate(rel: string): boolean {
  if (!COMPONENT_EXT.test(rel)) return false
  const base = rel.slice(rel.lastIndexOf('/') + 1)
  return !SKIP_COMPONENT_FILE.test(base) && !/(^|\/)(__tests__|__mocks__|\.storybook)(\/|$)/i.test(rel)
}

/** Whether a relative path sits in a folder the desktop scanner would skip. */
function skippedFolder(rel: string): boolean {
  const parts = rel.split('/').slice(0, -1)
  if (parts.length > MAX_DEPTH) return true
  return parts.some(part => SKIP_DIRS.has(part) || part.startsWith('.'))
}

type Entry = { path: string; size: number; read: () => Promise<Uint8Array> }
export type ScanResult = { root: string; files: { path: string; content: string }[]; components: ScannedComponent[]; skipped: number; image?: string }

const decoder = new TextDecoder()
const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

let componentReader: Promise<((path: string, source: string) => ScannedComponent[]) | null> | undefined
/** The component reader uses the TypeScript parser, so it loads only when an import needs it. */
function readComponents(): Promise<((path: string, source: string) => ScannedComponent[]) | null> {
  return (componentReader ??= import('../main/repositoryComponentSource')
    .then(module => module.readRepositoryComponents)
    .catch(() => null))
}

async function scan(root: string, entries: Entry[], options: { includeComponents?: boolean; remote?: boolean } = {}): Promise<ScanResult> {
  const files: ScanResult['files'] = []
  const components: ScannedComponent[] = []
  let image: string | undefined
  let considered = 0
  let skipped = 0
  let componentReads = 0
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path)).slice(0, MAX_ENTRIES)
  for (const entry of sorted) {
    const rel = entry.path
    if (skippedFolder(rel)) continue
    const icon = rel.match(/(?:^|\/)(?:favicon(?:-32(?:x32)?)?|apple-touch-icon)\.(ico|png|svg|webp)$/i)
    if (!image && icon && entry.size <= 128 * 1024) {
      try { image = `data:${FAVICON_TYPES[icon[1].toLowerCase()]};base64,${toBase64(await entry.read())}` } catch { /* a missing icon should not stop an import */ }
    }
    if (options.includeComponents !== false && isComponentCandidate(rel)) {
      if (entry.size >= MAX_BYTES || (options.remote && componentReads >= MAX_REMOTE_COMPONENTS)) skipped++
      else {
        try {
          componentReads++
          const source = decoder.decode(await entry.read())
          if (/<(?:[A-Za-z][\w.:-]*(?=[\s/>])|>)/.test(source)) {
            const reader = await readComponents()
            if (reader) components.push(...reader(rel, source))
          }
        } catch {
          skipped++
        }
      }
    }
    if (!isCandidate(rel)) continue
    if (++considered > MAX_FILES || entry.size >= MAX_BYTES) {
      skipped++
      continue
    }
    try {
      files.push({ path: rel, content: decoder.decode(await entry.read()) })
    } catch {
      skipped++
    }
  }
  return { root, files, components, skipped, image }
}

// ---------- Local files ----------

function pickFiles(folder: boolean): Promise<File[] | null> {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    if (folder) input.webkitdirectory = true
    else input.accept = '.css,.scss,.sass,.less,.json,.js,.cjs,.mjs,.ts'
    input.style.display = 'none'
    let settled = false
    const done = (value: File[] | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(value)
    }
    input.addEventListener('change', () => done(input.files?.length ? [...input.files] : null))
    input.addEventListener('cancel', () => done(null))
    document.body.append(input)
    input.click()
  })
}

export async function importLocal(mode: 'folder' | 'file') {
  const picked = await pickFiles(mode === 'folder')
  if (!picked) return null
  if (mode === 'file') {
    const file = picked[0]
    const result: ScanResult = file.size >= MAX_BYTES
      ? { root: '', files: [], components: [], skipped: 1 }
      : { root: '', files: [{ path: file.name, content: await file.text() }], components: [], skipped: 0 }
    return { ...result, target: file.name, name: file.name || 'Imported design system' }
  }
  const top = picked[0].webkitRelativePath.split('/')[0] || 'Imported design system'
  const entries: Entry[] = picked.map(file => ({
    path: file.webkitRelativePath.split('/').slice(1).join('/') || file.name,
    size: file.size,
    read: async () => new Uint8Array(await file.arrayBuffer())
  }))
  return { ...await scan(top, entries), target: top, name: top }
}

// ---------- GitHub ----------

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
  if (token?.trim()) headers.Authorization = `Bearer ${token.trim()}`
  return headers
}

function parseGithubRepo(input: string): { owner: string; repo: string; ref?: string } {
  const raw = input.trim().replace(/\.git$/i, '')
  if (!raw) throw new Error('Enter a GitHub repository (owner/repo or URL).')
  const url = raw.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)(?:\/(?:tree|blob)\/([^/\s#?]+))?/i)
  if (url) return { owner: url[1], repo: url[2], ref: url[3] || undefined }
  const short = raw.match(/^([^/\s]+)\/([^/\s#?]+)(?:@([^/\s#?]+))?$/)
  if (short) return { owner: short[1], repo: short[2], ref: short[3] || undefined }
  throw new Error('Couldn’t parse that repo. Use owner/repo or a github.com URL.')
}

const TOKEN_KEY = (provider: string) => `scobe-web:${provider}-token`
/** Tokens live only for this browser tab's session; the desktop app keeps them in the OS keychain. */
export const sessionToken = (provider: 'github' | 'gitlab') => {
  try { return sessionStorage.getItem(TOKEN_KEY(provider)) || undefined } catch { return undefined }
}
const rememberToken = (provider: 'github' | 'gitlab', token: string) => {
  try { sessionStorage.setItem(TOKEN_KEY(provider), token) } catch { /* the token still works for this call */ }
}

export async function listGithubRepositories(token?: string) {
  const credential = token || sessionToken('github')
  if (!credential) return null
  const headers = githubHeaders(credential)
  const account = await fetch('https://api.github.com/user', { headers })
  if (!account.ok) throw new Error('GitHub could not verify this account.')
  const { login, avatar_url } = await account.json() as { login: string; avatar_url: string }
  type Repository = { full_name: string; default_branch: string; private: boolean; language: string | null }
  const repositories: Repository[] = []
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&sort=updated&per_page=100&page=${page}`, { headers })
    if (!response.ok) throw new Error('GitHub could not list your repositories.')
    const batch = await response.json() as Repository[]
    repositories.push(...batch.map(({ full_name, default_branch, private: isPrivate, language }) => ({ full_name, default_branch, private: isPrivate, language })))
    if (!response.headers.get('link')?.includes('rel="next"')) break
  }
  if (token) rememberToken('github', token)
  return { login, avatar: avatar_url, repositories }
}

async function githubEntries(input: { repo: string; branch?: string; token?: string }) {
  const parsed = parseGithubRepo(input.repo)
  const token = input.token?.trim() || sessionToken('github')
  const headers = githubHeaders(token)
  let ref = input.branch?.trim() || parsed.ref
  if (!ref) {
    const info = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers })
    if (info.status === 404) throw new Error(`Repository ${parsed.owner}/${parsed.repo} was not found.${token ? '' : ' Private repos need a personal access token.'}`)
    if (info.status === 401 || info.status === 403) throw new Error('GitHub denied access. Check the token, or wait a little: GitHub limits how often a browser can ask without one.')
    if (!info.ok) throw new Error(`GitHub API error (${info.status}) while resolving ${parsed.owner}/${parsed.repo}.`)
    ref = ((await info.json()) as { default_branch?: string }).default_branch || 'main'
  }
  const tree = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { headers })
  if (tree.status === 404) throw new Error(`Couldn’t read ${parsed.owner}/${parsed.repo}@${ref}. Check the branch name.`)
  if (tree.status === 401 || tree.status === 403) throw new Error('GitHub denied access. Check the token, or wait a little: GitHub limits how often a browser can ask without one.')
  if (!tree.ok) throw new Error(`GitHub API error (${tree.status}).`)
  const body = await tree.json() as { tree: Array<{ path: string; type: string; size?: number }>; truncated?: boolean }
  const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
  const entries: Entry[] = body.tree.filter(item => item.type === 'blob').map(item => ({
    path: item.path,
    size: item.size || 0,
    read: async () => {
      // Public files come from raw.githubusercontent.com; with a token, the contents API reads private ones.
      const response = token
        ? await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents/${encodePath(item.path)}?ref=${encodeURIComponent(ref!)}`, { headers: { ...headers, Accept: 'application/vnd.github.raw' } })
        : await fetch(`https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(ref!)}/${encodePath(item.path)}`)
      if (!response.ok) throw new Error(`Could not read ${item.path}`)
      return new Uint8Array(await response.arrayBuffer())
    }
  }))
  return { entries, name: parsed.repo, target: `github:${parsed.owner}/${parsed.repo}@${ref}` }
}

// ---------- GitLab ----------

export async function listGitLabRepositories(token?: string) {
  const credential = token || sessionToken('gitlab')
  if (!credential) return null
  const headers = { Authorization: `Bearer ${credential}` }
  const account = await fetch('https://gitlab.com/api/v4/user', { headers })
  if (!account.ok) throw new Error('GitLab could not verify this account.')
  const { username, avatar_url } = await account.json() as { username: string; avatar_url: string }
  type Project = { path_with_namespace: string; default_branch: string | null; visibility: string }
  const repositories: Array<{ full_name: string; default_branch: string; private: boolean; language: null }> = []
  for (let page = 1; ; page++) {
    const response = await fetch(`https://gitlab.com/api/v4/projects?membership=true&simple=true&order_by=last_activity_at&per_page=100&page=${page}`, { headers })
    if (!response.ok) throw new Error('GitLab could not list your repositories.')
    const batch = await response.json() as Project[]
    repositories.push(...batch.flatMap(project => project.default_branch ? [{ full_name: project.path_with_namespace, default_branch: project.default_branch, private: project.visibility !== 'public', language: null }] : []))
    if (!response.headers.get('link')?.includes('rel="next"') && !response.headers.get('x-next-page')) break
  }
  if (token) rememberToken('gitlab', token)
  return { login: username, avatar: avatar_url, repositories }
}

async function gitlabEntries(input: { repo: string; branch?: string }) {
  const project = input.repo.trim().replace(/^https:\/\/gitlab\.com\//i, '').replace(/\.git$/i, '')
  if (!/^[\w.-]+(?:\/[\w.-]+)+$/.test(project)) throw new Error('Enter a GitLab.com repository URL or namespace/project.')
  const token = sessionToken('gitlab')
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {}
  const endpoint = `https://gitlab.com/api/v4/projects/${encodeURIComponent(project)}`
  const info = await fetch(endpoint, { headers })
  if (!info.ok) throw new Error('GitLab could not access this repository.')
  const { default_branch } = await info.json() as { default_branch?: string }
  const ref = input.branch?.trim() || default_branch
  if (!ref) throw new Error('This repository has no branch to add.')
  const params = new URLSearchParams({ sha: ref, include_lfs_blobs: 'false' })
  const response = await fetch(`${endpoint}/repository/archive.zip?${params}`, { headers })
  if (!response.ok) throw new Error('GitLab could not download this repository.')
  const entries = stripSingleRoot(readZip(new Uint8Array(await response.arrayBuffer())))
  return { entries, name: project.split('/').at(-1)!, target: `gitlab:${project}@${ref}` }
}

// ---------- ZIP (central directory + deflate via DecompressionStream) ----------

function readZip(bytes: Uint8Array): Entry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break }
  }
  if (end < 0) throw new Error('The repository download is not a readable archive.')
  const count = view.getUint16(end + 10, true)
  let offset = view.getUint32(end + 16, true)
  const entries: Entry[] = []
  for (let n = 0; n < count && offset + 46 <= bytes.length; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const size = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const local = view.getUint32(offset + 42, true)
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    offset += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/')) continue
    entries.push({
      path: name,
      size,
      read: async () => {
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
        const data = bytes.subarray(start, start + compressedSize)
        if (method === 0) return data
        if (method !== 8) throw new Error('Unsupported compression')
        const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
        return new Uint8Array(await new Response(stream).arrayBuffer())
      }
    })
  }
  return entries
}

function stripSingleRoot(entries: Entry[]): Entry[] {
  const roots = new Set(entries.map(entry => entry.path.split('/')[0]))
  if (roots.size !== 1 || entries.some(entry => !entry.path.includes('/'))) return entries
  return entries.map(entry => ({ ...entry, path: entry.path.slice(entry.path.indexOf('/') + 1) }))
}

export async function importRepository(input: { repo: string; branch?: string; token?: string; provider?: 'github' | 'gitlab'; renderedOnly?: boolean }) {
  if (!input || typeof input.repo !== 'string' || !input.repo.trim()) throw new Error('Enter a GitHub repository (owner/repo or URL).')
  const source = input.provider === 'gitlab' ? await gitlabEntries(input) : await githubEntries(input)
  const result = await scan(source.name, source.entries, { includeComponents: !input.renderedOnly, remote: input.provider !== 'gitlab' })
  return { ...result, target: source.target, name: source.name }
}
