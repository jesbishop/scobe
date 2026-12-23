import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync(new URL('../src/shared/recentChatContext.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {}; new Function('exports', code)(exports);
const { recentChatContext } = exports;
test('long chats preserve the current question without changing saved history', () => {
  const history = Array.from({ length: 400 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `Message ${i}` }));
  history.push({ role: 'user', text: 'Current question' });
  const before = JSON.stringify(history), context = recentChatContext(history);
  assert.ok(context.length <= 240); assert.equal(context[0].role, 'user'); assert.equal(context.at(-1).text, 'Current question'); assert.equal(JSON.stringify(history), before);
});
test('large histories reserve room for the current attachment and skip empty messages', () => {
  const current = { role: 'user', text: 'Question with attachment '.repeat(4000) };
  const context = recentChatContext([{ role: 'user', text: 'Old '.repeat(30000) }, { role: 'assistant', text: ' ' }, current]);
  assert.equal(context.at(-1), current); assert.equal(context.length, 1);
});
