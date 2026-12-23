// Writes the Scobe Snapshot extension unpacked to dist/snapshot-extension (load it from
// chrome://extensions with "Load unpacked") and zipped to dist/scobe-snapshot-extension.zip.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionFiles, zipFiles } from '../snapshot-extension/pack.mjs'
import { SNAPSHOT_SCRIPT } from '../src/main/snapshotScript.ts'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(repo, 'dist', 'snapshot-extension')
const files = extensionFiles(SNAPSHOT_SCRIPT)
rmSync(out, { recursive: true, force: true })
for (const file of files) {
  const target = join(out, file.name)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, file.data)
}
writeFileSync(join(repo, 'dist', 'scobe-snapshot-extension.zip'), zipFiles(files))
console.log(`Scobe Snapshot extension: ${out} (${files.length} files) and dist/scobe-snapshot-extension.zip`)
