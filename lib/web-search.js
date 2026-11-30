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
      const thumbnail = commonsImage(item.thumbnail);
      const downloadUrl = commonsImage(item.downloadUrl);
      sources.push({title, url: url.href, snippet, ...(thumbnail && {thumbnail}), ...(downloadUrl && {downloadUrl})});
      if (sources.length === limit) break;
    } catch {}
  }
  return sources;
}

function commonsImage(value) {
  if (typeof value !== 'string' || value.length > 1600) return null;
  try {
    const url = new URL(value);
    return url.origin === 'https://upload.wikimedia.org' && !url.username && !url.password &&
      url.pathname.startsWith('/wikipedia/commons/') && /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

export async function searchImages(query, fetcher = fetch) {
  const commons = new URL('https://commons.wikimedia.org/w/api.php');
  commons.search = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: query + ' filetype:bitmap', gsrnamespace: '6',
    gsrlimit: '10', prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '320', format: 'json', formatversion: '2'
  }).toString();
  try {
    const response = await request(fetcher, commons, {'Accept': 'application/json', 'User-Agent': 'Kodoghor/1.0 (https://ai-code-studio.pages.dev/)'});
    const payload = await response.json();
    const images = (payload.query?.pages ?? []).sort((a, b) => a.index - b.index).flatMap(page => {
      const info = page.imageinfo?.[0];
      if (!commonsImage(info?.url) || !commonsImage(info?.thumburl)) return [];
      return [{
        title: page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replaceAll('_', ' '),
        url: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(page.title.replaceAll(' ', '_')),
        thumbnail: info.thumburl, downloadUrl: info.url, snippet: 'Wikimedia Commons'
      }];
    });
    const sources = sanitizeSources(images);
    if (sources.length) return {sources, fetched: true};
  } catch {}
  const fallback = new URL('https://commons.wikimedia.org/w/index.php');
  fallback.search = new URLSearchParams({search: query, ns6: '1', title: 'Special:Search'}).toString();
  return {sources: [{title: 'Search images on Wikimedia Commons', url: fallback.href, snippet: ''}], fetched: false};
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
