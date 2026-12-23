import {useEffect} from 'react'
import {motion,useReducedMotion} from 'motion/react'

// The Design system and Variables panels each render their own switch, so remember which side the knob was on:
// the switch that mounts after a change starts there and slides over while the page changes.
let lastView:'design'|'variables'|null=null

/**
 * Design system / Variables switch: a slim rounded track with a white knob behind the chosen label.
 * Clicking changes the page right away; the knob slides across at the same time. Its leading edge moves a beat
 * ahead of its trailing edge, so it stretches toward the new side and settles back.
 */
export function DesignSystemViewSwitch({view,onChange}:{view:'design'|'variables';onChange:(view:'design'|'variables')=>void}){
 const reduced=useReducedMotion()
 const from=lastView??view
 useEffect(()=>{lastView=view},[view])
 const pick=(value:'design'|'variables')=>{if(value!==view){lastView=view;onChange(value)}}
 const on=view==='variables'
 const place=(v:'design'|'variables')=>v==='variables'?{left:'50%',right:'0%'}:{left:'0%',right:'50%'}
 const lead={type:'spring' as const,stiffness:420,damping:36}
 const trail={type:'spring' as const,stiffness:260,damping:30,delay:.03}
 return <div className={`ds2-view-switch${on?' is-variables':''}`} role="group" aria-label="Design system view">
  <motion.span className="ds2-view-knob" aria-hidden="true" initial={reduced?false:place(from)} animate={place(view)}
   transition={reduced?{duration:0}:{left:on?trail:lead,right:on?lead:trail}}/>
  {(['design','variables'] as const).map(value=><button key={value} type="button" aria-label={value==='design'?'Design system view':'Variables view'} aria-pressed={view===value} onClick={()=>pick(value)}><span>{value==='design'?'Design system':'Variables'}</span></button>)}
 </div>
}
