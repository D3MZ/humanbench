import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { bundle, LIMIT, measure, prepare, publicTrace, publish, summarize } from '../docs/submit.mjs';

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

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'humanbench-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = JSON.parse(readFileSync('docs/example.json'));
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run));
  writeFileSync(join(dir, run.trace), log);
  writeFileSync(join(dir, run.entry), '<!doctype html><script>document.title = "Ready";</script>');
  writeFileSync(join(dir, run.preview), Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64'));
  return prepare(join(dir, 'run.json'), join(dir, 'prepared'));
}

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
  const meta = { model: 'reported', endedAt: '2026-01-01T00:00:00Z', durationMs: 20 };
  assert.throws(() => summarize(trace, meta), /cost/);
  assert.equal(summarize(trace, { ...meta, costUsd: null }).costSource, 'unknown');
  assert.equal(summarize(trace, { ...meta, costUsd: 0 }).costUsd, 0);
  const partial = publicTrace(log);
  delete partial.at(-1).usage.cost;
  assert.throws(() => summarize(partial), /incomplete/);
  assert.equal(summarize(partial, { costUsd: 2 }).costUsd, 2);
  assert.throws(() => publicTrace('[{"role":"user","content":"only prompt"}]'), /full public trace/);
});

test('size applies only to the exact HTML bytes, not a raw length or gzip approximation', () => {
  const html = Buffer.from('<html>' + 'a'.repeat(300000));
  assert.equal(measure(html).gzipBytes, gzipSync(html, { level: 9 }).length);
  assert.equal(LIMIT, 65536);
  assert.throws(() => measure(Buffer.from('<html>' + randomBytes(90000).toString('base64'))), /maximum/);
  assert.throws(() => measure(Buffer.from('<html><script src="other.js"></script>')), /Embed/);
  assert.throws(() => measure(Buffer.from('<html><img src="https:\/\/example.org\/photo.png">')), /Embed/);
});

test('preparation is reproducible, and publication is confined to a new PR branch', async t => {
  const { folder, summary } = fixture(t);
  const { files, summary: rechecked } = bundle(join(folder, 'run.json'), true);
  assert.deepEqual(rechecked, summary);
  for (const [name, bytes] of files) assert.deepEqual(readFileSync(join(folder, name)), bytes);
  writeFileSync(join(folder, 'private.key'), 'not a deliverable');
  const calls = [];
  const api = async (path, body) => {
    calls.push({ path, body });
    if (path.endsWith('/commits/main')) return { sha: 'head', commit: { tree: { sha: 'base' } } };
    if (path.endsWith('catalog.json?ref=head')) return { content: Buffer.from('[]').toString('base64') };
    if (path === 'D3MZ/humanbench') return { permissions: { push: false } };
    if (path.endsWith('/forks')) return { full_name: 'author/humanbench', owner: { login: 'author' } };
    if (path.endsWith('/pulls')) return { html_url: 'public-pr' };
    return { sha: 'hash' };
  };
  assert.equal(await publish(folder, api), 'public-pr');
  const tree = calls.find(call => call.path.endsWith('/git/trees')).body;
  assert.equal(tree.base_tree, 'base');
  assert.deepEqual(tree.tree.map(change => change.path).sort(), [
    'docs/catalog.json', 'docs/runs/my-run/entry.txt', 'docs/runs/my-run/preview.webp',
    'docs/runs/my-run/run.json', 'docs/runs/my-run/trace.json',
  ]);
  assert.ok(calls.filter(call => call.path.includes('/git/') && call.body).every(call => call.path.startsWith('author/')));
  assert.match(calls.at(-1).body.head, /^author:runs\/my-run-/);
  assert.equal(calls.at(-1).body.base, 'main');
});

test('rejects paths outside the reviewed bundle and obvious leaked credentials before upload', async t => {
  const { folder } = fixture(t);
  const path = join(folder, 'run.json');
  const run = JSON.parse(readFileSync(path));
  const fail = () => assert.fail('no network expected');
  writeFileSync(path, JSON.stringify({ ...run, entry: '../human.html' }));
  await assert.rejects(publish(folder, fail), /prepared bundle/);
  writeFileSync(path, JSON.stringify({ ...run, description: 'ghp_' + 'a'.repeat(35) }));
  await assert.rejects(publish(folder, fail), /credentials/);
});

test('published catalog matches each prepared run byte for byte', () => {
  const catalog = JSON.parse(readFileSync('docs/catalog.json'));
  const ids = catalog.map(row => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const row of catalog) {
    assert.match(row.id, /^[a-z0-9][a-z0-9-]{0,62}$/);
    const dir = join('docs/runs', row.id);
    const { files, summary } = bundle(join(dir, 'run.json'), true);
    assert.deepEqual(row, JSON.parse(JSON.stringify(summary)));
    assert.deepEqual(readdirSync(dir).sort(), [...files.keys()].sort());
    for (const [name, bytes] of files) assert.deepEqual(readFileSync(join(dir, name)), bytes);
  }
});
