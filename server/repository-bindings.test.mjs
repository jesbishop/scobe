import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')

const load = async () => {
  const out = await build({ entryPoints: ['src/renderer/repositoryBindings.ts'], bundle: true, platform: 'node', format: 'cjs', write: false })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, require)
  return module.exports
}

test('repo layers bind to the system’s color variables, text styles, spacing and radius', async () => {
  const { bindToDesignSystem } = await load()
  const mode = 'm1'
  const state = {
    version: 1,
    collections: [{ id: 'c1', name: 'keepr', systemId: 'sys', modes: [{ id: mode, name: 'Light' }], defaultModeId: mode, activeModeId: mode, groups: [] }],
    variables: [
      { id: 'v-ink', name: 'text', group: 'Semantic', type: 'color', collectionId: 'c1', values: { [mode]: { hex: '#1A1A1A', opacity: 1 } }, scopes: ['All scopes'] },
      { id: 'v-line', name: 'border', group: 'Semantic', type: 'color', collectionId: 'c1', values: { [mode]: { hex: '#E5E5E5', opacity: 1 } }, scopes: ['All scopes'] },
      { id: 'v-12', name: 'space-12', group: 'Spacing', type: 'number', collectionId: 'c1', values: { [mode]: 12 }, scopes: ['All scopes'] },
      { id: 'v-8', name: 'space-8', group: 'Spacing', type: 'number', collectionId: 'c1', values: { [mode]: 8 }, scopes: ['All scopes'] },
      { id: 'v-r', name: 'radius-md', group: 'Radius', type: 'number', collectionId: 'c1', values: { [mode]: 8 }, scopes: ['All scopes'] }
    ]
  }
  const styles = [{ id: 's-body', kind: 'text', name: 'Body', description: '', systemId: 'sys', values: { fontFamily: 'Inter', fontSize: 14, fontWeight: 500 } }]
  const nodes = [
    { id: 'b', type: 'frame', systemId: 'sys', x: 0, y: 0, fills: [{ type: 'solid', color: '#1a1a1a', opacity: 1 }], stroke: '#E5E5E5', strokeWidth: 1, radius: 8, layout: { mode: 'horizontal', gap: 8, padding: { t: 12, r: 12, b: 12, l: 12 } } },
    { id: 't', type: 'text', systemId: 'sys', x: 0, y: 0, text: 'Write', fontFamily: '"Inter", sans-serif', fontSize: 14, fontWeight: 500, fills: [{ type: 'solid', color: '#1A1A1A', opacity: 1 }] },
    { id: 'other', type: 'rect', x: 0, y: 0, fills: [{ type: 'solid', color: '#1A1A1A', opacity: 1 }] },
    { id: 'off', type: 'rect', systemId: 'sys', x: 0, y: 0, fills: [{ type: 'solid', color: '#123456', opacity: 1 }], radius: 5 }
  ]
  const [frame, text, other, off] = bindToDesignSystem(nodes, state, styles, 'sys')
  assert.deepEqual(frame.variableBindings, { fill: 'v-ink', stroke: 'v-line', radius: 'v-r', 'layout.gap': 'v-8', 'layout.padding': 'v-12' })
  assert.equal(text.textStyleId, 's-body')
  assert.equal(text.variableBindings.fill, 'v-ink')
  assert.equal(other, nodes[2], 'layers outside the system are left alone')
  assert.equal(off, nodes[3], 'values that match nothing stay raw')
})
