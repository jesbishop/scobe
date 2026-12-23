import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
function load(file) { const source=ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exports={};new Function('exports',source)(exports);return exports; }
const { moveChat } = load('../src/shared/chatOrder.ts');
const { chatTextLinks } = load('../src/shared/chatTextLinks.ts');
test('moving chats above and below a target retains all conversations and their contents',()=>{
  const chats=[{id:'a',messages:['one']},{id:'b',messages:['two']},{id:'c',messages:['three']}];
  const moved=moveChat(chats,'c','a',false,false);
  assert.deepEqual(moved.map(c=>c.id),['c','a','b']);assert.equal(moved[0].messages,chats[2].messages);assert.deepEqual(chats.map(c=>c.id),['a','b','c']);
  assert.deepEqual(moveChat(moved,'c','b',true,false).map(c=>c.id),['a','b','c']);
});
test('moving between pinned and recent groups changes only the dragged chat pin state',()=>{
  const chats=[{id:'p',pinned:true},{id:'a'},{id:'b'}];const moved=moveChat(chats,'b','p',false,true);
  assert.equal(moved[0].id,'b');assert.equal(moved[0].pinned,true);assert.equal(moved[1].pinned,true);assert.equal(moved.length,3);
  assert.equal(moveChat(chats,'missing','a',false,false),chats);assert.equal(moveChat(chats,'a','a',false,false),chats);
});
test('filtered reordering leaves hidden conversations in the saved list',()=>{
  const chats=[{id:'a'},{id:'hidden'},{id:'b'}];const moved=moveChat(chats,'b','a',false,false);assert.deepEqual(moved.map(c=>c.id),['b','a','hidden']);
});
test('Markdown labels, bare URLs and www links become real browser destinations',()=>{
  const parts=chatTextLinks('Read [the guide](https://example.com/guide) or https://example.org/page. Visit www.example.net!');
  assert.deepEqual(parts.filter(p=>p.url).map(p=>[p.text,p.url]),[['the guide','https://example.com/guide'],['https://example.org/page','https://example.org/page'],['www.example.net','https://www.example.net/']]);
  assert.ok(parts.some(p=>p.text==='.'));assert.ok(parts.some(p=>p.text==='!'));
});
test('link parsing preserves balanced URL parentheses and rejects credentials and unsafe schemes',()=>{
  assert.equal(chatTextLinks('See https://example.com/topic_(one).').find(p=>p.url)?.url,'https://example.com/topic_(one)');
  assert.equal(chatTextLinks('[x](https://example.com/topic_(one))').find(p=>p.url)?.text,'x');
  assert.equal(chatTextLinks('javascript:alert(1) https://user:secret@example.com').filter(p=>p.url).length,0);
});
