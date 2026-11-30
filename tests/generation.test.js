import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateProposal, MODEL} from '../lib/generation.js';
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

const context = {prompt: 'একটি ছোট পাইথন প্রোগ্রাম লেখো', existingPaths: ['existing.py'], projectFiles: []};

test('Cloud AI proposes complete files and protects unselected project files', async () => {
  const ai = {async run(model, request) {
    assert.equal(model, MODEL);
    assert.equal(request.response_format.type, 'json_object');
    assert.match(request.messages[1].content, /পাইথন/);
    return {response: JSON.stringify({answer: 'কোড তৈরি করেছি।', files: [
      {path: 'hello.py', content: 'print(1)'}, {path: 'existing.py', content: 'print(2)'}
    ]})};
  }};
  assert.deepEqual(await generateProposal(ai, context), {
    answer: 'কোড তৈরি করেছি।', files: [{path: 'hello.py', content: 'print(1)'}], skippedFiles: 1
  });
});

test('model can propose coordinated edits and the server attaches the versions it read', async () => {
  const projectFiles = [
    {path: 'index.html', content: '<h1>Before</h1>', version: 'html-v1'},
    {path: 'styles/site.css', content: 'h1 { color: red }', version: 'css-v1'}
  ];
  const edits = [
    {path: 'index.html', content: '<link rel="stylesheet" href="styles/site.css"><h1>After</h1>'},
    {path: 'styles/site.css', content: 'h1 { color: blue }'}
  ];
  const ai = {async run(model, request) {
    const input = JSON.parse(request.messages[1].content);
    assert.deepEqual(input.projectFiles, projectFiles.map(({path, content}) => ({path, content})));
    return {response: {answer: 'Updated the page and styles.', files: edits}};
  }};
  const result = await generateProposal(ai, {prompt: 'Update the page and styles', projectFiles,
    existingPaths: projectFiles.map(file => file.path)});
  assert.deepEqual(result.files, edits.map((file, index) => ({
    ...file, baseVersion: projectFiles[index].version, before: projectFiles[index].content
  })));
});

test('Cloud AI rejects malformed, truncated, and unsafe file proposals', async () => {
  await assert.rejects(generateProposal({run: async () => ({response: '{"files":'})}, context));
  await assert.rejects(generateProposal({run: async () => ({choices: [{finish_reason: 'length'}]})}, context), /Incomplete/);
  await assert.rejects(generateProposal({run: async () => ({response: {
    files: [{path: '../outside.py', content: 'print(1)'}], answer: 'Done'
  }})}, context), /Invalid proposed file/);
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

test('retries one benign website request when the model reports completion without any files', async () => {
  const models = [];
  const result = await generateProposal({async run(model, request) {
    models.push(model);
    if (models.length === 1) return {response: {outcome: 'answer', answer: 'Created the site.', files: []}};
    assert.match(request.messages[0].content, /previous answer returned no usable files/);
    return {response: {outcome: 'files', answer: 'Created the page.', files: [{path: 'index.html', content: '<h1>Site</h1>'}]}};
  }}, {...context, prompt: 'আমাকে একটি পোর্টফোলিও ওয়েবসাইট তৈরি করে দাও'});
  assert.deepEqual(models, [MODEL, MODEL]);
  assert.equal(result.files[0].path, 'index.html');
});

test('uses the fallback for provider errors without claiming completion if no files are returned', async () => {
  const models = [];
  const result = await generateProposal({async run(model) {
    models.push(model);
    if (models.length === 1) throw new Error('Model unavailable');
    return {response: {outcome: 'answer', answer: 'Created the site.', files: []}};
  }}, {...context, prompt: 'Build a website'});
  assert.equal(models.length, 2);
  assert.match(models[1], /llama-3\.1-8b-instruct-fp8/);
  assert.equal(result.answer, '');
});

test('a refusal or rate limit is returned without invoking another model', async () => {
  let calls = 0;
  const request = {...context, prompt: 'Build a website'};
  const result = await generateProposal({async run() {
    calls++;
    return {choices: [{finish_reason: 'content_filter'}]};
  }}, request);
  assert.equal(calls, 1);
  assert.match(result.answer, /can't help/);
  assert.deepEqual(result.files, []);
  await assert.rejects(generateProposal({async run() {
    calls++;
    throw Object.assign(new Error('Capacity'), {status: 429});
  }}, request), /Capacity/);
  assert.equal(calls, 2);
});


test('a plain-text refusal is preserved without falling back', async () => {
  let calls = 0;
  const result = await generateProposal({async run() {
    calls++;
    return {response: 'I cannot help with that request.'};
  }}, {...context, prompt: 'Build a website'});
  assert.equal(calls, 1);
  assert.equal(result.answer, 'I cannot help with that request.');
  assert.deepEqual(result.files, []);
});
