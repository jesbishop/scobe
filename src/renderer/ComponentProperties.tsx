import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Component, Diamond, Type, ToggleLeft, Repeat2, SquareDashed, Plus, X, ChevronLeft, Trash2 } from 'lucide-react'
import type { DesignNode } from '../shared/types'
import type { ComponentProperty, ComponentPropertyType } from '../shared/components'
import { VariantControls } from './VariantControls'
import { LOCAL_SYSTEM, readSelectedSystem } from './designSystems'
import { currentVariableFile } from './VariableLibrary'

const TYPES = [{id:'variant',name:'Variant',Icon:Diamond},{id:'text',name:'Text',Icon:Type},{id:'boolean',name:'Boolean',Icon:ToggleLeft},{id:'instance-swap',name:'Instance swap',Icon:Repeat2},{id:'slot',name:'Slot',Icon:SquareDashed}] as const
export function ComponentProperties({node,nodes,onPatch}:{node:DesignNode;nodes:DesignNode[];onPatch:(patch:Partial<DesignNode>)=>void}) {
 const reduced=useReducedMotion(),anchor=useRef<HTMLButtonElement>(null),popup=useRef<HTMLDivElement>(null)
 const [open,setOpen]=useState(false),[kind,setKind]=useState<ComponentPropertyType|null>(null),[editing,setEditing]=useState<string|null>(null)
 const [name,setName]=useState(''),[value,setValue]=useState<string|boolean>(''),[options,setOptions]=useState('Default'),[position,setPosition]=useState({left:0,top:0})
 const main = node.componentInstance ? nodes.find(n=>n.componentDefinition?.id===node.componentInstance!.componentId) : undefined
 const properties=node.componentDefinition?.properties||main?.componentDefinition?.properties||[]
 useEffect(()=>{setOpen(false)},[node.id])
 useEffect(()=>{
  if(!open)return
  const dismiss=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!anchor.current?.contains(event.target as Node))setOpen(false)}
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)}
  window.addEventListener('pointerdown',dismiss);window.addEventListener('keydown',key)
  return()=>{window.removeEventListener('pointerdown',dismiss);window.removeEventListener('keydown',key)}
 },[open])
 const place=(target:HTMLElement)=>{const r=target.getBoundingClientRect();setPosition({left:Math.max(8,r.left-250),top:Math.max(8,Math.min(window.innerHeight-380,r.top))})}
 const choose=(type:ComponentPropertyType)=>{setKind(type);setName(TYPES.find(t=>t.id===type)!.name);setValue(type==='boolean'?true:type==='variant'?'Default':'');setOptions('Default')}
 const save=()=>{
  if(!kind||!name.trim()||!node.componentDefinition)return
  const choices=options.split(',').map(v=>v.trim()).filter(Boolean)
  const property:ComponentProperty={id:editing||crypto.randomUUID(),name:name.trim(),type:kind,value:kind==='variant'?(choices.includes(String(value))?value:choices[0]||'Default'):value,...(kind==='variant'?{options:choices.length?choices:['Default']}: {})}
  onPatch({componentDefinition:{...node.componentDefinition,properties:editing?properties.map(p=>p.id===editing?property:p):[...properties,property]}});setOpen(false)
 }
 return <>
  <div className={'component-layer-header'+(node.componentDefinition||node.componentInstance||node.componentSet?' is-component':'')}>
   <input aria-label="Layer name" key={node.id+(node.name||'')} defaultValue={node.name||node.type} onBlur={event=>{if(event.target.value.trim()!==node.name)onPatch({name:event.target.value.trim()||node.type})}} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur()}} />
   <button type="button" title={node.componentInstance?'Component instance':node.componentDefinition?'Main component':'Create component'} aria-label={node.componentInstance?'Component instance':node.componentDefinition?'Main component':'Create component'} disabled={Boolean(node.componentDefinition||node.componentInstance||node.componentSet)} onClick={()=>{const selected=readSelectedSystem(currentVariableFile());const systemId=selected&&selected!==LOCAL_SYSTEM?selected:undefined;onPatch({componentDefinition:{id:crypto.randomUUID(),properties:[]},...(systemId?{systemId}:{})})}}>{node.componentInstance?<Diamond size={16}/>:<Component size={16}/>}</button>
  </div>
  {node.componentInstance&&<div className="component-instance-source"><Diamond size={12}/><button type="button" title={main?'Go to main component: '+(main.name||main.type):'Main component unavailable'} disabled={!main} onClick={()=>{if(main)window.dispatchEvent(new CustomEvent('scobe:go-to-main-component',{detail:main.id}))}}>{main?'From this file':'Missing main component'}</button></div>}
  <VariantControls node={node} nodes={nodes} onPatch={onPatch}/>
  {node.componentDefinition&&<section className="component-properties-section">
   <div className="component-properties-heading"><span>Properties</span><button ref={anchor} type="button" title="Create property" aria-label="Create property" aria-expanded={open} onClick={()=>{if(open){setOpen(false);return}place(anchor.current!);setEditing(null);setKind(null);setOpen(true)}}><Plus size={15}/></button></div>
   {properties.map(property=>{const Icon=TYPES.find(t=>t.id===property.type)!.Icon;return <div className="component-property-row" key={property.id}><button type="button" onClick={event=>{place(event.currentTarget);setEditing(property.id);setKind(property.type);setName(property.name);setValue(property.value);setOptions(property.options?.join(', ')||'Default');setOpen(true)}}><Icon size={13}/><span>{property.name}</span><em>{typeof property.value==='boolean'?(property.value?'True':'False'):nodes.find(n=>n.componentDefinition?.id===property.value||n.id===property.value)?.name||String(property.value)||'None'}</em></button><button type="button" aria-label={'Remove '+property.name} title="Remove property" onClick={()=>onPatch({componentDefinition:{...node.componentDefinition!,properties:properties.filter(p=>p.id!==property.id)}})}><Trash2 size={12}/></button></div>})}
  </section>}
  {/* Instance: its own values for the main's properties, as in Figma's instance panel. */}
  {node.componentInstance&&node.componentInstance.rootId===node.id&&main&&(()=>{const own=main.componentDefinition!.properties.filter(p=>p.type==='boolean'||p.type==='text');if(!own.length)return null;const values=node.componentPropertyValues||{};const set=(id:string,value:string|boolean)=>onPatch({componentPropertyValues:{...values,[id]:value}});return <section className="component-properties-section component-instance-properties">{own.map(p=>{const current=p.id in values?values[p.id]:p.value;return <label className="component-instance-property" key={p.id}><span>{p.name}</span>{p.type==='boolean'?<button type="button" role="switch" aria-checked={current===true} aria-label={p.name} className={'component-instance-switch'+(current===true?' is-on':'')} onClick={()=>set(p.id,current!==true)}><i/></button>:<input aria-label={p.name} key={p.id+String(current)} defaultValue={String(current)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{if(e.target.value!==current)set(p.id,e.target.value)}}/>}</label>})}</section>})()}
  {/* A layer inside a main component: link its visibility or text to a property. */}
  {!node.componentDefinition&&!node.componentInstance&&(()=>{const byId=new Map(nodes.map(n=>[n.id,n]));let owner:DesignNode|undefined=node.parentId?byId.get(node.parentId):undefined;for(let i=0;owner&&!(owner.componentDefinition&&!owner.componentInstance)&&i<64;i++)owner=owner.parentId?byId.get(owner.parentId):undefined;if(!owner)return null;const props=owner.componentDefinition!.properties;const booleans=props.filter(p=>p.type==='boolean'),texts=props.filter(p=>p.type==='text');if(!booleans.length&&!(texts.length&&node.type==='text'))return null;const link=(field:'visible'|'characters',id:string)=>{const refs={...node.componentPropertyRefs};if(id)refs[field]=id;else delete refs[field];onPatch({componentPropertyRefs:refs})};return <section className="component-properties-section component-property-links"><div className="component-properties-heading"><span>Apply property</span></div>{booleans.length>0&&<label className="component-instance-property"><span>Visibility</span><select aria-label="Visibility property" value={node.componentPropertyRefs?.visible||''} onChange={e=>link('visible',e.target.value)}><option value="">None</option>{booleans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}{node.type==='text'&&texts.length>0&&<label className="component-instance-property"><span>Text</span><select aria-label="Text property" value={node.componentPropertyRefs?.characters||''} onChange={e=>link('characters',e.target.value)}><option value="">None</option>{texts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</section>})()}
  {createPortal(<AnimatePresence>{open&&<motion.div ref={popup} className="layer-menu component-property-popup" data-chrome-overlay="" role="dialog" aria-label={kind?'Component property':'Create property'} style={position} initial={reduced?false:{opacity:0,y:4,scale:.98}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:3,scale:.98}} transition={{duration:.16,ease:[.22,1,.36,1]}}>
   <div className="component-property-popup-head">{kind&&<button type="button" aria-label="Property types" onClick={()=>setKind(null)}><ChevronLeft size={15}/></button>}<strong>{editing?'Edit property':'Create property'}</strong><button type="button" aria-label="Close" onClick={()=>setOpen(false)}><X size={15}/></button></div>
   {!kind?TYPES.map(type=><button className="layer-menu-item" type="button" key={type.id} onClick={()=>choose(type.id)}><type.Icon size={14}/><span>{type.name}</span></button>):<form onSubmit={event=>{event.preventDefault();save()}}>
    <label>Name<input autoFocus value={name} onChange={event=>setName(event.target.value)}/></label>
    {kind==='variant'&&<label>Options<input value={options} onChange={event=>setOptions(event.target.value)} placeholder="Default, Hover, Pressed"/></label>}
    {kind==='boolean'?<label className="component-boolean"><input type="checkbox" checked={Boolean(value)} onChange={event=>setValue(event.target.checked)}/>Default value</label>:kind==='instance-swap'||kind==='slot'?<label>{kind==='slot'?'Default content':'Default instance'}<select value={String(value)} onChange={event=>setValue(event.target.value)}><option value="">None</option>{nodes.filter(n=>n.id!==node.id&&(kind==='slot'||n.componentDefinition)).map(n=><option key={n.id} value={kind==='instance-swap'?n.componentDefinition!.id:n.id}>{n.name||n.type}</option>)}</select></label>:<label>Default value<input value={String(value)} onChange={event=>setValue(event.target.value)}/></label>}
    <button type="submit" className="component-property-save" disabled={!name.trim()||properties.some(p=>p.id!==editing&&p.name.toLowerCase()===name.trim().toLowerCase())}>{editing?'Save property':'Create property'}</button>
   </form>}
  </motion.div>}</AnimatePresence>,document.body)}
 </>
}
