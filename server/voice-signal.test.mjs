import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/shared/voiceSignal.ts', import.meta.url))], bundle:true,write:false,platform:'node',format:'cjs',packages:'external' }).outputFiles[0].text;
const module = { exports: {} }; new Function('require','module','exports',code)(require,module,module.exports);
const {createSpeechGate,normalizeVoiceAudio,amplifyMicrophone} = module.exports;

test('quiet speech is detected without raising the noise floor to the voice',()=>{const gate=createSpeechGate();for(let i=0;i<30;i++)gate(.001,false);assert.equal(gate(.004,false),true);for(let i=0;i<40;i++)assert.equal(gate(.004,false),true);assert.equal(gate(.0005,false),false)});
test('quiet recordings are boosted without clipping or amplifying silence',()=>{const quiet=Float32Array.from({length:1600},(_,i)=>Math.sin(i)*.01);const out=normalizeVoiceAudio(quiet);assert.ok(Math.max(...out)>.05);assert.ok(Math.max(...out)<=.95);assert.deepEqual(normalizeVoiceAudio(new Float32Array(100)),new Float32Array(100));assert.ok(normalizeVoiceAudio(new Float32Array([NaN,Infinity,0])).every(Number.isFinite));});

test('very quiet speech is boosted instead of falling below a normalization cutoff',()=>{const quiet=Float32Array.from({length:1600},(_,i)=>i%2?.0004:-.0004);const out=normalizeVoiceAudio(quiet);assert.ok(Math.max(...out)>=.02);assert.ok(Math.max(...out)<1)});
test('normal speech on a quiet microphone passes the gate with the default input boost',()=>{const audio=amplifyMicrophone(new Float32Array([.0004,-.0004,.0004,-.0004]),2);const rms=Math.sqrt(audio.reduce((sum,x)=>sum+x*x,0)/audio.length);assert.equal(createSpeechGate()(rms,false),true)});
test('input boost clips safely and keeps digital silence silent',()=>{assert.ok(amplifyMicrophone(new Float32Array([.9,-.9,NaN]),8).every(x=>Number.isFinite(x)&&Math.abs(x)<=.981));assert.deepEqual(amplifyMicrophone(new Float32Array(10),8),new Float32Array(10))});
