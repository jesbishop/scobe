import {useSyncExternalStore} from 'react'
export type RulerGuide={id:string;axis:'x'|'y';value:number}
export type RulerGuideSnapshot={storage:string;guides:RulerGuide[];selected:string|null;open:boolean}
let snapshot:RulerGuideSnapshot={storage:'',guides:[],selected:null,open:false}
const listeners=new Set<()=>void>()
export function publishRulerGuides(next:RulerGuideSnapshot){snapshot=next;for(const listener of listeners)listener()}
export function useRulerGuides(){return useSyncExternalStore(listener=>{listeners.add(listener);return()=>listeners.delete(listener)},()=>snapshot)}
export function rulerGuideCommand(command:{kind:'close'|'add'|'edit'|'remove'|'select'|'clear';id?:string;axis?:'x'|'y';value?:number}){window.dispatchEvent(new CustomEvent('scobe:ruler-guide-command',{detail:{...command,storage:snapshot.storage}}))}
