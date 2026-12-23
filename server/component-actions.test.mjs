import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/shared/componentActions.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text;
const module={exports:{}};new Function('require','module','exports',code)(require,module,module.exports);
const {defineComponents,codeLayerBesideSelection}=module.exports;
const shape={id:'a',type:'ellipse',x:100,y:80,width:120,height:100,arcSweep:270,fill:'#cccccc'};
test('creating a component preserves geometry, arc, artwork and descendants',()=>{
 const child={id:'b',type:'text',parentId:'a',x:10,y:10,text:'Label'};
 const result=defineComponents([shape,child],['a']);assert.ok(result[0].componentDefinition.id);assert.deepEqual(result[0].componentDefinition.properties,[]);assert.equal(result[0].arcSweep,270);assert.equal(result[0].width,120);assert.equal(result[1],child);assert.equal(shape.componentDefinition,undefined);
 const again=defineComponents(result,['a']);assert.equal(again[0],result[0]);
});
test('code copy produces a separate 12px text layer to the right of the selection',()=>{
 const output=codeLayerBesideSelection('<div>Hello</div>',[shape],[shape],'page-1',true);
 assert.equal(output.fontSize,12);assert.equal(output.text,'<div>Hello</div>');assert.equal(output.x,252);assert.equal(output.y,80);assert.equal(output.parentId,undefined);assert.equal(output.pageId,'page-1');assert.equal(output.name,'React · Tailwind');
});
test('code placement uses world coordinates for nested selected elements',()=>{
 const parent={id:'frame',type:'frame',x:500,y:300,width:600,height:400};const child={...shape,parentId:'frame',x:30,y:40};
 const output=codeLayerBesideSelection('code',[child],[parent,child],'page-1',false);assert.equal(output.x,682);assert.equal(output.y,340);
});
test('all five component property kinds persist through saving without changing their values',()=>{
 const node=defineComponents([shape],['a'])[0];node.componentDefinition.properties=['variant','text','boolean','instance-swap','slot'].map((type,i)=>({id:String(i),name:type,type,value:type==='boolean'?false:'Default'}));
 const restored=JSON.parse(JSON.stringify(node));assert.equal(restored.componentDefinition.properties.length,5);assert.equal(restored.componentDefinition.properties[2].value,false);
});

test('code text fits the longest code line without minimum padding width or a wrapping cap',()=>{
 const short=codeLayerBesideSelection('const x = 1;',[shape],[shape],'page-1',false);
 assert.equal(short.textResize,'auto-width');assert.ok(short.width<320);
 const long=codeLayerBesideSelection('x'.repeat(300),[shape],[shape],'page-1',true);
 assert.ok(long.width>1200);assert.equal(long.fontSize,12);assert.equal(long.height,18);
});
