import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/shared/chatBuildPolicy.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {isQuickEditRequest} = module.exports;


test('short property edits route to Jev without requiring an action verb',()=>{for(const request of ['opacity 50%','width 300','counts 8','ratio 45%','stroke opacity 20%'])assert.equal(isQuickEditRequest(request),true,request);for(const request of ['What does opacity mean?','Explain width profiles'])assert.equal(isQuickEditRequest(request),false,request)});

test('spoken go back, undo and redo route to Jev',()=>{for(const text of ['Go back.','Undo that','Redo','revert it'])assert.equal(isQuickEditRequest(text),true,text)});
