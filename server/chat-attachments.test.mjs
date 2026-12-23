import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(selection, content = 'Attached text') {
  const reads = [], visited = [];
  const entry = (name, directory = false, symlink = false) => ({ name, isDirectory: () => directory, isFile: () => !directory, isSymbolicLink: () => symlink });
  const output = {};
  const source = ts.transpileModule(readFileSync(new URL('../src/main/chatAttachments.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(source, { exports: output, Set, require: id => {
    if (id === 'electron') return { dialog: { showOpenDialog: async () => selection } };
    if (id === 'node:fs/promises') return { readFile: async path => { reads.push(path); return content; }, lstat: async () => ({ size: content.length, isFile: () => true, isSymbolicLink: () => false }), readdir: async path => { visited.push(path); return [entry('.env'), entry('node_modules', true), entry('external.txt', false, true), ...Array.from({ length: 40 }, (_, i) => entry(`file${i}.txt`))]; } };
    return require(id);
  }});
  return { pick: output.pickChatAttachments, reads, visited };
}
test('canceling attachments does not read any files', async () => {
  const app = load({ canceled: true, filePaths: [] }); assert.equal((await app.pick('files')).length, 0); assert.equal(app.reads.length, 0);
});
test('text attachment previews are bounded and private configuration and binary formats are skipped', async () => {
  const app = load({ canceled: false, filePaths: ['C:/fixture/example.txt', 'C:/fixture/.env', 'C:/fixture/secrets.json', 'C:/fixture/archive.zip'] }, 'x'.repeat(30000));
  const files = await app.pick('files'); assert.equal(files.length, 4); assert.equal(app.reads.length, 1); assert.ok(files[0].content.includes('Remaining content omitted')); assert.ok(files[0].content.length < 24100); assert.match(files[1].content, /omitted/); assert.match(files[2].content, /omitted/); assert.match(files[3].content, /not supported/);
});
test('folder previews skip dependencies, hidden entries, and symlinks and cap file counts', async () => {
  const app = load({ canceled: false, filePaths: ['C:/fixture'] }); const items = await app.pick('folder'); assert.equal(items[0].kind, 'folder'); assert.equal(app.reads.length, 24); assert.equal(app.visited.length, 1); assert.ok(app.reads.every(path => !/node_modules|external|\.env/.test(path)));
});
test('unexpected picker kinds are rejected', async () => { await assert.rejects(load({}).pick('arbitrary'), /Unsupported/); });

test('image attachments preserve their MIME type and base64 content for visual requests', async () => {
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYQAAAABJRU5ErkJggg==', 'base64');
  const app = load({ canceled: false, filePaths: ['C:/fixture/photo.png'] }, bytes);
  const [image] = await app.pick('files');
  assert.equal(image.image.mediaType, 'image/png');
  assert.equal(image.image.data, bytes.toString('base64'));
});
test('an invalid image is rejected before it reaches the AI provider', async () => {
  const app = load({ canceled: false, filePaths: ['C:/fixture/photo.png'] }, Buffer.from('invalid'));
  await assert.rejects(app.pick('files'), /format/);
});
