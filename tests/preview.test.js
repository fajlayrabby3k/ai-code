import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectPreviewEntries, styleSample} from '../src/preview.js';

test('project preview prioritizes the main HTML page and groups CSS separately from code-only files', () => {
  const paths = ['docs/help.html', 'js/app.js', 'index.html', 'styles/theme.css', 'styles/site.CSS'];
  assert.deepEqual(projectPreviewEntries(paths), {
    pages: ['index.html', 'docs/help.html'],
    styles: ['styles/theme.css', 'styles/site.CSS']
  });
  assert.deepEqual(projectPreviewEntries(['style.css']), {pages: [], styles: ['style.css']});
  assert.match(styleSample, /<button/);
});

test('local stylesheet imports resolve together without fetching external CSS or cycling', async () => {
  const {resolveStylesheet} = await import('../src/preview.js');
  const visited = [];
  const files = {
    'css/main.css': '@import "./colors.css?v=2";\n@import "https://example.com/external.css";\nbody { color: var(--ink); }',
    'css/colors.css': '@import "./main.css";\n:root { --ink: purple; }'
  };
  const css = await resolveStylesheet('css/main.css', async path => {
    visited.push(path);
    return files[path];
  });
  assert.deepEqual(visited, ['css/main.css', 'css/colors.css']);
  assert.match(css, /--ink: purple/);
  assert.match(css, /body \{ color: var\(--ink\)/);
  assert.doesNotMatch(css, /external\.css/);
});
