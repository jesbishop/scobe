import { app } from 'electron'
import { createServer, type Server } from 'node:http'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, relative, sep } from 'node:path'
import { randomUUID } from 'node:crypto'

/**
 * Interactive prototypes built on the canvas: each is one self-contained HTML document in a
 * small on-disk folder (so Build can write design patches the same way as repository pages),
 * served from a local-only server and shown in a live browser frame.
 */
export const PROTOTYPE_PORT = 29981
let server: Server | null = null
let port = 0
const folder = () => join(app.getPath('userData'), 'prototypes')
const validId = (id: string) => /^[a-z0-9-]{8,64}$/i.test(id)

/** Design-copy root for a prototype — same shape buildRepositoryDesign expects (`index.html` + `.scobe/`). */
export function prototypeRoot(id: string): string {
  if (!validId(id)) throw new Error('Unknown prototype.')
  return join(folder(), id)
}

async function ensurePrototypeHtml(id: string): Promise<string> {
  const root = prototypeRoot(id)
  const nested = join(root, 'index.html')
  if (existsSync(nested)) return nested
  const flat = join(folder(), `${id}.html`)
  if (existsSync(flat)) {
    await mkdir(root, { recursive: true })
    await rename(flat, nested)
    return nested
  }
  return nested
}

async function readPrototypeHtml(id: string): Promise<Buffer> {
  const path = await ensurePrototypeHtml(id)
  return readFile(path)
}

async function ensureServer(): Promise<number> {
  if (server && port) return port
  await mkdir(folder(), { recursive: true })
  server = createServer(async (request, response) => {
    const url = new URL(request.url || '/', 'http://localhost')
    const parts = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part))
    const id = parts[0] || ''
    if (!validId(id)) { response.writeHead(404).end(); return }
    try {
      // Serve Build artifacts (shader runtime, design.js) from the prototype folder.
      if (parts[1] === '.scobe' && parts.length >= 3) {
        const root = prototypeRoot(id)
        const target = normalize(join(root, '.scobe', ...parts.slice(2)))
        const rel = relative(join(root, '.scobe'), target)
        if (rel.startsWith('..') || rel.includes(`..${sep}`)) { response.writeHead(404).end(); return }
        const body = await readFile(target)
        const type = extname(target) === '.js' ? 'application/javascript; charset=utf-8' : 'application/octet-stream'
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(body)
        return
      }
      const html = await readPrototypeHtml(id)
      // Prototypes run their own script but cannot reach Scobe or other sites' data.
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(html)
    } catch { response.writeHead(404).end() }
  })
  // A fixed port keeps saved prototype frames working after Scobe restarts; fall back if it's taken.
  await new Promise<void>((resolve, reject) => {
    server!.once('error', () => { server!.once('error', reject); server!.listen(0, '127.0.0.1', resolve) })
    server!.listen(PROTOTYPE_PORT, '127.0.0.1', resolve)
  })
  const address = server.address()
  port = typeof address === 'object' && address ? address.port : 0
  return port
}

export function prototypeIdFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== '127.0.0.1') return null
    const parsedPort = Number(parsed.port)
    // Accept the fixed port or whatever we actually bound (fallback when 29981 is taken).
    if (parsedPort !== PROTOTYPE_PORT && !(port && parsedPort === port)) return null
    const id = parsed.pathname.split('/')[1] || ''
    return validId(id) ? id : null
  } catch { return null }
}

export async function savePrototype(html: string, id: string = randomUUID()): Promise<{ id: string; url: string; root: string }> {
  if (typeof html !== 'string' || !html.trim()) throw new Error('Give the prototype its HTML.')
  if (html.length > 2_000_000) throw new Error('That prototype is too large (2 MB max).')
  if (!validId(id)) throw new Error('Unknown prototype.')
  const live = await ensureServer()
  const page = /<html[\s>]/i.test(html) ? html : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${html}</body></html>`
  const root = prototypeRoot(id)
  await mkdir(root, { recursive: true })
  // Prefer overwriting the nested file; migrate any leftover flat file first.
  await ensurePrototypeHtml(id)
  await writeFile(join(root, 'index.html'), page, 'utf8')
  return { id, url: `http://127.0.0.1:${live}/${id}/?v=${Date.now()}`, root }
}

export const startPrototypeServer = () => ensureServer().catch(() => 0)
export function stopPrototypeServer() { server?.close(); server = null; port = 0 }
