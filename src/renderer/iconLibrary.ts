import lucideLicense from './icon-sets/lucide-LICENSE.txt?raw'
import tablerLicense from './icon-sets/tabler-LICENSE.txt?raw'
import heroiconsLicense from './icon-sets/heroicons-LICENSE.txt?raw'
import { sanitizeSvg, svgIntrinsicSize } from '../shared/svgMarkup'
export type IconData = { body: string; width?: number; height?: number }
export type IconSet = { prefix: string; width?: number; height?: number; icons: Record<string,IconData>; aliases?: Record<string,{parent:string}>; info?: {name?:string; author?:{name:string};license?:{title:string;url?:string}} }
export type IconAsset = { id:string; body:string; width:number; height:number; collection:string; license:string; licenseUrl?:string; author?:string }
export const ICON_COLLECTIONS = [{id:'lucide',name:'Lucide',offline:true},{id:'tabler',name:'Tabler',offline:true},{id:'heroicons',name:'Heroicons',offline:true},{id:'ph',name:'Phosphor'},{id:'mdi',name:'Material Design'},{id:'simple-icons',name:'Simple Icons'},{id:'fa7-solid',name:'Font Awesome Solid'},{id:'fa7-regular',name:'Font Awesome Regular'},{id:'fa7-brands',name:'Font Awesome Brands'}]
const loaders:Record<string,()=>Promise<unknown>>={lucide:()=>import('./icon-sets/lucide.json'),tabler:()=>import('./icon-sets/tabler.json'),heroicons:()=>import('./icon-sets/heroicons.json')}
const sets=new Map<string,Promise<IconSet>>()
export async function loadIconSet(prefix:string):Promise<IconSet>{
 if(!sets.has(prefix)){const promise=loaders[prefix]?loaders[prefix]().then(m=>(m as {default:IconSet}).default):fetch('https://raw.githubusercontent.com/iconify/icon-sets/master/json/'+prefix+'.json',{signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error('Collection unavailable');return r.json()});sets.set(prefix,promise);promise.catch(()=>sets.delete(prefix))}return sets.get(prefix)!
}
export function assetFromSet(set:IconSet,name:string):IconAsset|null{const icon=set.icons[name];if(!icon)return null;return{id:set.prefix+':'+name,body:icon.body,width:icon.width||set.width||24,height:icon.height||set.height||24,collection:set.info?.name||set.prefix,license:set.info?.license?.title||'See collection license',licenseUrl:set.info?.license?.url,author:set.info?.author?.name}}
const bundledLicenses:Record<string,string>={lucide:lucideLicense,tabler:tablerLicense,heroicons:heroiconsLicense}
export function iconSvg(asset:IconAsset,color:string,stroke:number):string{
 const body=asset.body.replace(/currentColor/g,color).replace(/stroke-width=(['"])[^'"]+\1/g,'stroke-width="'+stroke+'"')
 const meta=JSON.stringify({id:asset.id,collection:asset.collection,license:asset.license,licenseUrl:asset.licenseUrl,author:asset.author,licenseText:bundledLicenses[asset.id.split(':')[0]]}).replace(/&/g,'&amp;').replace(/</g,'&lt;')
 return sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${asset.width} ${asset.height}" width="${asset.width}" height="${asset.height}" color="${color}"><metadata>${meta}</metadata>${body}</svg>`)
}
export function importedIcon(markup:string,name:string):IconAsset{
 const clean=sanitizeSvg(markup);const doc=new DOMParser().parseFromString(clean,'image/svg+xml');const svg=doc.documentElement
 if(svg.localName!=='svg'||doc.querySelector('parsererror'))throw Error('Choose a valid SVG file.')
 // Imports must be self-contained, including when used as an inline canvas layer.
 svg.querySelectorAll('style,image,use').forEach(el=>{if(el.localName==='style'||el.getAttribute('href')?.startsWith('#')||el.getAttribute('xlink:href')?.startsWith('#'))return;el.remove()})
 const attrs=[...svg.attributes].filter(a=>!['xmlns','xmlns:xlink','viewBox','width','height'].includes(a.name)).map(a=>a.name+'=\"'+a.value.replace(/&/g,'&amp;').replace(/\"/g,'&quot;')+'\"').join(' '); const vb=(svg.getAttribute('viewBox')||'0 0').split(/[ ,]+/).map(Number);const body='<g '+attrs+' transform=\"translate('+(-(vb[0]||0))+' '+(-(vb[1]||0))+')\">'+svg.innerHTML+'</g>';const size=svgIntrinsicSize(clean)||{width:24,height:24};return{id:'import:'+name,collection:'Imported SVG',license:'User supplied',body,width:size.width,height:size.height}
}
export function readIconList(key:string):IconAsset[]{try{const list=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(list)?list.filter(a=>typeof a?.id==='string'&&typeof a?.body==='string').slice(0,100):[]}catch{return[]}}
export function saveIconList(key:string,assets:IconAsset[]){try{localStorage.setItem(key,JSON.stringify(assets.slice(0,100)))}catch{/* Current session still works. */}}
export function insertIcon(asset:IconAsset,size:number,color:string,stroke:number,point?:{x:number;y:number}){window.dispatchEvent(new CustomEvent('scobe:insert-icon',{detail:{name:asset.id,svg:iconSvg(asset,color,stroke),width:size,height:size*asset.height/asset.width,point}}))}
