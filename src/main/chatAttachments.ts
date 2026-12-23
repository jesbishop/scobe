import { dialog } from 'electron'
import { readFile, readdir, lstat } from 'node:fs/promises'
import { basename, extname, join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import type { ChatAttachment, ChatImage } from '../shared/chatAttachments'

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.mdx', '.csv', '.json', '.html', '.css', '.scss', '.js', '.jsx', '.ts', '.tsx', '.py', '.rs', '.go', '.java', '.c', '.cpp', '.h', '.sql', '.yaml', '.yml', '.xml', '.svg'])
export async function pickChatAttachments(kind: 'files' | 'folder'): Promise<ChatAttachment[]> {
  if (kind !== 'files' && kind !== 'folder') throw Error('Unsupported attachment picker')
  const result = await dialog.showOpenDialog({ title: kind === 'folder' ? 'Add a folder to chat' : 'Add files to chat', properties: kind === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections'] })
  if (result.canceled) return []
  async function text(path: string): Promise<string> {
    if (basename(path).startsWith('.') || /(?:^|[-_.])(?:secrets?|credentials)(?:[-_.]|$)/i.test(basename(path))) return '[Private configuration file omitted.]'
    if (!TEXT_EXTENSIONS.has(extname(path).toLowerCase())) return '[This file type is not supported yet. Attach text, code, CSV, or SVG files.]'
    const stat = await lstat(path)
    if (!stat.isFile() || stat.isSymbolicLink()) return '[Not a regular file.]'
    if (stat.size > 200000) return '[File exceeds the 200 KB attachment limit.]'
    const content = await readFile(path, 'utf8')
    if (content.includes('\0')) return '[Binary file omitted.]'
    return content.slice(0, 24000) + (content.length > 24000 ? '\n[Remaining content omitted.]' : '')
  }
  return Promise.all(result.filePaths.slice(0, 8).map(async path => {
    if (kind === 'files' && /\.(png|jpe?g|webp|gif)$/i.test(path)) {
      const stat = await lstat(path)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4_000_000) throw Error('Attach a regular image file smaller than 4 MB.')
      const data = await readFile(path)
      const mime: ChatImage['mediaType'] = /\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : /\.gif$/i.test(path) ? 'image/gif' : 'image/jpeg'
      if (!Buffer.isBuffer(data)) throw Error('Could not read the image.')
      const valid = mime === 'image/png' ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : mime === 'image/jpeg' ? data[0] === 255 && data[1] === 216 && data[2] === 255
        : mime === 'image/gif' ? /^GIF8[79]a$/.test(data.toString('ascii', 0, 6))
        : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'
      if (!valid) throw Error('This image format could not be read.')
      return { id: randomUUID(), name: basename(path), kind: 'file' as const, content: '[Image attached for visual reference.]', image: { mediaType: mime, data: data.toString('base64') } }
    }
    let content: string
    if (kind === 'files') content = await text(path).catch(() => '[Could not read file.]')
    else {
      const chunks: string[] = []; let count = 0, entries = 0, size = 0
      async function walk(directory: string, depth: number): Promise<void> {
        if (depth > 3 || count >= 24 || entries >= 300 || size >= 24000) return
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          if (++entries > 300 || count >= 24 || size >= 24000) break
          if (entry.name.startsWith('.') || ['node_modules', 'dist', 'out', 'build', 'release', 'vendor'].includes(entry.name) || entry.isSymbolicLink()) continue
          const file = join(directory, entry.name)
          if (entry.isDirectory()) await walk(file, depth + 1)
          else if (entry.isFile() && TEXT_EXTENSIONS.has(extname(file).toLowerCase())) {
            const body = await text(file).catch(() => '[Could not read file.]')
            chunks.push(`${relative(path, file)}\n${body}`); size += body.length; count++
          }
        }
      }
      await walk(path, 0)
      content = (chunks.join('\n\n').slice(0, 24000) || '[No supported text files found.]') + '\n[Folder preview: up to 24 text files, 3 subfolder levels, and 24,000 characters. Hidden files, dependency folders, and binary files are omitted.]'
    }
    return { id: randomUUID(), name: basename(path), content, kind: kind === 'folder' ? 'folder' : 'file' }
  }))
}
