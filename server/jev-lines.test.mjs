import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;

function edit(request,n={id:'line',type:'line',x:10,y:20,width:120,height:0,stroke:'#000000',strokeWidth:2}){
 const result=applyProperties(matchCapabilities(request,n),[n],[n],request,()=>n.id);
 assert.ok(result.nodes,result.error);return result.nodes[0];
}
test('line colors change strokes without introducing fills',()=>{for(const type of ['line','arrow']){const n=edit('Make the line red',{id:'line',type,x:0,y:0,width:100,height:0,strokeWidth:2});assert.equal(n.stroke,'#dc2626');assert.equal(n.fill,undefined);assert.equal(n.strokeWidth,2)}});
test('line width profiles and reversing preserve the geometry',()=>{for(const profile of ['wedge','taper','swell','lens','bulge','uniform']){const n=edit('Set width profile to '+profile);assert.equal(n.strokeProfile,profile==='uniform'?undefined:profile);assert.equal(n.width,120);assert.equal(n.strokeWidth,2)}const n=edit('Reverse the width profile');assert.equal(n.strokeProfileFlip,true);assert.equal(n.flipX,undefined)});
test('dash length and gap do not change line thickness or length',()=>{const n=edit('Set dash length to 12 and dash gap to 6');assert.equal(n.strokeDash,12);assert.equal(n.strokeGap,6);assert.equal(n.strokeWidth,2);assert.equal(n.width,120)});
test('line length retains slope and handles zero length',()=>{const n=edit('Set length to 200',{id:'line',type:'line',x:5,y:7,width:60,height:80,strokeWidth:3});assert.equal(n.width,120);assert.equal(n.height,160);assert.equal(n.strokeWidth,3);assert.equal(n.x,5);assert.equal(edit('Set length to 80',{id:'line',type:'line',width:0,height:0}).width,80)});
test('line opacity and caps apply to the stroke',()=>{const n=edit('Set line opacity to 40%');assert.equal(n.strokeOpacity,.4);assert.equal(n.opacity,undefined);assert.equal(edit('Set line ends round').strokeCap,'round')});
test('line color matching does not suppress ordinary shape stroke edits',()=>{const n=edit('Make the stroke red',{id:'rect',type:'rect',x:0,y:0,width:100,height:100,strokeWidth:2});assert.equal(n.stroke,'#dc2626')});
