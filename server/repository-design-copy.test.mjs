import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,access} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
test('design copies preserve built versions without sharing source files or Git metadata',async()=>{
 const output=await require('esbuild').build({entryPoints:['src/main/repositoryDesignCopy.ts'],bundle:true,platform:'node',format:'cjs',write:false})
 const module={exports:{}}
 new Function('module','exports','require',output.outputFiles[0].text)(module,module.exports,require)
 const {copyRepositoryForDesign}=module.exports
 const root=await mkdtemp(path.join(os.tmpdir(),'scobe-isolation-')),source=path.join(root,'source'),copy=path.join(root,'copy'),duplicate=path.join(root,'duplicate')
 await mkdir(path.join(source,'.git'),{recursive:true});await mkdir(path.join(source,'.scobe'))
 await writeFile(path.join(source,'index.html'),'Original')
 await writeFile(path.join(source,'.scobe/versions.json'),'[]')
 await copyRepositoryForDesign(source,copy)
 await writeFile(path.join(copy,'index.html'),'Built design')
 assert.equal(await readFile(path.join(source,'index.html'),'utf8'),'Original')
 await assert.rejects(access(path.join(copy,'.git')))
 await copyRepositoryForDesign(copy,duplicate)
 assert.equal(await readFile(path.join(duplicate,'index.html'),'utf8'),'Built design')
 assert.equal(await readFile(path.join(duplicate,'.scobe/versions.json'),'utf8'),'[]')
 await assert.rejects(copyRepositoryForDesign(source,path.join(source,'nested')))
})
