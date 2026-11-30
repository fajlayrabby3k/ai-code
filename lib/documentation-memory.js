import {readDocument} from './online-research.js';

const week = 7 * 86400;
const retryDelay = 3600;

const topics = [
  {name: 'HTML', match: /\bhtml\b|এইচটিএমএল/iu, docs: [
    ['HTML forms', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms', /\bforms?\b|ফর্ম/iu],
    ['HTML elements reference', 'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements']
  ]},
  {name: 'CSS', match: /\bcss\b|সিএসএস/iu, docs: [
    ['CSS grid layout', 'https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Grid_layout', /\bgrid\b|গ্রিড/iu],
    ['CSS layout', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout']
  ]},
  {name: 'JavaScript', match: /\b(?:javascript|js)\b|জাভাস্ক্রিপ্ট/iu, docs: [
    ['JavaScript promises', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises', /\b(?:promise|async|await)\b/iu],
    ['JavaScript Guide', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide']
  ]},
  {name: 'Python', match: /\bpython\b|পাইথন/iu, docs: [
    ['Python pathlib', 'https://docs.python.org/3/library/pathlib.html', /\b(?:pathlib|filesystem)\b/iu],
    ['Python tutorial', 'https://docs.python.org/3/tutorial/introduction.html']
  ]},
  {name: 'Laravel', match: /\blaravel\b|লারাভেল/iu, docs: [
    ['Laravel Eloquent', 'https://laravel.com/docs/12.x/eloquent', /\b(?:eloquent|orm|model|database)\b|ডাটাবেজ/iu],
    ['Laravel routing', 'https://laravel.com/docs/12.x/routing']
  ]},
  {name: 'React', match: /\breact\b|রিয়াক্ট|রিয়াক্ট|রিঅ্যাক্ট/iu, docs: [
    ['React useState', 'https://react.dev/reference/react/useState', /\b(?:state|useState)\b/iu],
    ['React Quick Start', 'https://react.dev/learn']
  ]},
  {name: 'TypeScript', match: /\b(?:typescript|tsx)\b|টাইপস্ক্রিপ্ট/iu, docs: [
    ['TypeScript everyday types', 'https://www.typescriptlang.org/docs/handbook/2/everyday-types.html']
  ]},
  {name: 'PHP', match: /\bphp\b|পিএইচপি/iu, docs: [
    ['PHP language reference', 'https://www.php.net/manual/en/langref.php']
  ]},
  {name: 'Git', match: /\b(?:git|github)\b|গিটহাব/iu, docs: [
    ['Git reference', 'https://git-scm.com/docs']
  ]},
  {name: 'Cloudflare', match: /\b(?:cloudflare|wrangler)\b|ক্লাউডফ্লেয়ার/iu, docs: [
    ['Cloudflare Pages deployment', 'https://developers.cloudflare.com/pages/get-started/direct-upload/']
  ]}
];

export function documentationFor(prompt, path = '') {
  const extensions = {html: 'HTML', css: 'CSS', js: 'JavaScript', py: 'Python', php: 'PHP',
    jsx: 'React', ts: 'TypeScript', tsx: 'React TypeScript'};
  const terms = (prompt + ' ' + (extensions[path.split('.').at(-1)] ?? '')).normalize('NFC');
  return topics.flatMap(({name, match, docs}) => {
    const hit = match.exec(terms);
    if (!hit) return [];
    const [title, url] = docs.find(([, , special]) => special?.test(terms)) ?? docs.at(-1);
    return [{topic: name, title, url, position: hit.index}];
  }).sort((a, b) => a.position - b.position).slice(0, 3);
}

async function refreshDocument(db, {topic, title, url}, now, read) {
  const row = await db('SELECT excerpt,refresh_after FROM documentation_memory WHERE url=?', url).first();
  let excerpt = row?.excerpt ?? '';
  if (!row || row.refresh_after <= now) {
    const fresh = await read(url, title, fetch, null, undefined, 5000);
    if (fresh) excerpt = fresh;
    await db(`INSERT INTO documentation_memory(url,topic,title,excerpt,updated_at,refresh_after)
      VALUES (?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET
      excerpt=CASE WHEN excluded.updated_at IS NULL THEN documentation_memory.excerpt ELSE excluded.excerpt END,
      updated_at=COALESCE(excluded.updated_at,documentation_memory.updated_at),
      refresh_after=CASE WHEN excluded.updated_at IS NULL THEN MAX(documentation_memory.refresh_after,excluded.refresh_after)
        ELSE excluded.refresh_after END`,
    url, topic, title, fresh, fresh ? now : null, now + (fresh ? week : retryDelay)).run();
  }
  return excerpt ? {title, url, snippet: 'Official documentation · ' + topic, excerpt: excerpt.slice(0, 1250)} : null;
}

export async function documentationMemory(db, prompt, path, {now, read = readDocument}) {
  const documents = documentationFor(prompt, path);
  return (await Promise.all(documents.map(doc => refreshDocument(db, doc, now, read)))).filter(Boolean);
}

export async function warmDocumentationMemory(db, now) {
  const documents = topics.map(({name, docs}) => {
    const [title, url] = docs.at(-1);
    return {topic: name, title, url};
  });
  await Promise.allSettled(documents.map(doc => refreshDocument(db, doc, now, readDocument)));
}
