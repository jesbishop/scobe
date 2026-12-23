import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check } from 'lucide-react'

export function MicrophoneSettings({ active, disabled }: { active: boolean; disabled?: boolean }) {
  const [open,setOpen]=useState(false)
  const [diagnostic,setDiagnostic]=useState('')
  useEffect(()=>{const update=(event:Event)=>setDiagnostic((event as CustomEvent<{error?:string}>).detail.error||'');window.addEventListener('scobe:microphone-status',update);return()=>window.removeEventListener('scobe:microphone-status',update)},[])
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([])
  const [selected,setSelected]=useState(()=>{try{return localStorage.getItem('scobe:microphone-device')||''}catch{return ''}})
  const [level,setLevel]=useState(0)
  const [label,setLabel]=useState('Default microphone')
  const [position,setPosition]=useState({left:0,bottom:0})
  const trigger=useRef<HTMLButtonElement>(null)
  const popup=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const signal=(event:Event)=>{const detail=(event as CustomEvent<{level:number;label:string}>).detail;setLevel(detail.level);if(detail.label)setLabel(detail.label)}
    window.addEventListener('scobe:microphone-signal',signal)
    return ()=>window.removeEventListener('scobe:microphone-signal',signal)
  },[])
  useEffect(()=>{if(!active)setLevel(0)},[active])
  useEffect(()=>{
    if(!open)return
    let cancelled=false
    const refresh=()=>{void navigator.mediaDevices?.enumerateDevices().then(items=>{if(!cancelled)setDevices(items.filter(item=>item.kind==='audioinput'&&item.deviceId&&item.deviceId!=='default'&&item.deviceId!=='communications'))}).catch(()=>undefined)}
    const place=()=>{const box=trigger.current?.getBoundingClientRect();if(box)setPosition({left:Math.max(12,Math.min(box.left,window.innerWidth-292)),bottom:window.innerHeight-box.top+8})}
    const close=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!trigger.current?.contains(event.target as Node))setOpen(false)}
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)}
    refresh();place();navigator.mediaDevices?.addEventListener('devicechange',refresh)
    window.addEventListener('pointerdown',close);window.addEventListener('keydown',key);window.addEventListener('resize',place)
    return ()=>{cancelled=true;navigator.mediaDevices?.removeEventListener('devicechange',refresh);window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',key);window.removeEventListener('resize',place)}
  },[open,active])
  const choose=(id:string)=>{setSelected(id);try{localStorage.setItem('scobe:microphone-device',id)}catch{}window.dispatchEvent(new Event('scobe:microphone-device'));setOpen(false)}
  return <><button ref={trigger} type="button" className="composer-mic-settings" aria-label="Choose microphone" title="Choose microphone" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><ChevronDown size={12}/></button>
    {open&&createPortal(<div className="composer-mic-popup" data-chrome-overlay="" ref={popup} style={position}>
      <strong>Microphone</strong>{diagnostic&&<p>{diagnostic}</p>}<p>{active?label:'Choose an input, then turn on Microphone.'}</p>
      <button type="button" onClick={()=>choose('')} aria-pressed={!selected}><span>System default</span>{!selected&&<Check size={14}/>}</button>
      {devices.map((device,index)=><button type="button" key={device.deviceId} onClick={()=>choose(device.deviceId)} aria-pressed={selected===device.deviceId}><span>{device.label||'Microphone '+(index+1)}</span>{selected===device.deviceId&&<Check size={14}/>}</button>)}
      <div className="composer-mic-input-meter" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level*100)}><span style={{width:Math.round(level*100)+'%'}}/></div>
      <p>{active?'Speak normally and check the input bar. Input boost is always at maximum. Choose another microphone if the bar stays empty.':'Microphone names appear after microphone access is allowed.'}</p>
    </div>,document.body)}
  </>
}
