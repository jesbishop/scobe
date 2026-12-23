import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/renderer/useJev.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text;
function setup(){
 const states=[],refs=[];let stateIndex=0,refIndex=0;
 const React={useState:initial=>{const i=stateIndex++;if(!(i in states))states[i]=initial;return[states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value}]},useRef:initial=>{const i=refIndex++;return refs[i]||(refs[i]={current:initial})},useCallback:fn=>fn,useEffect:()=>undefined};
 const module={exports:{}};const window={};
 new Function('require','module','exports','window',code)(name=>name==='react'?React:require(name),module,module.exports,window);
 const nodes=['a','b','c'].map(id=>({id,type:'rect',name:id,x:0,y:0,width:100,height:100}));
 const canvas={nodes,selectedIds:[],pointerId:null,pageId:'p',defaultPageId:'p',lastTargetId:null,center:{x:0,y:0}};
 const render=()=>{stateIndex=0;refIndex=0;return module.exports.useJev({getCanvas:()=>canvas,persist:()=>undefined})};
 return {render,canvas};
}
test('hover can move from layer to layer after selection sync without locking',()=>{
 const x=setup();let hook=x.render();hook.setPicking(true);hook=x.render();
 for(const id of ['a','b','c','a']){
  hook.notePointer(id);hook=x.render();assert.equal(hook.pointerId,id);
  x.canvas.selectedIds=[id];hook.syncSelection([id]);hook=x.render();assert.equal(hook.locked,false);
 }
});
test('pointer mode replaces a previously locked selection and can clear on empty canvas',()=>{
 const x=setup();let hook=x.render();hook.syncSelection(['a']);hook=x.render();assert.equal(hook.locked,true);
 hook.setPicking(true);hook=x.render();hook.notePointer('b');hook=x.render();assert.equal(hook.pointerId,'b');assert.equal(hook.locked,false);
 hook.notePointer(null);hook=x.render();assert.equal(hook.pointerId,null);
 hook.notePointer('c');hook=x.render();assert.equal(hook.pointerId,'c');
});
