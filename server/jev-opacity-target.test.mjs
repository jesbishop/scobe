import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevEngine.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {applyPlan, fastPlanFromRequest,buildContext} = module.exports;


function run(request,extra={}) {
 const parent={id:'frame',type:'frame',uiRole:'card',x:0,y:0,width:400,height:300,opacity:1};
 const shape={id:'shape',parentId:'frame',type:'star',uiRole:'box',x:10,y:10,width:100,height:100,opacity:1,...extra};
 const canvas={nodes:[parent,shape],pageId:'page',defaultPageId:'page',pointerId:'shape',selectedIds:['frame'],lastTargetId:null,center:{x:200,y:200}};
 const ctx=buildContext(request,canvas);assert.equal(ctx.pointer.node.id,'shape');const plan=fastPlanFromRequest(request,ctx);assert.ok(plan,request);const out=applyPlan(plan,ctx,canvas);assert.ok(out.nodes,out.error);assert.equal(out.nodes[0].opacity,1);return out.nodes[1];
}
test('opacity edits change the pointed shape, preserving its selected parent',()=>{for(const [request,value] of [['Set opacity to 50%',.5],['Opacity 25 percent',.25],['Set opacity to .5',.5],['Set opacity to 1%',.01],['Set opacity to 0%',0],['Make it fully transparent',0],['Make it opaque',1],['Set transparency to 20%',.8]])assert.ok(Math.abs(run(request).opacity-value)<.00001,request)});
