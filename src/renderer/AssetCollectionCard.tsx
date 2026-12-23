import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Check,ChevronRight,X} from 'lucide-react'
import {componentMasters,type ComponentLibraryFile} from './componentLibrary'
import {LayerThumbnail} from './LayerThumbnail'

/** Asset visibility and covers are presentation preferences; source components stay untouched. */
export function AssetCollectionCard({file,ownerId,label,description,onOpen,onRemove}:{file:ComponentLibraryFile;ownerId:string;label:string;description?:string;onOpen:()=>void;onRemove:()=>void}){
 const storage=`scobe:asset-cover:${ownerId}:${file.id}`
 const [cover,setCover]=useState(()=>localStorage.getItem(storage)||'auto')
 const [popup,setPopup]=useState<{left:number;top:number;kind:'menu'|'thumbnail'}|null>(null)
 const popupRef=useRef<HTMLDivElement>(null)
 const masters=componentMasters(file.nodes),chosen=masters.find(node=>node.id===cover)
 useEffect(()=>{setCover(localStorage.getItem(storage)||'auto');setPopup(null)},[storage])
 useEffect(()=>{if(!popup)return;const outside=(event:PointerEvent)=>{if(!popupRef.current?.contains(event.target as Node))setPopup(null)};const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setPopup(null)};window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key)}},[popup])
 const select=(value:string)=>{setCover(value);localStorage.setItem(storage,value);setPopup(null)}
 const preview=(value:string)=>{if(value==='blank')return <span className="asset-cover-blank"/>;if(value.startsWith('color:'))return <span className="asset-cover-blank" style={{background:value.slice(6)}}/>;if(value==='auto')return masters.slice(0,4).map(node=><LayerThumbnail key={node.id} node={node} nodes={file.nodes}/>);const node=masters.find(node=>node.id===value)||masters[0];return node?<LayerThumbnail node={node} nodes={file.nodes}/>:<span className="asset-cover-blank"/>}
 return <>
  <button type="button" className="component-file-card" onClick={onOpen} onContextMenu={event=>{event.preventDefault();event.stopPropagation();setPopup({kind:'menu',left:Math.max(8,Math.min(innerWidth-228,event.clientX)),top:Math.max(8,Math.min(innerHeight-120,event.clientY))})}}>
   <div className={`component-file-cover${chosen||masters.length===1?' is-single':''}`}>{masters.length||cover!=='auto'?preview(cover):<span>No components yet</span>}</div><strong>{label}</strong><small>{description||`${masters.length} ${masters.length===1?'component':'components'}`}</small>
  </button>
  {popup&&createPortal(<div ref={popupRef} className={`asset-collection-popup${popup.kind==='thumbnail'?' is-thumbnail-picker':''}`} data-chrome-overlay="" role={popup.kind==='menu'?'menu':'dialog'} aria-label={popup.kind==='menu'?`${label} options`:'Change thumbnail'} style={{left:popup.left,top:popup.top}}>
   {popup.kind==='menu'?<>
    <button type="button" role="menuitem" onClick={()=>{setPopup(null);onOpen()}}>Go to library</button>
    <button type="button" role="menuitem" onClick={()=>setPopup({kind:'thumbnail',left:Math.max(8,Math.min(innerWidth-292,popup.left)),top:Math.max(8,Math.min(innerHeight-410,popup.top))})}>Change thumbnail<ChevronRight size={13}/></button>
    <div className="asset-menu-divider"/>
    <button type="button" role="menuitem" onClick={()=>{setPopup(null);onRemove()}}>Remove from file</button>
   </>:<><header><strong>Change thumbnail</strong><button type="button" aria-label="Close thumbnail picker" onClick={()=>setPopup(null)}><X size={14}/></button></header><div className="asset-thumbnail-options">{[{value:'auto',name:'Collection preview'},{value:'blank',name:'Blank'},...['#e5e7eb','#dbeafe','#dcfce7','#fef3c7'].map(color=>({value:`color:${color}`,name:color})),...masters.map(node=>({value:node.id,name:node.name||'Component'}))].map(option=><button type="button" key={option.value} aria-pressed={cover===option.value} onClick={()=>select(option.value)}><div className="asset-thumbnail-option-art">{preview(option.value)}</div><span>{option.name}</span>{cover===option.value&&<Check size={12}/>}</button>)}</div></>}
  </div>,document.body)}
 </>
}
