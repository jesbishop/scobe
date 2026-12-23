import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {hexToHsb,hexToRgb} from './colorMath'
type Shot={dataUrl:string;width:number;height:number}
let activeCancel:(()=>void)|null=null
/** Pick a rendered pixel from Scobe without changing canvas selection. */
export async function sampleColor(format='hex'):Promise<string|null>{
 activeCancel?.()
 if(!window.vanta?.captureColorSampler){
  const Native=(window as Window&{EyeDropper?:new()=>{open:()=>Promise<{sRGBHex:string}>}}).EyeDropper
  if(!Native)return null
  try{return(await new Native().open()).sRGBHex.toUpperCase()}catch{return null}
 }
 const chrome=document.querySelectorAll<HTMLElement>('.design-chrome,.design-name');const saved=[...chrome].map(el=>el.style.visibility)
 let shot:Shot
 try{chrome.forEach(el=>el.style.visibility='hidden');await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));shot=await window.vanta.captureColorSampler()}finally{chrome.forEach((el,i)=>el.style.visibility=saved[i])}
 const image=new Image();image.src=shot.dataUrl;await image.decode()
 const source=document.createElement('canvas');source.width=image.width;source.height=image.height;const context=source.getContext('2d',{willReadFrequently:true});if(!context)return null;context.drawImage(image,0,0)
 return new Promise(resolve=>{const host=document.createElement('div');document.body.append(host);const root=createRoot(host);let done=false;const finish=(color:string|null)=>{if(done)return;done=true;activeCancel=null;root.unmount();host.remove();resolve(color)};activeCancel=()=>finish(null);root.render(<ColorSampler source={source} format={format} onFinish={finish}/>);})
}
export function ColorSampler({source,format,onFinish}:{source:HTMLCanvasElement;format:string;onFinish:(color:string|null)=>void}){
 const [point,setPoint]=useState<{x:number;y:number;color:string}|null>(null),lens=useRef<HTMLCanvasElement>(null)
 const sample=(x:number,y:number)=>{const sx=Math.max(0,Math.min(source.width-1,Math.floor(x/innerWidth*source.width))),sy=Math.max(0,Math.min(source.height-1,Math.floor(y/innerHeight*source.height))),ctx=source.getContext('2d',{willReadFrequently:true})!;const [r,g,b]=ctx.getImageData(sx,sy,1,1).data;const color='#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();setPoint({x,y,color});return color}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();onFinish(null)}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[onFinish])
 useEffect(()=>{if(!point||!lens.current)return;const ctx=lens.current.getContext('2d')!;ctx.imageSmoothingEnabled=false;const x=Math.floor(point.x/innerWidth*source.width),y=Math.floor(point.y/innerHeight*source.height);ctx.clearRect(0,0,44,44);ctx.fillStyle=point.color;ctx.fillRect(0,0,44,44);ctx.drawImage(source,x-4,y-4,9,9,0,0,44,44)},[point,source])
 const hsb=point?hexToHsb(point.color):{h:0,s:0,b:0},rgb=point?hexToRgb(point.color):{r:0,g:0,b:0};const label=point?(format==='hsb'?`HSB ${Math.round(hsb.h)}° ${Math.round(hsb.s)} ${Math.round(hsb.b)}`:format==='rgb'?`RGB ${rgb.r} ${rgb.g} ${rgb.b}`:point.color):''
 return <div className="color-sampler-overlay" data-chrome-overlay="" role="dialog" aria-label="Color sampler" tabIndex={-1} onContextMenu={e=>{e.preventDefault();onFinish(null)}} onPointerMove={e=>sample(e.clientX,e.clientY)} onPointerDown={e=>{e.preventDefault();e.stopPropagation()}} onMouseDown={e=>{e.preventDefault();e.stopPropagation()}} onClick={e=>{e.preventDefault();e.stopPropagation();onFinish(sample(e.clientX,e.clientY))}}>
 {point&&<div className="color-sampler-preview" style={{left:Math.max(8,Math.min(innerWidth-196,point.x+16)),top:Math.max(8,Math.min(innerHeight-72,point.y+18))}}><div className="color-sampler-lens"><canvas ref={lens} width={44} height={44}/><span/></div><div><strong>{label}</strong><small><svg width="10" height="12" viewBox="0 0 10 12" fill="none"><rect x="1" y="1" width="8" height="10" rx="4" stroke="currentColor"/><path d="M5 1v4" stroke="currentColor"/></svg>Click to sample</small></div></div>}
 <span className="sr-only">Click a color to apply it. Press Escape to cancel.</span></div>
}
