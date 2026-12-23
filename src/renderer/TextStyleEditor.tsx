import { IconApplyVariable as VariableIcon } from './icons'
import {useEffect,useMemo,useState} from 'react'
import {AnimatePresence,motion} from 'motion/react'
import {X,ChevronDown,Unlink2,MoreHorizontal,Search,Check,Trash2} from 'lucide-react'
import {VariableLibrary,currentVariableFile} from './VariableLibrary'
import {readVariables} from './variableStore'
import {resolveVariable} from '../shared/variables'
import {searchGoogleFonts,SYSTEM_FONTS,stylesForFamily,ensureGoogleFontLoaded,cssFontFamily} from './googleFonts'
export type TextStyleValue={id:string;name:string;description:string;values:Record<string,string|number>;variableBindings?:Record<string,string>}
type Picker={kind:'font'|'weight'|'size'|'variable'|'more';field?:string;type?:'number'|'string'}
const detailFields = [
  { field: 'textCase', label: 'Case', options: ['original', 'uppercase', 'lowercase', 'capitalize'] },
  { field: 'textDecoration', label: 'Decoration', options: ['none', 'underline', 'strikethrough'] },
  { field: 'ligatures', label: 'Ligatures', options: ['on', 'off'] }
]

function TextStyleDetails({ values, onChange }: {
  values: Record<string, string | number>
  onChange: (field: string, value: string) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="text-style-details" onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(null) }
    }}>
      {detailFields.map(({ field, label, options }) => {
        const current = String(values[field] || options[0])
        return (
          <div className="text-style-detail-field" key={field}>
            <div className="text-style-detail-row">
              <span>{label}</span>
              <button type="button" aria-label={`${label}: ${current}`} aria-expanded={open === field}
                onClick={() => setOpen(open === field ? null : field)}>{current}<ChevronDown size={11} /></button>
            </div>
            {open === field && <div className="text-style-detail-options" role="group" aria-label={label}>
              {options.map(option => <button type="button" key={option} aria-pressed={option === current}
                onClick={() => { onChange(field, option); setOpen(null) }}>
                <span>{option}</span>{option === current && <Check size={12} />}
              </button>)}
            </div>}
          </div>
        )
      })}
    </div>
  )
}

