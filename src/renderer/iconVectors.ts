import {roundVectorCorners} from './vectorGeometry'
import type { DesignNode } from '../shared/types'
import { sanitizeSvg } from '../shared/svgMarkup'
import { getNodePaints } from '../shared/paint'
const NS='http://www.w3.org/2000/svg'
const SHAPES='path,rect,circle,ellipse,line,polyline,polygon'
function paintHex(value:string){const rgb=value.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);return rgb?'#'+rgb.slice(1,4).map(n=>Math.max(0,Math.min(255,Number(n))).toString(16).padStart(2,'0')).join(''):value}
function pathData(el:Element):string{
 const n=(key:string,otherwise=0)=>Number(el.getAttribute(key))||otherwise
 switch(el.localName){
 case 'path':return el.getAttribute('d')||''
 case 'line':return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`
 case 'polyline':case 'polygon':return 'M'+(el.getAttribute('points')||'').trim()+(el.localName==='polygon'?'Z':'')
 case 'circle':case 'ellipse':{const x=n('cx'),y=n('cy'),rx=n('rx',n('r')),ry=n('ry',n('r'));return `M${x-rx} ${y}a${rx} ${ry} 0 1 0 ${rx*2} 0a${rx} ${ry} 0 1 0 ${-rx*2} 0Z`}
 case 'rect':{const x=n('x'),y=n('y'),w=n('width'),h=n('height'),rx=Math.min(w/2,n('rx',n('ry'))),ry=Math.min(h/2,n('ry',rx));return rx&&ry?`M${x+rx} ${y}H${x+w-rx}Q${x+w} ${y} ${x+w} ${y+ry}V${y+h-ry}Q${x+w} ${y+h} ${x+w-rx} ${y+h}H${x+rx}Q${x} ${y+h} ${x} ${y+h-ry}V${y+ry}Q${x} ${y} ${x+rx} ${y}Z`:`M${x} ${y}h${w}v${h}h${-w}Z`}
 default:return ''
 }
}
/** Import icons as a real frame and individually selectable vector paths. */
export function iconVectorNodes(svg:string,opts:{id:string;name:string;x:number;y:number;width:number;height:number;pageId:string;parentId?:string}):DesignNode[]{
 const doc=new DOMParser().parseFromString(sanitizeSvg(svg),'image/svg+xml'),root=doc.documentElement as unknown as SVGSVGElement
 if(root.localName!=='svg'||doc.querySelector('parsererror'))return[]
 const view=(root.getAttribute('viewBox')||`0 0 ${opts.width} ${opts.height}`).trim().split(/[ ,]+/).map(Number)
 const [vx,vy,vw,vh]=view, sx=opts.width/(vw||24),sy=opts.height/(vh||24)
 const host=document.createElement('div');host.style.cssText='position:fixed;left:-10000px;top:0;opacity:0;pointer-events:none';root.setAttribute('width',String(vw));root.setAttribute('height',String(vh));host.append(root);document.body.append(host)
 const children:DesignNode[]=[]
 try{
 const shapes=[...root.querySelectorAll<SVGGraphicsElement>(SHAPES)].filter(el=>!el.closest('defs,clipPath,mask,pattern,symbol'))
 for(const [index,shape] of shapes.entries()){
 const style=getComputedStyle(shape);if(style.display==='none'||style.visibility==='hidden')continue
 const d=pathData(shape);if(!d)continue
 let box:DOMRect;try{box=shape.getBBox()}catch{continue}
 const matrix=root.getCTM()?.inverse().multiply(shape.getCTM()||new DOMMatrix())||new DOMMatrix()
 const corners=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix))
 const stroke=style.stroke==='none'?'none':paintHex(style.stroke),fill=style.fill==='none'?'none':paintHex(style.fill)
 const weight=stroke==='none'?0:parseFloat(style.strokeWidth)||1
 const pad=weight*Math.max(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d))/2
 const bx=Math.min(...corners.map(p=>p.x))-pad,by=Math.min(...corners.map(p=>p.y))-pad,bw=Math.max(.01,Math.max(...corners.map(p=>p.x))+pad-bx),bh=Math.max(.01,Math.max(...corners.map(p=>p.y))+pad-by)
 const clone=root.cloneNode(true) as SVGSVGElement;const all=[...clone.querySelectorAll<SVGGraphicsElement>(SHAPES)].filter(el=>!el.closest('defs,clipPath,mask,pattern,symbol'));const target=all[index];all.forEach(el=>{if(el!==target)el.remove()})
 const path=doc.createElementNS(NS,'path');for(const attr of [...target.attributes])if(!['x','y','width','height','rx','ry','cx','cy','r','x1','y1','x2','y2','points','d'].includes(attr.name))path.setAttribute(attr.name,attr.value)
 path.setAttribute('d',d);path.setAttribute('data-scobe-vector','');target.replaceWith(path)
 clone.setAttribute('viewBox',`${bx} ${by} ${bw} ${bh}`);clone.setAttribute('width','100%');clone.setAttribute('height','100%');clone.setAttribute('preserveAspectRatio','none')
 // Resolve inherited root/group paints so each path has independent inspector controls.
 path.style.fill=fill;path.style.stroke=stroke;path.style.strokeWidth=String(weight);path.style.fillOpacity='1';path.style.strokeOpacity='1'
 path.setAttribute('data-scobe-stroke-scale',String(Math.sqrt(sx*sy)))
 // Ids derive from the icon, so converting the same icon again yields the same layers rather than a new copy.
 children.push({id:`${opts.id}:vector:${index}`,type:'path',name:shapes.length===1?'Vector':`Vector ${index+1}`,parentId:opts.id,pageId:opts.pageId,x:(bx-vx)*sx,y:(by-vy)*sy,width:bw*sx,height:bh*sy,closed:/z\s*$/i.test(d),svgMarkup:clone.outerHTML,fill:fill==='none'?'transparent':fill,fillOpacity:fill==='none'?0:1,fills:fill==='none'?[]:[{type:'solid',color:fill,opacity:Number.isFinite(parseFloat(style.fillOpacity))?parseFloat(style.fillOpacity):1,visible:true}],stroke:stroke==='none'?undefined:stroke,strokeWidth:weight*Math.sqrt(sx*sy),strokeOpacity:Number.isFinite(parseFloat(style.strokeOpacity))?parseFloat(style.strokeOpacity):1,strokeCap:style.strokeLinecap==='square'?'square':style.strokeLinecap==='round'?'round':'none',strokeJoin:style.strokeLinejoin==='bevel'?'bevel':style.strokeLinejoin==='miter'?'miter':'round',strokeAlign:'center'})
 }
 }finally{host.remove()}
 if(!children.length)return[]
 return [{id:opts.id,type:'frame',name:opts.name,x:opts.x,y:opts.y,width:opts.width,height:opts.height,pageId:opts.pageId,parentId:opts.parentId,fill:'transparent',fillOpacity:0,fills:[],clipsContent:false},...children]
}
// Layers keep their object identity while unchanged, so each one is parsed and painted once rather
// than on every canvas render (a live design system build re-renders the canvas dozens of times).
const paintedCache=new WeakMap<DesignNode,string>()
/** Apply native layer paints without modifying its original curves or subpaths. */
export function paintedVectorMarkup(node:DesignNode):string{
 const cached=paintedCache.get(node);if(cached!==undefined)return cached
 const markup=paintVectorMarkup(node);paintedCache.set(node,markup);return markup
}
function paintVectorMarkup(node:DesignNode):string{
 const doc=new DOMParser().parseFromString(sanitizeSvg(node.svgMarkup||''),'image/svg+xml'),root=doc.documentElement
 const paints=getNodePaints(node).filter(p=>p.visible!==false),paint=paints.at(-1)
 const defs=doc.createElementNS(NS,'defs');root.prepend(defs)
 const paintColor=(paint:typeof paints[number],index:number)=>{
 if(paint.type==='solid')return paint.color
 if(paint.type!=='gradient')return 'none'
 const id='vector-fill-'+node.id.replace(/[^a-z0-9]/gi,'')+'-'+index
 const radial=paint.gradientKind==='radial',gradient=doc.createElementNS(NS,radial?'radialGradient':'linearGradient');gradient.id=id
 if(!radial){const angle=paint.angle*Math.PI/180;const start=paint.handles?.start||{x:.5-Math.cos(angle)/2,y:.5-Math.sin(angle)/2},end=paint.handles?.end||{x:.5+Math.cos(angle)/2,y:.5+Math.sin(angle)/2};gradient.setAttribute('x1',String(start.x));gradient.setAttribute('y1',String(start.y));gradient.setAttribute('x2',String(end.x));gradient.setAttribute('y2',String(end.y))}
 for(const stop of paint.stops){const el=doc.createElementNS(NS,'stop');el.setAttribute('offset',String(stop.position));el.setAttribute('stop-color',stop.color);el.setAttribute('stop-opacity',String(stop.opacity));gradient.append(el)}defs.append(gradient);return 'url(#'+id+')'
 }
 for(const path of [...root.querySelectorAll<SVGElement>('[data-scobe-vector]')]){
 if(node.radius){const scale=Number(path.getAttribute('data-scobe-stroke-scale'))||1;path.setAttribute('d',roundVectorCorners(path.getAttribute('d')||'',node.radius/scale))}
 const stack=paints.length?paints:[{type:'solid' as const,color:'none',opacity:1}]
 stack.forEach((paint,index)=>{const layer=index===stack.length-1?path:path.cloneNode(true) as SVGElement;if(layer!==path){layer.removeAttribute('data-scobe-vector');path.before(layer)}
 layer.style.fill=paintColor(paint,index);layer.style.fillOpacity=String(paint.opacity??1)
 layer.style.stroke=index===stack.length-1&&node.strokeWidth?node.stroke||'#000000':'none'
 layer.style.strokeOpacity=String(node.strokeOpacity??1)
 layer.style.strokeDasharray=node.strokeDash?`${node.strokeDash} ${node.strokeGap??node.strokeDash}`:'none'
 layer.style.strokeWidth=String((node.strokeWidth||0)/(Number(path.getAttribute('data-scobe-stroke-scale'))||1))
 layer.style.strokeLinecap=node.strokeCap==='none'?'butt':node.strokeCap||'round';layer.style.strokeLinejoin=node.strokeJoin||'round'
 })
 }
 return root.outerHTML
}



// The same icon layer object always converts to the same vector layers. A live design system build
// re-sends the original icon layers on every step, so without this every step re-parsed every icon
// and minted fresh vector layers (new ids), which also defeated the paint cache and remounted them.
const upgradeCache=new WeakMap<DesignNode,DesignNode[]>()
/** Upgrade old picker/MCP SVG icons while keeping their frame id and placement. */
export function upgradeIconImages(nodes:DesignNode[]):DesignNode[]{
 let changed=false;const fresh=new Set<DesignNode>();const result=nodes.flatMap(node=>{
 // Flattened drawings (data-scobe-flat) may hold text and images, which per-path vectors would drop.
 if(node.type!=='image'||!node.svgMarkup||node.svgMarkup.includes('data-scobe-flat'))return[node]
 const cached=upgradeCache.get(node);const vectors=cached||upgradeIconImage(node);if(!cached)upgradeCache.set(node,vectors)
 if(vectors.length===1&&vectors[0]===node)return[node]
 changed=true;for(const vector of vectors)fresh.add(vector);return vectors
 })
 if(!changed)return nodes
 // A converted copy left from an earlier pass shares ids with this pass's layers (and, from the cache,
 // may be the very same objects); keep exactly one layer per id, preferring this pass's.
 const freshIds=new Set([...fresh].map(node=>node.id)),kept=new Set<string>()
 return result.filter(node=>{
 if(!freshIds.has(node.id))return true
 if(!fresh.has(node)||kept.has(node.id))return false
 kept.add(node.id);return true
 })
}
function upgradeIconImage(node:DesignNode):DesignNode[]{
 {
 const vectors=iconVectorNodes(node.svgMarkup||'',{id:node.id,name:node.name||'Icon',x:node.x,y:node.y,width:node.width||24,height:node.height||24,pageId:node.pageId||'',parentId:node.parentId||undefined})
 if(!vectors.length)return[node]
 // Converted layers belong to the same design system as the icon, so refreshing or removing that
 // system also clears them instead of leaving them behind.
 if(node.systemId)for(const vector of vectors)vector.systemId=node.systemId
 vectors[0]={...vectors[0],rotation:node.rotation,opacity:node.opacity,flipX:node.flipX,flipY:node.flipY,locked:node.locked,visible:node.visible,layoutSizingH:node.layoutSizingH,layoutSizingV:node.layoutSizingV,layoutAbsolute:node.layoutAbsolute};return vectors
 }
}
