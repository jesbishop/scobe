import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;

function edit(request,type='polygon',extra={}){const n={id:'shape',type,x:20,y:30,width:160,height:120,polygonCount:5,starCount:5,starRatio:.4,fill:'#123456',stroke:'#000000',strokeWidth:2,...extra};const result=applyProperties(matchCapabilities(request,n),[n],[n],request,()=>type);assert.ok(result.nodes,result.error||request);return result.nodes[0]}
for(const type of ['polygon','star']) {
 const field=type==='star'?'starCount':'polygonCount';
 test(type+' count supports absolute, plural, relative and dictated values',()=>{
  for(const [request,value] of [['Set Counts to 8',8],['Set count to seven',7],['Add two sides',7],['Add 3 points',8],['Remove a side',4],['Reduce count by 2',3],['Set count to 100',60],['Set count to 1',3]]) {const n=edit(request,type);assert.equal(n[field],value,request);assert.equal(n.width,160);assert.equal(n.fill,'#123456')}
 });
 test(type+' supports sidebar appearance and geometry controls',()=>{
  for(const [request,key,value] of [['Set width to 240','width',240],['Set height to 180','height',180],['Set rotation to 45','rotation',45],['Set corner radius to 12','radius',12],['Set opacity to 50%','opacity',.5],['Set blend mode to Multiply','blendMode','Multiply'],['Set fill #abcdef','fill','#abcdef'],['Set stroke width to 4','strokeWidth',4]]) assert.equal(edit(request,type)[key],value,request);
 });
}
test('star inner ratio uses inspector limits and preserves its point count',()=>{for(const [request,value] of [['Set ratio to 65%',.65],['Set inner radius to 0%',.01],['Set ratio to 100%',.99]]) {const n=edit(request,'star');assert.equal(n.starRatio,value);assert.equal(n.starCount,5);assert.equal(n.radius,undefined)}});
test('one instruction changes count, ratio and corners independently',()=>{const n=edit('Set count to 8, ratio to 45%, corner radius to 16','star');assert.equal(n.starCount,8);assert.equal(n.starRatio,.45);assert.equal(n.radius,16)});
