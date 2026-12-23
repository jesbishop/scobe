import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/renderer/canvasEditCheckpoint.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text;
const module={exports:{}};new Function('require','module','exports',code)(require,module,module.exports);
const {captureCanvasEdit,restoreCanvasEdit,checkpointMetadata}=module.exports;
const shape={id:'a',type:'rect',x:10,y:20,width:100,height:100,fill:'#ff0000',name:'Rectangle'};
test('preview freezes the result while revert freezes the whole canvas before the edit',()=>{
 const before=[{...shape},{...shape,id:'b',fill:'#0000ff'}];const after=[{...shape,fill:'#00ff00'},before[1]];
 const point=captureCanvasEdit(before,after,'a','file-1');
 after[0].fill='#000000';before[0].x=999;
 assert.match(point.preview.svg,/rgba\(0, 255, 0, 1\)/);assert.doesNotMatch(point.preview.svg,/rgba\(0, 0, 0, 1\)/);
 assert.equal(restoreCanvasEdit(point)[0].x,10);assert.equal(restoreCanvasEdit(point)[0].fill,'#ff0000');
 assert.equal(restoreCanvasEdit(point).length,2);assert.equal(point.fileId,'file-1');
});
test('restoring is independent and can be repeated without mutating the checkpoint',()=>{
 const point=captureCanvasEdit([shape],[{...shape,x:30}],'a');const restored=restoreCanvasEdit(point);restored[0].x=800;
 assert.equal(restoreCanvasEdit(point)[0].x,10);
});
test('deletion keeps a picture of the removed layer and can restore it',()=>{
 const point=captureCanvasEdit([shape],[],'a');assert.ok(point.preview.svg);assert.equal(restoreCanvasEdit(point)[0].id,'a');
});
test('chat metadata contains neither full canvas data nor artwork payload',()=>{
 const point=captureCanvasEdit([shape],[{...shape,fill:'#00ff00'}],'a','file-1');const metadata=checkpointMetadata(point);
 assert.equal(metadata.before,undefined);assert.equal(metadata.preview.svg,undefined);assert.equal(metadata.id,point.id);assert.equal(metadata.fileId,'file-1');
});
