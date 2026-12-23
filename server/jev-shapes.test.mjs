import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevEngine.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {applyPlan, fastPlanFromRequest} = module.exports;


const modes=['line','arrow','rectangle','square','circle','ellipse','triangle','diamond','pentagon','hexagon','octagon','polygon','star','frame','section'];
function context(request,node) { const target=node?{key:node.id,node,label:node.name||node.type,detail:''}:null;return {request,root:null,candidates:target?[target]:[],pointer:target,selected:node?[node]:[],state:'',contextTitle:'',contextDetail:''} }
function run(request,node) { const ctx=context(request,node); const canvas={nodes:node?[node]:[],pageId:'page',defaultPageId:'page',pointerId:node?.id||null,selectedIds:node?[node.id]:[],lastTargetId:null,center:{x:500,y:400}};const plan=fastPlanFromRequest(request,ctx);assert.ok(plan,request);const result=applyPlan(plan,ctx,canvas);assert.ok(result.nodes,result.error);return result.nodes; }
for(const kind of modes)test('Jev creates native '+kind+' without a selected object',()=>{const nodes=run('Add a '+kind);assert.equal(nodes.length,1);assert.ok(nodes[0].width>=0);assert.ok(nodes[0].height>=0);assert.equal(nodes[0].pageId,'page');assert.notEqual(nodes[0].type,'text')});
test('line creation supports color and dash style in the same request',()=>{const [line]=run('Add a red dashed line');assert.equal(line.type,'line');assert.equal(line.stroke,'#dc2626');assert.equal(line.strokeDash,6);assert.equal(line.fill,undefined)});
test('line geometry controls match W/H, rotation and aspect controls',()=>{const n={id:'line',type:'line',x:0,y:0,width:100,height:40,strokeWidth:2};assert.equal(run('Set width to 200',n)[0].width,200);assert.equal(run('Set height to 0',n)[0].height,0);assert.equal(run('Set rotation to 45',n)[0].rotation,45);assert.equal(run('Lock aspect ratio',n)[0].aspectLocked,true)});
test('polygon and star counts and ratios match sidebar values',()=>{assert.equal(run('Set sides to 7',{id:'p',type:'polygon',width:100,height:100})[0].polygonCount,7);assert.equal(run('Set points to 8',{id:'s',type:'star',width:100,height:100})[0].starCount,8);assert.equal(run('Set ratio to 45%',{id:'s',type:'star',width:100,height:100})[0].starRatio,.45)});
test('ellipse arc start, sweep and inner radius match the sidebar',()=>{let n={id:'e',type:'ellipse',width:100,height:100};n=run('Set arc start to 45',n)[0];assert.equal(n.arcStart,45);n=run('Set sweep to 50%',n)[0];assert.equal(n.arcSweep,180);n=run('Set inner radius to 25%',n)[0];assert.equal(n.arcInnerRadius,.25);assert.equal(n.rotation,undefined)});
test('creating into a selected frame preserves the frame and its children',()=>{const frame={id:'f',type:'frame',width:400,height:300,x:0,y:0};const nodes=run('Add a circle',frame);assert.equal(nodes.length,2);assert.equal(nodes[1].parentId,'f');assert.equal(nodes[0],frame)});

test('native line creation applies length, color, thickness, caps and profile',()=>{const [n]=run('Add a blue line length 300, stroke width 5 and round caps with taper profile');assert.equal(n.type,'line');assert.equal(n.width,300);assert.equal(n.strokeWidth,5);assert.equal(n.strokeCap,'round');assert.equal(n.strokeProfile,'taper');assert.equal(n.fill,undefined);assert.equal(n.x,350)});
test('all line cap choices and line-to-arrow conversion work',()=>{const n={id:'l',type:'line',x:0,y:0,width:100,height:0,strokeWidth:2};for(const cap of ['none','round','square'])assert.equal(run('Set line caps '+cap,n)[0].strokeCap,cap);assert.equal(run('Convert this line to an arrow',n)[0].type,'arrow')});
test('creating a vertical line gives vertical geometry',()=>{const [n]=run('Draw a vertical line');assert.equal(n.width,0);assert.equal(n.height,240)});
