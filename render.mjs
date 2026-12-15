import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

// Exercise the actual gallery and its opaque-origin, CSP-restricted player.
// The only responses come from this in-memory allowlist. No HTTP server.
export async function render(site, id, timeout = 20_000) {
  const read = file => readFileSync(join(site, file));
  const run = JSON.parse(read('catalog.json')).find(row => row.id === id);
  assert(run, 'Missing run in catalog');
  const origin = 'https://gallery.invalid/';
  const files = new Map(['index.html', 'style.css', 'gallery.js', 'mark.svg', 'github.svg',
    'runs/' + id + '/' + run.preview, 'runs/' + id + '/entry.txt'].map(file => [origin + file, read(file)]));
  files.set(origin + 'catalog.json', JSON.stringify([run]));
  const browser = await chromium.launch({
    headless: true, chromiumSandbox: true, executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 432, height: 768 }, isMobile: true,
      serviceWorkers: 'block', acceptDownloads: false });
    let failed = false;
    page.on('pageerror', () => { failed = true; });
    page.on('crash', () => { failed = true; });
    await page.context().route('**/*', route => {
      const request = route.request();
      const body = files.get(request.url());
      if (!body || request.frame() !== page.mainFrame()) return route.abort();
      const ext = request.url().split('.').pop();
      const contentType = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
        svg: 'image/svg+xml', json: 'application/json', txt: 'text/plain' }[ext] ?? 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
      return route.fulfill({ body, contentType });
    });
    await page.goto(origin + 'index.html', { timeout: 10_000 });
    const card = page.locator('.submission img');
    const [width, height] = await card.evaluate(async img => {
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, undefined, { timeout: 5000 });
    assert(width && height && width * 16 === height * 9, 'Preview must be a decodable 9:16 image');
    await card.click({ timeout: 5000 });
    const frame = page.locator('#panel iframe');
    await frame.waitFor({ timeout: 5000 });
    const deadline = Date.now() + timeout;
    do {
      await page.waitForTimeout(750);
      const png = await frame.screenshot({ timeout: 10_000 });
      // Inspect the composited pixels from the trusted parent. This works for
      // WebGL, canvas, SVG and DOM entries, including animated ones.
      const painted = await page.evaluate(async base64 => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + base64;
        await img.decode();
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.drawImage(img, 0, 0, 72, 128);
        const pixels = ctx.getImageData(0, 0, 72, 128).data;
        return pixels.some((v, i) => Math.abs(v - pixels[i % 4]) > 4);
      }, png.toString('base64'));
      assert(!failed && page.frames()[1]?.url() === 'about:srcdoc', 'Entry has a runtime error or left the player');
      if (painted) return;
    } while (Date.now() < deadline);
    throw new Error('Entry stayed blank in the offline phone viewer');
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await render('_site', process.argv[2]);
