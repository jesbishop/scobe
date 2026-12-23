// Collects files that may define a design system from a project folder (or a single file).
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type { ScannedComponent } from '../shared/designSystemImport'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.vercel', 'coverage', '.turbo', 'vendor', 'release'])
const MAX_DEPTH = 20
const MAX_FILES = 600
const MAX_BYTES = 600 * 1024
const MAX_ENTRIES = 50_000
const FAVICON_TYPES: Record<string, string> = { ico: 'image/x-icon', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' }

const COMPONENT_EXT = /\.(tsx|jsx?)$/i
const SKIP_COMPONENT_FILE =
  /^(.*\.(stories|story|test|spec|config)\.[^/]+|.*\.d\.ts)$/i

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
  return !SKIP_COMPONENT_FILE.test(base) &&
    !/(^|\/)(__tests__|__mocks__|\.storybook)(\/|$)/i.test(rel)
}

const inside = (root: string, p: string) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep)

export async function collectDesignSystemFiles(
  target: string,
  options: { includeComponents?: boolean } = {}
): Promise<{ root: string; files: { path: string; content: string }[]; components: ScannedComponent[]; skipped: number; image?: string }> {
  const abs = path.resolve(target)
  const st = await stat(abs)
  if (st.isFile()) {
    const root = path.dirname(abs)
    if (st.size >= MAX_BYTES) return { root, files: [], components: [], skipped: 1 }
    return { root, files: [{ path: path.basename(abs), content: await readFile(abs, 'utf8') }], components: [], skipped: 0 }
  }
  const root = await realpath(abs)
  const files: { path: string; content: string }[] = []
  const components: ScannedComponent[] = []
  let image: string | undefined
  const visited = new Set<string>([root])
  const queue: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }]
  let considered = 0,
    skipped = 0,
    entriesSeen = 0
  while (queue.length && entriesSeen < MAX_ENTRIES) {
    const { dir, depth } = queue.shift()!
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const ent of entries) {
      if (++entriesSeen > MAX_ENTRIES) break
      const full = path.join(dir, ent.name)
      let isDir = ent.isDirectory(),
        isFile = ent.isFile(),
        real = full
      if (ent.isSymbolicLink()) {
        try {
          real = await realpath(full)
          if (!inside(root, real)) {
            skipped++
            continue
          }
          const s = await stat(real)
          isDir = s.isDirectory()
          isFile = s.isFile()
        } catch {
          continue
        }
      }
      if (isDir) {
        if (SKIP_DIRS.has(ent.name) || ent.name.startsWith('.') || depth + 1 > MAX_DEPTH) continue
        if (real !== full) {
          if (visited.has(real)) continue
          visited.add(real)
        }
        queue.push({ dir: full, depth: depth + 1 })
        continue
      }
      if (!isFile) continue
      const rel = path.relative(root, full).split(path.sep).join('/')
      const icon = rel.match(/(?:^|\/)(?:favicon(?:-32(?:x32)?)?|apple-touch-icon)\.(ico|png|svg|webp)$/i)
      if (!image && icon) {
        try {
          if ((await stat(real)).size <= 128 * 1024) {
            const bytes = await readFile(real)
            image = `data:${FAVICON_TYPES[icon[1].toLowerCase()]};base64,${bytes.toString('base64')}`
          }
        } catch {
          // A missing icon should not stop a repository import.
        }
      }
      if (options.includeComponents !== false && isComponentCandidate(rel)) {
        try {
          if ((await stat(real)).size < MAX_BYTES) {
            const source = await readFile(real, 'utf8')
            if (/<(?:[A-Za-z][\w.:-]*(?=[\s/>])|>)/.test(source)) {
              const { readRepositoryComponents } = await import('./repositoryComponentSource')
              components.push(...readRepositoryComponents(rel, source))
            }
          } else skipped++
        } catch {
          skipped++
        }
      }
      if (!isCandidate(rel)) continue
      if (++considered > MAX_FILES) {
        skipped++
        continue
      }
      try {
        const s = await stat(real)
        if (s.size >= MAX_BYTES) {
          skipped++
          continue
        }
        files.push({ path: rel, content: await readFile(real, 'utf8') })
      } catch {
        skipped++
      }
    }
  }
  return { root, files, components, skipped, image }
}