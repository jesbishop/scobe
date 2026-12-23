import { useEffect, useState } from 'react'
import { loadCanvasCheckpoint, type CanvasEditCheckpoint } from './canvasEditCheckpoint'

export function CanvasEditPreview({checkpoint}:{checkpoint:CanvasEditCheckpoint}) {
  const [preview,setPreview]=useState(checkpoint.preview)
  useEffect(()=>{
    let cancelled=false;setPreview(checkpoint.preview)
    if(!checkpoint.preview?.svg)void loadCanvasCheckpoint(checkpoint).then(saved=>{if(!cancelled)setPreview(saved?.preview)}).catch(()=>undefined)
    return()=>{cancelled=true}
  },[checkpoint])
  if(!preview?.svg)return null
  return <div className="chat-edit-layer-preview"><span className="layer-thumbnail"><img src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(preview.svg)} alt={preview.name} draggable={false} /></span><span>{preview.name}</span></div>
}
