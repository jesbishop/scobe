import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevEngine.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {applyPlan, fastPlanFromRequest} = module.exports;

function fixture(request) {
 const frame={id:'frame',type:'frame',x:0,y:0,width:400,height:300,uiRole:'card'};
 const shape={id:'shape',parentId:'frame',uiRole:'box',type:'rect',x:10,y:10,width:100,height:80,fill:'#ff0000',stroke:'#000000',strokeWidth:2,shadow:true};
 const text={id:'text',parentId:'frame',type:'text',x:10,y:100,width:100,height:30,text:'Keep me'};
 const target={key:'shape',node:shape,label:'Rectangle',detail:''};
 const ctx={request,pointer:target,root:frame,selected:[shape],candidates:[target],state:'',contextTitle:'',contextDetail:''};
 const canvas={nodes:[frame,shape,text],selectedIds:['shape'],pageId:'page',defaultPageId:'page',pointerId:'shape',lastTargetId:null,center:{x:0,y:0}};
 const plan={action:'remove',target,kind:'text',edit:'text',position:'end',confidence:1,targetConfidence:1};
 return {ctx,canvas,plan};
}
test('model misclassification of property removal never deletes the containing shape or frame',()=>{
 for(const request of ['remove the stroke','remove the fill','remove the shadow']) {
  const {ctx,canvas,plan}=fixture(request);const out=applyPlan(plan,ctx,canvas);
  assert.ok(out.nodes,out.error);assert.deepEqual(out.nodes.map(n=>n.id),['frame','shape','text']);
  const shape=out.nodes.find(n=>n.id==='shape');
  if(request.includes('stroke')) assert.equal(shape.strokeWidth,0);
  if(request.includes('fill')) { assert.deepEqual(shape.fills,[]); assert.equal(shape.fill,undefined); }
  if(request.includes('shadow')) assert.equal(shape.shadow,false);
 }
});
test('ambiguous or unsupported removals leave the canvas untouched',()=>{
 for(const request of ['remove it','remove something','remove the glow','delete background from this frame','remove text from this shape']) {
  const {ctx,canvas,plan}=fixture(request);const out=applyPlan(plan,ctx,canvas);
  assert.ok(out.error || out.nodes?.length===canvas.nodes.length,request);
  assert.notEqual(fastPlanFromRequest(request,ctx)?.action,'remove',request);
 }
});
test('explicit shape deletion removes only that layer, preserving parent and siblings',()=>{
 const {ctx,canvas,plan}=fixture('delete this rectangle');const out=applyPlan(plan,ctx,canvas);
 assert.deepEqual(out.nodes.map(n=>n.id),['frame','text']);
});
