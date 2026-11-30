import {sanitizeSources, searchWeb} from './web-search.js';

const documentation = [
  {host: 'developers.cloudflare.com', prefix: '/', match: /\b(?:cloudflare|wrangler)\b/i,
    title: 'Cloudflare Pages deployment documentation', url: 'https://developers.cloudflare.com/pages/get-started/direct-upload/'},
  {host: 'developer.mozilla.org', prefix: '/', match: /\b(?:mdn|javascript|web api|css|html)\b/i,
    title: 'MDN Web Docs', url: 'https://developer.mozilla.org/en-US/docs/Web'},
  {host: 'docs.python.org', prefix: '/3/', match: /\bpython\b|পাইথন/i,
    title: 'Python documentation', url: 'https://docs.python.org/3/'},
  {host: 'react.dev', prefix: '/', match: /\breact\b/i,
    title: 'React documentation', url: 'https://react.dev/learn'},
  {host: 'laravel.com', prefix: '/docs/', match: /\blaravel\b|লারাভেল/iu,
    title: 'Laravel routing', url: 'https://laravel.com/docs/12.x/routing'},
  {host: 'www.typescriptlang.org', prefix: '/docs/', match: /\btypescript\b/iu,
    title: 'TypeScript Handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html'},
  {host: 'www.php.net', prefix: '/manual/en/', match: /\bphp\b/iu,
    title: 'PHP language reference', url: 'https://www.php.net/manual/en/langref.php'},
  {host: 'git-scm.com', prefix: '/docs', match: /\bgit\b/iu,
    title: 'Git reference', url: 'https://git-scm.com/docs'},
  {host: 'docs.github.com', prefix: '/', match: /\bgithub\b/i,
    title: 'GitHub documentation', url: 'https://docs.github.com/en'}
];

export function requestsOnlineResearch(prompt) {
  const links = prompt.match(/https:\/\/[^\s<>]+/g) ?? [];
  if (links.some(address => approvedDocument(address))) return true;
  return /(?:অনলাইন|ইন্টারনেট|ডকুমেন্টেশন|ওয়েব|ওয়েব).{0,48}(?:দেখে|দেখো|শিখে|পড়ে|পড়ে|খুঁজে|খোঁজ)|\b(?:look up|research|search the web|check the latest docs|read the docs|check the documentation|read the documentation|learn from the web)\b/iu.test(prompt);
}

function approvedDocument(address) {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !documentation.some(doc => url.hostname === doc.host && url.pathname.startsWith(doc.prefix))) return null;
    url.search = '';
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

export function extractReading(html, topic, limit = 1500) {
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style|nav|aside|footer|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const section = clean.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1] ?? clean;
  const words = new Set(topic.toLowerCase().match(/[\p{L}\p{M}\p{N}_-]{3,}/gu) ?? []);
  const paragraphs = [...section.matchAll(/<(p|li|pre|h[2-4])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)]
    .slice(0, 80).map(([, , content], order) => {
      const text = content.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|lt|gt|quot);/g, token =>
        ({'&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"'})[token])
        .replace(/\s+/g, ' ').trim().slice(0, 450);
      const matched = new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}_-]{3,}/gu) ?? []);
      return {text, order, score: [...matched].filter(word => words.has(word)).length};
    }).filter(item => item.text.length >= 24);
  return paragraphs.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit > 1500 ? 20 : 4)
    .map(item => item.text).join('\n').slice(0, limit);
}

export async function readDocument(address, query, fetcher, cache, cacheOrigin, limit = 1500) {
  const url = approvedDocument(address);
  if (!url) return '';
  try {
    const cacheKey = cacheOrigin
      ? new URL('/.kodoghor-cache/document?url=' + encodeURIComponent(url.href), cacheOrigin).href
      : url.href;
    const cached = await cache?.match(cacheKey).catch(() => null);
    if (cached) return extractReading(await cached.text(), query, limit);
    const response = await fetcher(url, {redirect: 'error', signal: AbortSignal.timeout(4500),
      headers: {Accept: 'text/html'}});
    if (!response.ok || !response.body || !response.headers.get('Content-Type')?.includes('text/html')) return '';
    const decoder = new TextDecoder();
    const reader = response.body.getReader();
    let remaining = 240_000, html = '';
    while (remaining > 0) {
      const {done, value} = await reader.read();
      if (done) break;
      html += decoder.decode(value.subarray(0, remaining), {stream: true});
      remaining -= value.byteLength;
    }
    if (remaining <= 0) void reader.cancel().catch(() => {});
    html += decoder.decode();
    const excerpt = extractReading(html, query, limit);
    if (excerpt && cache) {
      await cache.put(cacheKey, new Response(html, {
        headers: {'Content-Type': 'text/plain; charset=UTF-8', 'Cache-Control': 'public, max-age=21600'}
      })).catch(() => {});
    }
    return excerpt;
  } catch {
    return '';
  }
}

export async function researchOnline(prompt, key, fetcher = fetch, cache = globalThis.caches?.default, cacheOrigin) {
  const urls = prompt.match(/https:\/\/[^\s<>]+/g) ?? [];
  const direct = urls.flatMap(address => {
    const url = approvedDocument(address.replace(/[.,)]+$/, ''));
    return url ? [{url: url.href, title: url.hostname + url.pathname, snippet: ''}] : [];
  });
  const query = prompt.replace(/```[\s\S]*?```/g, ' ').replace(/https:\/\/[^\s<>]+/g, ' ').trim().slice(0, 320);
  const search = query ? await searchWeb(query, key, fetcher) : {sources: [], provider: null};
  const known = documentation.filter(doc => doc.match.test(query));
  const sources = sanitizeSources([...direct, ...search.sources.filter(source => approvedDocument(source.url)),
    ...known, ...search.sources]);
  const readable = sources.filter(source => approvedDocument(source.url)).slice(0, 2);
  const extracts = await Promise.all(readable.map(source => readDocument(source.url, query, fetcher, cache, cacheOrigin)));
  const evidence = new Map(readable.map((source, index) => [source.url, extracts[index]]));
  return {provider: search.provider, sources: sources.map(source => ({...source, excerpt: evidence.get(source.url) || ''}))};
}
