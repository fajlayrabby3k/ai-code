const limit = 5;

export function sanitizeSources(value) {
  const seen = new Set();
  const sources = [];
  for (const item of Array.isArray(value) ? value.slice(0, 20) : []) {
    if (typeof item?.url !== 'string' || item.url.length > 1600 || typeof item.title !== 'string') continue;
    try {
      const url = new URL(item.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || seen.has(url.href)) continue;
      const title = item.title.trim().slice(0, 180);
      if (!title) continue;
      seen.add(url.href);
      const snippet = typeof item.snippet === 'string' ? item.snippet.trim().slice(0, 400) : '';
      sources.push({title, url: url.href, snippet});
      if (sources.length === limit) break;
    } catch {}
  }
  return sources;
}

function plain(value = '') {
  const entities = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, entity) => {
      if (!entity.startsWith('#')) return entities[entity.toLowerCase()];
      const number = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : original;
    }).replace(/\s+/g, ' ').trim();
}

export function parseSearchFeed(xml) {
  return sanitizeSources([...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, 15).map(([, item]) => {
    const field = name => plain(item.match(new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '>', 'i'))?.[1]);
    return {title: field('title'), url: field('link'), snippet: field('description')};
  }));
}

async function request(fetcher, url, headers) {
  const result = await fetcher(url, {headers, redirect: 'error', signal: AbortSignal.timeout(5000)});
  if (!result.ok) throw new Error('Search provider error');
  return result;
}

export async function searchWeb(query, key, fetcher = fetch) {
  if (key) {
    try {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', String(limit));
      const response = await request(fetcher, url, {'Accept': 'application/json', 'X-Subscription-Token': key});
      const payload = await response.json();
      const sources = sanitizeSources(payload.web?.results?.map(item => ({
        title: plain(item.title), url: item.url, snippet: plain(item.description)
      })));
      if (sources.length) return {provider: 'Brave Search', sources};
    } catch {}
  }

  try {
    const url = new URL('https://www.bing.com/search');
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'rss');
    const response = await request(fetcher, url, {'Accept': 'application/rss+xml'});
    const sources = parseSearchFeed(await response.text());
    if (sources.length) return {provider: 'Bing', sources};
  } catch {}

  for (const language of (/\p{Script=Bengali}/u.test(query) ? ['bn', 'en'] : ['en'])) {
    try {
      const host = language + '.wikipedia.org';
      const url = new URL('https://' + host + '/w/api.php');
      url.search = new URLSearchParams({action: 'query', list: 'search', srsearch: query,
        srlimit: String(limit), format: 'json'}).toString();
      const response = await request(fetcher, url, {'Accept': 'application/json'});
      const payload = await response.json();
      const sources = sanitizeSources(payload.query?.search?.map(item => ({
        title: item.title, url: 'https://' + host + '/wiki/' + encodeURIComponent(item.title.replaceAll(' ', '_')),
        snippet: plain(item.snippet)
      })));
      if (sources.length) return {provider: 'Wikipedia', sources};
    } catch {}
  }
  return {provider: null, sources: []};
}
