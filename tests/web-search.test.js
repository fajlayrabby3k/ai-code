import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseSearchFeed, searchWeb} from '../lib/web-search.js';

test('parses safe links and descriptions from a public search feed', () => {
  const feed = '<rss><channel><item><title>Wrangler &amp; Pages</title><link>https://example.com/wrangler</link>' +
    '<description><![CDATA[Use <b>Wrangler</b>.]]></description></item>' +
    '<item><title>Invalid</title><link>javascript:alert(1)</link></item></channel></rss>';
  assert.deepEqual(parseSearchFeed(feed), [{
    title: 'Wrangler & Pages', url: 'https://example.com/wrangler', snippet: 'Use Wrangler.'
  }]);
});

test('passes only the query, follows no redirects, and tries Bengali Wikipedia if web search fails', async () => {
  const requests = [];
  const result = await searchWeb('ঢাকা কোথায়', null, async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, 'error');
    if (url.hostname === 'www.bing.com') return new Response(null, {status: 503});
    return Response.json({query: {search: [{title: 'ঢাকা', snippet: '<span>ঢাকা</span> একটি শহর'}]}});
  });
  assert.equal(requests[0].searchParams.get('q'), 'ঢাকা কোথায়');
  assert.equal(requests[1].hostname, 'bn.wikipedia.org');
  assert.equal(result.provider, 'Wikipedia');
  assert.equal(result.sources[0].snippet, 'ঢাকা একটি শহর');
});

test('configured Brave search returns results without contacting fallback providers', async () => {
  const result = await searchWeb('Wrangler Pages', 'test-key', async (url, options) => {
    assert.equal(url.hostname, 'api.search.brave.com');
    assert.equal(options.headers['X-Subscription-Token'], 'test-key');
    return Response.json({web: {results: [{title: 'Pages', url: 'https://example.com/pages', description: 'Documentation'}]}});
  });
  assert.equal(result.provider, 'Brave Search');
  assert.equal(result.sources[0].snippet, 'Documentation');
});
