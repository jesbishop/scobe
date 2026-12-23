import { useEffect, useRef, useState } from 'react'
import { MousePointer2, Check, ChevronRight, SlidersHorizontal } from 'lucide-react'
import './voiceNote.css'

/* Voice note — adapted from the user-supplied Bencho component (MIT).
   The original is a gesture concept with stand-in speech levels. This version
   uses Jev's real microphone level and click-to-toggle recording instead.
   One bar per sample while recording; newest samples are on the right.
   The capsule opens without rescaling its contents. */
const SAMPLE = 70
const BARS = 20

export function VoiceNote({ enabled, active, level, error, state, onToggle, showComposer, onShowComposer }: {
  enabled: boolean
  active: boolean
  level: number
  error?: string | null
  state?: string
  onToggle: () => void
  showComposer: boolean
  onShowComposer: (show: boolean) => void
}) {
  const [levels,setLevels] = useState<number[]>([])
  const [seconds,setSeconds] = useState(0)
  const [started,setStarted] = useState(0)
  const [settingsOpen,setSettingsOpen] = useState(false)
  const [composerMenu,setComposerMenu] = useState(false)
  const [showWave,setShowWave] = useState(()=>localStorage.getItem('scobe:quick-edits-wave')!=='false')
  const root=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(!settingsOpen)return;const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setSettingsOpen(false)};const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setSettingsOpen(false)};window.addEventListener('pointerdown',close,true);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',close,true);window.removeEventListener('keydown',key)}},[settingsOpen])
  const liveLevel=useRef(level)
  liveLevel.current=level
  useEffect(()=>{if(enabled){setStarted(Date.now());setLevels([]);setSeconds(0)}},[enabled])
  useEffect(()=>{
    if(!active)return
    const timer=window.setInterval(()=>{setLevels(previous=>[...previous.slice(-(BARS-1)),Math.max(0,Math.min(1,liveLevel.current))]);setSeconds(Math.floor((Date.now()-started)/1000))},SAMPLE)
    return()=>window.clearInterval(timer)
  },[active,started])
  const wave=[...Array(Math.max(0,BARS-levels.length)).fill(0),...levels]
  return <div ref={root} className={`quick-edits-voice${showWave?'':' hide-wave'}`} data-chrome-overlay="" onPointerDown={event=>event.stopPropagation()}>
    <button type="button" className="vn" data-phase={enabled?'rec':'idle'} aria-pressed={enabled} aria-label={enabled?'Stop Jev quick edits microphone':'Start Jev quick edits microphone'} onClick={onToggle} title={error|| (enabled?'Click to stop quick edits':'Point at a layer and speak to edit')}>
      <span className="vn-capsule" aria-hidden="true"/>
      <span className="vn-glyph" aria-hidden="true"><MousePointer2 size={18}/><span className="vn-stop"/></span>
      <span className="vn-label">Quick edits</span>
      <span className="vn-time" aria-hidden="true">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span><span className="vn-wave" aria-hidden="true">{wave.map((value,index)=><i key={index} style={{height:3+value*15}}/>)}</span>
    </button>
    <button type="button" className="vn-settings" aria-label="Quick edits settings" aria-expanded={settingsOpen} aria-haspopup="dialog" onClick={()=>{setSettingsOpen(value=>!value);setComposerMenu(false)}} title="Quick edits settings"><SlidersHorizontal size={16}/></button>
    {settingsOpen&&<div className="vn-settings-popup" role="dialog" aria-label="Quick edits settings"><strong>Quick edits</strong><button className="vn-setting-row" type="button" aria-pressed={enabled} onClick={onToggle}><span className="vn-setting-check">{enabled&&<Check size={13}/>}</span>Microphone editing</button><button className="vn-setting-row" type="button" aria-pressed={showWave} onClick={()=>{setShowWave(!showWave);localStorage.setItem('scobe:quick-edits-wave',String(!showWave))}}><span className="vn-setting-check">{showWave&&<Check size={13}/>}</span>Audio waveform</button><div className="vn-composer-setting"><button className="vn-setting-row" type="button" aria-expanded={composerMenu} aria-haspopup="menu" onClick={()=>setComposerMenu(value=>!value)}><span className="vn-setting-check">{showComposer&&<Check size={13}/>}</span>Composer<ChevronRight size={14} style={{marginLeft:'auto'}}/></button>{composerMenu&&<div className="vn-composer-submenu" role="menu" aria-label="Quick edits composer">{[true,false].map(show=><button className="vn-setting-row" role="menuitemradio" aria-checked={showComposer===show} type="button" key={String(show)} onClick={()=>{onShowComposer(show);setComposerMenu(false)}}><span className="vn-setting-check">{showComposer===show&&<Check size={13}/>}</span>{show?'On':'Off'}</button>)}</div>}</div></div>}
    {enabled&&<span className="vn-status" role={error?'alert':'status'}>{error|| (active?'Jev listening · point and speak':state==='processing'?'Processing…':'Starting microphone…')}</span>}
  </div>
}