export function TextStyleEditor({value,onChange,onClose,onSave,onDelete,error,existing}:{value:TextStyleValue;onChange:(next:TextStyleValue)=>void;onClose:()=>void;onSave:()=>void;onDelete?:()=>void;error:string;existing:boolean}){
 const [picker,setPicker]=useState<Picker|null>(null),[query,setQuery]=useState(''),[,refresh]=useState(0)
 useEffect(()=>{const update=()=>refresh(n=>n+1);window.addEventListener('scobe:variables-updated',update);return()=>window.removeEventListener('scobe:variables-updated',update)},[])
 const variables=readVariables(currentVariableFile()),resolved={...value.values}
 for(const [field,id]of Object.entries(value.variableBindings||{})){const result=resolveVariable(variables,id);if(typeof result==='number'||typeof result==='string')resolved[field]=result}
 const family=String(resolved.fontFamily||'Inter'),size=Number(resolved.fontSize)||12,rawStyle=String(resolved.fontStyle||'normal'),mappedStyle=value.variableBindings?.fontStyle?stylesForFamily(family).find(option=>option.label.toLowerCase()===rawStyle.toLowerCase()):undefined,weight=mappedStyle&&!value.variableBindings?.fontWeight?mappedStyle.weight:Number(resolved.fontWeight)||400,fontStyle=mappedStyle?(mappedStyle.italic?'italic':'normal'):/italic/i.test(rawStyle)?'italic':'normal',line=resolved.lineHeight??'Auto',spacing=Number(resolved.letterSpacing)||0,unit=String(resolved.letterSpacingUnit||'%')
 useEffect(()=>{void ensureGoogleFontLoaded(family,weight,fontStyle==='italic')},[family,weight,fontStyle])
 const update=(patch:Record<string,string|number>,fields=Object.keys(patch))=>{const bindings={...value.variableBindings};for(const field of fields)delete bindings[field];onChange({...value,values:{...value.values,...patch},variableBindings:bindings})}
 const open=(next:Picker)=>{setQuery('');setPicker(picker?.kind===next.kind&&picker.field===next.field?null:next)}
 const names=useMemo(()=>[...new Set([...SYSTEM_FONTS,...searchGoogleFonts(query,query?160:80).map(f=>f.family)])].filter(name=>name.toLowerCase().includes(query.toLowerCase())),[query])
 const bind=(field:string,id:string)=>{const v=variables.variables.find(v=>v.id===id),result=resolveVariable(variables,id),expected=['fontFamily','fontStyle'].includes(field)?'string':'number';if(!v||v.type!==expected||!(typeof result==='string'||typeof result==='number'))return;if(typeof result==='number'&&((['fontSize','fontWeight'].includes(field)&&result<=0)||(field==='lineHeight'&&result<0)))return;onChange({...value,values:{...value.values,[field]:result},variableBindings:{...value.variableBindings,[field]:id}});setPicker(null)}
 const binding=(field:string)=>variables.variables.find(v=>v.id===value.variableBindings?.[field])
 const variableButton=(field:string,type:'string'|'number')=><button type="button" className="text-style-variable-trigger" title="Apply variable" aria-label={'Apply variable to '+field} onClick={()=>open({kind:'variable',field,type})}><VariableIcon size={12}/></button>
 const chip=(field:string,type:'string'|'number')=>{const bound=binding(field);return bound?<span className="text-style-bound"><button type="button" aria-label={'Change variable for '+field} onClick={()=>open({kind:'variable',field,type})}><span>{type==='string'?'T':'#'}</span>{bound.name}</button><button type="button" aria-label={'Detach variable from '+field} title="Detach variable" onClick={()=>update({[field]:resolved[field]})}><Unlink2 size={11}/></button></span>:null}
 const weightLabel=stylesForFamily(family).find(option=>option.weight===weight&&option.italic===(fontStyle==='italic'))?.label||String(weight)
 const numeric=(field:string,label:string,display:string,auto=false)=><div className="text-style-property"><label>{label}</label><div className="text-style-control">{chip(field,'number')||<><span className="text-style-measure-icon">{field==='lineHeight'?'A':'|A|'}</span><input aria-label={label} key={field+String(resolved[field])+unit} defaultValue={display} onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const text=e.target.value.trim();if(auto&&/^auto$/i.test(text)){update({[field]:'Auto'});return}const n=Number(text.replace(/%|px/g,''));if(Number.isFinite(n)&&(field!=='lineHeight'||n>=0))update({[field]:n,...(field==='letterSpacing'?{letterSpacingUnit:text.includes('px')?'px':text.includes('%')?'%':unit}:{})});else e.target.value=display}}/></>}{variableButton(field,'number')}</div></div>
 return <><header><strong>{existing?'Edit text style':'Create new text style'}</strong><button type="button" aria-label="Close style editor" onClick={onClose}><X size={15}/></button></header><div className="text-style-preview" style={{fontFamily:cssFontFamily(family),fontWeight:weight,fontStyle,fontSize:Math.max(1,size),lineHeight:typeof line==='number'?line+'px':'normal',letterSpacing:unit==='%'?spacing/100+'em':spacing+'px',textTransform:resolved.textCase==='uppercase'?'uppercase':resolved.textCase==='lowercase'?'lowercase':resolved.textCase==='capitalize'?'capitalize':undefined,textDecoration:resolved.textDecoration==='underline'?'underline':resolved.textDecoration==='strikethrough'?'line-through':'none',fontVariantLigatures:resolved.ligatures==='off'?'none':'normal'}}>Rag 123</div><div className="text-style-form"><label className="text-style-meta"><span>Name</span><input autoFocus aria-label="Style name" value={value.name} onChange={e=>onChange({...value,name:e.target.value})}/></label><label className="text-style-meta"><span>Description</span><input aria-label="Style description" placeholder="What’s it for?" value={value.description} onChange={e=>onChange({...value,description:e.target.value})}/></label><strong className="text-style-properties-title">Properties</strong><div className="text-style-control text-style-family">{chip('fontFamily','string')||<button type="button" aria-label="Font family" onClick={()=>open({kind:'font'})}>{family}<ChevronDown size={11}/></button>}{variableButton('fontFamily','string')}</div><div className="text-style-property-row"><div className="text-style-control">{chip('fontStyle','string')||chip('fontWeight','number')||<button type="button" aria-label="Font style" onClick={()=>open({kind:'weight'})}>{weightLabel}<ChevronDown size={11}/></button>}{variableButton('fontStyle','string')}</div><div className="text-style-control">{chip('fontSize','number')||<input aria-label="Font size" type="number" min="1" value={size} onChange={e=>{const n=Number(e.target.value);if(n>0)update({fontSize:n})}}/>}<button type="button" aria-label="Font size presets" onClick={()=>open({kind:'size'})}><ChevronDown size={11}/></button>{variableButton('fontSize','number')}</div></div><div className="text-style-property-row text-style-spacing-row">{numeric('lineHeight','Line height',typeof line==='number'?String(line):'Auto',true)}{numeric('letterSpacing','Letter spacing',spacing+(unit==='%'?'%':'px'))}<button type="button" className="text-style-more" aria-label="More text style options" onClick={()=>open({kind:'more'})}><MoreHorizontal size={16}/></button></div>{error&&<p role="alert">{error}</p>}</div><footer>{onDelete&&<button type="button" aria-label="Delete style" onClick={onDelete}><Trash2 size={14}/></button>}<button type="button" className="page-style-save" onClick={onSave}>{existing?'Save changes':'Create style'}</button></footer><AnimatePresence>{picker&&<motion.div key={picker.kind+(picker.field||'')} className={'text-style-subpopup is-'+picker.kind} data-text-style-overlay="" initial={{opacity:0,x:3}} animate={{opacity:1,x:0}} exit={{opacity:0,x:3}} transition={{duration:.16}}><header><strong>{picker.kind==='variable'?'Libraries':picker.kind==='font'?'Fonts':picker.kind==='more'?'Type details':picker.kind==='weight'?'Font style':'Font size'}</strong><button type="button" aria-label="Close text style options" onClick={()=>setPicker(null)}><X size={13}/></button></header>{picker.kind==='variable'?<VariableLibrary embedded type={picker.type!} currentId={value.variableBindings?.[picker.field!]} onSelect={id=>bind(picker.field!,id)}/>:picker.kind==='font'?<><label className="text-style-search"><Search size={12}/><input autoFocus aria-label="Search fonts" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="text-style-option-list">{names.map(name=><button type="button" key={name} style={{fontFamily:cssFontFamily(name)}} onMouseEnter={()=>{void ensureGoogleFontLoaded(name,400,false)}} onClick={()=>{update({fontFamily:name});setPicker(null)}}>{family===name&&<Check size={12}/>}<span>{name}</span></button>)}</div></>:picker.kind==='weight'?<div className="text-style-option-list">{stylesForFamily(family).map(option=><button type="button" key={option.id} onClick={()=>{update({fontWeight:option.weight,fontStyle:option.italic?'italic':'normal'});setPicker(null)}}>{weight===option.weight&&(fontStyle==='italic')===option.italic&&<Check size={12}/>}<span>{option.label}</span></button>)}<button type="button" onClick={()=>setPicker({kind:'variable',field:'fontWeight',type:'number'})}><VariableIcon size={12}/>Apply weight variable</button><button type="button" onClick={()=>setPicker({kind:'variable',field:'fontStyle',type:'string'})}><VariableIcon size={12}/>Apply style variable</button></div>:picker.kind==='size'?<div className="text-style-option-list">{[8,9,10,11,12,13,14,16,18,20,24,28,32,36,40,48,64,96,128].map(n=><button type="button" key={n} onClick={()=>{update({fontSize:n});setPicker(null)}}>{size===n&&<Check size={12}/>}<span>{n}</span></button>)}<button type="button" onClick={()=>setPicker({kind:'variable',field:'fontSize',type:'number'})}><VariableIcon size={12}/>Apply variable</button></div>:<TextStyleDetails values={resolved} onChange={(field, next) => update({ [field]: next })} />}</motion.div>}</AnimatePresence></>
}
