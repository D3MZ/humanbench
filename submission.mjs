import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from './build.mjs';
import { PreviewRenderer } from './render.mjs';

// Read blobs from GitHub's proposed merge without checking out the fork or
// running its build scripts, filters, dependencies or workflow definitions.
export function stageSubmission(repo, merge, head, destination) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: Infinity });
  assert.equal(git('rev-parse', merge + '^2').toString().trim(), head, 'PR head changed');
  const diff = git('diff', '--raw', '--no-abbrev', '--no-renames', '-z', merge + '^1', merge, '--');
  const parts = new TextDecoder('utf-8', { fatal: true }).decode(diff).split('\0');
  // Each record has two NUL-terminated fields, the raw header and path.
  assert(parts.pop() === '' && parts.length === 6, 'Submit exactly three new files');
  const files = [];
  for (let i = 0; i < parts.length; i += 2) {
    const [, mode, , oid, status] = parts[i].split(' ');
    assert(status === 'A' && /^100(644|755)$/.test(mode), 'Only new regular files are allowed');
    const match = /^submissions\/([^/]+)\/(index\.html|run\.json|trace\.json)$/.exec(parts[i + 1]);
    assert(match && !['.', '..'].includes(match[1]), 'Unexpected submission path');
    const [, folder, name] = match;
    assert(!files.length || folder === files[0].folder, 'Submit one run per PR');
    files.push({ folder, name, oid });
  }
  const folder = files[0].folder;
  const indexOid = files.find(({ name }) => name === 'index.html').oid;
  const existing = git('ls-tree', '-r', '-z', merge + '^1', '--', 'submissions').toString('utf8');
  for (const record of existing.split('\0')) {
    if (!record) continue;
    const [meta, path] = record.split('\t');
    const [, type, oid] = meta.split(' ');
    const match = /^submissions\/([^/]+)\/index\.html$/.exec(path);
    assert(!(type === 'blob' && match && oid === indexOid),
      `Entry is identical to existing submission ${match?.[1]}`);
  }
  mkdirSync(destination, { recursive: true });
  const dir = join(destination, folder);
  mkdirSync(dir); // Never add to or overwrite an existing submission.
  for (const { name, oid } of files) writeFileSync(join(dir, name), git('cat-file', 'blob', oid), { flag: 'wx' });
  return folder;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = stageSubmission('.', 'refs/check/merge', process.argv[2], 'submissions');
  const renderer = await PreviewRenderer.open();
  try {
    const html = readFileSync(join('submissions', folder, 'index.html'), 'utf8');
    const preview = await renderer.render(html);
    bundle(join('submissions', folder, 'run.json'), preview);
  } finally {
    await renderer.close();
  }
}
