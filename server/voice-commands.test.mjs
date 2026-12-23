import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/shared/voiceCommands.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {createVoiceCommandQueue} = module.exports;


test('finished speech commands apply in order while the previous edit is pending',async()=>{
 const trace=[];let release;const wait=new Promise(resolve=>release=resolve);
 const enqueue=createVoiceCommandQueue(async text=>{trace.push('start '+text);if(text==='first')await wait;trace.push('done '+text)});
 const first=enqueue('first'),second=enqueue('second');await Promise.resolve();assert.deepEqual(trace,['start first']);release();await Promise.all([first,second]);assert.deepEqual(trace,['start first','done first','start second','done second']);
});
test('an unsuccessful command does not stop subsequent voice commands',async()=>{
 const applied=[];const enqueue=createVoiceCommandQueue(async text=>{if(text==='bad')throw Error('cannot apply');applied.push(text)});
 const bad=enqueue('bad');const next=enqueue('next');await assert.rejects(bad);await next;await enqueue('   ');assert.deepEqual(applied,['next']);
});
