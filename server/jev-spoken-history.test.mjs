import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevEngine.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {applyPlan, fastPlanFromRequest,buildContext} = module.exports;



test('Go back resolves directly to canvas undo without a selected layer',()=>{
 const ctx={request:'Go back.',root:null,candidates:[],pointer:null,selected:[],state:'',contextTitle:'',contextDetail:''};
 const plan=fastPlanFromRequest(ctx.request,ctx);assert.equal(plan.action,'command');assert.equal(plan.command,'undo');
 ctx.request='Redo.';assert.equal(fastPlanFromRequest(ctx.request,ctx).command,'redo');
});
