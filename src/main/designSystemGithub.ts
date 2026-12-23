/**
 * Fetch a GitHub repo as a zipball, extract to a temp dir, and return the path
 * so collectDesignSystemFiles can scan it the same way as a local folder.
 */
import { app, safeStorage } from 'electron'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export type GithubRepoRef = {
  owner: string
  repo: string
  /** Branch / tag / commit; empty means use the repo default branch. */
  ref?: string
}

export function parseGithubRepo(input: string): GithubRepoRef {
  const raw = input.trim()
  if (!raw) throw new Error('Enter a GitHub repository (owner/repo or URL).')

  const withoutGit = raw.replace(/\.git$/i, '')
  const urlMatch = withoutGit.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)(?:\/(?:tree|blob)\/([^/\s#?]+))?/i
  )
  if (urlMatch) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2],
      ref: urlMatch[3] || undefined
    }
  }

  const short = withoutGit.match(/^([^/\s]+)\/([^/\s#?]+)(?:@([^/\s#?]+))?$/)
  if (short) {
    return {
      owner: short[1],
      repo: short[2],
      ref: short[3] || undefined
    }
  }

  throw new Error('Couldn’t parse that repo. Use owner/repo or a github.com URL.')
}

function authHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Scobe-DesignSystemImport',
    'X-GitHub-Api-Version': '2022-11-28'
  }
  const trimmed = token?.trim()
  if (trimmed) headers.Authorization = `Bearer ${trimmed}`
  return headers
}

const credentialPath = (provider = 'github') => path.join(app.getPath('userData'), `${provider}-design-import.key`)

async function savedCredential(provider: string) {
  if (!safeStorage.isEncryptionAvailable()) return undefined
  try { return safeStorage.decryptString(await readFile(credentialPath(provider))) || undefined }
  catch { return undefined }
}

export async function listGitLabRepositories(token?: string) {
  const credential = token || await savedCredential('gitlab')
  if (!credential) return null
  const headers = { Authorization: `Bearer ${credential}` }
  const account = await fetch('https://gitlab.com/api/v4/user', { headers })
  if (!account.ok) throw new Error('GitLab could not verify this account.')
  const { username, avatar_url } = await account.json() as { username: string; avatar_url: string }
  type Project = { path_with_namespace: string; default_branch: string | null; visibility: string }
  const repositories = []
  for (let page = 1; ; page++) {
    const response = await fetch(`https://gitlab.com/api/v4/projects?membership=true&simple=true&order_by=last_activity_at&per_page=100&page=${page}`, { headers })
    if (!response.ok) throw new Error('GitLab could not list your repositories.')
    const batch = await response.json() as Project[]
    repositories.push(...batch.flatMap((project) => project.default_branch ? [{
      full_name: project.path_with_namespace, default_branch: project.default_branch, private: project.visibility !== 'public', language: null
    }] : []))
    if (!response.headers.get('link')?.includes('rel="next"') && !response.headers.get('x-next-page')) break
  }
  if (token) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure credential storage is unavailable.')
    await writeFile(credentialPath('gitlab'), safeStorage.encryptString(token), { mode: 0o600 })
  }
  return { login: username, avatar: avatar_url, repositories }
}

