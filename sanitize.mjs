import { readdirSync, readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { publicTrace } from './build.mjs';
import { clean } from './privacy.mjs';

// Use the same observable event allowlist as the gallery. Never execute entries.
const check = process.argv.includes('--check');
let changed = 0;
for (const dir of readdirSync('submissions', { withFileTypes: true })) {
  if (dir.name === '.DS_Store') continue;
  if (!dir.isDirectory()) throw Error('Expected submission directory');
  const folder = join('submissions', dir.name);
  for (const file of readdirSync(folder)) {
    if (!lstatSync(join(folder, file)).isFile()) throw Error('Expected regular submission file');
  }
  const path = join(folder, 'run.json');
  const run = readFileSync(path, 'utf8');
  const data = JSON.parse(run);
  const sanitized = clean(data);
  if (JSON.stringify(data) !== JSON.stringify(sanitized)) {
    if (!check) writeFileSync(path, JSON.stringify(sanitized, null, 2) + '\n');
    changed++;
  }
  const trace = join(folder, 'trace.json');
  const original = readFileSync(trace, 'utf8');
  const output = JSON.stringify(publicTrace(original, data.metadata?.prompt), null, 2) + '\n';
  if (original !== output && original !== JSON.stringify(JSON.parse(output))) {
    if (!check) writeFileSync(trace, output);
    changed++;
  }
}
console.log('Sanitized %d submission files', changed);
if (changed && check) process.exitCode = 1;
