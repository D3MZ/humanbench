import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

// Match the gallery player exactly so every entry renders under the same
// opaque-origin iframe, CSP, phone viewport and offline network policy.
const POLICY = (() => {
  const gallery = readFileSync(new URL('./docs/gallery.js', import.meta.url), 'utf8');
  const match = /const policy = "([^"]+)"/.exec(gallery);
  if (!match) throw new Error('Could not read the gallery player policy');
  return match[1];
})();

export const VIEWPORT = Object.freeze({ width: 432, height: 768 });
const WAIT_MS = 4000;

const document = html =>
  '<!doctype html><meta http-equiv="Content-Security-Policy" content="' +
  POLICY + '">' + html.replace(/^\s*<!doctype html>/i, '');

export class PreviewRenderer {
  static async open() {
    const browser = await chromium.launch({
      headless: true,
      chromiumSandbox: true,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
      args: [
        '--disable-background-networking',
        '--enable-unsafe-swiftshader',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      ],
    });
    return new PreviewRenderer(browser);
  }

  constructor(browser) {
    this.browser = browser;
  }

  // Only the gallery grid uses lossy images. Keep the original PNG for inspection.
  async thumbnail(png) {
    this.encoder ??= await this.browser.newPage({ offline: true });
    const encoded = await this.encoder.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', .86);
    }, png.toString('base64'));
    if (!encoded.startsWith('data:image/webp;base64,')) throw new Error('Could not encode WebP preview');
    return Buffer.from(encoded.split(',')[1], 'base64');
  }

  async render(html, { wait = WAIT_MS } = {}) {
    const context = await this.browser.newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      acceptDownloads: false,
      serviceWorkers: 'block',
      offline: true,
    });
    const page = await context.newPage();
    try {
      page.setDefaultTimeout(8000);
      page.on('dialog', dialog => dialog.dismiss().catch(() => {}));
      await context.route('**/*', route => route.abort());
      await page.setContent(
        '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<body style="margin:0"><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" ' +
        'style="border:0;display:block;width:100vw;height:100vh"></iframe>',
      );
      const frame = page.locator('iframe');
      await frame.evaluate(async (element, source) => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        element.getBoundingClientRect();
        element.srcdoc = source;
      }, document(html));
      const deadline = Date.now() + 30_000;
      let child;
      while (Date.now() < deadline) {
        child = page.frames().find(candidate => candidate !== page.mainFrame() && candidate.url() === 'about:srcdoc');
        if (child) break;
        await page.waitForTimeout(50);
      }
      if (!child) throw new Error('Entry stayed on about:blank');
      await page.waitForTimeout(wait);
      if (child.url() !== 'about:srcdoc' || page.frames().some(candidate => candidate !== page.mainFrame() && candidate !== child && candidate.url() !== 'about:blank')) {
        throw new Error('Navigation outside player');
      }
      return await page.screenshot({ type: 'png', timeout: 180_000 });
    } finally {
      await context.close();
    }
  }

  async close() {
    await this.browser.close();
  }
}

export async function renderPreview(html, options) {
  const renderer = await PreviewRenderer.open();
  try {
    return await renderer.render(html, options);
  } finally {
    await renderer.close();
  }
}
