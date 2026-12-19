import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stageSubmission } from '../submission.mjs';

test('only the three new regular files from the expected PR are eligible', t => {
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
  for (const file of ['index.html', 'run.json', 'trace.json']) writeFileSync(join(dir, file), file);
  const head = commit(base);
  const merge = commit(base, head);
  const stage = (revision, sha = head) => stageSubmission(repo, revision, sha, join(repo, 'out'));
  assert.throws(() => stage(merge, base), /head/i);
  writeFileSync(join(repo, 'build.mjs'), '');
  assert.throws(() => stage(commit(base, head)), /three/i);
  rmSync(join(repo, 'build.mjs'));
  rmSync(join(dir, 'trace.json'));
  symlinkSync('run.json', join(dir, 'trace.json'));
  assert.throws(() => stage(commit(base, head)), /regular/i);
  assert.equal(stage(merge), 'Human study #2 🐈');
});

test('entries identical to an existing submission are rejected', t => {
  const repo = mkdtempSync(join(tmpdir(), 'submission-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    ...args], { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = (...parents) => {
    git('add', '-A');
    return git('commit-tree', git('write-tree'), ...parents.flatMap(p => ['-p', p]), '-m', 'test');
  };
  const existing = join(repo, 'submissions', 'existing');
  mkdirSync(existing, { recursive: true });
  for (const file of ['index.html', 'run.json', 'trace.json']) writeFileSync(join(existing, file), `existing ${file}`);
  const base = commit();
  const copy = join(repo, 'submissions', 'copy');
  mkdirSync(copy);
  writeFileSync(join(copy, 'index.html'), 'existing index.html');
  writeFileSync(join(copy, 'run.json'), 'new run.json');
  writeFileSync(join(copy, 'trace.json'), 'new trace.json');
  const head = commit(base);
  const merge = commit(base, head);
  assert.throws(() => stageSubmission(repo, merge, head, join(repo, 'out')),
    /identical to existing submission existing/);
});
