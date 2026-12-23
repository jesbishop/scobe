export type VectorCommand={type:string;v:number[]}
const sizes:Record<string,number>={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0}
/** Absolute SVG commands retain curves and arc radii while points are edited. */
export function vectorCommands(d:string):VectorCommand[]{
 const tokens=d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/g)||[];const result:VectorCommand[]=[];let i=0,type='',x=0,y=0,mx=0,my=0
 while(i<tokens.length){if(/^[a-z]$/i.test(tokens[i]))type=tokens[i++];const key=type.toUpperCase(),count=sizes[key];if(count==null)break;if(key==='Z'){result.push({type:'Z',v:[]});x=mx;y=my;type='';continue}if(!count||i+count>tokens.length)break;const v=tokens.slice(i,i+count).map(Number);if(v.some(n=>!Number.isFinite(n)))break;i+=count;const relative=type!==key
 if(key==='H'){x=relative?x+v[0]:v[0];result.push({type:'L',v:[x,y]});continue}if(key==='V'){y=relative?y+v[0]:v[0];result.push({type:'L',v:[x,y]});continue}
 if(relative){if(key==='A'){v[5]+=x;v[6]+=y}else for(let j=0;j<v.length;j+=2){v[j]+=x;v[j+1]+=y}}
 result.push({type:key,v});x=v[v.length-2];y=v[v.length-1];if(key==='M'){mx=x;my=y;type=relative?'l':'L'}
 }
 return result
}
export function serializeVector(commands:VectorCommand[]){return commands.map(c=>c.type+c.v.map(n=>Number(n.toFixed(4))).join(' ')).join(' ')}

/** Round straight polygon corners without approximating existing curves or arc segments. */
export function roundVectorCorners(d:string,radius:number):string{
 if(radius<=0)return d
 const commands=vectorCommands(d),result:VectorCommand[]=[];let i=0
 while(i<commands.length){const start=i;if(commands[i].type!=='M'){result.push(commands[i++]);continue}i++;while(i<commands.length&&commands[i].type!=='M'&&commands[i].type!=='Z')i++;const closed=commands[i]?.type==='Z',end=closed?i++:i,part=commands.slice(start,end)
 if(!closed||part.length<3||part.some(c=>c.type!=='M'&&c.type!=='L')){result.push(...part);if(closed)result.push({type:'Z',v:[]});continue}
 const points=part.map(c=>c.v);const rounded=points.map((p,j)=>{const prev=points[(j+points.length-1)%points.length],next=points[(j+1)%points.length],a=Math.hypot(prev[0]-p[0],prev[1]-p[1]),b=Math.hypot(next[0]-p[0],next[1]-p[1]),t=Math.min(radius,a/2,b/2);return{p,in:[p[0]+(prev[0]-p[0])*t/(a||1),p[1]+(prev[1]-p[1])*t/(a||1)],out:[p[0]+(next[0]-p[0])*t/(b||1),p[1]+(next[1]-p[1])*t/(b||1)]}})
 result.push({type:'M',v:rounded[0].in});rounded.forEach((p,j)=>{if(j)result.push({type:'L',v:p.in});result.push({type:'Q',v:[...p.p,...p.out]})});result.push({type:'Z',v:[]})
 }
 return serializeVector(result)
}
