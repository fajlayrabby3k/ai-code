import {generateProposal, validPath} from '../../lib/generation.js';
import {sanitizeSources, searchImages} from '../../lib/web-search.js';
import {imageSearchQuery} from '../../lib/image-query.js';
import {researchOnline} from '../../lib/online-research.js';
import {documentationMemory, warmDocumentationMemory} from '../../lib/documentation-memory.js';

const encoder = new TextEncoder();
const MAX_FILE = 96 * 1024;
const WEEK = 7 * 86400;
const now = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
const json = (value, status = 200, headers = {}) => Response.json(value, {
  status, headers: {'Cache-Control': 'no-store', ...headers}
});

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function requireValid(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}
const text = (value, max) => typeof value === 'string' && encoder.encode(value).length <= max;
async function body(request) {
  requireValid(request.headers.get('Content-Type')?.split(';')[0] === 'application/json', 415, 'JSON is required.');
  const reader = request.body?.getReader();
  requireValid(reader, 400, 'The request body is empty.');
  const decoder = new TextDecoder();
  let raw = '', size = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 750_000) {
      await reader.cancel();
      throw new HttpError(413, 'The request body is too large.');
    }
    raw += decoder.decode(value, {stream: true});
  }
  try {
    const parsed = JSON.parse(raw + decoder.decode());
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {}
  throw new HttpError(400, 'Invalid JSON.');
}
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000
  }, key, 256);
  return hex(new Uint8Array(bits));
}
function equals(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function sessionCookie(value, age, url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
}
function download(object, path) {
  return new Response(object.body, {headers: {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.split('/').at(-1))}`,
    'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store'
  }});
}

async function sharedGuidance(db, bucket, prompt) {
  const words = value => new Set(value.toLowerCase().match(/[\p{L}\p{M}\p{N}_+#.-]+/gu) ?? []);
  const query = words(prompt);
  const {results} = await db('SELECT kind,title,body,object_key FROM guidance WHERE shared=1 ORDER BY id LIMIT 200').all();
  const ranked = results.map(row => ({...row, score: [...words(row.title + ' ' + row.body)]
    .filter(word => query.has(word)).length}));
  const selected = [
    ...ranked.filter(row => row.kind === 'rule').sort((a,b) => b.score-a.score).slice(0, 3),
    ...ranked.filter(row => row.kind !== 'rule' && row.score > 0).sort((a,b) => b.score-a.score).slice(0, 3)
  ];
  return Promise.all(selected.map(async ({kind,title,body: value,object_key}) => {
    const reference = object_key && await bucket.get(object_key);
    return {kind,title,body: value.slice(0, 800), reference: reference ? (await reference.text()).slice(0, 900) : ''};
  }));
}

export async function onRequest({request, env, params, waitUntil}) {
  const db = (sql, ...args) => env.DB.prepare(sql).bind(...args);
  const url = new URL(request.url);
  const parts = params.route ?? [];
  const [section, id, resource] = parts;
  const method = request.method;
  const session = request.headers.get('Cookie')?.match(/(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const retire = key => {
    if (key) waitUntil(env.FILES.delete(key).catch(() => {}));
  };
  try {
    if (method !== 'GET') {
      requireValid(request.headers.get('Origin') === url.origin, 403, 'The request origin is not allowed.');
    }
    if (section === 'auth' && parts.length === 2 && method === 'POST' &&
        ['login', 'register'].includes(id)) {
      const data = await body(request);
      const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
      requireValid(text(email, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
        text(data.password, 256) && data.password.length >= (id === 'login' ? 1 : 12),
      400, 'Enter a valid email and password. New passwords must be at least 12 characters.');
      const window = Math.floor(now() / 600);
      const source = await hash(request.headers.get('CF-Connecting-IP') ?? email);
      const limit = await db(`INSERT INTO auth_limits (source, window, attempts) VALUES (?, ?, 1)
        ON CONFLICT(source) DO UPDATE SET attempts = CASE WHEN window=excluded.window
        THEN attempts+1 ELSE 1 END, window=excluded.window RETURNING attempts`, source, window).first();
      requireValid(limit.attempts <= 20, 429, 'Too many attempts. Try again in a few minutes.');
      waitUntil(db('DELETE FROM auth_limits WHERE window < ?', window - 2).run().catch(() => {}));
      let user = await db('SELECT * FROM users WHERE email=?', email).first();
      if (id === 'login') {
        const [salt, expected] = (user?.password ?? 'dummy:' + '0'.repeat(64)).split(':');
        const actual = await passwordHash(data.password, salt);
        requireValid(user && equals(actual, expected), 401, 'Incorrect email or password.');
      } else {
        requireValid(typeof data.token === 'string' && /^[a-f0-9]{64}$/.test(data.token), 403, 'Invalid invitation link or code.');
        const userId = crypto.randomUUID();
        const salt = token();
        const stored = salt + ':' + await passwordHash(data.password, salt);
        const invite = await hash(data.token);
        const [result] = await env.DB.batch([
          db(`INSERT OR IGNORE INTO users SELECT ?, ?, ?, role FROM invites
            WHERE hash=? AND used_by IS NULL AND expires>? AND (email IS NULL OR email=?)`,
            userId, email, stored, invite, now(), email),
          db('UPDATE invites SET used_by=? WHERE hash=? AND EXISTS(SELECT 1 FROM users WHERE id=?)', userId, invite, userId)
        ]);
        requireValid(result.meta.changes === 1, 409, 'The invitation is unavailable, the email does not match, or the account already exists.');
        user = await db('SELECT id,email,role FROM users WHERE id=?', userId).first();
      }
      const raw = token();
      await env.DB.batch([
        db('DELETE FROM sessions WHERE expires<=? OR hash=?', now(), session ? await hash(session) : ''),
        db('INSERT INTO sessions VALUES (?, ?, ?)', await hash(raw), user.id, now() + WEEK)
      ]);
      if (user.role === 'admin') waitUntil(warmDocumentationMemory(db, now()));
      return json({email: user.email, role: user.role}, 200, {'Set-Cookie': sessionCookie(raw, WEEK, url)});
    }

    const sessionHash = session && await hash(session);
    const user = sessionHash && await db(`SELECT users.id, email, role FROM sessions
      JOIN users ON users.id=sessions.user_id WHERE sessions.hash=? AND expires>?`, sessionHash, now()).first();
    requireValid(user, 401, 'Log in to continue.');
    if (section === 'auth' && parts.length === 2) {
      if (id === 'me' && method === 'GET') {
        if (user.role === 'admin') waitUntil(warmDocumentationMemory(db, now()));
        return json({email: user.email, role: user.role});
      }
      if (id === 'logout' && method === 'POST') {
        await db('DELETE FROM sessions WHERE hash=?', sessionHash).run();
        return json({}, 200, {'Set-Cookie': sessionCookie('', 0, url)});
      }
    }

    if (section === 'projects' && parts.length === 1) {
      if (method === 'GET') return json((await db('SELECT id,name FROM projects WHERE owner_id=? ORDER BY created_at DESC', user.id).all()).results);
      if (method === 'POST') {
        const {name} = await body(request);
        requireValid(text(name, 150) && name.trim(), 400, 'Enter a project name.');
        const project = {id: crypto.randomUUID(), name: name.trim()};
        await db('INSERT INTO projects(id,owner_id,name) VALUES (?,?,?)', project.id, user.id, project.name).run();
        return json(project, 201);
      }
    }
    if (section === 'projects' && id) {
      const project = await db('SELECT id,name FROM projects WHERE id=? AND owner_id=?', id, user.id).first();
      requireValid(project, 404, 'Project not found.');
      if (parts.length === 2 && method === 'GET') {
        const [files, messages] = await env.DB.batch([
          db('SELECT path,version FROM files WHERE project_id=? ORDER BY path', id),
          db('SELECT role,body,sources FROM (SELECT id,role,body,sources FROM messages WHERE project_id=? ORDER BY id DESC LIMIT 60) ORDER BY id', id)
        ]);
        return json({...project, files: files.results, messages: messages.results.map(row => ({...row, sources: JSON.parse(row.sources)}))});
      }
      if (resource === 'generate' && parts.length === 3 && method === 'POST') {
        const {prompt, selectedPath, webSearch = false, researchOnly = false} = await body(request);
        requireValid(typeof prompt === 'string' && prompt.trim() && prompt.length <= 1100 &&
          (selectedPath === null || validPath(selectedPath)) && typeof webSearch === 'boolean' &&
          typeof researchOnly === 'boolean' && (!researchOnly || webSearch && selectedPath === null),
        400, 'Invalid coding or search request.');
        requireValid(env.AI || webSearch, 503, 'Cloud coding is unavailable. Try a starter page.');
        const day = Math.floor(now() / 86400);
        const slot = await db(`INSERT INTO ai_usage (day,user_id,requests)
          SELECT ?,?,1 WHERE (SELECT COALESCE(SUM(requests),0) FROM ai_usage WHERE day=?)<60
          ON CONFLICT(day,user_id) DO UPDATE SET requests=requests+1 WHERE requests<12
          RETURNING requests`, day, user.id, day).first();
        requireValid(slot, 429, 'The daily coding limit was reached. Try again tomorrow or use a starter page.');
        if (slot.requests === 1) {
          waitUntil(db('DELETE FROM ai_usage WHERE day<?', day - 7).run().catch(() => {}));
        }
        const images = researchOnly && imageSearchQuery(prompt);
        if (images) {
          const {sources, fetched} = await searchImages(images.query);
          const bengali = /\p{Script=Bengali}/u.test(prompt);
          const answer = !fetched
            ? (bengali ? 'অ্যাপে ছবি আনা যায়নি। একই বিষয়ের ছবি দেখতে নিচের সার্চ লিংক খুলুন।'
              : 'Image results could not be loaded. Open a search link below to find images on the source site.')
            : images.example
              ? (bengali ? 'বিষয় উল্লেখ করা হয়নি, তাই প্রকৃতির কিছু নমুনা ছবি দিলাম।'
                : 'Here are sample nature images. Include a subject to narrow your search.')
              : (bengali ? 'পাওয়া ছবিগুলো নিচে দিলাম। ব্যবহারের শর্ত দেখতে উৎস খুলুন।'
                : 'Here are the matching images. Open the source for licensing details.');
          return json({answer, files: [], sources});
        }
        const [history, files] = researchOnly ? [{results: []}, {results: []}] : await env.DB.batch([
          db('SELECT role,body FROM messages WHERE project_id=? ORDER BY id DESC LIMIT 2', id),
          db('SELECT path,object_key,version FROM files WHERE project_id=? ORDER BY path', id)
        ]);
        const chosen = files.results.find(file => file.path === selectedPath);
        const object = chosen && await env.FILES.get(chosen.object_key);
        const content = object && await object.text();
        const selectedFile = typeof content === 'string' && content.length <= 2100
          ? {path: chosen.path, content} : null;
        const [guidance, search, knowledge] = await Promise.all([
          researchOnly ? [] : sharedGuidance(db, env.FILES, prompt),
          webSearch ? researchOnline(prompt, env.BRAVE_SEARCH_API_KEY, fetch, globalThis.caches?.default, url.origin) : null,
          documentationMemory(db, prompt, selectedPath ?? '', {now: now()}).catch(error => {
            console.error('Could not load documentation memory', error);
            return [];
          })
        ]);
        const combined = new Map();
        for (const source of [...knowledge, ...(search?.sources ?? [])]) {
          const saved = combined.get(source.url);
          if (!saved || source.excerpt?.length > saved.excerpt?.length) combined.set(source.url, source);
        }
        const evidence = [...combined.values()].slice(0, 5);
        requireValid(!webSearch || evidence.length, 502, 'Web search found no usable results. Try a shorter or more specific query.');
        try {
          const result = await generateProposal(env.AI, {
            prompt, selectedFile, researchOnly,
            ...(evidence.length && {webResults: evidence.map((source, index) => ({number: index + 1, ...source}))}),
            existingPaths: files.results.map(file => file.path),
            history: history.results.reverse().map(message => ({role: message.role, body: message.body.slice(0, 200)})),
            guidance: guidance.map(item => ({...item, body: item.body.slice(0, 300), reference: item.reference.slice(0, 240)}))
          });
          return json({...result, files: researchOnly ? [] : result.files, selectedVersion: selectedFile ? chosen.version : null,
            sources: sanitizeSources(evidence), searchProvider: search?.provider});
        } catch (error) {
          if (search) return json({answer: /\p{Script=Bengali}/u.test(prompt)
            ? 'সার্চে এই সূত্রগুলো পাওয়া গেছে। এবার AI সেগুলোর সারাংশ দিতে পারেনি।'
            : 'Search found these sources. The AI could not summarize them this time.',
            files: [], sources: sanitizeSources(evidence), searchProvider: search.provider});
          const status = error?.status === 429 ? 429 : 502;
          return json({error: status === 429 ? 'Cloud AI capacity is temporarily limited.' :
            'Cloud AI could not return a usable response. Try a smaller request.'}, status);
        }
      }
      if (resource === 'turns' && parts.length === 3 && method === 'POST') {
        const {prompt, answer, sources = []} = await body(request);
        requireValid(text(prompt, 12_000) && prompt.trim() && text(answer, 30_000) && answer.trim(),
          400, 'A prompt and answer are required.');
        await db(`INSERT INTO messages(project_id,role,body,sources)
          VALUES (?, 'user', ?, '[]'), (?, 'assistant', ?, ?)`,
        id, prompt, id, answer, JSON.stringify(sanitizeSources(sources))).run();
        return json({}, 201);
      }
      if (resource === 'messages' && parts.length === 3 && method === 'POST') {
        const {role, body: message} = await body(request);
        requireValid(['user','assistant'].includes(role) && text(message, 30_000) && message.trim(), 400, 'Invalid message.');
        await db('INSERT INTO messages(project_id,role,body) VALUES (?,?,?)', id, role, message).run();
        return json({}, 201);
      }
      if (resource === 'files' && parts.length === 3) {
        if (method === 'GET') {
          const path = url.searchParams.get('path');
          requireValid(validPath(path), 400, 'Invalid file path.');
          const lookup = db('SELECT * FROM files WHERE project_id=? AND path=?', id, path);
          let file = await lookup.first();
          requireValid(file, 404, 'File not found.');
          let object = await env.FILES.get(file.object_key);
          if (!object) {
            file = await lookup.first();
            if (file) object = await env.FILES.get(file.object_key);
          }
          requireValid(object, 503, 'Could not read the file right now.');
          if (url.searchParams.get('download') === '1') return download(object, path);
          return json({path, version: file.version, content: await object.text()});
        }
        if (method === 'PUT') {
          const {path, content, baseVersion} = await body(request);
          requireValid(validPath(path) && text(content, MAX_FILE) &&
            (baseVersion === null || text(baseVersion, 64)), 400, 'Invalid file path, version, or size.');
          const current = await db('SELECT * FROM files WHERE project_id=? AND path=?', id, path).first();
          requireValid((current?.version ?? null) === baseVersion, 409, 'The file changed. Create a new proposal.');
          const version = crypto.randomUUID();
          const key = `projects/${id}/${version}`;
          await env.FILES.put(key, content);
          const result = current
            ? await db('UPDATE files SET object_key=?,version=? WHERE project_id=? AND path=? AND version=?',
              key, version, id, path, baseVersion).run()
            : await db('INSERT OR IGNORE INTO files VALUES (?,?,?,?)', id, path, key, version).run();
          if (!result.meta.changes) retire(key);
          requireValid(result.meta.changes, 409, 'The file changed. Create a new proposal.');
          retire(current?.object_key);
          return json({path, version});
        }
      }
    }

    if (section === 'context' && parts.length === 1 && method === 'POST') {
      const {prompt} = await body(request);
      requireValid(text(prompt, 12_000), 400, 'The prompt is too long.');
      return json(await sharedGuidance(db, env.FILES, prompt));
    }

    if (section === 'admin') {
      requireValid(user.role === 'admin', 403, 'Administrator access is required.');
      if (id === 'invites' && parts.length === 2 && method === 'POST') {
        const code = token();
        await db('INSERT INTO invites(hash,expires) VALUES (?,?)', await hash(code), now() + WEEK).run();
        return json({code}, 201);
      }
      if (id === 'guidance' && parts.length <= 3) {
        if (method === 'GET' && !resource) {
          return json((await db('SELECT id,kind,title,body,shared,object_key IS NOT NULL AS uploaded FROM guidance ORDER BY title').all()).results);
        }
        if (method === 'GET' && resource) {
          const row = await db('SELECT object_key FROM guidance WHERE id=?', resource).first();
          const object = row?.object_key && await env.FILES.get(row.object_key);
          requireValid(object, 404, 'Reference not found.');
          if (url.searchParams.get('download') === '1') return download(object, 'reference.txt');
          return json({content: await object.text()});
        }
        if (method === 'POST' && !resource || method === 'PUT' && resource) {
          const {kind,title,body: value,shared,upload} = await body(request);
          requireValid(['rule','example','reference'].includes(kind) && text(title, 160) && title.trim() &&
            text(value, 12_000) && typeof shared === 'boolean' &&
            (upload === undefined || kind === 'reference' && text(upload, MAX_FILE)),
          400, 'Invalid rule, example, or reference.');
          const row = resource && await db('SELECT object_key FROM guidance WHERE id=?', resource).first();
          requireValid(!resource || row, 404, 'Item not found.');
          const key = upload !== undefined ? 'references/' + crypto.randomUUID() : kind === 'reference' ? row?.object_key ?? null : null;
          if (upload !== undefined) await env.FILES.put(key, upload);
          const result = resource
            ? await db('UPDATE guidance SET kind=?,title=?,body=?,shared=?,object_key=? WHERE id=? AND object_key IS ?',
              kind,title,value,Number(shared),key,resource,row.object_key).run()
            : await db('INSERT INTO guidance VALUES (?,?,?,?,?,?)', crypto.randomUUID(),kind,title,value,Number(shared),key).run();
          if (!result.meta.changes && upload !== undefined) retire(key);
          requireValid(result.meta.changes, 409, 'The item changed. Open it again.');
          if (row?.object_key !== key) retire(row?.object_key);
          return json({}, resource ? 200 : 201);
        }
        if (method === 'DELETE' && resource) {
          const row = await db('DELETE FROM guidance WHERE id=? RETURNING object_key', resource).first();
          requireValid(row, 404, 'Item not found.');
          retire(row.object_key);
          return json({});
        }
      }
    }
    return json({error: 'Not found.'}, 404);
  } catch (error) {
    if (error instanceof HttpError) return json({error: error.message}, error.status);
    console.error(error);
    return json({error: 'Something went wrong on the server. Try again.'}, 500);
  }
}
