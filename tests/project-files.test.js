import assert from 'node:assert/strict';
import {test} from 'node:test';
import {collectProjectFiles} from '../lib/project-files.js';

test('the project file list keeps nested paths and uses proposed versions in the preview', () => {
  const saved = [{path: 'index.html', content: 'old'}, {path: 'css/style.css', content: 'h1 { color: red }'}];
  const proposed = [{path: 'index.html', content: '<h1>বাংলা</h1>'}, {path: 'js/app.js', content: 'console.log(1)'}];
  const files = collectProjectFiles(saved, proposed);
  assert.deepEqual([...files.keys()], ['index.html', 'css/style.css', 'js/app.js']);
  assert.equal(files.get('index.html').content, '<h1>বাংলা</h1>');
});
