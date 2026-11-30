import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generate} from '../src/model.js';
import {quickStart} from '../src/quick-start.js';

test('screenshot prompt proposes a complete HTML file without inference', () => {
  const prompt = 'amake hello world page create kore dao';
  const first = quickStart(prompt, [], null);
  assert.equal(first.files[0].path, 'index.html');
  assert.match(first.answer, /[\p{Script=Bengali}]/u);
  assert.match(quickStart('Create a Hello World page', [], null).answer, /^Proposed/);
  assert.match(first.files[0].content, /<h1>Hello, World!<\/h1>/);
  assert.equal(quickStart(prompt, ['index.html', 'hello-world.html'], null).files[0].path, 'hello-world-2.html');
  assert.equal(quickStart(prompt, [], {path: 'index.html'}), null);
  assert.equal(quickStart(prompt + ' with a Python backend', [], null), null);
});

const context = {prompt: 'Create a tiny Python script', guidance: [], history: [], paths: [], file: null};
function mockModel(parts, reason) {
  return {chat: {completions: {async *create(request) {
    assert.equal(request.stream, true);
    for (const content of parts) yield {choices: [{delta: {content}, finish_reason: null}]};
    yield {choices: [{delta: {}, finish_reason: reason}]};
  }}}};
}
test('streams progress and emits a complete, parsed file proposal', async () => {
  const lengths = [];
  const result = await generate(mockModel(['{"files":[{"path":"hello.py",', '"content":"print(1)"}],"answer":"Done"}'], 'stop'),
    context, length => lengths.push(length));
  assert.deepEqual(result.files, [{path: 'hello.py', content: 'print(1)'}]);
  assert.ok(lengths[0] < lengths[1]);
});
test('aborted and truncated generations never emit a partial file', async () => {
  assert.equal(await generate(mockModel(['{"files":'], 'abort'), context, () => {}), null);
  await assert.rejects(generate(mockModel(['{"files":'], 'length'), context, () => {}), /incomplete/);
});

test('Bengali landing page request and its English suggestion return complete localized HTML', () => {
  const bangla = 'একটি সাধারণ HTML ল্যান্ডিং পেজ বানাও';
  const result = quickStart(bangla, [], null);
  assert.equal(result.files[0].path, 'index.html');
  assert.match(result.files[0].content, /<html lang="bn">[\s\S]*<style>[\s\S]*<h1>আপনার পরের আইডিয়ার জন্য একটি জায়গা<\/h1>[\s\S]*<\/html>/);
  const english = quickStart('Create a simple HTML landing page', ['index.html'], null);
  assert.equal(english.files[0].path, 'landing-page.html');
  assert.match(english.files[0].content, /<html lang="en">[\s\S]*A home for your next idea/);
  assert.doesNotMatch(english.files[0].content, /[\p{Script=Bengali}]/u);
  assert.equal(quickStart(bangla + ' এবং পেমেন্ট যোগ করো', [], null), null);
});

test('demo product sales page works with Bengali and English prompts without a model', () => {
  const prompt = 'আমাকে একটা ডেমো প্রডাক্ট এর সেলস পেজ তৈরী করে দাও';
  const result = quickStart(prompt, [], null);
  assert.equal(result.files[0].path, 'index.html');
  assert.match(result.files[0].content, /<h1>কাজের টেবিলে আরামদায়ক আলো<\/h1>/);
  assert.match(result.files[0].content, /৳২,৪৯০/);
  assert.equal(quickStart('Create a sales page for a demo product', ['index.html'], null).files[0].path, 'sales-page.html');
  assert.equal(quickStart(prompt + ' এবং পেমেন্ট যোগ করো', [], null), null);
});
