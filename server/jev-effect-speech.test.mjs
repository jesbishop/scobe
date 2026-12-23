import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;

function edit(request,last){const n={id:'box',type:'rect',x:20,y:30,width:100,height:100,effects:[{id:'drop',type:'DROP_SHADOW',visible:true,offsetX:1,offsetY:2,radius:8,opacity:.2,color:'#000000'},{id:'inner',type:'INNER_SHADOW',visible:true,offsetX:30,offsetY:40,radius:5,opacity:.5,color:'#ff0000'}]};const edits=matchCapabilities(request,n,last);const out=applyProperties(edits,[n],[n],request,()=>n.id);assert.ok(out.nodes,out.error);return out.nodes[0]}
test('dictated effect X/Y and negative numbers change only shadow settings',()=>{const n=edit('Set the effect ex to minus eight and why to twelve, blur twenty four, spread two, opacity thirty percent');const f=n.effects[0];assert.equal(f.offsetX,-8);assert.equal(f.offsetY,12);assert.equal(f.radius,24);assert.equal(f.spread,2);assert.equal(f.opacity,.3);assert.equal(n.x,20);assert.equal(n.y,30)});
test('short follow-ups remember the previous shadow rather than moving the shape',()=>{const n=edit('Set y to twelve',{properties:['shadow_offset_x'],request:'Set drop shadow x to 8'});assert.equal(n.effects[0].offsetY,12);assert.equal(n.y,30)});
test('inner-shadow follow-ups keep targeting the inner shadow',()=>{const n=edit('Set x to minus five',{properties:['shadow_blur'],request:'Set inner shadow blur to 12'});assert.equal(n.effects[1].offsetX,-5);assert.equal(n.effects[0].offsetX,1)});
test('both relative shadow offsets resolve independently',()=>{const n=edit('Increase shadow x by four and y by six');assert.equal(n.effects[0].offsetX,5);assert.equal(n.effects[0].offsetY,8)});
test('explicit layer coordinates remain layer coordinates despite previous shadow edits',()=>{const n=edit('Set the shape y to 80',{properties:['shadow_offset_x'],request:'Set shadow x to 8'});assert.equal(n.y,80);assert.equal(n.effects[0].offsetY,2)});
