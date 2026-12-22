import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { submissionId, bundle, LIMIT, measure, build, publicTrace, summarize } from '../build.mjs';

// Only the PNG header is needed by the bundler; production previews come from
// the Playwright renderer at a fixed 432×768 phone viewport.
function previewPng(tag = 0, width = 432, height = 768) {
  const png = Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(png, 0);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png[32] = tag;
  return png;
}

const log = [
  { type: 'session', cwd: 'private' },
  { type: 'model_change', modelId: 'example', provider: 'test' },
  { type: 'thinking_level_change', thinkingLevel: 'high' },
  { type: 'message', message: { role: 'system', content: 'private' } },
  { type: 'message', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content: 'Build the entry' } },
  { type: 'message', message: { role: 'assistant', model: 'example', content: [
    { type: 'thinking', thinking: 'private' },
    { type: 'toolCall', name: 'write', arguments: { file: 'index.html' }, id: 'a', thoughtSignature: 'private' },
  ], usage: { input: 13, output: 5, cacheRead: 20, cost: { total: 0.2, totalFromProvider: false } } } },
  { type: 'message', message: { role: 'toolResult', toolCallId: 'a', toolName: 'write', content: [
    { type: 'text', text: 'ok' }, { type: 'image', data: 'private', mimeType: 'image/png' },
  ], details: 'private' } },
  { type: 'message', timestamp: '2026-01-01T00:05:02Z', message: { role: 'assistant', model: 'example', content: 'Done',
    usage: { input: 7, output: 10, cacheRead: 40, cost: { total: 0.25 } } } },
].map(row => JSON.stringify(row)).join('\n');

test('published run URLs retain their original IDs', () => {
  assert.equal(submissionId('opus55-layered'), 'bbfa514d5d709dba0f5d5cc7');
});

test('Pi messages retain observable events, identifiers and usage, not private state', () => {
  const trace = publicTrace(log);
  assert.equal(trace.length, 6);
  assert.equal(trace[3].content[0].id, trace[4].toolCallId);
  assert.equal(trace[4].content[0].text, 'ok');
  assert.doesNotMatch(JSON.stringify(trace), /private/);
  const summary = summarize(trace, { costUsd: 1, model: 'ignored' });
  assert.deepEqual(JSON.parse(JSON.stringify(summary)), {
    model: 'example', provider: 'test', thinking: 'high', costUsd: 0.45, costSource: 'estimated',
    endedAt: '2026-01-01T00:05:02.000Z', durationMs: 302000, inputTokens: 20,
    outputTokens: 15, cacheRead: 60, events: 6, turns: 2,
  });
});

test('fallback metadata never hides incomplete usage or converts missing cost to zero', () => {
  const trace = publicTrace(JSON.stringify([{ role: 'user', content: 'Create' }, { role: 'assistant', content: 'Done' }]));
  const meta = { model: 'reported', thinking: 'max', endedAt: '2026-01-01T00:00:00Z', durationMs: 20 };
  assert.throws(() => summarize(trace, meta), /cost/);
  assert.throws(() => summarize(trace, { ...meta, costUsd: null }), /costUsd/);
  assert.equal(summarize(trace, { ...meta, costUsd: 0 }).costUsd, 0);
  const partial = publicTrace(log);
  delete partial.at(-1).usage.cost;
  assert.throws(() => summarize(partial), /incomplete/);
  assert.equal(summarize(partial, { costUsd: 2 }).costUsd, 2);
  assert.throws(() => publicTrace('[{"role":"user","content":"only prompt"}]'), /full public trace/);
});

test('optional thinking labels reflect the settings used for assistant turns', () => {
  const trace = publicTrace(log);
  const noLevel = trace.filter(event => event.type !== 'thinking_level_change');
  assert.equal(summarize(noLevel).thinking, 'unreported');
  for (const thinking of ['off', 'low', 'medium', 'adaptive', 'custom level']) {
    assert.equal(summarize(noLevel, { thinking, maxThinking: 'max' }).thinking, thinking);
  }
  for (const thinking of ['', '  ', false]) {
    assert.throws(() => summarize(noLevel, { thinking }), /metadata.thinking/);
  }
  assert.equal(summarize(noLevel, { thinking: 'None' }).thinking, 'off');
  assert.equal(summarize(noLevel, { thinking: 'XHigh' }).thinking, 'xhigh');
  assert.throws(() => publicTrace(log.replace('"thinkingLevel":"high"', '"thinkingLevel":{}')), /thinkingLevel/);
  const change = thinkingLevel => ({ type: 'thinking_level_change', thinkingLevel });
  trace.unshift(change('max'));
  trace.push(change('off'));
  assert.equal(summarize(trace, { thinking: 'max' }).thinking, 'high');
  trace.splice(-2, 0, change('low'));
  assert.equal(summarize(trace).thinking, 'mixed');
});

