import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directFileName, fetchSourceFile, searchReport} from '../src/source-download.js';

test('only offers downloads for direct HTTPS file links', () => {
  assert.equal(directFileName('https://example.com/files/report%20one.pdf?version=2'), 'report one.pdf');
  for (const address of [
    'https://example.com/article', 'https://example.com/page.html', 'https://user@example.com/a.pdf',
    'https://example.com/encoded%2Fname.pdf', 'https://127.0.0.1/a.pdf', 'https://device.local/a.pdf',
    'http://example.com/file.pdf', 'javascript:alert(1)'
  ]) assert.equal(directFileName(address), null);
});

test('downloads without cookies or redirects and rejects HTML and oversized files', async () => {
  const url = 'https://example.com/report.txt';
  const file = await fetchSourceFile(url, async (_, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return new Response('report', {headers: {'Content-Type': 'text/plain'}});
  });
  assert.equal(await file.text(), 'report');
  await assert.rejects(fetchSourceFile(url, async () => new Response('<html>', {
    headers: {'Content-Type': 'text/html'}
  })), /Open the source/);
  await assert.rejects(fetchSourceFile(url, async () => new Response('big', {
    headers: {'Content-Length': '22000000'}
  })), /20 MB/);
});

test('search report includes the answer and numbered source links as text', () => {
  assert.equal(searchReport('বাংলা উত্তর', [{title: 'Docs', url: 'https://example.com', snippet: 'Details'}]),
    'বাংলা উত্তর\n\nSources\n\n1. Docs\nhttps://example.com\nDetails\n');
});
