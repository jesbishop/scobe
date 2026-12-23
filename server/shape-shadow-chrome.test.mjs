import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const sourcePath=fileURLToPath(new URL('../src/renderer/DesignLayer.tsx',import.meta.url));
const code=buildSync({stdin:{contents:readFileSync(sourcePath,'utf8')+'\nexport {DrawnPath,DesignItem};',resolveDir:fileURLToPath(new URL('../src/renderer',import.meta.url)),loader:'tsx'},jsx:'automatic',bundle:true,write:false,platform:'node',format:'cjs',packages:'external',loader:{'.svg':'dataurl','.png':'dataurl'}}).outputFiles[0].text;
const module={exports:{}};new Function('require','module','exports',code)(require,module,module.exports);
const {DrawnPath,DesignItem}=module.exports;
const noop=()=>{};
const effect={id:'shadow',type:'DROP_SHADOW',visible:true,offsetX:4,offsetY:8,radius:6,color:'#000000',opacity:.4};
function parse(markup){const stack=[],nodes=[];for(const hit of markup.matchAll(/<\/?([a-zA-Z][\w:-]*)([^>]*)>/g)){if(hit[0].startsWith('</')){stack.pop();continue}const node={tag:hit[1],attrs:hit[2],parents:[...stack]};nodes.push(node);if(!hit[0].endsWith('/>')&&!['img','br','input','hr','link','meta'].includes(node.tag))stack.push(node)}return nodes}
function filtered(node){return /(?:style="[^"]*filter:|\bfilter=")/.test(node.attrs)}
test('drawn ink casts a shadow while its blue selection path and handles do not',()=>{
 const node={id:'ink',type:'path',x:0,y:0,points:[{x:0,y:0},{x:100,y:60}],pathTool:'pen',stroke:'#ff0000',strokeWidth:3,effects:[effect]};
 const html=renderToStaticMarkup(React.createElement(DrawnPath,{node,allNodes:[node],selected:true,tool:'pointer',onSelect:noop,onMoveStart:id=>id,onMove:noop,onResize:noop}));
 const nodes=parse(html),selection=nodes.find(n=>n.attrs.includes('draw-select-stroke')),ink=nodes.find(n=>n.attrs.includes('draw-pen-stroke'));
 assert.ok(selection);assert.ok(ink);assert.ok(!selection.parents.some(filtered));assert.ok(ink.parents.some(filtered));
});
for(const type of ['line','arrow'])test(type+' shadow is on SVG artwork rather than the selected wrapper',()=>{
 const node={id:type,type,x:0,y:0,width:120,height:30,stroke:'#123456',strokeWidth:4,effects:[effect]};
 const html=renderToStaticMarkup(React.createElement(DesignItem,{node,allNodes:[node],selected:true,tool:'pointer',onSelect:noop,onMoveStart:id=>id,onMove:noop,onResize:noop,onEdit:noop}));
 const nodes=parse(html),root=nodes.find(n=>n.attrs.includes('data-node-id="'+type+'"')),art=nodes.find(n=>n.attrs.includes('data-node-artwork="shape"'));
 assert.ok(root);assert.ok(art);assert.ok(!filtered(root));assert.ok(filtered(art));assert.ok(!art.parents.some(filtered));
});

for(const type of ['rect','ellipse','polygon','star'])test(type+' selection wrapper is excluded from drop-shadow filters',()=>{
 const node={id:type,type,x:0,y:0,width:120,height:80,fill:'#ff0000',strokeWidth:0,effects:[effect]};
 const html=renderToStaticMarkup(React.createElement(DesignItem,{node,allNodes:[node],selected:true,tool:'pointer',onSelect:noop,onMoveStart:id=>id,onMove:noop,onResize:noop,onEdit:noop}));
 const nodes=parse(html),root=nodes.find(n=>n.attrs.includes('data-node-id="'+type+'"'));
 assert.ok(root);assert.ok(!filtered(root));
 if(type==='rect')assert.ok(root.attrs.includes('box-shadow:'));
 else assert.ok(nodes.some(n=>n.tag==='g'&&n.attrs.includes('filter="url(#shape-shadow-')));
});
