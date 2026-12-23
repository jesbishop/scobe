import type {DesignNode,DesignPage} from '../shared/types'
import type {VariableState} from '../shared/variables'
import type {ProjectFile} from './shell'
export type ClosedFileSummary={id:string;name:string;closedAt:number;nodeCount:number}
export type ClosedFileRecord={id:string;file:ProjectFile;nodes:DesignNode[];pages:DesignPage[];activePageId:string;variables:VariableState;closedAt:number}
const INDEX='scobe.closed-files.v1',LIMIT=100
export function readClosedFiles():ClosedFileSummary[]{try{const data=JSON.parse(localStorage.getItem(INDEX)||'[]');return Array.isArray(data)?data.filter(v=>typeof v.id==='string'&&typeof v.name==='string'&&Number.isFinite(v.closedAt)).slice(0,LIMIT):[]}catch{return[]}}
let database:Promise<IDBDatabase>|undefined
function db(){return database??=new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open('scobe-closed-files',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('files'))req.result.createObjectStore('files',{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>{database=undefined;reject(req.error)}})}
export async function saveClosedFile(record:ClosedFileRecord):Promise<ClosedFileSummary[]>{
 const snapshot=structuredClone(record),database=await db()
 await new Promise<void>((resolve,reject)=>{const tx=database.transaction('files','readwrite',{durability:'strict'});tx.objectStore('files').put(snapshot);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Could not save closed file'))})
 const previous=readClosedFiles(),all=[{id:record.id,name:record.file.name,closedAt:record.closedAt,nodeCount:record.nodes.length},...previous.filter(f=>f.id!==record.id)],next=all.slice(0,LIMIT)
 localStorage.setItem(INDEX,JSON.stringify(next))
 if(all.length>LIMIT){const tx=database.transaction('files','readwrite');for(const old of all.slice(LIMIT))tx.objectStore('files').delete(old.id)}
 return next
}
export async function loadClosedFile(id:string):Promise<ClosedFileRecord|undefined>{const database=await db();return new Promise((resolve,reject)=>{const req=database.transaction('files','readonly').objectStore('files').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}

export function consumeClosedFile(id:string):ClosedFileSummary[]{const next=readClosedFiles().filter(f=>f.id!==id);localStorage.setItem(INDEX,JSON.stringify(next));return next}

/** Permanently delete archived files: off the Archive list and out of the saved copies. */
export async function deleteClosedFiles(ids:string[]):Promise<ClosedFileSummary[]>{
 const next=readClosedFiles().filter(f=>!ids.includes(f.id))
 localStorage.setItem(INDEX,JSON.stringify(next))
 try{const database=await db();await new Promise<void>((resolve,reject)=>{const tx=database.transaction('files','readwrite');for(const id of ids)tx.objectStore('files').delete(id);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error)})}catch{/* the list is already updated; a leftover copy is harmless */}
 return next
}
