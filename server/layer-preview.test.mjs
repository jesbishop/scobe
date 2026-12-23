import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const code=buildSync({entryPoints:['src/renderer/exportNode.ts'],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'}).outputFiles[0].text;
const module={exports:{}};new Function('require','module','exports',code)(require,module,module.exports);
const {nodeToSvg}=module.exports;
const node={id:'test',type:'ellipse',width:100,height:80,x:0,y:0,fill:'#cccccc',stroke:'#000000',strokeWidth:2};
test('full ellipse has an uninterrupted outline without a radial seam',()=>{const svg=nodeToSvg(node);const d=svg.match(/<path d="([^"]+)"/)[1];assert.equal((d.match(/ A/g)||[]).length,2);assert.equal(d.includes(' L'),false)});
test('arc preview includes radial edges only after the sweep changes',()=>{const svg=nodeToSvg({...node,arcSweep:270});assert.match(svg,/ L50 40/)});
test('polygon thumbnail matches its count and rounded corners',()=>{const svg=nodeToSvg({...node,type:'polygon',polygonCount:7,radius:5});assert.equal((svg.match(/ Q/g)||[]).length,7)});
test('star thumbnail matches edited point count',()=>{const svg=nodeToSvg({...node,type:'star',starCount:8});const d=svg.match(/<path d="([^"]+)"/)[1];assert.equal((d.match(/ L/g)||[]).length,15)});
test('gradient colors are carried into layer previews',()=>{const svg=nodeToSvg({...node,fills:[{type:'gradient',gradientKind:'linear',opacity:1,angle:90,stops:[{id:'a',position:0,color:'#ff0000',opacity:1},{id:'b',position:1,color:'#0000ff',opacity:1}]}]});assert.match(svg,/<linearGradient/);assert.match(svg,/#ff0000/);assert.match(svg,/#0000ff/)});

test('Arc inspector stays hidden until initialized, then remains available at full sweep',()=>{
 const bundle=buildSync({entryPoints:['src/shared/ellipseGeometry.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
 const mod={exports:{}};new Function('require','module','exports',bundle)(require,mod,mod.exports);
 const {ellipseArcInitialized}=mod.exports;
 assert.equal(ellipseArcInitialized(node),false);
 assert.equal(ellipseArcInitialized({...node,arcSweep:270}),true);
 assert.equal(ellipseArcInitialized({...node,arcSweep:360}),true);
 assert.equal(ellipseArcInitialized({...node,arcInnerRadius:.5}),true);
});
