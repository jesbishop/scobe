import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtemp,readFile,writeFile,readdir,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const require=createRequire(import.meta.url)
const {build}=require('esbuild')
async function load(entry){
 const output=await build({entryPoints:[entry],bundle:true,platform:'node',format:'cjs',write:false})
 const module={exports:{}}
 new Function('module','exports','require',output.outputFiles[0].text)(module,module.exports,require)
 return module.exports
}
const {OpenFiles,pagesForArchive}=await load('src/shared/openFiles.ts')
const {fileStorage,loadWorkspace,saveWorkspace}=await load('src/main/workspace.ts')
const rect=(id,extra={})=>({id,type:'rect',name:id,x:0,y:0,width:10,height:10,...extra})
const page=(id,name=id)=>({id,name})
const content=(ids,pages=[page('page-1','Page 1')],activePageId=pages[0].id)=>({design:ids.map(id=>rect(id)),pages,activePageId})
const names=doc=>doc.design.map(node=>node.id)

/** The desktop app's saving, without its window: a workspace file and a folder of copies. */
async function app(folder,{storage}={}){
 const workspace=join(folder,'workspace.json')
 let live=content([])
 const files=new OpenFiles(storage||fileStorage(join(folder,'files')),{get:()=>live,set:next=>{live=next}})
 const save=async()=>{const results=await Promise.allSettled([files.flush(),saveWorkspace(workspace,{version:2,camera:{x:0,y:0,zoom:1},browsers:[],...live,...files.snapshot()})]);const bad=results.find(r=>r.status==='rejected');if(bad)throw bad.reason}
 await files.restore(await loadWorkspace(workspace))
 return {files,save,get live(){return live},edit(...ids){live={...live,design:[...live.design,...ids.map(id=>rect(id))]}},
  pages(pages,activePageId){live={...live,pages,activePageId}},
  async open(id){return id===files.activeId?live:files.load(id)}}
}
const folder=async t=>{const dir=await mkdtemp(join(tmpdir(),'scobe-files-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir}

test('every open file comes back after quitting from the second one, with its own pages',async t=>{
 const dir=await folder(t),one=await app(dir)
 one.edit('a1','a2');one.pages([page('page-1'),page('p2','Colors')],'p2')
 await one.files.activate({id:'b',name:'File 2',folder:'work'},content([]))
 one.edit('b1')
 await one.files.activate({id:'c',name:'File 3'},content([]))
 one.edit('c1')
 await one.files.activate({id:'b',name:'File 2',folder:'work'},await one.files.load('b'))
 one.edit('b2')
 await one.save()
 const two=await app(dir)
 assert.equal(two.files.activeId,'b')
 assert.deepEqual(two.files.files.map(f=>[f.id,f.name,f.folder]),[['file-1','Untitled',undefined],['b','File 2','work'],['c','File 3',undefined]])
 assert.deepEqual(names(two.live),['b1','b2'])
 const first=await two.open('file-1')
 assert.deepEqual(names(first),['a1','a2'])
 assert.deepEqual(first.pages.map(p=>p.name),['page-1','Colors']);assert.equal(first.activePageId,'p2')
 assert.deepEqual(names(await two.open('c')),['c1'])
})

test('switching quickly never puts one file’s layers in another',async t=>{
 const dir=await folder(t),one=await app(dir),want={'file-1':[]}
 const pending=[]
 for(let i=0;i<60;i++){
  const id=['file-1','b','c'][i%3]
  want[id]||=[]
  if(id!==one.files.activeId)pending.push(one.files.activate({id,name:id},{...content([]),design:want[id].map(n=>rect(n))}))
  one.edit(id+i);want[id].push(id+i)
 }
 await Promise.all(pending);await one.save()
 const two=await app(dir)
 for(const id of ['file-1','b','c'])assert.deepEqual(names(await two.open(id)),want[id],id)
})

test('a forced close keeps the file you left and the last save of the one you were in',async t=>{
 const dir=await folder(t),one=await app(dir)
 one.edit('a1');await one.save()
 one.edit('a2')
 // The app dies right after the switch: the workspace still says file-1 was on the canvas.
 await one.files.activate({id:'b',name:'File 2'},content(['b1']))
 const two=await app(dir)
 assert.deepEqual(names(await two.open('file-1')),['a1','a2'])
 assert.deepEqual(names(await two.open('b')),['b1'])
 assert.equal(two.files.files.length,2)
})

test('a half-written save is ignored and the last good one is used',async t=>{
 const dir=await folder(t),one=await app(dir)
 one.edit('a1');await one.save()
 await writeFile(join(dir,'workspace.json.tmp'),'{"version":2,"design":[{"id"')
 assert.deepEqual(names((await app(dir)).live),['a1'])
})

test('a damaged workspace is copied before anything replaces it, and the other files still open',async t=>{
 const dir=await folder(t),one=await app(dir)
 one.edit('a1');await one.files.activate({id:'b',name:'File 2'},content(['b1']));await one.save()
 await writeFile(join(dir,'workspace.json'),'{"version":2,"camera"')
 const two=await app(dir)
 assert.deepEqual(names(await two.open('file-1')),['a1']);assert.deepEqual(names(await two.open('b')),['b1'])
 await two.save()
 assert.equal((await readdir(dir)).filter(n=>n.includes('.damaged-')).length,1)
})

test('a workspace that can’t be read stops the app instead of being treated as empty',async t=>{
 const dir=await folder(t)
 await mkdir(join(dir,'workspace.json'))
 await assert.rejects(app(dir))
})

test('large files with images survive',async t=>{
 const dir=await folder(t),one=await app(dir),image='data:image/png;base64,'+'A'.repeat(6_000_000)
 await one.files.activate({id:'big',name:'Big'},{...content([]),design:[...Array(4000)].map((_,i)=>rect('n'+i,i<3?{type:'image',src:image}:{}))})
 await one.files.activate({id:'b',name:'File 2'},content(['b1']));await one.save()
 const big=await (await app(dir)).open('big')
 assert.equal(big.design.length,4000);assert.equal(big.design[2].src,image)
})

test('a full disk keeps the previous save, and the next try saves everything',async t=>{
 const dir=await folder(t),real=fileStorage(join(dir,'files'));let full=false
 const storage={...real,write:(id,doc)=>full?Promise.reject(Object.assign(new Error('disk full'),{code:'ENOSPC'})):real.write(id,doc)}
 const one=await app(dir,{storage})
 one.edit('a1');await one.files.activate({id:'b',name:'File 2'},content(['b1']))
 await one.files.activate({id:'file-1',name:'Untitled'},content(['a1']));one.edit('a2')
 full=true
 await assert.rejects(one.files.activate({id:'b',name:'File 2'},content(['b1'])),{code:'ENOSPC'})
 assert.deepEqual(JSON.parse(await readFile(join(dir,'files','file-1.json'),'utf8')).design.map(n=>n.id),['a1'])
 assert.deepEqual(names(await one.files.load('file-1')),['a1','a2'])
 full=false;await one.save()
 assert.deepEqual(names(await (await app(dir)).open('file-1')),['a1','a2'])
})

test('a 0.2.2 workspace opens unchanged, and 0.2.2 can still read what is saved',async t=>{
 const dir=await folder(t),old={version:2,camera:{x:1,y:2,zoom:1},browsers:[],...content(['a1','a2'],[page('page-1'),page('p2')],'p2')}
 await writeFile(join(dir,'workspace.json'),JSON.stringify(old))
 const one=await app(dir)
 assert.deepEqual({...one.live},{design:old.design,pages:old.pages,activePageId:'p2'})
 await one.files.activate({id:'b',name:'File 2'},content(['b1']));await one.save()
 const saved=JSON.parse(await readFile(join(dir,'workspace.json'),'utf8'))
 assert.equal(saved.version,2);assert.deepEqual(names(saved),['b1']);assert.ok(saved.camera&&Array.isArray(saved.browsers))
 // 0.2.2 then edits the canvas and saves without the list of files. Nothing may be lost.
 await writeFile(join(dir,'workspace.json'),JSON.stringify({...old,design:[rect('b1'),rect('old')]}))
 const two=await app(dir),all=await Promise.all(two.files.files.map(async f=>names(await two.open(f.id)).join()))
 assert.deepEqual(names(two.live),['b1','old']);assert.ok(all.includes('a1,a2'));assert.ok(all.includes('b1'))
})

test('only closing a file lets go of it',async t=>{
 const dir=await folder(t),one=await app(dir)
 one.edit('a1');await one.files.activate({id:'b',name:'File 2'},content(['b1']))
 one.files.setFiles([{id:'b',name:'Renamed'}]);await one.files.close('b');await one.save()
 let two=await app(dir)
 assert.deepEqual(two.files.files.map(f=>f.name),['Renamed','Untitled'])
 await two.files.close('file-1');await two.save()
 two=await app(dir);assert.deepEqual(two.files.files.map(f=>f.id),['b'])
 assert.deepEqual((await readdir(join(dir,'files'))).filter(n=>n.startsWith('file-1')),[])
 await assert.rejects(two.files.activate({id:'../x',name:'x'},content([])))
})

test('an archived file keeps empty pages and any page missing from its list, but not the library',()=>{
 const pages=pagesForArchive([rect('a',{pageId:'lost'}),rect('b',{pageId:'lib'}),rect('c',{pageId:'p1'})],[page('p1'),page('empty')],'lib')
 assert.deepEqual(pages.map(p=>p.id),['p1','empty','lost'])
})
