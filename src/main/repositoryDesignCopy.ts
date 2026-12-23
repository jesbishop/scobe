import { cp, mkdir } from 'node:fs/promises'
import path from 'node:path'

export async function copyRepositoryForDesign(source: string, destination: string) {
  const from = path.resolve(source), to = path.resolve(destination)
  const within = path.relative(from, to)
  if (!within || (!within.startsWith('..') && !path.isAbsolute(within))) throw new Error('Design copies must live outside the source repository.')
  await mkdir(path.dirname(to), {recursive: true})
  const excluded = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '.turbo', '.cache'])
  await cp(from, to, {recursive: true, filter: entry => {
    const parts = path.relative(from, entry).split(path.sep)
    return !parts.some(part => excluded.has(part))
  }})
}
