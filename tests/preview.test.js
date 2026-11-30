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
