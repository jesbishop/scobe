export type VariableType='color'|'number'|'string'|'boolean'|'timing'|'easing'
export type VariableValue=string|number|boolean|{hex:string;opacity:number}|{aliasId:string}
export type Variable={id:string;name:string;type:VariableType;collectionId:string;group:string;values:Record<string,VariableValue>;description:string;scopes:string[];codeSyntax:{web:string;android:string;ios:string};hiddenFromPublishing?:boolean}
export type VariableCollection={id:string;name:string;modes:{id:string;name:string;appearance?:'light'|'dark'}[];defaultModeId:string;activeModeId:string;groups:string[];/** Design system this collection belongs to — not the system itself. */
systemId?:string}
export type VariableState={version:1;collections:VariableCollection[];variables:Variable[]}
export const VARIABLE_TYPES:VariableType[]=['color','number','string','boolean','timing','easing']
export function defaultVariableValue(type:VariableType):VariableValue{return type==='color'?{hex:'#FFFFFF',opacity:1}:type==='boolean'?false:type==='number'||type==='timing'?0:type==='easing'?'ease-in-out':'String value'}
export function createVariableCollection(name='Collection',systemId?:string):VariableCollection {const mode=crypto.randomUUID();return{id:crypto.randomUUID(),name,modes:[{id:mode,name:'Value'}],defaultModeId:mode,activeModeId:mode,groups:[],...(systemId?{systemId}:{})}}
export function emptyVariables():VariableState{return{version:1,collections:[createVariableCollection()],variables:[]}}
export function addVariable(state:VariableState,collectionId:string,type:VariableType,group=''):VariableState {
 const collection=state.collections.find(c=>c.id===collectionId);if(!collection)return state
 const base=type[0].toUpperCase()+type.slice(1);let name=base,index=2
 while(state.variables.some(v=>v.collectionId===collectionId&&v.group===group&&v.name===name))name=base+' '+index++
 const variable:Variable={id:crypto.randomUUID(),name,type,collectionId,group,values:Object.fromEntries(collection.modes.map(mode=>[mode.id,defaultVariableValue(type)])),description:'',scopes:['All scopes'],codeSyntax:{web:'',android:'',ios:''}}
 return{...state,variables:[...state.variables,variable]}
}
/** Categorizing a token keeps its identity, mode values and all aliases/bindings. */
export function moveVariableToGroup(state:VariableState,id:string,group:string):VariableState {
 const variable=state.variables.find(item=>item.id===id);if(!variable||variable.group===group)return state
 if(state.variables.some(item=>item.id!==id&&item.collectionId===variable.collectionId&&item.group===group&&item.name===variable.name))throw Error('This category already has a token with that name. Rename it before moving.')
 return{...state,collections:state.collections.map(item=>item.id===variable.collectionId&&group&&!item.groups.includes(group)?{...item,groups:[...item.groups,group]}:item),variables:state.variables.map(item=>item.id===id?{...item,group}:item)}
}
export function addVariableMode(state:VariableState,collectionId:string,name?:string):VariableState {
 const collection=state.collections.find(c=>c.id===collectionId);if(!collection)return state
 const mode={id:crypto.randomUUID(),name:name||'Mode '+(collection.modes.length+1)}
 return{...state,collections:state.collections.map(c=>c.id===collectionId?{...c,modes:[...c.modes,mode]}:c),variables:state.variables.map(v=>v.collectionId===collectionId?{...v,values:{...v.values,[mode.id]:structuredClone(v.values[collection.defaultModeId]??defaultVariableValue(v.type))}}:v)}
}
export function resolveVariable(state:VariableState,id:string,modeId?:string,seen=new Set<string>(),overrides?:Record<string,string>):VariableValue|undefined {
 if(seen.has(id))return undefined
 const variable=state.variables.find(v=>v.id===id),collection=state.collections.find(c=>c.id===variable?.collectionId);if(!variable||!collection)return undefined
 const requested=overrides?.[collection.id]||modeId
 const mode=collection.modes.some(m=>m.id===requested)?requested!:collection.activeModeId||collection.defaultModeId
 const value=variable.values[mode]??variable.values[collection.defaultModeId]
 if(typeof value==='object'&&'aliasId'in value){seen.add(id);return resolveVariable(state,value.aliasId,mode,seen,overrides)}
 return value
}
export function setVariableValue(state:VariableState,id:string,modeId:string,value:VariableValue):VariableState {
 const variable=state.variables.find(v=>v.id===id);if(!variable)return state
 const alias=typeof value==='object'&&value!==null&&'aliasId'in value
 if(!alias){
  const valid=variable.type==='color'?typeof value==='object'&&value!==null&&'hex'in value&&/^#[0-9a-f]{6}$/i.test(value.hex)&&Number.isFinite(value.opacity)&&value.opacity>=0&&value.opacity<=1:variable.type==='boolean'?typeof value==='boolean':variable.type==='number'||variable.type==='timing'?typeof value==='number'&&Number.isFinite(value)&&(variable.type!=='timing'||value>=0):typeof value==='string'
  if(!valid)throw Error('Enter a valid '+variable.type+' value.')
 }
 if(typeof value==='object'&&'aliasId'in value){const target=state.variables.find(v=>v.id===value.aliasId);if(!target||target.type!==variable.type||target.id===id)throw Error('Choose another variable of the same type.')}
 const next={...state,variables:state.variables.map(v=>v.id===id?{...v,values:{...v.values,[modeId]:value}}:v)}
 for(const c of next.collections)for(const mode of c.modes)if(variable.collectionId===c.id&&resolveVariable(next,id,mode.id)===undefined)throw Error('This alias would create a cycle.')
 return next
}
export function removeVariable(state:VariableState,id:string):VariableState {
 // Detach references to the current resolved value rather than leaving broken aliases.
 return{...state,variables:state.variables.filter(v=>v.id!==id).map(v=>({...v,values:Object.fromEntries(Object.entries(v.values).map(([mode,value])=>[mode,typeof value==='object'&&'aliasId'in value&&value.aliasId===id?resolveVariable(state,id,mode)??defaultVariableValue(v.type):value]))}))}
}
export function duplicateVariable(state:VariableState,id:string):VariableState {const v=state.variables.find(v=>v.id===id);if(!v)return state;let name=v.name+' copy',i=2;while(state.variables.some(n=>n.collectionId===v.collectionId&&n.group===v.group&&n.name===name))name=v.name+' copy '+i++;return{...state,variables:[...state.variables,{...structuredClone(v),id:crypto.randomUUID(),name}]}}
export function validateVariableState(input:unknown):input is VariableState {
 const s=input as VariableState
 return Boolean(s&&s.version===1&&Array.isArray(s.collections)&&s.collections.every(c=>typeof c.id==='string'&&typeof c.name==='string'&&Array.isArray(c.modes)&&c.modes.length&&c.modes.every(m=>typeof m.id==='string'&&typeof m.name==='string')&&Array.isArray(c.groups)&&c.groups.every(g=>typeof g==='string'))&&Array.isArray(s.variables)&&s.variables.every(v=>typeof v.id==='string'&&typeof v.name==='string'&&VARIABLE_TYPES.includes(v.type)&&typeof v.values==='object'&&v.values&&s.collections.some(c=>c.id===v.collectionId)))
}

