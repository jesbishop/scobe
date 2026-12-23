import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')

test('automatic preview serves real HTML, captures it, stops its server and cleans its checkout', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'scobe-runner-test-'))
  const fixture = { extractRoot: root, scanRoot: root }
  let cleaned = 0
  globalThis.__repositoryRunnerFixture = fixture
  globalThis.__repositoryRunnerCleanup = async () => { cleaned++ }
  try {
    await writeFile(path.join(root, 'index.html'), '<html><nav><button>Save</button></nav><main><article>Real card</article></main></html>')
    await writeFile(path.join(root, 'style.css'), 'button { color: red }')
    const result = await build({
      entryPoints: [path.resolve('src/main/repositoryRunner.ts')], bundle: true, platform: 'node', format: 'cjs', write: false,
      plugins: [{ name: 'fixture-download', setup(api) {
        api.onResolve({ filter: /^\.\/designSystemGithub$/ }, () => ({ path: 'download', namespace: 'fixture' }))
        api.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
          export const downloadGithubRepo = async () => globalThis.__repositoryRunnerFixture;
          export const downloadGitLabRepo = downloadGithubRepo;
          export const githubSessionToken = async () => undefined;
          export const cleanupGithubTemp = async () => globalThis.__repositoryRunnerCleanup();
        ` }))
      } }]
    })
    const module = { exports: {} }
    new Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require)
    const { withRepositoryPreview, previewCommand } = module.exports
    for (const framework of ['vite', 'next', 'astro', 'react-scripts']) {
      assert.ok(previewCommand({ dependencies: { [framework]: '1' } }, 4321).bin)
    }
    assert.throws(() => previewCommand({}, 4321), /framework adapter/)
    let url
    const statuses = []
    const captured = await withRepositoryPreview({ provider: 'github', repo: 'fixture/site' }, text => statuses.push(text), async address => {
      url = address
      const response = await fetch(address)
      assert.equal(response.status, 200)
      assert.match(await response.text(), /<button>Save<\/button>/)
      const css = await fetch(address + '/style.css')
      assert.match(css.headers.get('content-type'), /text\/css/)
      assert.equal(await css.text(), 'button { color: red }')
      return ['Toolbar', 'Card']
    })
    assert.deepEqual(captured, ['Toolbar', 'Card'])
    assert.equal(cleaned, 1)
    assert.ok(statuses.some(text => /capturing/.test(text)))
    await assert.rejects(fetch(url))
    await assert.rejects(withRepositoryPreview({ provider: 'gitlab', repo: 'fixture/site' }, () => {}, async () => { throw new Error('capture failed') }), /capture failed/)
    assert.equal(cleaned, 2)
    if (process.env.SCOBE_TEST_INSTALL === '1') {
      await writeFile(path.join(root, 'package.json'), JSON.stringify({
        name: 'scobe-preview-fixture', private: true, version: '1.0.0',
        dependencies: { vite: '6.4.3' }
      }))
      const result = await withRepositoryPreview({ provider: 'github', repo: 'fixture/vite-app' }, text => console.log(text), async address => {
        const response = await fetch(address, { signal: AbortSignal.timeout(10000) })
        assert.equal(response.status, 200)
        assert.match(await response.text(), /Real card/)
        return 'actual-vite-preview'
      })
      assert.equal(result, 'actual-vite-preview')
      assert.equal(cleaned, 3)
    }
  } finally {
    delete globalThis.__repositoryRunnerFixture
    delete globalThis.__repositoryRunnerCleanup
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
  }
})
