import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, submissionId } from './build.mjs';

// Read blobs from GitHub's proposed merge without checking out the fork or
// running its build scripts, filters, dependencies or workflow definitions.
export function stageSubmission(repo, merge, head, destination) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 128 * 1024 * 1024 });
  assert.equal(git('rev-parse', merge + '^2').toString().trim(), head, 'PR head changed');
  const diff = git('diff', '--raw', '--no-abbrev', '--no-renames', '-z', merge + '^1', merge, '--');
  const parts = new TextDecoder('utf-8', { fatal: true }).decode(diff).split('\0');
  // Each record has two NUL-terminated fields, the raw header and path.
  assert(parts.pop() === '' && parts.length === 8, 'Submit exactly four new files');
  const files = [];
  for (let i = 0; i < parts.length; i += 2) {
    const [, mode, , oid, status] = parts[i].split(' ');
    assert(status === 'A' && /^100(644|755)$/.test(mode), 'Only new regular files are allowed');
    const match = /^submissions\/([^/]+)\/(index\.html|preview\.(?:png|webp|jpg)|run\.json|trace\.json)$/.exec(parts[i + 1]);
    assert(match && !['.', '..'].includes(match[1]), 'Unexpected submission path');
    const [, folder, name] = match;
    assert(!files.length || folder === files[0].folder, 'Submit one run per PR');
    files.push({ folder, name, oid });
  }
  const folder = files[0].folder;
  mkdirSync(destination, { recursive: true });
  const dir = join(destination, folder);
  mkdirSync(dir); // Never add to or overwrite an existing submission.
  for (const { name, oid } of files) writeFileSync(join(dir, name), git('cat-file', 'blob', oid), { flag: 'wx' });
  return folder;
}

// Apply the entry rule only to the proposed run. Historical baselines must
// remain readable with their actual settings. The trace takes precedence over
// the submitted label, including when different turns used different levels.
export function requireMaximumThinking({ thinking, maxThinking }) {
  const maximum = maxThinking ?? (thinking === 'fixed' ? 'fixed' : 'max');
  assert(['max', 'xhigh', 'high', 'on', 'fixed'].includes(thinking) && thinking === maximum,
    'Run every turn at maximum thinking before submitting. For a different native maximum (xhigh, high or on), set metadata.maxThinking to that level.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = stageSubmission('.', 'refs/check/merge', process.argv[2], 'submissions');
  const id = submissionId(folder);
  const catalog = build('submissions', '_site');
  requireMaximumThinking(catalog.find(run => run.id === id));
  console.log(id);
}