export function duplicateVariableCollection(state:VariableState,id:string):VariableState {
 const original=state.collections.find(c=>c.id===id);if(!original)return state
 const modes=new Map(original.modes.map(m=>[m.id,crypto.randomUUID()])),variables=state.variables.filter(v=>v.collectionId===id),ids=new Map(variables.map(v=>[v.id,crypto.randomUUID()])),collectionId=crypto.randomUUID()
 const collection={...structuredClone(original),id:collectionId,name:original.name+' copy',modes:original.modes.map(m=>({...m,id:modes.get(m.id)!})),defaultModeId:modes.get(original.defaultModeId)!,activeModeId:modes.get(original.activeModeId)!}
 const copies=variables.map(v=>({...structuredClone(v),id:ids.get(v.id)!,collectionId,values:Object.fromEntries(Object.entries(v.values).map(([mode,value])=>[modes.get(mode)!,typeof value==='object'&&'aliasId'in value?{aliasId:ids.get(value.aliasId)||value.aliasId}:structuredClone(value)]))}))
 return {...state,collections:[...state.collections,collection],variables:[...state.variables,...copies]}
}
export function normalizeVariableState(input:unknown):VariableState {
 if(!validateVariableState(input))throw Error('Choose a valid Scobe variables JSON file.')
 const state:VariableState={...input,collections:input.collections.map(c=>({...c,defaultModeId:c.modes.some(m=>m.id===c.defaultModeId)?c.defaultModeId:c.modes[0].id,activeModeId:c.modes.some(m=>m.id===c.activeModeId)?c.activeModeId:c.modes[0].id,groups:[...new Set(c.groups)]})),variables:input.variables.map(v=>({...v,group:typeof v.group==='string'?v.group:'',description:typeof v.description==='string'?v.description:'',scopes:Array.isArray(v.scopes)&&v.scopes.length&&v.scopes.every(scope=>typeof scope==='string')?v.scopes:['All scopes'],codeSyntax:{web:typeof v.codeSyntax?.web==='string'?v.codeSyntax.web:'',android:typeof v.codeSyntax?.android==='string'?v.codeSyntax.android:'',ios:typeof v.codeSyntax?.ios==='string'?v.codeSyntax.ios:''}}))}
 if(new Set(state.variables.map(v=>v.id)).size!==state.variables.length||new Set(state.collections.map(c=>c.id)).size!==state.collections.length)throw Error('Variable and collection IDs must be unique.')
 for(const v of state.variables){const c=state.collections.find(c=>c.id===v.collectionId)!;for(const m of c.modes){const value=v.values[m.id];if(value===undefined)v.values[m.id]=defaultVariableValue(v.type);setVariableValue(state,v.id,m.id,v.values[m.id])}}
 return ensureColorModes(state)
}
/** Infer Light/Dark tags from mode names and keep at most one owner per appearance. */
export function ensureColorModes(state:VariableState):VariableState {
 let changed=false
 const collections=state.collections.map(c=>{
  let collectionChanged=false
  let modes=c.modes.map(m=>{
   if(m.appearance)return m
   const name=m.name.toLowerCase().trim()
   if(name==='dark'||name==='dark mode'){collectionChanged=true;return{...m,appearance:'dark' as const}}
   if(name==='light'||name==='light mode'){collectionChanged=true;return{...m,appearance:'light' as const}}
   return m
  })
  const owners=new Map<string,string>()
  for(const m of [...modes.filter(m=>m.id===c.activeModeId),...modes])if(m.appearance&&!owners.has(m.appearance))owners.set(m.appearance,m.id)
  modes=modes.map(m=>{
   if(!m.appearance||owners.get(m.appearance)===m.id)return m
   const {appearance,...mode}=m;collectionChanged=true;return mode
  })
  if(!collectionChanged)return c
  changed=true;return{...c,modes}
 })
 return changed?{...state,collections}:state
}
/** Each collection has at most one mode assigned to each appearance. */
export function setVariableModeAppearance(state:VariableState,collectionId:string,modeId:string,appearance:'light'|'dark'):VariableState {
 const collection=state.collections.find(c=>c.id===collectionId)
 if(!collection?.modes.some(m=>m.id===modeId))return state
 return{...state,collections:state.collections.map(c=>c.id!==collectionId?c:{...c,modes:c.modes.map(m=>{
  if(m.id===modeId)return{...m,appearance}
  if(m.appearance!==appearance)return m
  const {appearance:previous,...mode}=m;return mode
 })})}
}

