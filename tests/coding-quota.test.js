import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {reserveCodingRequest} from '../lib/coding-quota.js';

test('admin bypasses both app limits and historic admin usage does not count against other users', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE ai_usage (day INTEGER, user_id TEXT, requests INTEGER, PRIMARY KEY(day,user_id));
    INSERT INTO users VALUES ('owner','admin'),('one','user'),('two','user'),('three','user'),
      ('four','user'),('five','user'),('six','user');
    INSERT INTO ai_usage VALUES (5,'owner',60);
  `);
  const db = (sql, ...args) => ({first: async () => sqlite.prepare(sql).get(...args)});
  const now = 5 * 86400;
  const reserve = (id, role = 'user') => reserveCodingRequest(db, {id, role}, now);
  for (const id of ['one', 'two', 'three', 'four', 'five']) {
    for (let request = 0; request < 12; request++) assert.equal((await reserve(id)).allowed, true);
    assert.equal((await reserve(id)).allowed, false);
  }
  assert.equal((await reserve('six')).allowed, false);
  assert.deepEqual(await reserve('owner', 'admin'), {allowed: true, cleanupBefore: null});
  assert.equal(sqlite.prepare("SELECT requests FROM ai_usage WHERE user_id='owner'").get().requests, 60);
  assert.equal((await reserveCodingRequest(db, {id: 'six', role: 'user'}, now + 86400)).allowed, true);
});
