import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/renderer/jevCapabilities.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text;
const module={exports:{}};new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities,applyProperties}=module.exports;
function session(initial){let node=initial,last;return {get node(){return node},edit(request){const edits=matchCapabilities(request,node,last);assert.ok(edits.length,'No edits for '+request);const result=applyProperties(edits,[node],[node],request,()=>node.id);assert.ok(result.nodes,result.error);node=result.nodes.find(n=>n.id===node.id);last={properties:edits.map(e=>e.id),request:edits[0].request||request,targetId:node.id};return node},select(next){node=next}}}
const rect={id:'a',type:'rect',x:0,y:0,width:100,height:100,fill:'#ff0000'};
test('add stroke → white → 50px changes only the stroke across replies',()=>{
 const chat=session(rect);chat.edit('add a stroke');chat.edit('make it white');const n=chat.edit('make it 50px');
 assert.equal(n.stroke,'#ffffff');assert.equal(n.strokeWidth,50);assert.equal(n.fill,'#ff0000');assert.equal(n.width,100);assert.equal(n.height,100);
 const faded=chat.edit('make it 50%');assert.equal(faded.strokeOpacity,.5);assert.equal(faded.opacity,undefined);assert.equal(faded.strokeWidth,50);
});
test('an explicit new subject resets the property family',()=>{
 const chat=session(rect);chat.edit('add a stroke');chat.edit('make it white');chat.edit('set the fill blue');const n=chat.edit('make it green');
 assert.equal(n.stroke,'#ffffff');assert.equal(n.fill,'#16a34a');
});
test('stroke styles and removal continue the same subject',()=>{
 const chat=session(rect);chat.edit('add a stroke');chat.edit('make it dashed');assert.ok(chat.node.strokeDash>0);const n=chat.edit('remove it');assert.equal(n.strokeWidth,0);assert.equal(n.fill,'#ff0000');
});
test('context never leaks onto a different selected element',()=>{
 const edits=matchCapabilities('make it white',{...rect,id:'b'},{properties:['stroke_color'],request:'stroke white',targetId:'a'});assert.equal(edits.some(edit=>edit.id.startsWith('stroke_')),false);
});
test('shadow follow-up color and blur preserve the shape',()=>{
 const chat=session(rect);chat.edit('add a drop shadow');chat.edit('make it white');const n=chat.edit('make it 50px');assert.equal(n.effects[0].color,'#ffffff');assert.equal(n.effects[0].radius,50);assert.equal(n.width,100);assert.equal(n.fill,'#ff0000');
});

test('explicit dimensions override stroke follow-up context at any point',()=>{
 const chat=session(rect);chat.edit('add a stroke');chat.edit('make it white');chat.edit('make it 50px');
 let n=chat.edit('set width to 320');assert.equal(n.width,320);assert.equal(n.strokeWidth,50);
 n=chat.edit('set height to 240');assert.equal(n.height,240);assert.equal(n.strokeWidth,50);
 chat.edit('set stroke color blue');n=chat.edit('make it 20000 x 180');assert.equal(n.width,20000);assert.equal(n.height,180);assert.equal(n.strokeWidth,50);
});
test('questions with color and size words never become contextual canvas edits',()=>{
 const last={properties:['stroke_width'],request:'set stroke to 4px',targetId:'a'};
 for(const request of ['Why is the sky blue?','What does 50px mean?','Tell me about white paint','Can you explain width and height?'])assert.deepEqual(matchCapabilities(request,rect,last),[]);
});
test('explicit layer opacity is independent of the remembered stroke',()=>{
 const chat=session(rect);chat.edit('add a stroke');const n=chat.edit('set opacity to 30%');assert.equal(n.opacity,.3);assert.equal(n.strokeOpacity,1);
});
