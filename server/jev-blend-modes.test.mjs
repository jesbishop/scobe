import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;

const modes = ['Pass through','Normal','Darken','Multiply','Plus darker','Color burn','Lighten','Screen','Plus lighter','Color dodge','Overlay','Soft light','Hard light','Difference','Exclusion','Hue','Saturation','Color','Luminosity'];
function edit(request,type='rect') {
 const n={id:'shape',type,x:20,y:30,width:100,height:80,fill:'#123456',opacity:.7};
 const edits=matchCapabilities(request,n);
 const result=applyProperties(edits,[n],[n],request,()=> 'shape');
 assert.ok(result.nodes,result.error);
 return {edits,node:result.nodes[0]};
}
for(const mode of modes) test('Jev applies '+mode+' to selected shapes',()=>{
 for(const type of ['rect','ellipse','star','polygon','line','arrow']) {
  const out=edit('Set the blend mode to '+mode,type);
  assert.equal(out.node.blendMode,mode);
  assert.equal(out.node.fill,'#123456');assert.equal(out.node.opacity,.7);
  assert.equal(out.node.x,20);assert.equal(out.node.width,100);
 }
});
test('Jev accepts common shorthand, hyphens and legacy names',()=>{
 for(const [request,expected] of [['Use screen','Screen'],['Use overlay','Overlay'],['Set soft-light','Soft light'],['Use pass-through','Pass through'],['Use linear burn','Plus darker'],['Use linear-dodge','Plus lighter'],['Set color mode','Color']]) assert.equal(edit(request).node.blendMode,expected,request);
});
test('ordinary color and numeric hue edits do not change layer blend mode',()=>{
 for(const request of ['Set fill color red','Set hue to 30','Set saturation to 50%']) assert.ok(!matchCapabilities(request,{id:'shape',type:'rect'}).some(edit=>edit.id==='blend_mode'),request);
});
