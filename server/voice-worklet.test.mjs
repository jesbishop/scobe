import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
let Processor;
class AudioWorkletProcessor {port={chunks:[],postMessage(chunk){this.chunks.push(chunk)}}}
new Function('AudioWorkletProcessor','registerProcessor',readFileSync('src/renderer/voiceCapture.worklet.js','utf8'))(AudioWorkletProcessor,(name,ctor)=>{assert.equal(name,'scobe-microphone');Processor=ctor});
test('audio thread keeps producing separate audio chunks across utterance boundaries and silence',()=>{
 const capture=new Processor();
 for(let i=0;i<48;i++)assert.equal(capture.process([[new Float32Array(128).fill(i<16?.1:i<32?0:.2)]]),true);
 assert.equal(capture.port.chunks.length,3);assert.equal(capture.port.chunks[0].length,2048);
 assert.ok(capture.port.chunks[0].every(x=>Math.abs(x-.1)<.0001));assert.ok(capture.port.chunks[1].every(x=>x===0));assert.ok(capture.port.chunks[2].every(x=>Math.abs(x-.2)<.0001));
 assert.notEqual(capture.port.chunks[0].buffer,capture.port.chunks[2].buffer);
});
