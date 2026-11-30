import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash, randomBytes} from 'node:crypto';
import {test} from 'node:test';

const subprocessEnv = {...process.env, CLOUDFLARE_SEND_METRICS: 'false'};
const wrangler = 'node_modules/wrangler/bin/wrangler.js';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const {port} = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}
function run(args, options = {}) {
  const child = spawn(process.execPath, [wrangler, ...args], {env: subprocessEnv, ...options});
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output += data; });
  const closed = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  return {child, closed, output: () => output};
}

test('Pages Functions with local D1 and R2', {timeout: 90000}, async t => {
  const persist = await mkdtemp(join(tmpdir(), 'ai-code-test-'));
  const setupToken = randomBytes(32).toString('hex');
  let runtime;
  t.after(async () => {
    if (runtime) {
      runtime.child.kill();
      await runtime.closed;
    }
    await rm(persist, {recursive: true, force: true});
  });
  const migration = run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist]);
  assert.equal(await migration.closed, 0, migration.output());
  const digest = createHash('sha256').update(setupToken).digest('hex');
  const enrollment = run(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--command',
    `INSERT INTO invites(hash,expires,role,email) VALUES ('${digest}',unixepoch()+3600,'admin','owner@example.test')`]);
  assert.equal(await enrollment.closed, 0, enrollment.output());
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  runtime = run(['pages', 'dev', 'dist', '--ip', '127.0.0.1', '--port', String(port),
    '--persist-to', persist]);
  for (let retry = 0; retry < 100; retry++) {
    if (runtime.child.exitCode !== null) assert.fail(runtime.output());
    const response = await fetch(origin + '/api/auth/me').catch(() => null);
    if (response?.status === 401) break;
    if (retry === 99) assert.fail(runtime.output());
    await delay(200);
  }
  function client() {
    let cookie;
    return async (path, status, method = 'GET', data, headers = {}) => {
      const response = await fetch(origin + '/api/' + path, {
        method, headers: {Origin: origin, ...(cookie ? {Cookie: cookie} : {}),
          ...(data === undefined ? {} : {'Content-Type': 'application/json'}), ...headers},
        body: data === undefined ? undefined : JSON.stringify(data)
      });
      const session = response.headers.get('Set-Cookie');
      if (session) cookie = session.split(';')[0];
      const raw = await response.text();
      assert.equal(response.status, status, path + ': ' + raw + '\n' + runtime.output());
      return response.headers.get('Content-Type')?.startsWith('application/json')
        ? JSON.parse(raw) : {raw, headers: response.headers};
    };
  }
  const admin = client(), friend = client(), outsider = client();
  const password = 'local-test-password';
  await t.test('email-bound admin invite, one-time registration and login', async () => {
    await outsider('projects', 401);
    await outsider('auth/register', 403, 'POST', {email: 'owner@example.test', password});
    const owner = {email: 'owner@example.test', password, token: setupToken};
    await outsider('auth/register', 409, 'POST', {...owner, email: 'second@example.test'});
    assert.equal((await admin('auth/register', 200, 'POST', owner)).role, 'admin');
    await outsider('auth/register', 409, 'POST', owner);
    await admin('auth/logout', 200, 'POST', {});
    assert.equal((await admin('auth/login', 200, 'POST', owner)).role, 'admin');
    const {code} = await admin('admin/invites', 201, 'POST', {});
    const account = {email: 'friend@example.test', password, token: code};
    assert.equal((await friend('auth/register', 200, 'POST', {...account, role: 'admin'})).role, 'user');
    await outsider('auth/register', 409, 'POST', {...account, email: 'second@example.test'});
    await friend('auth/logout', 200, 'POST', {});
    await friend('auth/me', 401);
    await friend('auth/login', 401, 'POST', {...account, password: 'wrong'});
    assert.equal((await friend('auth/login', 200, 'POST', account)).role, 'user');
    await friend('projects', 403, 'POST', {name: 'forged'}, {Origin: 'https://other.example'});
  });
  await t.test('ownership, chat, R2 save, download and stale writes', async () => {
    const {id} = await admin('projects', 201, 'POST', {name: 'বাংলা প্রজেক্ট'});
    const base = 'projects/' + id;
    const files = base + '/files';
    const content = '<script>alert(1)</script>';
    const payload = {path: 'site/index.html', content, baseVersion: null};
    await admin(base + '/messages', 201, 'POST', {role: 'user', body: 'একটি পেজ বানাও'});
    const created = await admin(files, 200, 'PUT', payload);
    const lookup = files + '?path=site%2Findex.html';
    assert.equal((await admin(lookup, 200)).content, content);
    const attachment = await admin(lookup + '&download=1', 200);
    assert.equal(attachment.raw, content);
    assert.match(attachment.headers.get('Content-Disposition'), /^attachment/);
    assert.equal((await admin(base, 200)).messages.length, 1);
    await friend(base + '/generate', 404, 'POST', {prompt: 'Hello', selectedPath: null});
    await admin(base + '/generate', 400, 'POST', {
      prompt: 'Find docs', selectedPath: 'site/index.html', webSearch: true, researchOnly: true
    });
    await admin(base + '/generate', 400, 'POST', {prompt: 'Hello', selectedPath: '../other.py'});
    await friend(base + '/turns', 404, 'POST', {prompt: 'Prompt', answer: 'Answer'});
    await admin(base + '/turns', 400, 'POST', {prompt: 'Unfinished'});
    assert.equal((await admin(base, 200)).messages.length, 1);
    await admin(base + '/turns', 201, 'POST', {prompt: 'Prompt', answer: 'Answer', sources: [
      {title: 'Documentation', url: 'https://example.com/docs', snippet: 'Example'},
      {title: 'Invalid', url: 'javascript:alert(1)'}
    ]});
    assert.deepEqual((await admin(base, 200)).messages.slice(-2), [
      {role: 'user', body: 'Prompt', sources: []},
      {role: 'assistant', body: 'Answer', sources: [{title: 'Documentation', url: 'https://example.com/docs', snippet: 'Example'}]}
    ]);
    assert.deepEqual(await friend('projects', 200), []);
    await friend(base, 404);
    await friend(lookup, 404);
    await friend(lookup + '&download=1', 404);
    await friend(files, 404, 'PUT', payload);
    await friend(base + '/messages', 404, 'POST', {role: 'user', body: 'unknown'});
    await admin(files, 409, 'PUT', payload);
    await admin(files, 400, 'PUT', {...payload, path: '../index.html'});
    await admin(files, 200, 'PUT', {...payload, content: 'updated', baseVersion: created.version});
    assert.equal((await admin(lookup, 200)).content, 'updated');
  });
  await t.test('admin-only guidance and privately stored references', async () => {
    const privateRef = {kind: 'reference', title: 'Python private', body: 'Python',
      shared: false, upload: 'private-code'};
    await friend('admin/guidance', 403);
    await friend('admin/guidance', 403, 'POST', privateRef);
    await admin('admin/guidance', 201, 'POST', privateRef);
    const [item] = await admin('admin/guidance', 200);
    await friend('admin/guidance/' + item.id, 403);
    assert.deepEqual(await friend('context', 200, 'POST', {prompt: 'Python'}), []);
    await admin('admin/guidance/' + item.id, 200, 'PUT', {...privateRef, shared: true});
    const [match] = await friend('context', 200, 'POST', {prompt: 'Python'});
    assert.equal(match.reference, 'private-code');
    await admin('admin/guidance/' + item.id, 200, 'DELETE');
    assert.deepEqual(await friend('context', 200, 'POST', {prompt: 'Python'}), []);
  });
});
