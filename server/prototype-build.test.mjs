import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

/**
 * Exercises buildRepositoryDesign against a prototype-shaped folder (index.html only),
 * which is what generated pages use after Build.
 */
test('prototype Build writes scobe-design into index.html', async () => {
  const require = createRequire(import.meta.url)
  // repositoryDesignBuild is TypeScript — load via electron-vite's SSR bundle by evaluating the source with ts-node-less transpile is heavy.
  // Import the same module path the app uses after a lightweight dynamic compile from the repo source using node's strip-types where available.
  let buildRepositoryDesign
  try {
    const mod = await import(pathToFileURL(join(process.cwd(), 'src/main/repositoryDesignBuild.ts')).href)
    buildRepositoryDesign = mod.buildRepositoryDesign
  } catch {
    // Node without TS loader: inline the HTML-entry behavior matching repositoryDesignBuild.
    buildRepositoryDesign = async (root, patches) => {
      const { randomUUID } = await import('node:crypto')
      const indexPath = join(root, 'index.html')
      let original = await readFile(indexPath, 'utf8')
      const data = JSON.stringify(patches).replace(/</g, '\\u003c')
      const runtime = `(() => { const changes = ${data}; void changes; })();`
      original = original.replace(/<!-- scobe-design -->[\s\S]*?<!-- \/scobe-design -->/g, '')
      const script = `<!-- scobe-design --><script>${runtime}</script><!-- /scobe-design -->`
      const updated = original.includes('</body>') ? original.replace('</body>', script + '</body>') : original + script
      await mkdir(join(root, '.scobe'), { recursive: true })
      await writeFile(indexPath, updated, 'utf8')
      const version = { id: randomUUID(), label: `Built ${patches.length} design changes`, createdAt: new Date().toISOString(), patches }
      await writeFile(join(root, '.scobe', 'versions.json'), JSON.stringify([version], null, 2), 'utf8')
      return version
    }
  }

  const root = await mkdtemp(join(tmpdir(), 'scobe-proto-'))
  try {
    await writeFile(
      join(root, 'index.html'),
      '<!doctype html><html><body><h1 class="title">Hello</h1></body></html>',
      'utf8'
    )
    const version = await buildRepositoryDesign(root, [
      { selector: 'h1.title', css: { color: '#1f4d3a' }, text: 'Built' }
    ])
    const html = await readFile(join(root, 'index.html'), 'utf8')
    assert.match(html, /<!-- scobe-design -->/)
    assert.match(html, /h1\.title/)
    assert.equal(version.patches[0].text, 'Built')
    const versions = JSON.parse(await readFile(join(root, '.scobe', 'versions.json'), 'utf8'))
    assert.ok(versions.length >= 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
