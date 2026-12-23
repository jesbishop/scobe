import type { DesignNode } from './types'
import { resolveVariable, type VariableState } from './variables'
import { defaultEffect, getNodeEffects, syncLegacyEffectFields } from './effects'
export const VARIABLE_FIELDS:Record<string,string[]>={color:['Fill','Stroke','Shadow color'],number:['X','Y','Rotation','Polygon count','Star count','Star ratio','Padding top','Padding right','Padding bottom','Padding left','Horizontal padding','Vertical padding','Width','Height','Corner radius','Opacity','Stroke width','Stroke dash','Stroke gap','Gap','Padding','Font size','Font weight','Line height','Letter spacing','Paragraph spacing','Paragraph indent','Shadow X','Shadow Y','Shadow blur','Shadow spread','Shadow opacity'],string:['Text','Font family','Font style'],boolean:['Visibility'],timing:[],easing:[]}
export const VARIABLE_FIELD_KEYS:Record<string,string>={'X':'x','Y':'y','Rotation':'rotation','Polygon count':'polygonCount','Star count':'starCount','Star ratio':'starRatio','Padding top':'layout.padding.t','Padding right':'layout.padding.r','Padding bottom':'layout.padding.b','Padding left':'layout.padding.l','Horizontal padding':'layout.paddingX','Vertical padding':'layout.paddingY','Fill':'fill','Stroke':'stroke','Shadow color':'shadow.color','Width':'width','Height':'height','Corner radius':'radius','Opacity':'opacity','Stroke width':'strokeWidth','Stroke dash':'strokeDash','Stroke gap':'strokeGap','Gap':'layout.gap','Padding':'layout.padding','Font size':'fontSize','Font weight':'fontWeight','Line height':'lineHeight','Letter spacing':'letterSpacing','Paragraph spacing':'paragraphSpacing','Paragraph indent':'paragraphIndent','Text':'text','Font family':'fontFamily','Font style':'fontStyle','Visibility':'visible','Shadow X':'shadow.offsetX','Shadow Y':'shadow.offsetY','Shadow blur':'shadow.radius','Shadow spread':'shadow.spread','Shadow opacity':'shadow.opacity'}
export function applyVariableBindings(nodes:DesignNode[],state:VariableState):DesignNode[]{
 const byId=new Map(nodes.map(n=>[n.id,n]))
 const modesFor=(node:DesignNode,seen=new Set<string>()):Record<string,string>=>{if(seen.has(node.id))return{};seen.add(node.id);const parent=node.parentId?byId.get(node.parentId):undefined;return{...(parent?modesFor(parent,seen):{}),...node.variableModes}}
 return nodes.map(node=>{
  if(!node.variableBindings)return node
  let next={...node}
  const modes=modesFor(node)
  for(const [field,id]of Object.entries(node.variableBindings)){
   const overrides=node.componentInstance?.overrides||[]
   if((overrides.includes(field)||field.startsWith('shadow.')&&overrides.includes('effects'))&&!overrides.includes('variableBindings'))continue
   const variable=state.variables.find(v=>v.id===id);if(!variable)continue
   const value=resolveVariable(state,id,modes[variable.collectionId],new Set(),modes);if(value===undefined)continue
   if(field.startsWith('shadow.')){
    const effects=[...getNodeEffects(next)],index=effects.findIndex(fx=>fx.type==='DROP_SHADOW'||fx.type==='INNER_SHADOW'),effect={...(index>=0?effects[index]:defaultEffect('DROP_SHADOW'))}
    if(typeof value==='object'&&'hex'in value){effect.color=value.hex;effect.opacity=value.opacity}
    else if(typeof value==='number')(effect as any)[field.split('.')[1]]=field==='shadow.opacity'?Math.max(0,Math.min(1,value>1?value/100:value)):value
    if(index<0)effects.push(effect);else effects[index]=effect
    next={...next,...syncLegacyEffectFields(effects),effects};continue
   }
   if(typeof value==='object'&&'hex'in value){if(field==='fill'){next.fill=value.hex;next.fillOpacity=value.opacity;next.fills=[{type:'solid',color:value.hex,opacity:value.opacity,...(next.fills?.[0]?.visible!==undefined?{visible:next.fills[0].visible}:{})},...(next.fills?.slice(1)||[])]}else if(field==='stroke'){next.stroke=value.hex;next.strokeOpacity=value.opacity;next.strokePaint=undefined;next.strokeWidth=next.strokeWidth||1}}
   else if(field.startsWith('layout.padding')&&typeof value==='number'&&field!=='layout.padding'){
    const base=next.layout||{mode:'horizontal' as const,padding:0},pad=typeof base.padding==='number'?{t:base.padding,r:base.padding,b:base.padding,l:base.padding}:{t:0,r:0,b:0,l:0,...base.padding};const side=field.split('.')[2];if(side)(pad as any)[side]=value;else if(field==='layout.paddingX'){pad.l=value;pad.r=value}else{pad.t=value;pad.b=value}next.layout={...base,padding:pad} as DesignNode['layout']
   }
   else if(field.startsWith('layout.')&&typeof value==='number')next.layout={...(next.layout||{mode:'horizontal' as const,padding:0}),[field.split('.')[1]]:value} as DesignNode['layout']
   else if(field==='opacity'&&typeof value==='number')next.opacity=Math.max(0,Math.min(1,value>1?value/100:value))
   else if(field==='fontStyle'&&typeof value==='string'){next.fontStyle=/italic/i.test(value)?'italic':'normal';const weights:[RegExp,number][]=[[/semi.?bold/i,600],[/extra.?bold/i,800],[/bold/i,700],[/medium/i,500],[/light/i,300],[/regular|normal/i,400]];const weight=weights.find(([pattern])=>pattern.test(value));if(weight)next.fontWeight=weight[1]}
   else if(!field.includes('.')){
    let applied=value
    if(typeof value==='number'){
     if(['width','height','fontSize'].includes(field))applied=Math.max(1,value)
     if(['radius','strokeWidth','strokeDash','strokeGap'].includes(field))applied=Math.max(0,value)
     if(['polygonCount','starCount'].includes(field))applied=Math.max(3,Math.min(60,Math.round(value)))
     if(field==='starRatio')applied=Math.max(.01,Math.min(.99,value))
    }
    ;(next as any)[field]=applied
   }
   if(field==='width'){next.layoutSizingH='fixed';if(next.layout)next.layout={...next.layout,sizingH:'fixed'};if(next.type==='text'&&(next.textResize||'auto-width')==='auto-width')next.textResize='auto-height'}
   if(field==='height'){next.layoutSizingV='fixed';if(next.layout)next.layout={...next.layout,sizingV:'fixed'};if(next.type==='text')next.textResize='fixed'}
  }
  const same=Object.keys(next).every(key=>Object.is((next as any)[key],(node as any)[key])||typeof (next as any)[key]==='object'&&JSON.stringify((next as any)[key])===JSON.stringify((node as any)[key]))
  return same?node:next
 })
}
export function allowedVariableFields(variable:{type:string;scopes:string[]}):string[]{
 const fields=VARIABLE_FIELDS[variable.type]||[]
 if(variable.scopes.includes('All scopes'))return fields
 const scopeFor:Record<string,string[]>={'Fill':['Frame fill','Shape fill','Text fill'],'Stroke':['Stroke color'],'Shadow color':['Effect color'],'Width':['Width and height'],'Height':['Width and height'],'Corner radius':['Corner radius'],'Opacity':['Opacity'],'Stroke width':['Stroke width'],'Stroke dash':['Stroke width'],'Stroke gap':['Stroke width'],'Gap':['Gap'],'Padding':['Padding'],'Padding top':['Padding'],'Padding right':['Padding'],'Padding bottom':['Padding'],'Padding left':['Padding'],'Horizontal padding':['Padding'],'Vertical padding':['Padding'],'Font size':['Font size'],'Font weight':['Font weight'],'Line height':['Line height'],'Letter spacing':['Letter spacing'],'Paragraph spacing':['Paragraph spacing'],'Paragraph indent':['Paragraph indent'],'Text':['Text content'],'Font family':['Font family'],'Font style':['Font style'],'Visibility':['Visibility'],'Shadow X':['Effect radius'],'Shadow Y':['Effect radius'],'Shadow blur':['Effect radius'],'Shadow spread':['Effect radius'],'Shadow opacity':['Effect radius']}
 return fields.filter(field=>scopeFor[field]?.some(scope=>variable.scopes.includes(scope)))
}
export function canBindVariable(variable:{type:string;scopes:string[]},field:string,node:DesignNode):boolean {
 const label=Object.keys(VARIABLE_FIELD_KEYS).find(label=>VARIABLE_FIELD_KEYS[label]===field)
 if(!label||!allowedVariableFields(variable).includes(label))return false
 if(['text','fontFamily','fontStyle','fontWeight','fontSize','lineHeight','letterSpacing','paragraphSpacing','paragraphIndent'].includes(field)&&node.type!=='text')return false
 if(field.startsWith('layout.')&&node.type!=='frame')return false
 if(field==='polygonCount'&&node.type!=='polygon')return false
 if(['starCount','starRatio'].includes(field)&&node.type!=='star')return false
 if(field==='fill'){
  if(node.type==='line'||node.type==='arrow')return false
  if(!variable.scopes.includes('All scopes')){const scope=node.type==='text'?'Text fill':node.type==='frame'?'Frame fill':'Shape fill';if(!variable.scopes.includes(scope))return false}
 }
 return true
}
