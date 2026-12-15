import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bundle, publicTrace, summarize } from '../build.mjs';
import { requireMaximumThinking, stageSubmission } from '../submission.mjs';

test('new entries must use maximum thinking for every assistant turn', () => {
  const check = (thinking, maxThinking) => requireMaximumThinking({ thinking, maxThinking });
  check('max');
  check('fixed');
  for (const native of ['xhigh', 'high', 'on']) {
    check(native, native);
    assert.throws(() => check(native, 'max'), /maximum thinking/);
    assert.throws(() => check(native), /maximum thinking/);
  }
  for (const level of ['off', 'low', 'medium', 'mixed', 'unknown']) {
    assert.throws(() => check(level, level), /maximum thinking/);
  }
  const assistant = { role: 'assistant', content: 'Answer' };
  const trace = publicTrace(JSON.stringify([
    { role: 'user', content: 'Build' }, assistant,
    { type: 'thinking_level_change', thinkingLevel: 'low' }, assistant,
  ]));
  const run = summarize(trace, { model: 'test', thinking: 'max', costUsd: 1, endedAt: '2026-01-01' });
  assert.throws(() => requireMaximumThinking(run), /maximum thinking/);
});

test('direct gallery pushes follow the same thinking rule as PRs', () => {
  // These submissions predate the rule. Pin their actual levels, not just a
  // cutoff date that a new submission could backdate.
  const historical = new Map([
    ['meridian', 'low'],
    ['opus55-layered', 'xhigh'], // PR #13 opened before maxThinking was required.
    ['q4-ora-clinical', 'off'],
    ['q4-s-clinical', 'off'],
    ['q38-q8-resumed-clinical', 'off'],
    ['inkling-q4-resumed-clinical', 'off'],
    ['inkling-nvfp4-resumed-clinical', 'off'],
  ]);
  for (const dir of readdirSync('submissions', { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const { summary } = bundle(join('submissions', dir.name, 'run.json'));
    if (historical.has(dir.name)) assert.equal(summary.thinking, historical.get(dir.name), dir.name);
    else assert.doesNotThrow(() => requireMaximumThinking(summary), dir.name);
  }
});

test('only the four new regular files from the expected PR are eligible', t => {
  const repo = mkdtempSync(join(tmpdir(), 'submission-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    ...args], { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = (...parents) => {
    git('add', '-A');
    return git('commit-tree', git('write-tree'), ...parents.flatMap(p => ['-p', p]), '-m', 'test');
  };
  const base = commit();
  const dir = join(repo, 'submissions', 'Human study #2 🐈');
  mkdirSync(dir, { recursive: true });
  for (const file of ['index.html', 'preview.png', 'run.json', 'trace.json']) writeFileSync(join(dir, file), file);
  const head = commit(base);
  const merge = commit(base, head);
  const stage = (revision, sha = head) => stageSubmission(repo, revision, sha, join(repo, 'out'));
  assert.throws(() => stage(merge, base), /head/i);
  writeFileSync(join(repo, 'build.mjs'), '');
  assert.throws(() => stage(commit(base, head)), /four/i);
  rmSync(join(repo, 'build.mjs'));
  rmSync(join(dir, 'trace.json'));
  symlinkSync('run.json', join(dir, 'trace.json'));
  assert.throws(() => stage(commit(base, head)), /regular/i);
  assert.equal(stage(merge), 'Human study #2 🐈');
});
