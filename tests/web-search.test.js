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

test('image lookup recognizes the reported Bengali prompt and keeps coding requests separate', async () => {
  const {imageSearchQuery} = await import('../lib/image-query.js');
  assert.deepEqual(imageSearchQuery('অনলাইন থেকে ইমেজ খুজে দাও'),
    {query: 'nature landscape', example: true});
  assert.deepEqual(imageSearchQuery('ফুলের ছবি খুঁজে দাও'), {query: 'flowers', example: false});
  assert.deepEqual(imageSearchQuery('আনপ্লাশ থেকে লাল গোলাপের ফ্রি ছবি খুঁজে দাও'), {query: 'red roses', example: false});
  assert.deepEqual(imageSearchQuery('Find photos of mountain lakes online'), {query: 'mountain lakes', example: false});
  assert.equal(imageSearchQuery('ছবি ডাউনলোড করার পাইথন স্ক্রিপ্ট তৈরি করো'), null);
});

test('Commons search preserves original image and thumbnail URLs and rejects unrelated media hosts', async () => {
  const {searchImages, sanitizeSources} = await import('../lib/web-search.js');
  const original = 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg';
  const thumbnail = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a9/Example.jpg/320px-Example.jpg';
  const result = await searchImages('flowers', async url => {
    if (url.hostname === 'api.openverse.org') return new Response(null, {status: 503});
    assert.equal(url.hostname, 'commons.wikimedia.org');
    assert.equal(url.searchParams.get('gsrsearch'), 'flowers filetype:bitmap');
    return Response.json({query: {pages: [{title: 'File:Example.jpg', index: 1,
      imageinfo: [{url: original, thumburl: thumbnail}]}]}});
  });
  assert.equal(result.fetched, true);
  assert.equal(result.sources[0].downloadUrl, original);
  assert.equal(result.sources[0].thumbnail, thumbnail);
  assert.equal(sanitizeSources([{title: 'Unsafe', url: original, thumbnail: 'https://example.com/pixel.png'}])[0].thumbnail, undefined);
  const unavailable = await searchImages('flowers', async () => new Response(null, {status: 503}));
  assert.equal(unavailable.fetched, false);
  assert.deepEqual(unavailable.sources.map(source => new URL(source.url).hostname),
    ['www.pexels.com', 'unsplash.com', 'commons.wikimedia.org']);
});


test('Openverse provides licensed direct images without an API key and includes public stock searches', async () => {
  const {searchImages} = await import('../lib/web-search.js');
  const image = 'https://live.staticflickr.com/1234/example.jpg';
  const result = await searchImages('red roses', async (url, options) => {
    assert.equal(url.origin, 'https://api.openverse.org');
    assert.equal(url.searchParams.get('q'), 'red roses');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({results: [{
      title: 'Garden roses', foreign_landing_url: 'https://www.flickr.com/photos/example',
      creator: 'Example photographer', license: 'by', url: image
    }]});
  });
  assert.equal(result.fetched, true);
  assert.equal(result.sources[0].downloadUrl, image);
  assert.equal(result.sources[0].snippet, 'Example photographer · BY · Openverse');
  assert.equal(result.sources[1].url, 'https://www.pexels.com/search/red%20roses/');
  assert.equal(result.sources[2].url, 'https://unsplash.com/s/photos/red-roses');
});
