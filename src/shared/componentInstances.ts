import { childIndexOf } from './layoutEngine'
import type { DesignNode } from './types'
export type ComponentInstance = { componentId:string; sourceFileId?:string; sourceNodeId:string; rootId:string; overrides:string[] }
const identity = new Set(['id','componentDefinition','componentInstance'])
const placement = new Set(['x','y','parentId','pageId','rotation','flipX','flipY'])
const treeCache = new WeakMap<DesignNode[], { order: Map<string, number>; trees: Map<string, DesignNode[]> }>()

function subtree(nodes: DesignNode[], root: string): DesignNode[] {
 let index = treeCache.get(nodes)
 if (!index) {
  index = { order: new Map(nodes.map((node, i) => [node.id, i])), trees: new Map() }
  treeCache.set(nodes, index)
 }
 const cached = index.trees.get(root)
 if (cached) return cached
 const children = childIndexOf(nodes)
 const seen = new Set<string>()
 const stack = [root]
 const tree: DesignNode[] = []
 while (stack.length) {
  const id = stack.pop()!
  if (seen.has(id)) continue
  seen.add(id)
  const position = index.order.get(id)
  if (position !== undefined) tree.push(nodes[position])
  for (const child of children.get(id) || []) stack.push(child.id)
 }
 tree.sort((a, b) => index.order.get(a.id)! - index.order.get(b.id)!)
 index.trees.set(root, tree)
 return tree
}
export function insertComponentInstance(nodes:DesignNode[], componentId:string, point:{x:number;y:number}, pageId:string):{nodes:DesignNode[];instanceId:string}|null {
 const main=nodes.find(node=>node.componentDefinition?.id===componentId)
 if(!main)return null
 const tree=subtree(nodes,main.id),ids=new Map(tree.map(node=>[node.id,crypto.randomUUID()])),rootId=ids.get(main.id)!
 const copies=tree.map(source=>{
  const copy=structuredClone(source);delete copy.componentDefinition
  return {...copy,id:ids.get(source.id)!,parentId:source.id===main.id?undefined:ids.get(source.parentId!),pageId,...(source.id===main.id?point:{}),componentInstance:{componentId,sourceNodeId:source.id,rootId,overrides:[]}}
 })
 return {nodes:[...nodes,...copies],instanceId:rootId}
}
/** Propagate main edits, preserve instance overrides, and never duplicate a main definition. */
export function syncComponentInstances(previous:DesignNode[], next:DesignNode[],externalFiles:Record<string,DesignNode[]>={}):DesignNode[] {
 const definitionIds = new Set<string>()
 let needsSync = false
 for (const node of next) {
  const definition = node.componentDefinition?.id
  if (node.componentInstance || (definition && definitionIds.has(definition))) {
   needsSync = true
   break
  }
  if (definition) definitionIds.add(definition)
 }
 if (!needsSync) return next
 const old=new Map(previous.map(node=>[node.id,node]));let result=next
 const masters=new Map<string,DesignNode>()
 for(const node of [...next].sort((a,b)=>Number(old.has(b.id))-Number(old.has(a.id))))if(node.componentDefinition){
  const key=node.componentDefinition.id,master=masters.get(key)
  if(!master){masters.set(key,node);continue}
  const sources=subtree(next,master.id),copies=subtree(next,node.id)
  const remap=new Map(copies.map((copy,i)=>[copy.id,{componentId:key,sourceNodeId:sources[i]?.id||master.id,rootId:node.id,overrides:[]}]))
  result=result.map(copy=>{const meta=remap.get(copy.id);if(!meta)return copy;const clean={...copy,componentInstance:meta};delete clean.componentDefinition;return clean})
 }
 // Duplicated instances get their own root association, not the original instance's.
 for(const node of result){
  const meta=node.componentInstance,main=meta&&(meta.sourceFileId?externalFiles[meta.sourceFileId]?.find(n=>n.componentDefinition?.id===meta.componentId):masters.get(meta.componentId))
  if(!meta||!main||meta.sourceNodeId!==main.id||meta.rootId===node.id)continue
  const ids=new Set(subtree(result,node.id).map(child=>child.id))
  result=result.map(child=>ids.has(child.id)&&child.componentInstance?{...child,componentInstance:{...child.componentInstance,rootId:node.id}}:child)
 }
 const roots: DesignNode[] = []
 const instancesByRoot = new Map<string, DesignNode[]>()
 for (const node of result) {
  const meta = node.componentInstance
  if (!meta) continue
  if (meta.rootId === node.id) roots.push(node)
  const group = instancesByRoot.get(meta.rootId)
  if (group) group.push(node)
  else instancesByRoot.set(meta.rootId, [node])
 }
 if(!roots.length)return result
 const replacements = new Map<string, DesignNode>()
 const latest = (node: DesignNode) => replacements.get(node.id) || node
 const removed=new Set<string>(), additions:DesignNode[]=[]
 for(const root of roots){
  const meta=root.componentInstance!,main=meta.sourceFileId?externalFiles[meta.sourceFileId]?.find(n=>n.componentDefinition?.id===meta.componentId):masters.get(meta.componentId)
  if(!main)continue // Missing main: retain the last visible artwork.
  const sourceTree = subtree(meta.sourceFileId ? externalFiles[meta.sourceFileId] : result, main.id)
  const sources = meta.sourceFileId ? sourceTree : sourceTree.map(latest)
  const members=(instancesByRoot.get(root.id) || []).map(latest)
  if(sources.length===members.length&&sources.every(node=>node===old.get(node.id))&&members.every(node=>node===old.get(node.id)))continue
  const sourceIds = new Set(sources.map(node => node.id))
  const membersById = new Map(members.map(node => [node.id, node]))
  const ids=new Map(members.map(node=>[node.componentInstance!.sourceNodeId,node.id]));ids.set(main.id,root.id)
  for(const source of sources)if(!ids.has(source.id))ids.set(source.id,crypto.randomUUID())
  for(const source of sources){
   const id=ids.get(source.id)!,current=membersById.get(id),before=old.get(id),isRoot=id===root.id
   const overrides=new Set(current?.componentInstance?.overrides||[])
   if(current&&before){for(const key of new Set([...Object.keys(current),...Object.keys(before)])){
    if(identity.has(key)||(isRoot&&placement.has(key)))continue
    if(JSON.stringify((current as any)[key])!==JSON.stringify((before as any)[key])&&JSON.stringify((current as any)[key])!==JSON.stringify((source as any)[key]))overrides.add(key)
   }}
   const copy={...structuredClone(source),id,parentId:isRoot?root.parentId:ids.get(source.parentId!),pageId:root.pageId,componentInstance:{componentId:meta.componentId,...(meta.sourceFileId?{sourceFileId:meta.sourceFileId}:{}),sourceNodeId:source.id,rootId:root.id,overrides:[...overrides]}}
   delete copy.componentDefinition
   if(current)for(const key of overrides)(copy as any)[key]=(current as any)[key]
   if(isRoot)for(const key of placement)(copy as any)[key]=(root as any)[key]
   if(current)replacements.set(id,copy);else additions.push(copy)
  }
  for(const member of members)if(!sourceIds.has(member.componentInstance!.sourceNodeId))removed.add(member.id)
 }
 if (!replacements.size && !removed.size && !additions.length) return result
 return result.filter(node=>!removed.has(node.id)).map(latest).concat(additions)
}
