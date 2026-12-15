import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { build } from '../build.mjs';
import { render } from '../render.mjs';

test('the phone viewer accepts visible output and rejects blank, broken and malformed entries', async t => {
  const site = join(mkdtempSync(join(tmpdir(), 'render-')), 'site');
  t.after(() => rmSync(join(site, '..'), { recursive: true, force: true }));
  build(join(site, 'empty'), site);
  const dir = join(site, 'runs/forma-01');
  const html = source => writeFileSync(join(dir, 'entry.txt'), source);
  const check = () => render(site, 'forma-01', 1500);
  html('<html><canvas></canvas></html>');
  await assert.rejects(check, /9:16/);
  copyFileSync('submissions/sol62-max/preview.webp', join(dir, 'preview.webp'));
  await assert.rejects(check, /blank/i);
  html('<body>Broken<script>throw Error("bad entry")</script>');
  await assert.rejects(check, /error/i);
  html('<canvas></canvas><script>document.querySelector("canvas").getContext("2d").fillRect(20,20,100,90)</script>');
  await check();
});
