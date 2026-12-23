import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),module={exports:{}};
const code=buildSync({entryPoints:['src/renderer/canvasEditHistory.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
new Function('require','module','exports',code)(require,module,module.exports);
const {canvasEditHistory}=module.exports;
test('Canvas edits shows the sent request and pending reply immediately',()=>{
 const messages=[{role:'user',text:'Make it white',createdAt:123,canvasEditId:'edit-1'},{role:'assistant',text:'',jevId:'edit-1'}];
 assert.deepEqual(canvasEditHistory([{messages}]),messages);
});
test('older saved edits recover their sent messages without including ordinary chat',()=>{
 const question={role:'user',text:'What is an ellipse?'},answer={role:'assistant',text:'A curved shape.'};
 const request={role:'user',text:'Set width to 200'},edit={role:'assistant',text:'Width changed',jevId:'edit-1',jev:{id:'edit-1',status:'applied'}};
 assert.deepEqual(canvasEditHistory([{messages:[question,answer,request,edit]}]),[request,edit]);
});
test('every repeated edit keeps its own sent text and reply',()=>{
 const messages=['Add a stroke','Make it white','Make it 50px'].flatMap((text,index)=>[{role:'user',text,canvasEditId:String(index)},{role:'assistant',text:'Done',jevId:String(index)}]);
 assert.equal(canvasEditHistory([{messages}]).length,6);
});
