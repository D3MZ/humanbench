import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import test from 'node:test';
import { build } from '../build.mjs';
import { render } from '../render.mjs';

test('long model names cannot push the thinking level off phone previews', async t => {
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 680 }, serviceWorkers: 'block' });
  const catalog = ['off', 'max', 'xhigh'].map(thinking => ({
    id: thinking, thinking, maxThinking: thinking === 'xhigh' ? thinking : undefined,
    model: 'Long model name with quantization '.repeat(4), title: 'Study',
    preview: 'preview.webp', gzipBytes: 128, endedAt: '2026-01-01T00:00:00Z',
  }));
  await page.route('**/*', route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (file === 'catalog.json') return route.fulfill({ json: catalog });
    if (file.endsWith('/preview.webp')) return route.fulfill({ path: 'submissions/sol62-max/preview.webp' });
    if (['index.html', 'gallery.js', 'style.css'].includes(file)) return route.fulfill({ path: join('docs', file) });
    return route.abort();
  });
  await page.goto('https://gallery.invalid/index.html');
  const labels = page.locator('.preview .thinking');
  await labels.first().waitFor({ timeout: 5000 });
  assert.deepEqual(await labels.allInnerTexts(), ['Thinking: Off', 'Thinking: Max', 'Thinking: Max (XHigh)']);
  assert(await labels.evaluateAll(nodes => nodes.every(node => {
    const label = node.getBoundingClientRect();
    const image = node.closest('.preview').getBoundingClientRect();
    return label.width && label.height && label.left >= image.left && label.right <= image.right &&
      label.top >= image.top && label.bottom <= image.bottom && node.scrollWidth <= node.clientWidth;
  })));
});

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
