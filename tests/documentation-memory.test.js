import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {documentationFor, documentationMemory} from '../lib/documentation-memory.js';

test('finds official references for major languages and frameworks in Bengali or English', () => {
  assert.deepEqual(documentationFor('এইচটিএমএল সিএসএস জাভাস্ক্রিপ্ট').map(doc => doc.topic), ['HTML', 'CSS', 'JavaScript']);
  assert.deepEqual(documentationFor('পাইথন লারাভেল রিয়াক্ট').map(doc => doc.topic), ['Python', 'Laravel', 'React']);
  assert.equal(documentationFor('Laravel database model')[0].url, 'https://laravel.com/docs/12.x/eloquent');
  assert.match(documentationFor('Change the layout', 'src/site.css')[0].url, /mozilla\.org/);
  assert.deepEqual(documentationFor('Hello!'), []);
});

test('persists public reference text, reuses it without a network call, and retains it after a failed refresh', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(readFileSync(new URL('../migrations/0005_documentation_memory.sql', import.meta.url), 'utf8'));
  const db = (sql, ...args) => ({
    first: async () => sqlite.prepare(sql).get(...args),
    run: async () => sqlite.prepare(sql).run(...args)
  });
  let downloads = 0;
  const now = 100;
  const read = async (url, query) => {
    downloads++;
    assert.equal(url, 'https://docs.python.org/3/library/pathlib.html');
    assert.equal(query, 'Python pathlib');
    return downloads === 1 ? 'Path implements a filesystem path.' : '';
  };
  const original = await documentationMemory(db, 'Python pathlib private-project-name', '', {now, read});
  assert.equal(original[0].excerpt, 'Path implements a filesystem path.');
  assert.deepEqual(await documentationMemory(db, 'Python pathlib another project', '', {now: now + 1, read}), original);
  assert.equal(downloads, 1);
  assert.deepEqual(await documentationMemory(db, 'Python pathlib', '', {now: now + 7 * 86400, read}), original);
  assert.equal(downloads, 2);
  assert.doesNotMatch(JSON.stringify(sqlite.prepare('SELECT * FROM documentation_memory').all()), /private-project-name/);
});
