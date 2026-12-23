import { ensureColorModes, emptyVariables, normalizeVariableState, resolveVariable, type VariableState } from '../shared/variables'
import { writeTokenGroups, readTokenGroups } from './tokenStore'
const states=new Map<string,VariableState>()
let migratedLegacy=false
function bridge(state:VariableState):void {
 writeTokenGroups(state.collections.map(c=>({id:c.id,label:c.name,kind:'variables',tokens:state.variables.filter(v=>v.collectionId===c.id).map(v=>{const value=resolveVariable(state,v.id);return{id:v.id,name:[v.group,v.name].filter(Boolean).join('/'),kind:v.type,value:typeof value==='object'&&'hex'in value?value.hex:String(value??''),...(typeof value==='object'&&'hex'in value?{hex:value.hex,opacity:value.opacity}:{})}})})))
}
export function readVariables(fileId:string):VariableState {
 const cached=states.get(fileId);if(cached){bridge(cached);return cached}
 try{const raw=localStorage.getItem('scobe:variables:'+fileId);if(raw){const data=ensureColorModes(normalizeVariableState(JSON.parse(raw)));states.set(fileId,data);bridge(data);return data}}catch{}
 const state=emptyVariables(),legacy=migratedLegacy?[]:readTokenGroups()?.filter(group=>group.kind!=='variables')
 if(legacy?.length){migratedLegacy=true;const c=state.collections[0];c.name='Imported tokens';for(const group of legacy){c.groups.push(group.label);for(const token of group.tokens){const type=token.kind==='color'?'color':token.kind==='font-family'?'string':'number';state.variables.push({id:token.id,name:token.name,type,collectionId:c.id,group:group.label,values:{[c.defaultModeId]:token.aliasId?{aliasId:token.aliasId}:type==='color'?{hex:token.hex||'#FFFFFF',opacity:(token.opacity??100)/100}:type==='number'?Number(token.value)||0:token.value||''},description:'',scopes:['All scopes'],codeSyntax:{web:'',android:'',ios:''}})}}}
 const normalized=ensureColorModes(state);states.set(fileId,normalized);bridge(normalized);return normalized
}
export function writeVariables(fileId:string,state:VariableState):void {
 state=ensureColorModes(state)
 localStorage.setItem('scobe:variables:'+fileId,JSON.stringify(state));states.set(fileId,state);bridge(state)
 window.dispatchEvent(new CustomEvent('scobe:variables-updated',{detail:fileId}))
}
