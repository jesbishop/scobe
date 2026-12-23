import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;
const node = () => ({ id:'box',type:'rect',x:20,y:30,width:100,height:100,fill:'#ffffff', effects:[{id:'inner',type:'INNER_SHADOW',visible:true,offsetX:40,offsetY:50,radius:9,opacity:.7,color:'#ff0000'},{id:'drop',type:'DROP_SHADOW',visible:true,offsetX:1,offsetY:2,radius:8,spread:0,opacity:.2,color:'#000000'},{id:'blur',type:'LAYER_BLUR',visible:true,radius:3}] });
function edit(request,n=node()) { const edits = matchCapabilities(request,n); const result = applyProperties(edits,[n],[n],request,()=> 'box'); assert.ok(result.nodes,result.error); return result.nodes[0]; }
test('one quick edit sets each shadow value independently without moving or recoloring the layer',()=>{
 const n=edit('Set drop shadow X 6, Y 12, blur 24, spread -2, opacity 30%, color #112233');const fx=n.effects.find(f=>f.id==='drop');
 assert.equal(fx.offsetX,6);assert.equal(fx.offsetY,12);assert.equal(fx.radius,24);assert.equal(fx.spread,-2);assert.equal(fx.opacity,.3);assert.equal(fx.color,'#112233');assert.equal(n.x,20);assert.equal(n.y,30);assert.equal(n.fill,'#ffffff');assert.deepEqual(n.effects.filter(f=>f.id!=='drop'),node().effects.filter(f=>f.id!=='drop'));
});
test('shadow color edits apply and missing drop shadows are added without editing inner shadows',()=>{const n=node();n.effects=n.effects.filter(f=>f.id!=='drop');const out=edit('Make the drop shadow blue',n);assert.equal(out.effects.find(f=>f.type==='INNER_SHADOW').color,'#ff0000');assert.equal(out.effects.find(f=>f.type==='DROP_SHADOW').color,'#2563eb');});
test('relative offsets read the drop shadow rather than the preceding inner shadow',()=>{const out=edit('Increase shadow x by 4');assert.equal(out.effects.find(f=>f.id==='drop').offsetX,5);assert.equal(out.effects.find(f=>f.id==='inner').offsetX,40);});
test('shadow settings accept negative offsets and clamp invalid ranges',()=>{const out=edit('Set shadow X -12 Y -8 blur -4 spread -5 opacity 140%');const fx=out.effects.find(f=>f.id==='drop');assert.equal(fx.offsetX,-12);assert.equal(fx.offsetY,-8);assert.equal(fx.radius,0);assert.equal(fx.spread,-5);assert.equal(fx.opacity,1);});

test('hiding and showing a shadow preserves its offsets, blur, and color',()=>{const hidden=edit('Hide the drop shadow');assert.equal(hidden.effects.find(f=>f.id==='drop').visible,false);const shown=edit('Show the drop shadow',hidden);assert.equal(shown.effects.find(f=>f.id==='drop').visible,true);assert.equal(shown.effects.find(f=>f.id==='drop').offsetX,1);assert.equal(shown.effects.find(f=>f.id==='drop').radius,8);});
