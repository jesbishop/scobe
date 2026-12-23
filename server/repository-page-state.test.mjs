import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {build}=require('esbuild')
const output=await build({entryPoints:['src/renderer/repositoryPageState.ts'],bundle:true,platform:'node',format:'cjs',write:false})
const module={exports:{}}
new Function('module','exports','require',output.outputFiles[0].text)(module,module.exports,require)
const {repositoryNodeIsShown,selectedRepositoryFrame,positionRepositoryDesign}=module.exports
const frame={id:'repo',x:400,y:200,width:1200,height:800,liveRepository:{name:'Fixture',local:true}}
const nodes=[
 {id:'root',type:'frame',x:3000,y:-200,width:1200,height:800,liveSourceFrame:'repo'},
 {id:'child',type:'text',parentId:'root',x:40,y:80,liveSourceFrame:'repo',text:'Editable'},
 {id:'other',type:'rect',x:0,y:0}
]
test('live mode removes every design descendant without changing saved visibility',()=>{
 const original=structuredClone(nodes)
 assert.deepEqual(nodes.filter(n=>repositoryNodeIsShown(n,null)).map(n=>n.id),['other'])
 assert.equal(nodes.filter(n=>repositoryNodeIsShown(n,'repo')).length,3)
 assert.deepEqual(nodes,original)
})
test('design mode follows a moved page without moving its editable children',()=>{
 const moved=positionRepositoryDesign(nodes,frame,nodes)
 assert.equal(moved[0].x,400); assert.equal(moved[0].y,200)
 assert.equal(moved[1].x,40); assert.equal(moved[1].y,80)
 assert.deepEqual(positionRepositoryDesign(moved,frame,nodes),moved)
})
test('toolbar belongs only to selected page or its selected child and disappears on deselect',()=>{
 assert.equal(selectedRepositoryFrame([frame],'repo',nodes,[]),frame)
 assert.equal(selectedRepositoryFrame([frame],null,nodes,['child']),frame)
 assert.equal(selectedRepositoryFrame([frame],null,nodes,[]),null)
 assert.equal(selectedRepositoryFrame([frame],null,nodes,['other']),null)
})

test('repository design roots keep the live frame size (no overflow expansion)',()=>{
 const {expandRepositoryDesignFrames}=module.exports
 const document=[
  {id:'page',type:'frame',liveSourceFrame:'repo',x:400,y:200,width:1280,height:800},
  {id:'panel',type:'frame',parentId:'page',x:100,y:100,width:800,height:600},
  {id:'lower',type:'rect',parentId:'panel',x:0,y:900,width:300,height:200}
 ]
 const original=structuredClone(document)
 const expanded=expandRepositoryDesignFrames(document)
 assert.equal(expanded[0].height,800)
 assert.equal(expanded[0].width,1280)
 assert.deepEqual(document,original,'presentation must not modify saved website dimensions')
})
test('ordinary frames are unchanged by the repository presentation pass',()=>{
 const {expandRepositoryDesignFrames}=module.exports
 const ordinary={id:'ordinary',type:'frame',x:0,y:0,width:400,height:300}
 const repository={...ordinary,id:'repo',liveSourceFrame:'repo'}
 assert.equal(expandRepositoryDesignFrames([ordinary,{id:'child',parentId:'ordinary',x:0,y:1000,width:10,height:10}])[0],ordinary)
 assert.equal(expandRepositoryDesignFrames([repository,{id:'hidden',parentId:'repo',visible:false,x:0,y:1000,width:10,height:10}])[0],repository)
})
test('wrapRepositoryViewport always clips to the live frame size',()=>{
 const {wrapRepositoryViewport}=module.exports
 const short=[
  {id:'page',type:'frame',liveSourceFrame:'repo',pageId:'p',x:400,y:200,width:1400,height:700,fills:[{type:'solid',color:'#fff',opacity:1,visible:true}]},
  {id:'child',type:'text',parentId:'page',liveSourceFrame:'repo',x:10,y:10,width:100,height:20,text:'Hi'}
 ]
 const wrapped=wrapRepositoryViewport(short,frame,'viewport')
 const box=wrapped.find(n=>n.id==='viewport')
 const page=wrapped.find(n=>n.id==='page')
 const child=wrapped.find(n=>n.id==='child')
 assert.ok(box?.repositoryViewport)
 assert.equal(box.width,frame.width)
 assert.equal(box.height,frame.height)
 assert.equal(page.parentId,'viewport')
 assert.equal(page.x,0)
 assert.equal(page.y,0)
 // The page root is pinned to the live frame's width; everything inside keeps its Live pixels
 // (see fitRepositoryPageToFrame: never uniformly scale, overflow is clipped by the viewport).
 assert.equal(page.width,frame.width)
 assert.equal(page.height,700)
 assert.equal(child.width,100)
 assert.equal(child.height,20)
 assert.equal(wrapRepositoryViewport(wrapped,frame,'again'),wrapped,'already wrapped pages stay put')
})
test('fitRepositoryPageToFrame pins the page width and never scales what is inside',()=>{
 const {fitRepositoryPageToFrame}=module.exports
 const nodes=[
  {id:'page',type:'frame',x:0,y:0,width:2000,height:1000,layoutSizingH:'fill',layoutSizingV:'hug'},
  {id:'title',type:'text',parentId:'page',x:100,y:50,width:400,height:40,fontSize:32,text:'Hello'}
 ]
 const fitted=fitRepositoryPageToFrame(nodes,'page',1000)
 assert.equal(fitted[0].width,1000)
 assert.equal(fitted[0].height,1000)
 // Fill/Hug is cleared so a later reflow can't inflate the page again.
 assert.equal(fitted[0].layoutSizingH,undefined)
 assert.equal(fitted[0].layoutSizingV,undefined)
 const {x,y,width,height,fontSize}=fitted[1]
 assert.deepEqual({x,y,width,height,fontSize},{x:100,y:50,width:400,height:40,fontSize:32})
})
