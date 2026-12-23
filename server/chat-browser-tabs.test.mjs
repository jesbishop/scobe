import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
const bundle = buildSync({ entryPoints: [fileURLToPath(new URL('../src/renderer/chatBrowserTabs.ts', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', write: false });
const module = { exports: {} }; new Function('module', 'exports', bundle.outputFiles[0].text)(module, module.exports);
const { newChatBrowserTab, restoreChatBrowserTabs } = module.exports;
test('chat tabs have separate identities and restore navigation addresses', () => {
  const first = newChatBrowserTab('https://example.com/article'), second = newChatBrowserTab();
  assert.notEqual(first.id, second.id); assert.ok(first.id.startsWith('vanta-chat-browser-'));
  const restored = restoreChatBrowserTabs(JSON.stringify([first, second]));
  assert.equal(restored.length, 2); assert.equal(restored[0].url, first.url); assert.equal(restored[1].url, 'about:blank'); assert.equal(restored[0].loading, false);
});
test('restoration drops malformed, duplicate, unrelated and unsafe tab entries', () => {
  const valid = newChatBrowserTab('https://example.com');
  const restored = restoreChatBrowserTabs(JSON.stringify([null, valid, valid, { ...valid, id: 'canvas-tab' }, { ...valid, id: 'vanta-chat-browser-bad', url: 'javascript:alert(1)' }]));
  assert.equal(restored.length, 1); assert.equal(restored[0].id, valid.id);
  assert.deepEqual(restoreChatBrowserTabs('broken json'), []);
});
test('restoring many tabs respects the browser resource limit', () => {
  assert.equal(restoreChatBrowserTabs(JSON.stringify(Array.from({ length: 20 }, () => newChatBrowserTab()))).length, 12);
});