test('size applies only to the exact HTML bytes, not a raw length or gzip approximation', () => {
  const html = Buffer.from('<html>' + 'a'.repeat(300000));
  assert.equal(measure(html).gzipBytes, gzipSync(html, { level: 9 }).length);
  assert.equal(LIMIT, 66_067); // 64 KiB plus measured gzip variance
  assert.throws(() => measure(Buffer.from('<html>' + randomBytes(90000).toString('base64'))), /maximum/);
  assert.throws(() => measure(Buffer.from('<html><script src="other.js"></script>')), /Embed/);
  assert.throws(() => measure(Buffer.from('<html><img src="https:\/\/example.org\/photo.png">')), /Embed/);
});

test('a folder builds a gallery entry without publishing raw HTML or private data', t => {
  const root = mkdtempSync(join(tmpdir(), 'humanbench-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const src = join(root, 'submissions');
  const dir = join(src, 'Human Study #1 🐈');
  const site = join(root, 'site');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'run.json'), readFileSync('docs/example.json'));
  writeFileSync(join(dir, 'index.html'), '<html>hello</html>');
  writeFileSync(join(dir, 'trace.json'), JSON.stringify(publicTrace(log)));
  const image = previewPng(1);
  build(src, site, {}, {}, new Map([['Human Study #1 🐈', image]]));
  const page = readFileSync(join(site, 'index.html'), 'utf8');
  assert.equal(page.match(/<table>/g)?.length, 4);
  assert.doesNotMatch(page, /<textarea|id="edit"|id="reset"|class="details"/);
  const row = JSON.parse(readFileSync(join(site, 'catalog.json'))).find(r => r.title === 'Human study');
  assert.equal(row.costUsd, 0.45);
  assert.equal(row.thinking, 'high');
  assert.equal(row.preview, 'preview.png');
  const out = join(site, 'runs', row.id);
  assert.equal(JSON.parse(readFileSync(join(out, 'run.json'))).metadata.thinking, row.thinking);
  assert.deepEqual(readdirSync(out).sort(), ['entry.txt', 'preview.png', 'run.json', 'trace.json']);
  assert.equal(readFileSync(join(out, 'entry.txt'), 'utf8'), '<html>hello</html>');
  assert.deepEqual(readFileSync(join(out, 'preview.png')), image);
  const revision = { [row.id]: 'unchanged' };
  const original = readFileSync(join(dir, 'run.json'));
  rmSync(join(dir, 'run.json'));
  assert.deepEqual(build(src, site, revision, revision), [row]);
  assert.throws(() => build(src, site, revision, { [row.id]: 'changed' }), /Missing rendered preview/);
  assert.throws(() => build(src, site, revision, { [row.id]: 'changed' },
    new Map([['Human Study #1 🐈', image]])), /ENOENT/);
  writeFileSync(join(dir, 'run.json'), original);
  const refreshed = previewPng(2);
  build(src, site, revision, revision, new Map([['Human Study #1 🐈', refreshed]]));
  assert.deepEqual(readFileSync(join(out, 'preview.png')), refreshed);
  assert.throws(() => build(src, join(root, 'bad'), {}, {}, new Map([['Human Study #1 🐈', previewPng(0, 900, 900)]])), /432×768/);
  const retry = () => build(src, join(root, 'retry'), {}, {}, new Map([['Human Study #1 🐈', image]]));
  const trace = join(dir, 'trace.json');
  const clean = readFileSync(trace, 'utf8');
  const manifest = join(dir, 'run.json');
  const entry = JSON.parse(readFileSync(manifest));
  writeFileSync(trace, JSON.stringify([{ role: 'user', content: 'Build' }, { role: 'assistant', content: 'Done' }]));
  const { summary } = bundle(manifest, image);
  assert.equal(summary.thinking, 'max');
  assert.equal(summary.costSource, 'estimated');
  assert.equal(summary.costUsd, entry.metadata.costUsd);
  writeFileSync(manifest, JSON.stringify({ ...entry, metadata: { ...entry.metadata, thinking: 'xhigh', maxThinking: 'XHigh' } }));
  const native = bundle(manifest, image);
  assert.equal(native.summary.thinking, 'xhigh');
  assert.equal(native.summary.maxThinking, 'xhigh');
  assert.equal(JSON.parse(native.files.get('run.json')).metadata.maxThinking, 'xhigh');
  writeFileSync(manifest, JSON.stringify({ ...entry, metadata: { ...entry.metadata, costUsd: null } }));
  assert.throws(retry, /costUsd/);
  writeFileSync(manifest, JSON.stringify(entry));
  writeFileSync(trace, clean.replace('Build the entry', 'ghp_' + 'a'.repeat(35)));
  assert.throws(retry, /credentials in trace.json/);
  writeFileSync(trace, clean);
  writeFileSync(join(dir, 'index.html'), '<html>ghp_' + 'a'.repeat(35));
  assert.throws(retry, /credentials/);
  writeFileSync(join(dir, 'index.html'), '<html>hello</html>');
  writeFileSync(join(dir, 'preview.png'), image);
  assert.throws(retry, /three submission files/);
  rmSync(join(dir, 'preview.png'));
  writeFileSync(join(dir, 'extra'), 'oops');
  assert.throws(retry, /files/);
});

