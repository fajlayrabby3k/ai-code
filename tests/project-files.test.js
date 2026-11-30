import assert from 'node:assert/strict';
import {test} from 'node:test';
import {strFromU8, unzipSync} from 'fflate';
import {collectProjectFiles, projectArchive} from '../lib/project-files.js';

test('ZIP includes separate paths, pending changes override saved copies, and Bengali text survives', async () => {
  const saved = [{path: 'index.html', content: 'old'}, {path: 'css/style.css', content: 'h1 { color: red }'}];
  const proposed = [{path: 'index.html', content: '<h1>বাংলা</h1>'}, {path: 'js/app.js', content: 'console.log(1)'}];
  const files = collectProjectFiles(saved, proposed);
  const archive = unzipSync(await projectArchive(files, async path => files.get(path).content));
  assert.equal(strFromU8(archive['index.html']), '<h1>বাংলা</h1>');
  assert.equal(strFromU8(archive['css/style.css']), 'h1 { color: red }');
  assert.equal(strFromU8(archive['js/app.js']), 'console.log(1)');
});

test('ZIP rejects unsafe or unreadable entries', async () => {
  await assert.rejects(projectArchive(new Map([['../index.html', {}]]), async () => 'x'), /invalid file path/);
  await assert.rejects(projectArchive(new Map([['index.html', {}]]), async () => null), /Could not read/);
});