/** Select the current classified mode, then the first match; legacy names remain supported. */
export function applyVariableAppearance(state:VariableState,appearance:'light'|'dark'):VariableState {
 let changed=false
 const collections=state.collections.map(c=>{
  const matches=(m:typeof c.modes[number])=>m.appearance===appearance||!m.appearance&&[appearance,appearance+' mode'].includes(m.name.toLowerCase())
  const mode=c.modes.find(m=>m.id===c.activeModeId&&m.appearance===appearance)||c.modes.find(m=>m.appearance===appearance)||c.modes.find(m=>m.id===c.activeModeId&&matches(m))||c.modes.find(matches)
  if(!mode||mode.id===c.activeModeId)return c
  changed=true;return{...c,activeModeId:mode.id}
 })
 return changed?{...state,collections}:state
}
/** Explicit resolved mode values for agent handoff, retaining original aliases in VariableState. */
export function variableModesForAgents(state:VariableState){return state.collections.map(c=>({collectionId:c.id,name:c.name,activeModeId:c.activeModeId,defaultModeId:c.defaultModeId,modes:c.modes.map(mode=>{
 const legacyAppearance=['light','light mode'].includes(mode.name.toLowerCase())?'light':['dark','dark mode'].includes(mode.name.toLowerCase())?'dark':undefined
 const appearance=mode.appearance||(legacyAppearance&&!c.modes.some(m=>m.appearance===legacyAppearance)?legacyAppearance:undefined)
 const overrides=Object.fromEntries(state.collections.map(other=>{const paired=appearance?other.modes.find(m=>m.appearance===appearance)||other.modes.find(m=>!m.appearance&&[appearance,appearance+' mode'].includes(m.name.toLowerCase())):undefined;return[other.id,other.id===c.id?mode.id:paired?.id||other.activeModeId]}))
 return{id:mode.id,name:mode.name,appearance,variables:state.variables.filter(v=>v.collectionId===c.id).map(v=>({id:v.id,name:[v.group,v.name].filter(Boolean).join('/'),type:v.type,value:resolveVariable(state,v.id,mode.id,new Set(),overrides)}))}
 })}))}

/** Theme-linked layer overrides follow theme changes; unrelated custom modes stay pinned. */
export function applyLayerVariableAppearance<T extends {variableModes?:Record<string,string>}>(nodes:T[],state:VariableState,appearance:'light'|'dark'):T[]{
 const themed=applyVariableAppearance(state,appearance)
 return nodes.map(node=>{
  if(!node.variableModes)return node
  let changed=false;const variableModes={...node.variableModes}
  for(const c of themed.collections){
   const previous=c.modes.find(m=>m.id===variableModes[c.id]),target=c.modes.find(m=>m.id===c.activeModeId)
   const linked=previous&&(previous.appearance||['light','dark','light mode','dark mode'].includes(previous.name.toLowerCase()))
   const matches=target&&(target.appearance===appearance||!target.appearance&&[appearance,appearance+' mode'].includes(target.name.toLowerCase()))
   if(linked&&matches&&previous.id!==target.id){variableModes[c.id]=target.id;changed=true}
  }
  return changed?{...node,variableModes}:node
 })
}
