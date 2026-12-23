import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/jevCapabilities.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {matchCapabilities, applyProperties} = module.exports;

function edit(request,layout) {
 const n={id:'frame',type:'frame',x:0,y:0,width:400,height:300,layout};
 const out=applyProperties(matchCapabilities(request,n),[n],[n],request,()=> 'frame');
 assert.ok(out.nodes,out.error);return out.nodes[0];
}
test('plain frames support grid flow, padding and spacing in one edit',()=>{
 const n=edit('Set flex flow to grid and padding 24');assert.ok(n.layout.grid);assert.equal(n.layout.padding,24);
});
test('grid rows and columns can be adjusted independently',()=>{
 let n=edit('Set grid columns to 3 and rows to 2');assert.equal(n.layout.grid.columns,3);assert.equal(n.layout.grid.rows,2);
 n=edit('Set rows to auto',n.layout);assert.equal(n.layout.grid.rows,'auto');assert.equal(n.layout.grid.columns,3);
});
test('padding accepts CSS shorthand and separate values on every side',()=>{
 assert.deepEqual(edit('Set padding 8 12 16 20').layout.padding,{t:8,r:12,b:16,l:20});
 assert.deepEqual(edit('Set padding top 8 right 12 bottom 16 left 20').layout.padding,{t:8,r:12,b:16,l:20});
});
test('grid has independent column and row gaps and track sizing',()=>{
 const grid={mode:'vertical',grid:{columns:3,rows:2},padding:12};
 let n=edit('Set column gap to 12 and row gap to 24',grid);assert.equal(n.layout.gap,12);assert.equal(n.layout.counterGap,24);
 n=edit('Set column width 120',n.layout);assert.deepEqual(n.layout.grid.columnTracks,[120,120,120]);
 n=edit('Set row tracks hug',n.layout);assert.deepEqual(n.layout.grid.rowTracks,['hug','hug']);assert.equal(n.layout.padding,12);
});
test('frame can switch from grid to row or column without losing padding',()=>{
 const n=edit('Set flex flow to horizontal',{mode:'vertical',grid:{columns:3,rows:2},padding:20});
 assert.equal(n.layout.mode,'horizontal');assert.equal(n.layout.grid,undefined);assert.equal(n.layout.padding,20);
});