test('gallery art follows the submission revision without replacing the original preview', t => {
  const root = mkdtempSync(join(tmpdir(), 'humanbench-gallery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const src = join(root, 'submissions');
  const site = join(root, 'site');
  const dir = join(src, 'study');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'run.json'), readFileSync('docs/example.json'));
  writeFileSync(join(dir, 'index.html'), '<html>study</html>');
  writeFileSync(join(dir, 'trace.json'), JSON.stringify(publicTrace(log)));
  const id = submissionId('study');
  const figure = readdirSync('docs/figures').find(name => name.endsWith('.webp'));
  const current = { [id]: figure.slice(0, -5) };
  const previews = new Map([['study', previewPng()]]);
  const thumbnail = readFileSync(join('docs/figures', figure));
  const thumbnails = new Map([[id, thumbnail]]);
  const [row] = build(src, site, {}, current, previews, thumbnails);
  assert.equal(row.figure, `figures/${figure}`);
  assert.equal(row.preview, 'preview.png');
  assert.equal(row.thumbnail, 'preview.webp');
  const [cached] = build(src, site, current, current);
  assert.equal(cached.figure, row.figure);
  assert.equal(cached.thumbnail, row.thumbnail);

  const changed = { [id]: 'new-revision' };
  const [updated] = build(src, site, current, changed, previews, thumbnails);
  assert.equal(updated.figure, undefined);
  assert.deepEqual(readFileSync(join(site, 'runs', id, updated.thumbnail)), thumbnail);
  const [refreshed] = build(src, site, changed, changed, previews);
  assert.equal(refreshed.thumbnail, undefined);
  assert.deepEqual(readFileSync(join(site, 'runs', id, refreshed.preview)), previews.get('study'));
});

test('alternative trace envelopes, public text and token fields', () => {
  const trace = publicTrace(JSON.stringify({ conversation: [
    { from: 'human', value: 'Create' },
    { role: 'debug', content: 'private' },
    { role: 'model', parts: [{ thought: true, text: 'private' }, { text: 'Done' }],
      usage: { prompt_tokens: 8, completion_tokens: 3 } },
  ] }));
  assert.deepEqual(trace.map(event => event.content[0].text), ['Create', 'Done']);
  assert.deepEqual(trace[1].usage, { input: 8, output: 3 });
  assert.throws(() => summarize(trace, { model: 'example', costUsd: 1 }), /completion timestamp/);
  assert.equal(measure(Buffer.from('<html>' + ' '.repeat(5 * 1024 * 1024))).htmlBytes, 5242886);
});

test('public harness exports preserve calls and results across formats', () => {
  const prompt = { role: 'user', content: 'Build' };
  const call = { name: 'edit', arguments: { file: 'index.html' } };
  const results = [{ title: 'Reference', url: 'https://example.org/' }];
  const search = publicTrace(JSON.stringify([prompt, { role: 'tool_call', name: 'search' },
    { role: 'tool_result', content: results }]));
  assert.deepEqual(JSON.parse(search.at(-1).content[0].text), results);
  for (const rows of [
    [{ role: 'tool_call', ...call }, { role: 'tool_result', name: 'edit', content: 'done' }],
    [{ role: 'assistant', content: null, tool_calls: [{ id: '1', function: call }] }, { role: 'tool', tool_call_id: '1', content: 'done' }],
    [{ type: 'response_item', payload: { type: 'function_call', ...call } }, { type: 'function_call_output', output: 'done' }],
    [{ role: 'assistant', content: [{ type: 'tool_use', name: 'edit', input: call.arguments }] }, { role: 'user', content: [{ type: 'tool_result', content: 'done' }] }],
    [{ type: 'item.completed', item: { type: 'command_execution', command: 'edit', aggregated_output: 'done' } }],
  ]) {
    const trace = publicTrace(JSON.stringify({ messages: [prompt, ...rows] }));
    assert.deepEqual(trace.map(e => e.role), ['user', 'assistant', 'toolResult']);
    assert.equal(trace[1].content[0].type, 'toolCall');
    assert.equal(trace[2].content[0].text, 'done');
  }
});
