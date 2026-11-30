import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadProjectContext} from '../lib/project-context.js';

test('loads a named entry and its linked CSS and JavaScript using project-local paths', async () => {
  const code = new Map([
    ['site/index.html', '<link href="./styles/main.css?v=1"><script src="/js/app.js"></script>'],
    ['site/styles/main.css', '@import "./colors.css"; h1 { color: var(--ink); }'],
    ['site/styles/colors.css', ':root { --ink: red; }'],
    ['js/app.js', 'console.log("hello")'],
    ['.env.local', 'secret'],
    ['tokens/private-key.js', 'secret'],
  ]);
  const files = [...code.keys()].map(path => ({path, version: path + '-v1'}));
  const read = [];
  const context = await loadProjectContext(files, null, 'Update site/index.html and its styles', async file => {
    read.push(file.path);
    return code.get(file.path);
  });
  assert.deepEqual(read, ['site/index.html', 'site/styles/main.css', 'site/styles/colors.css', 'js/app.js']);
  assert.deepEqual(context.map(file => file.version), read.map(path => path + '-v1'));
});

test('avoids partial or sensitive files, caps total context, and stops after five files', async () => {
  const files = ['index.html', 'large.js', 'private.js', 'a.css', 'b.js', 'c.js', 'd.js', 'e.js', 'f.js']
    .map(path => ({path, version: 'v1'}));
  const context = await loadProjectContext(files, 'large.js', 'Edit private.js', async ({path}) => {
    if (path === 'large.js') return 'x'.repeat(4600);
    if (path === 'private.js') return '-----BEGIN RSA PRIVATE KEY-----';
    return 'data';
  });
  assert.equal(context.length, 5);
  assert.ok(context.every(file => !['large.js', 'private.js'].includes(file.path)));
});
