// Snapshots copied by the Scobe Snapshot Chrome extension (snapshot-extension/) arrive on the
// clipboard as text with this prefix and a JSON body. Pasting one into Scobe adds its layers.
import { prepareSvg } from '../shared/svgMarkup'
import type { SnapshotNode } from '../shared/snapshot'

export const SNAPSHOT_CLIPBOARD_PREFIX = 'scobe-snapshot:1:'

export type ClipboardSnapshot = { tree: SnapshotNode; source?: { url?: string; title?: string } }

export function isClipboardSnapshot(text: string | null | undefined): boolean {
  return !!text && text.startsWith(SNAPSHOT_CLIPBOARD_PREFIX)
}

let scopeSeq = 0

/** Parse the extension's clipboard text; null when it isn't a Scobe Snapshot. */
export function readClipboardSnapshot(text: string | null | undefined): ClipboardSnapshot | null {
  if (!isClipboardSnapshot(text)) return null
  let data: ClipboardSnapshot
  try {
    data = JSON.parse(text!.slice(SNAPSHOT_CLIPBOARD_PREFIX.length)) as ClipboardSnapshot
  } catch {
    return null
  }
  if (!data?.tree || typeof data.tree !== 'object') return null
  // The extension fetched these SVG files; turn them into vector markup as the desktop app does.
  const visit = (node: SnapshotNode & { svgFromFetch?: boolean }) => {
    if (node.svgFromFetch) {
      const url = node.fill?.type === 'image' ? node.fill.dataUrl : undefined
      if (url?.startsWith('data:image/svg+xml;base64,')) {
        try {
          const bytes = Uint8Array.from(atob(url.slice('data:image/svg+xml;base64,'.length)), c => c.charCodeAt(0))
          node.svg = prepareSvg(new TextDecoder().decode(bytes), `sv${(scopeSeq++).toString(36)}${Date.now().toString(36)}`)
        } catch {
          /* keep the image fill */
        }
      }
      delete node.svgFromFetch
    }
    for (const child of node.children || []) visit(child)
  }
  visit(data.tree)
  return data
}
