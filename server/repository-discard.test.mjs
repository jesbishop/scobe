import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { build } = require('esbuild')

const load = async () => {
  const result = await build({entryPoints:['src/renderer/repositoryPageState.ts'],bundle:true,platform:'node',format:'cjs',write:false})
  const module = {exports:{}}; new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require); return module.exports
}
const page = (title, card, label) => [
  {id:'root',type:'frame',liveSourceFrame:'f',x:0,y:0,width:800,height:600},
  {id:'title',type:'text',parentId:'root',liveSourceFrame:'f',text:title},
  {id:'card',type:'frame',parentId:'root',liveSourceFrame:'f',fill:card},
  {id:'label',type:'text',parentId:'card',liveSourceFrame:'f',text:label},
  {id:'other',type:'rect',x:900}
]

test('trash restores only the selected element, or the whole page with nothing selected', async () => {
  const { discardRepositoryEdits } = await load()
  const baseline = page('Library','#fff','Photos').slice(0,4)
  const edited = [...page('My library','#000','Albums'), {id:'added',type:'rect',parentId:'card',liveSourceFrame:'f'}]
  const text = (nodes, id) => nodes.find(node => node.id === id)?.text

  const element = discardRepositoryEdits(edited, baseline, 'f', ['card'])
  assert.equal(element.nodes.find(node => node.id === 'card').fill, '#fff')
  assert.equal(text(element.nodes,'label'), 'Photos')
  assert.equal(element.nodes.some(node => node.id === 'added'), false)
  assert.equal(text(element.nodes,'title'), 'My library')
  assert.ok(element.nodes.some(node => node.id === 'other'))
  assert.deepEqual(element.restored, ['card'])
  assert.deepEqual(element.nodes.map(node => node.id), ['root','title','card','label','other'])

  const whole = discardRepositoryEdits(edited, baseline, 'f', [])
  assert.equal(text(whole.nodes,'title'), 'Library')
  assert.equal(text(whole.nodes,'label'), 'Photos')
  assert.ok(whole.nodes.some(node => node.id === 'other'))
  assert.equal(whole.nodes.some(node => node.id === 'added'), false)

  const added = discardRepositoryEdits(edited, baseline, 'f', ['added'])
  assert.equal(added.nodes.some(node => node.id === 'added'), false)
  assert.equal(text(added.nodes,'title'), 'My library')
})
