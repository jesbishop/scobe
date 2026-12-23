import type {WebContents} from 'electron'
export type FlowStep = {label:string; image:string; width:number; height:number; url?:string; tree?:import('../shared/snapshot').SnapshotNode; frame?:import('../shared/types').BrowserFrame}
const sessions = new Map<number,{stop:()=>Promise<FlowStep[]>}>()
export const script = `(()=>{if(window.__scobeFlow)return;const emit=(e)=>{const target=e.target;if(!(target instanceof Element))return;const t=target.closest('button,a,[role="button"],[role="tab"],[role="menuitem"],label,input,select,textarea')||target.closest('[aria-label],[title]')||target;const labelled=(t.getAttribute('aria-labelledby')||'').split(' ').map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();const label=t.getAttribute('aria-label')||labelled||t.getAttribute('title')||t.getAttribute('placeholder')||t.textContent?.trim().replace(/\\s+/g,' ').slice(0,60)||t.querySelector('img')?.getAttribute('alt')||'control';console.info('__SCOBE_FLOW__'+JSON.stringify({label:(e.type==='click'?'Clicked ':'Changed ')+label}));};document.addEventListener('click',emit,true);document.addEventListener('change',emit,true);window.__scobeFlow=()=>{document.removeEventListener('click',emit,true);document.removeEventListener('change',emit,true);delete window.__scobeFlow}})()`

export async function startFlow(contents:WebContents, onStep?: (step:FlowStep)=>void, captureTree?:()=>Promise<import('../shared/snapshot').SnapshotNode>) {
 if(sessions.has(contents.id))throw new Error('Already recording this page.')
 const steps:FlowStep[]=[];let chain=Promise.resolve();let timer:ReturnType<typeof setTimeout>|undefined;let pending='';let stopped=false
 const capture=async(label:string)=>{if(contents.isDestroyed())return;const image=await contents.capturePage();const size=image.getSize();const tree=await captureTree?.();const step={label,image:image.toDataURL(),...size,url:contents.getURL?.(),tree};steps.push(step);onStep?.(step)}
 const queue=(label:string)=>{if(stopped)return;if(timer){clearTimeout(timer);const previous=pending;chain=chain.then(()=>capture(previous)).catch(()=>{})}pending=label;timer=setTimeout(()=>{timer=undefined;const label=pending;chain=chain.then(()=>capture(label)).catch(()=>{})},450)}
 const message=(...args:any[])=>{const text=typeof args[0]?.message==='string'?args[0].message:args.find((a,i)=>i>0&&typeof a==='string'&&a.startsWith('__SCOBE_FLOW__'));if(!text?.startsWith('__SCOBE_FLOW__'))return;try{queue(JSON.parse(text.slice(14)).label)}catch{}}
 const loaded=()=>{void contents.executeJavaScript(script).catch(()=>{});queue(pending||'Navigate')}
 contents.on('console-message',message);contents.on('did-finish-load',loaded)
 await contents.executeJavaScript(script);await capture('Start')
 sessions.set(contents.id,{stop:async()=>{stopped=true;if(timer){clearTimeout(timer);chain=chain.then(()=>capture(pending))}contents.removeListener('console-message',message);contents.removeListener('did-finish-load',loaded);if(!contents.isDestroyed())await contents.executeJavaScript('window.__scobeFlow?.()').catch(()=>{});await chain;sessions.delete(contents.id);return steps}})
}
export async function stopFlow(contents:WebContents){const session=sessions.get(contents.id);if(!session)throw new Error('No flow recording on this page.');return session.stop()}
