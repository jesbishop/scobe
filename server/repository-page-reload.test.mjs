import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const result=await require('esbuild').build({entryPoints:['src/main/repositoryPageReload.ts'],bundle:true,platform:'node',format:'cjs',write:false})
const module={exports:{}}
new Function('module','exports','require',result.outputFiles[0].text)(module,module.exports,require)
const {reloadRepositoryPage}=module.exports
class Preview extends EventEmitter {
 constructor(statuses){super();this.statuses=statuses;this.loads=0}
 reloadIgnoringCache(){const status=this.statuses[Math.min(this.loads++,this.statuses.length-1)];queueMicrotask(()=>{this.emit('did-navigate',{},'http://localhost:1234/',status);this.emit('did-finish-load')})}
}
test('a temporary 404 during recompilation is retried until the page succeeds',async()=>{
 const page=new Preview([404,404,200])
 await reloadRepositoryPage(page,{delayMs:0})
 assert.equal(page.loads,3)
 assert.equal(page.eventNames().length,0)
})
test('a persistent 404 rejects Build instead of reporting completion',async()=>{
 const page=new Preview([404])
 await assert.rejects(reloadRepositoryPage(page,{attempts:2,delayMs:0}),/returned 404/)
 assert.equal(page.loads,2)
 assert.equal(page.eventNames().length,0)
})
