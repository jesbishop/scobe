import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { readFile, access, readdir, rename, rm, mkdir, writeFile, cp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { cleanupGithubTemp, downloadGithubRepo, downloadGitLabRepo, githubSessionToken } from './designSystemGithub'
import { ELECTRON_PREVIEW_CONFIG, prepareElectronPreview } from './electronPreview'

export type RepositoryInput = { provider: 'github' | 'gitlab'; repo: string; branch?: string }
const exec = promisify(execFile)
const activeChildren = new Set<ChildProcess>()
export async function stopRepositoryPreviews() { await Promise.allSettled([...activeChildren].map(stop)) }
const exists = (file: string) => access(file).then(() => true, () => false)

/**
 * Installed dependencies are kept per repository between previews, so only the first import installs from scratch.
 * The folder is moved into the downloaded copy before the preview and moved back afterwards (a rename, so it's instant);
 * when package.json or the lockfile changed, npm install updates it in place instead of starting over.
 */
let dependencyCacheRoot = path.join(tmpdir(), 'scobe-repository-dependencies')
export function setRepositoryDependencyCache(folder: string) { dependencyCacheRoot = folder }
const dependencyCacheFor = (input: RepositoryInput) => path.join(dependencyCacheRoot, `${input.provider}-${input.repo.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')}`)
/** Installed dependencies kept from an earlier preview of this repository, whichever provider it came from. */
export async function savedDependencyCache(repo: string) {
  for (const provider of ['github', 'gitlab'] as const) {
    const folder = dependencyCacheFor({ provider, repo })
    if (await exists(path.join(folder, 'node_modules'))) return folder
  }
  return undefined
}
async function dependencyKey(root: string) {
  const hash = createHash('sha256')
  for (const name of ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml']) hash.update(name).update(await readFile(path.join(root, name)).catch(() => ''))
  return hash.digest('hex')
}

export function previewCommand(pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string> }, port: number) {
  const dependencies = { ...pkg.dependencies, ...pkg.devDependencies }
  // Invoke the installed framework directly: repository start scripts can launch Electron or unrelated services.
  // Electron apps: serve just their screens (the renderer) with the repository's own Vite settings; see electronPreview.ts.
  if (dependencies['electron-vite']) return { bin: 'vite/bin/vite.js', args: ['--config', ELECTRON_PREVIEW_CONFIG, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], electron: true }
  if (dependencies.vite) return { bin: 'vite/bin/vite.js', args: ['--host', '127.0.0.1', '--port', String(port), '--strictPort'] }
  if (dependencies.next) return { bin: 'next/dist/bin/next', args: ['dev', '--hostname', '127.0.0.1', '--port', String(port)] }
  if (dependencies.astro) return { bin: 'astro/astro.js', args: ['dev', '--host', '127.0.0.1', '--port', String(port)] }
  if (dependencies['react-scripts']) return { bin: 'react-scripts/bin/react-scripts.js', args: ['start'] }
  throw new Error('Automatic preview supports Vite, Next.js, Astro and Create React App. This repository needs a framework adapter or a running preview URL.')
}

async function stop(child?: ChildProcess) {
  if (!child?.pid || child.exitCode !== null) return
  if (process.platform === 'win32') await exec('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, timeout: 5000 }).catch(() => { child.kill() })
  else { try { process.kill(-child.pid, 'SIGTERM') } catch { child.kill() } }
  if (child.exitCode === null) await new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 5000)
    child.once('close', () => { clearTimeout(timer); resolve() })
  })
}

export async function withRepositoryPreview<T>(input: RepositoryInput, status: (text: string) => void, capture: (url: string) => Promise<T>): Promise<T> {
  status('Downloading repository for the component preview…')
  const downloaded = input.provider === 'gitlab' ? await downloadGitLabRepo(input)
    : await downloadGithubRepo({ ...input, token: await githubSessionToken() })
  try { return await withLocalPreview(downloaded.scanRoot, status, capture, { dependencyCache: dependencyCacheFor(input) }) }
  finally { await cleanupGithubTemp(downloaded.extractRoot) }
}

/** Like withRepositoryPreview, but runs from a copy in `folder` that is kept, so Build has a project to save design edits in. */
export async function withRepositoryDesignCopy<T>(input: RepositoryInput, folder: string, status: (text: string) => void, capture: (url: string) => Promise<T>): Promise<T> {
  status('Downloading repository for the component preview…')
  const downloaded = input.provider === 'gitlab' ? await downloadGitLabRepo(input)
    : await downloadGithubRepo({ ...input, token: await githubSessionToken() })
  try { await cp(downloaded.scanRoot, folder, { recursive: true }) }
  finally { await cleanupGithubTemp(downloaded.extractRoot) }
  return withLocalPreview(folder, status, capture, { dependencyCache: dependencyCacheFor(input) })
}

