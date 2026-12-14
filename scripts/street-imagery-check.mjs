/** Run against the local app with CHROME_PATH. The test uses deterministic tile responses. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', serviceWorkers: 'block' });
  const hits = [];
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  // Existing tile image providers are tested with an SVG fixture, without needing Internet during CI.
  await p.route('**/*', async (route) => {
    const r = new URL(route.request().url());
    if (r.origin === url.origin) return route.continue();
    if (r.hostname === 'server.arcgisonline.com') {
      hits.push(r.pathname);
      return route.fulfill({
        status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
        body: '<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg"><rect width="256" height="256" fill="#347f67"/></svg>',
      });
    }
    return route.abort();
  });
  await p.addInitScript(() => {
    const tasks = new Map();
    let id = 0;
    window.requestAnimationFrame = (fn) => { tasks.set(++id, fn); return id; };
    window.cancelAnimationFrame = (key) => tasks.delete(key);
  });
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#models-select option'), null, { timeout: 25_000, polling: 120 });
  await p.evaluate(() => document.getElementById('surface-open').click());
  await p.waitForFunction(() => document.querySelector('#surface-viewport img'), null, { polling: 100 });
  assert.match(await p.locator('#surface-scale').textContent(), /103\.8545°.*z16/);
  assert(hits.some((path) => /World_Imagery\/MapServer\/tile\/16\//.test(path)));
  const layout = await p.locator('#surface-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 2);
  assert(layout, 'The imagery dialog should not overflow a phone viewport');
  await p.evaluate(() => { document.getElementById('surface-closer').click(); document.getElementById('surface-closer').click(); });
  const expected = await p.locator('#surface-scale').textContent();
  assert.match(expected, /z18.*0\.6/);
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[src*="/tile/18/"]'), null, { polling: 100 });
  await p.evaluate(() => {
    const input = document.getElementById('surface-labels');
    input.checked = true;
    input.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport .surface-reference'), null, { polling: 100 });
  assert(hits.some((path) => /World_Transportation/.test(path)));
  await p.evaluate(() => document.getElementById('surface-viewport').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  await p.waitForFunction((previous) => document.getElementById('surface-scale').textContent !== previous, expected, { polling: 100 });
  await p.keyboard.press('Escape');
  assert(await p.locator('#surface-dialog').isHidden());
  assert.deepEqual(errors, []);
  console.log('Street imagery opens on mobile, reaches z18, loads reference overlays, pans and closes.');
} finally { await b.close(); }
