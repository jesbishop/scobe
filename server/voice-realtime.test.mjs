import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/renderer/useVoiceCapture.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',define:{'import.meta.url':JSON.stringify('https://scobe.test/useVoiceCapture.ts')}}).outputFiles[0].text;
function setup(){
 const texts=[],drafts=[],states=[],effects=[],sockets=[],contexts=[],captures=[];let stops=0;
 const refs=[],values=[];let refIndex=0,stateIndex=0;
 const React={useRef:value=>{const i=refIndex++;return refs[i]||(refs[i]={current:value})},useState:value=>{const i=stateIndex++;if(!(i in values))values[i]=value;return [values[i],next=>{values[i]=typeof next==='function'?next(values[i]):next;states.push(values[i])}]},useCallback:f=>f,useEffect:f=>effects.push(f)};
 class Socket {static OPEN=1;readyState=1;bufferedAmount=0;constructor(url){this.url=url;sockets.push(this)}sent=[];close(){this.closed=true}send(data){this.sent.push(JSON.parse(data))} }
 const win=new EventTarget();win.vanta={speechRealtimeToken:async()=>({token:'single-use-test'})};
 const nav={mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stops++}}],getAudioTracks:()=>[{label:'Test microphone'}]})}};
 const storage={getItem:()=>null};
 class AudioContext {
  sampleRate=16000;state='running';destination={};audioWorklet={addModule:async()=>undefined};
  constructor(){contexts.push(this)}resume(){this.state='running';return Promise.resolve()}close(){this.state='closed';return Promise.resolve()}
  createMediaStreamSource(){return{connect(){},disconnect(){}}}createGain(){return{gain:{value:1},connect(){},disconnect(){}}}
 }
 class AudioWorkletNode {
  port={onmessage:null,close(){this.closed=true}};constructor(){captures.push(this)}connect(){}disconnect(){}
 }

 const module={exports:{}};
 new Function('require','module','exports','window','navigator','localStorage','WebSocket','AudioContext','AudioWorkletNode',code)(name=>name==='react'?React:require(name),module,module.exports,win,nav,storage,Socket,AudioContext,AudioWorkletNode);
 const render=()=>{refIndex=0;stateIndex=0;return module.exports.useVoiceCapture(t=>texts.push(t),t=>drafts.push(t))};
 const hook=render();
 return {hook,render,texts,drafts,states,sockets,contexts,captures,get stops(){return stops}};
}
test('partial dictation only updates draft; a committed phrase executes once',async()=>{
 const x=setup();await x.hook.start();const socket=x.sockets[0];
 assert.ok(socket.url.includes('commit_strategy=vad'));assert.ok(socket.url.includes('vad_silence_threshold_secs=1.2'));
 socket.onmessage({data:JSON.stringify({message_type:'partial_transcript',text:'set shadow'})});
 assert.deepEqual(x.drafts,['set shadow']);assert.deepEqual(x.texts,[]);
 socket.onmessage({data:JSON.stringify({message_type:'committed_transcript',text:'set shadow X to 10'})});
 assert.deepEqual(x.texts,['set shadow X to 10']);x.hook.stop();assert.equal(x.stops,1);assert.equal(socket.closed,true);
});
test('late transcription after turning microphone off cannot edit the canvas',async()=>{
 const x=setup();await x.hook.start();const old=x.sockets[0].onmessage;x.hook.stop();
 old({data:JSON.stringify({message_type:'committed_transcript',text:'delete rectangle'})});assert.deepEqual(x.texts,[]);
});
test('provider failure releases microphone and leaves details outside the draft',async()=>{
 const x=setup();await x.hook.start();x.sockets[0].onmessage({data:JSON.stringify({message_type:'auth_error',error:'private provider detail'})});
 assert.equal(x.stops,1);assert.deepEqual(x.drafts,[]);assert.deepEqual(x.texts,[]);assert.ok(x.states.includes('error'));
});

test('a provider error never switches the selected input mode to typing',async()=>{
 const x=setup();await x.hook.start();assert.equal(x.render().active,true);
 x.sockets[0].onmessage({data:JSON.stringify({message_type:'quota_exceeded',error:'no credits'})});
 assert.equal(x.render().active,true);assert.equal(x.render().state,'error');
 x.hook.stop();assert.equal(x.render().active,false);
});
test('stopping during reconnect cancels the next connection attempt',async()=>{
 const x=setup();await x.hook.start();x.sockets[0].onclose();assert.equal(x.render().active,true);
 x.hook.stop();await new Promise(resolve=>setTimeout(resolve,1100));assert.equal(x.sockets.length,1);assert.equal(x.render().active,false);
});

test('audio keeps streaming across consecutive spoken edits and canvas rerenders',async()=>{
 const x=setup();await x.hook.start();const socket=x.sockets[0];
 socket.onmessage({data:JSON.stringify({message_type:'session_started'})});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(x.captures.length,1);
 for(const text of ['make it red','set width to 200','go back']){
  x.captures[0].port.onmessage({data:new Float32Array(2048).fill(.01)});
  socket.onmessage({data:JSON.stringify({message_type:'partial_transcript',text})});
  socket.onmessage({data:JSON.stringify({message_type:'committed_transcript',text})});
  assert.equal(x.render().active,true);assert.equal(x.stops,0);assert.equal(x.contexts[0].state,'running');
 }
 assert.deepEqual(x.texts,['make it red','set width to 200','go back']);assert.equal(socket.sent.length,3);
 socket.bufferedAmount=65000;x.captures[0].port.onmessage({data:new Float32Array(2048)});assert.equal(socket.sent.length,4);assert.equal(x.stops,0);
 x.hook.stop();assert.equal(x.contexts[0].state,'closed');assert.equal(x.captures[0].port.onmessage,null);
});
test('a recoverable provider interruption reconnects instead of silently ending dictation',async()=>{
 const x=setup();await x.hook.start();x.sockets[0].onmessage({data:JSON.stringify({message_type:'insufficient_audio_activity',error:'idle'})});
 assert.equal(x.render().active,true);await new Promise(resolve=>setTimeout(resolve,1100));assert.equal(x.sockets.length,2);x.hook.stop();
});