export async function withLocalPreview<T>(scanRoot: string, status: (message: string) => void, capture: (url: string) => Promise<T>, options: { dependencyCache?: string } = {}): Promise<T> {
  let child: ChildProcess | undefined
  let log = ''
  let cleanupElectron: (() => Promise<void>) | undefined
  let stash: (() => Promise<void>) | undefined
  try {
    let root = scanRoot
    if (!await exists(path.join(root, 'package.json')) && await exists(path.join(root, 'index.html'))) {
      status('Opening the HTML application and capturing its components…')
      const mime: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' }
      const server = createHttpServer(async (request, response) => {
        try {
          const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname)
          const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
          const relative = path.relative(root, file)
          if (relative.startsWith('..') || path.isAbsolute(relative)) { response.writeHead(403).end(); return }
          const data = await readFile(file)
          response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }).end(data)
        } catch { response.writeHead(404).end() }
      })
      try {
        await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
        const address = server.address()
        if (!address || typeof address === 'string') throw new Error('Could not start the HTML preview.')
        return await capture(`http://127.0.0.1:${address.port}`)
      } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) }
    }
    if (!await exists(path.join(root, 'package.json'))) {
      const candidates: string[] = []
      for (const folder of ['apps', 'packages', '.']) {
        const parent = path.join(root, folder)
        for (const entry of await readdir(parent, { withFileTypes: true }).catch(() => [])) {
          if (entry.isDirectory() && await exists(path.join(parent, entry.name, 'package.json'))) candidates.push(path.join(parent, entry.name))
        }
      }
      if (candidates.length !== 1) throw new Error('Could not identify a single web application package in this repository.')
      root = candidates[0]
    }
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
    const port = await new Promise<number>((resolve, reject) => {
      const server = createServer(); server.once('error', reject)
      server.listen(0, '127.0.0.1', () => { const address = server.address(); const port = typeof address === 'object' && address ? address.port : 0; server.close(() => resolve(port)) })
    })
    const command = previewCommand(pkg, port)
    // Do not pass provider tokens or application secrets into repository processes.
    const env: NodeJS.ProcessEnv = {}
    for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) if (process.env[key]) env[key] = process.env[key]
    Object.assign(env, { ELECTRON_RUN_AS_NODE: '1', BROWSER: 'none', HOST: '127.0.0.1', PORT: String(port), CI: 'true' })
    // The screens preview never launches Electron, so skip downloading its ~100 MB binary during install.
    if ('electron' in command && command.electron) env.ELECTRON_SKIP_BINARY_DOWNLOAD = '1'
    const start = (executable: string, args: string[]) => {
      const processChild = spawn(executable, args, { cwd: root, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
      activeChildren.add(processChild)
      processChild.once('exit', () => activeChildren.delete(processChild))
      processChild.once('error', () => activeChildren.delete(processChild))
      processChild.stdout?.on('data', data => { log = (log + data).slice(-3000) })
      processChild.stderr?.on('data', data => { log = (log + data).slice(-3000) })
      return processChild
    }
    const key = await dependencyKey(root)
    const cache = options.dependencyCache, modules = path.join(root, 'node_modules')
    let cachedKey = ''
    if (cache && !await exists(modules) && await exists(path.join(cache, 'node_modules'))) {
      cachedKey = await readFile(path.join(cache, 'key'), 'utf8').catch(() => '')
      await rename(path.join(cache, 'node_modules'), modules).catch(() => { cachedKey = '' })
    }
    // After the preview stops, hand the installed folder back to the cache (also keeps the temp cleanup quick).
    if (cache) stash = async () => {
      if (!await exists(modules)) return
      await rm(cache, { recursive: true, force: true }).catch(() => {})
      await mkdir(cache, { recursive: true })
      await rename(modules, path.join(cache, 'node_modules'))
      await writeFile(path.join(cache, 'key'), installed ? key : '')
    }
    let installed = cachedKey === key
    const dependenciesReady = await exists(path.join(modules, command.bin)) && (!cache || installed)
    status(dependenciesReady ? 'Using installed repository dependencies…' : await exists(modules) ? 'Updating the repository’s installed dependencies…' : 'Installing repository dependencies (only the first import takes a few minutes)…')
    let npmExecutable = 'npm', npmArgs = ['install', '--no-audit', '--no-fund', '--prefer-offline']
    if (process.platform === 'win32') {
      const found = await exec('where.exe', ['npm.cmd'], { windowsHide: true })
      const npmCli = path.join(path.dirname(found.stdout.trim().split(/\r?\n/)[0]), 'node_modules/npm/bin/npm-cli.js')
      if (!await exists(npmCli)) throw new Error('Node.js/npm is required to prepare this repository preview.')
      npmExecutable = process.execPath; npmArgs = [npmCli, ...npmArgs]
    }
    if (!dependenciesReady) {
      child = start(npmExecutable, npmArgs)
      await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Dependency installation timed out after five minutes.')), 300_000)
      child!.once('error', error => { clearTimeout(timer); reject(error) })
      child!.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Dependency installation failed. ' + log)) })
      })
      installed = true
    }
    if ('electron' in command && command.electron) {
      status('Starting the Electron app’s screens in a browser (desktop features are stood in)…')
      cleanupElectron = await prepareElectronPreview(root)
    } else status('Starting the application preview…')
    let binary = path.join(root, 'node_modules', command.bin)
    if (!await exists(binary)) binary = path.join(scanRoot, 'node_modules', command.bin)
    if (!await exists(binary)) throw new Error('The preview framework was not installed in this repository.')
    child = start(process.execPath, [binary, ...command.args])
    let launchError: Error | undefined
    child.once('error', error => { launchError = error })
    const url = `http://127.0.0.1:${port}`
    const deadline = Date.now() + 120_000
    let ready = false
    while (Date.now() < deadline) {
      if (launchError) throw launchError
      if (child.exitCode !== null) throw new Error('The application preview stopped. ' + log)
      try { const response = await fetch(url, { signal: AbortSignal.timeout(2000) }); await response.body?.cancel(); if (response.ok) { ready = true; break } } catch {}
      await new Promise(resolve => setTimeout(resolve, 300))
    }
    if (!ready) throw new Error('The application did not become ready within two minutes. ' + log)
    status('Application is running. Building its rendered components on the canvas…')
    return await capture(url)
  } finally {
    await stop(child)
    await cleanupElectron?.().catch(() => {})
    await stash?.().catch(() => {})
  }
}
