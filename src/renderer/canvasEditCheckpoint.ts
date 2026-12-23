import type { DesignNode } from '../shared/types'
import { nodeToSvg } from './exportNode'

export type CanvasEditCheckpoint = {
  id: string
  fileId?: string
  before?: DesignNode[]
  createdAt: number
  preview?: { name: string; svg?: string }
}

/** Capture artwork now; previews must never follow later canvas edits. */
export function captureCanvasEdit(before: DesignNode[], after: DesignNode[], targetId?: string | null, fileId?: string): CanvasEditCheckpoint {
  const changed = targetId || after.find(node => !before.includes(node))?.id
  const node = after.find(node => node.id === changed) || before.find(node => node.id === changed)
  let preview: CanvasEditCheckpoint['preview']
  if (node) {
    try { preview = { name: node.name || node.text || node.type, svg: nodeToSvg(node,after.some(item=>item.id===node.id)?after:before) } } catch { /* A checkpoint still works without a preview. */ }
  }
  const checkpoint = { id: crypto.randomUUID(), fileId, before: structuredClone(before), createdAt: Date.now(), preview }
  if (typeof indexedDB !== 'undefined') void saveCanvasCheckpoint(checkpoint).catch(() => undefined)
  return checkpoint
}

export function restoreCanvasEdit(checkpoint: CanvasEditCheckpoint): DesignNode[] {
  if (!checkpoint.before) throw new Error('This edit checkpoint is unavailable.')
  return structuredClone(checkpoint.before)
}

function checkpointDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('scobe-canvas-edit-checkpoints',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('checkpoints',{keyPath:'id'})
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function saveCanvasCheckpoint(checkpoint: CanvasEditCheckpoint): Promise<void> {
  const db=await checkpointDatabase()
  try { await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('checkpoints','readwrite');tx.objectStore('checkpoints').put(checkpoint)
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
  }) } finally {db.close()}
}
export async function loadCanvasCheckpoint(checkpoint: CanvasEditCheckpoint): Promise<CanvasEditCheckpoint | undefined> {
  if(checkpoint.before)return checkpoint
  if(typeof indexedDB==='undefined')return undefined
  const db=await checkpointDatabase()
  try{return await new Promise<CanvasEditCheckpoint|undefined>((resolve,reject)=>{
    const request=db.transaction('checkpoints').objectStore('checkpoints').get(checkpoint.id)
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
  })}finally{db.close()}
}
/** Keep canvas artwork out of the small chat localStorage record. */
export function checkpointMetadata(checkpoint: CanvasEditCheckpoint): CanvasEditCheckpoint {
  return {id:checkpoint.id,fileId:checkpoint.fileId,createdAt:checkpoint.createdAt,preview:checkpoint.preview?{name:checkpoint.preview.name}:undefined}
}