export async function downloadGitLabRepo(input: { repo: string; branch?: string }) {
  const project = input.repo.trim().replace(/^https:\/\/gitlab\.com\//i, '').replace(/\.git$/i, '')
  if (!/^[\w.-]+(?:\/[\w.-]+)+$/.test(project)) throw new Error('Enter a GitLab.com repository URL or namespace/project.')
  const credential = await savedCredential('gitlab')
  const headers = credential ? { Authorization: `Bearer ${credential}` } : undefined
  const endpoint = `https://gitlab.com/api/v4/projects/${encodeURIComponent(project)}`
  const info = await fetch(endpoint, { headers })
  if (!info.ok) throw new Error('GitLab could not access this repository.')
  const { default_branch } = await info.json() as { default_branch?: string }
  const ref = input.branch?.trim() || default_branch
  if (!ref) throw new Error('This repository has no branch to add.')
  const params = new URLSearchParams({ sha: ref, include_lfs_blobs: 'false' })
  const response = await fetch(`${endpoint}/repository/archive.zip?${params}`, { headers })
  if (!response.ok) throw new Error('GitLab could not download this repository.')
  const archive = await unpackRepository(response)
  return { ...archive, target: `gitlab:${project}@${ref}`, name: project.split('/').at(-1)!, ref }
}

export async function githubSessionToken(): Promise<string | undefined> {
  if (safeStorage.isEncryptionAvailable()) {
    try {
      const stored = safeStorage.decryptString(await readFile(credentialPath()))
      if (stored) return stored
    } catch {
      // Fall back to the GitHub CLI session.
    }
  }
  try {
    const { stdout } = await execFileAsync('gh', ['auth', 'token', '--hostname', 'github.com'], { windowsHide: true, timeout: 5000 })
    return stdout.trim() || undefined
  } catch {
    return undefined
  }
}

export async function listGithubRepositories(token?: string) {
  const credential = token || await githubSessionToken()
  if (!credential) return null
  const headers = authHeaders(credential)
  const account = await fetch('https://api.github.com/user', { headers })
  if (!account.ok) throw new Error('GitHub could not verify this account.')
  const { login, avatar_url } = await account.json() as { login: string; avatar_url: string }
  type Repository = { full_name: string; default_branch: string; private: boolean; language: string | null }
  const repositories: Repository[] = []
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/user/repos?visibility=all&affiliation=owner,collaborator,organization_member&sort=updated&per_page=100&page=${page}`, { headers })
    if (!response.ok) throw new Error('GitHub could not list your repositories.')
    const batch = await response.json() as Repository[]
    repositories.push(...batch.map(({ full_name, default_branch, private: isPrivate, language }) =>
      ({ full_name, default_branch, private: isPrivate, language })))
    if (!response.headers.get('link')?.includes('rel="next"')) break
  }
  if (token) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is unavailable. Sign in with GitHub CLI or use the token for a one-time import.')
    await writeFile(credentialPath(), safeStorage.encryptString(token), { mode: 0o600 })
  }
  return { login, avatar: avatar_url, repositories }
}

async function resolveDefaultBranch(owner: string, repo: string, token?: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: authHeaders(token)
  })
  if (res.status === 404) {
    throw new Error(
      token?.trim()
        ? `Repository ${owner}/${repo} was not found.`
        : `Repository ${owner}/${repo} was not found. Private repos need a personal access token.`
    )
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('GitHub denied access. Check the personal access token and repo permissions.')
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}) while resolving ${owner}/${repo}.`)
  }
  const body = (await res.json()) as { default_branch?: string }
  return body.default_branch || 'main'
}

async function extractZip(zipPath: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true })
  if (process.platform === 'win32') {
    const script = `Expand-Archive -LiteralPath $env:SCOBE_ZIP -DestinationPath $env:SCOBE_DEST -Force`
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        env: { ...process.env, SCOBE_ZIP: zipPath, SCOBE_DEST: dest },
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024
      }
    )
    return
  }
  await execFileAsync('unzip', ['-oq', zipPath, '-d', dest], { maxBuffer: 16 * 1024 * 1024 })
}

/** Download + extract; caller must delete `extractRoot` when finished. */
export async function downloadGithubRepo(
  input: { repo: string; branch?: string; token?: string },
  tempParent?: string
): Promise<{ extractRoot: string; scanRoot: string; name: string; target: string; ref: string }> {
  const parsed = parseGithubRepo(input.repo)
  const branchFromInput = input.branch?.trim() || parsed.ref
  const ref = branchFromInput || (await resolveDefaultBranch(parsed.owner, parsed.repo, input.token))
  const name = parsed.repo
  const target = `github:${parsed.owner}/${parsed.repo}@${ref}`

  const zipUrl = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/zipball/${encodeURIComponent(ref)}`
  const res = await fetch(zipUrl, {
    headers: {
      ...authHeaders(input.token),
      Accept: 'application/vnd.github+json'
    },
    redirect: 'follow'
  })

  if (res.status === 404) {
    throw new Error(
      input.token?.trim()
        ? `Couldn’t download ${parsed.owner}/${parsed.repo}@${ref}. Check the branch name.`
        : `Couldn’t download ${parsed.owner}/${parsed.repo}. Private repos need a personal access token.`
    )
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('GitHub denied access. Check the personal access token and repo permissions.')
  }
  if (!res.ok) {
    throw new Error(`Failed to download zipball (${res.status}).`)
  }

  return { ...await unpackRepository(res, tempParent), name, target, ref }
}

async function unpackRepository(res: Response, tempParent?: string) {
  const base = tempParent || await mkdtemp(path.join(tmpdir(), 'scobe-ds-'))
  const zipPath = path.join(base, 'repo.zip')
  const extractRoot = path.join(base, 'extract')
  try {
    const buffer = Buffer.from(await res.arrayBuffer())
    await writeFile(zipPath, buffer)
    await extractZip(zipPath, extractRoot)

    const entries = await readdir(extractRoot, { withFileTypes: true })
    const dirs = entries.filter((e) => e.isDirectory())
    const scanRoot = dirs.length === 1 ? path.join(extractRoot, dirs[0].name) : extractRoot

    return { extractRoot: base, scanRoot }
  } catch (error) {
    if (!tempParent) await cleanupGithubTemp(base)
    throw error
  }
}

export async function cleanupGithubTemp(root: string): Promise<void> {
  try {
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
  } catch {
    /* ignore */
  }
}
