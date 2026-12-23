import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),module={exports:{}}
new Function('require','module','exports',buildSync({entryPoints:['src/shared/variables.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text)(require,module,module.exports)
const {emptyVariables,addVariable,addVariableMode,setVariableValue,resolveVariable,moveVariableToGroup,normalizeVariableState}=module.exports
test('moving a color into Semantic preserves its modes and alias references after saving',()=>{
 let state=emptyVariables(),collection=state.collections[0]
 state=addVariable(state,collection.id,'color');const color=state.variables[0]
 state=addVariableMode(state,collection.id,'Dark');const dark=state.collections[0].modes[1]
 state=setVariableValue(state,color.id,dark.id,{hex:'#112233',opacity:.7})
 state=addVariable(state,collection.id,'color');const alias=state.variables[1]
 state=setVariableValue(state,alias.id,dark.id,{aliasId:color.id})
 const next=normalizeVariableState(JSON.parse(JSON.stringify(moveVariableToGroup(state,color.id,'Semantic'))))
 assert.equal(next.variables.find(item=>item.id===color.id).group,'Semantic')
 assert.deepEqual(resolveVariable(next,alias.id,dark.id),{hex:'#112233',opacity:.7})
 assert.equal(state.variables[0].group,'')
 assert.ok(next.collections[0].groups.includes('Semantic'))
})
test('moving does not overwrite an existing token of the same name',()=>{
 let state=emptyVariables();const id=state.collections[0].id
 state=addVariable(state,id,'color');state=addVariable(state,id,'color','Semantic')
 assert.throws(()=>moveVariableToGroup(state,state.variables[0].id,'Semantic'),/already has/)
 assert.equal(state.variables[0].group,'')
})
