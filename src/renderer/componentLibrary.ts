import type {DesignNode} from '../shared/types'
import type {VariableState} from '../shared/variables'
import {insertComponentInstance} from '../shared/componentInstances'
import {readClosedFiles,loadClosedFile} from './closedFiles'
export type ComponentLibraryFile={id:string;name:string;nodes:DesignNode[];variables:VariableState;updatedAt:number}
let database:Promise<IDBDatabase>|undefined
const cache=new Map<string,ComponentLibraryFile>(),timers=new Map<string,ReturnType<typeof setTimeout>>()
function db(){return database??=new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('scobe-component-library',1);r.onupgradeneeded=()=>r.result.createObjectStore('files',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>{database=undefined;reject(r.error)}})}
export function componentMasters(nodes:DesignNode[]){return nodes.filter(n=>n.componentDefinition&&!n.componentInstance)}
function componentTrees(nodes:DesignNode[]){const ids=new Set(componentMasters(nodes).map(n=>n.id));let changed=true;while(changed){changed=false;for(const n of nodes)if(n.parentId&&ids.has(n.parentId)&&!ids.has(n.id)){ids.add(n.id);changed=true}}return nodes.filter(n=>ids.has(n.id))}
export async function listComponentFiles():Promise<ComponentLibraryFile[]>{const database=await db();const files=await new Promise<ComponentLibraryFile[]>((resolve,reject)=>{const r=database.transaction('files','readonly').objectStore('files').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});for(const file of files)if(!cache.has(file.id)||cache.get(file.id)!.updatedAt<file.updatedAt)cache.set(file.id,file);return [...cache.values()].sort((a,b)=>b.updatedAt-a.updatedAt)}
/** Built-in UI kits live only in memory: instances resolve against them, nothing is written to disk. */
export function registerKitFiles(files:ComponentLibraryFile[]){for(const file of files)cache.set(file.id,file)}
export const isKitFile=(id:string)=>id.startsWith('kit:')
export function componentSources(){return Object.fromEntries([...cache].map(([id,file])=>[id,file.nodes]))}
export async function saveComponentFile(file:ComponentLibraryFile):Promise<void>{
 const compact={...file,nodes:componentTrees(file.nodes)},previous=cache.get(file.id);if(previous&&previous.updatedAt>file.updatedAt)return
 if(previous&&previous.name===compact.name&&JSON.stringify(previous.nodes)===JSON.stringify(compact.nodes)&&JSON.stringify(previous.variables)===JSON.stringify(compact.variables))return
 const snapshot=structuredClone(compact),database=await db();await new Promise<void>((resolve,reject)=>{const tx=database.transaction('files','readwrite');tx.objectStore('files').put(snapshot);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});cache.set(file.id,snapshot);window.dispatchEvent(new CustomEvent('scobe:component-library-updated',{detail:file.id}))
}
export function queueComponentFile(file:ComponentLibraryFile){const old=timers.get(file.id);if(old)clearTimeout(old);timers.set(file.id,setTimeout(()=>{timers.delete(file.id);void saveComponentFile(file).catch(()=>{})},500))}
export async function seedClosedComponentFiles(){await listComponentFiles();for(const item of readClosedFiles()){const record=await loadClosedFile(item.id);if(record)await saveComponentFile({id:record.file.id,name:record.file.name,nodes:record.nodes,variables:record.variables,updatedAt:record.closedAt})}}
export function insertLibraryInstance(nodes:DesignNode[],file:ComponentLibraryFile,componentId:string,point:{x:number;y:number},pageId:string){
 const placed=insertComponentInstance(file.nodes,componentId,point,pageId);if(!placed)return null
 const sourceIds=new Set(file.nodes.map(n=>n.id)),copies=placed.nodes.filter(n=>!sourceIds.has(n.id)).map(n=>({...n,componentInstance:{...n.componentInstance!,sourceFileId:file.id}}))
 return{nodes:[...nodes,...copies],instanceId:placed.instanceId}
}
export function mergeLibraryVariables(current:VariableState,file:ComponentLibraryFile):VariableState{return{...current,collections:[...current.collections,...file.variables.collections.filter(c=>!current.collections.some(n=>n.id===c.id)).map(c=>({...structuredClone(c),name:file.name+' / '+c.name}))],variables:[...current.variables,...file.variables.variables.filter(v=>!current.variables.some(n=>n.id===v.id)).map(v=>structuredClone(v))]}}
