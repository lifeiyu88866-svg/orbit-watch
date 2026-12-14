/** Run against the local app with CHROME_PATH. The test uses deterministic tile responses. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-CN', serviceWorkers: 'block' });
  let release17, release18;
  const slow17 = new Promise(resolve => { release17 = resolve; });
  const slow18 = new Promise(resolve => { release18 = resolve; });
  const hits = [];
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  // Existing tile image providers are tested with an SVG fixture, without needing Internet during CI.
  await p.route('**/*', async (route) => {
    const r = new URL(route.request().url());
    if (r.origin === url.origin) return route.continue();
    if (r.hostname === 'server.arcgisonline.com' || r.hostname === 'service.pdok.nl') {
      hits.push(r.pathname);
      if (r.pathname.includes('/tile/17/') && !r.pathname.endsWith('/65067/103348')) await slow17;
      if (r.pathname.includes('/tile/18/')) await slow18;
      if (r.pathname.endsWith('/World_Imagery/MapServer/tile/19/260269/413393')) return route.fulfill({status:404,body:''});
      return route.fulfill({
        status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
        body: '<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg"><rect width="256" height="256" fill="#347f67"/></svg>',
      });
    }
    return route.abort();
  });
  await p.addInitScript(() => {
    // Record the actual source and crop without reading cross-origin pixels.
    window.parentDraws = new WeakMap();
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      drawImage.call(this, image, ...args);
      if (this.canvas.classList.contains('surface-fallback-tile')) {
        window.parentDraws.set(this.canvas, [image.src, ...args]);
      }
    };
    const tasks = new Map();
    let id = 0;
    window.requestAnimationFrame = (fn) => { tasks.set(++id, fn); return id; };
    window.cancelAnimationFrame = (key) => tasks.delete(key);
  });
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('#models-select option'), null, { timeout: 25_000, polling: 120 });
  await p.locator('#surface-open').tap();
  await p.waitForFunction(() => document.querySelectorAll('#surface-viewport img').length === 6, null, { polling: 100 });
  assert.match(await p.locator('#surface-scale').textContent(), /103\.8545°.*z16/);
  assert(hits.some((path) => /World_Imagery\/MapServer\/tile\/16\//.test(path)));
  const layout = await p.locator('#surface-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 2);
  assert(layout, 'The imagery dialog should not overflow a phone viewport');
  // Reconstruct each full source tile's bounds from its on-screen crop.
  const checkGrid = async (z, native) => {
    const grid = await p.locator('#surface-viewport').evaluate((view, zoom) => {
      const rect = view.getBoundingClientRect();
      const extent = 256 * 2 ** zoom;
      const left = rect.left + view.clientWidth / 2 - (103.8545 + 180) / 360 * extent;
      const top = rect.top + view.clientHeight / 2 - (1 - Math.asinh(Math.tan(1.2868 * Math.PI / 180)) / Math.PI) / 2 * extent;
      const cells = new Set();
      let exact = 0;
      for (const tile of view.querySelectorAll('.surface-world [data-imagery-source]')) {
        const [src, dx, dy, w, h] = window.parentDraws.get(tile) ?? [tile.src, 0, 0, 256, 256];
        const [level, y, x] = new URL(src).pathname.split('/').slice(-3).map(Number);
        const size = 256 * 2 ** (zoom - level);
        const cell = tile.getBoundingClientRect();
        const scale = cell.width / tile.width;
        if (cell.width !== 256 || cell.height !== 256 || w * scale !== size || h * scale !== size ||
            Math.abs(cell.left + dx * scale - left - x * size) > .1 ||
            Math.abs(cell.top + dy * scale - top - y * size) > .1) throw Error('Misplaced imagery: ' + src);
        cells.add([cell.left, cell.top].join(','));
        if (level === zoom) exact++;
      }
      return { cells: cells.size, exact };
    }, z);
    assert.deepEqual(grid, { cells: 6, exact: native }, `Visible Singapore tiles at z${z}`);
  };
  const closer = p.locator('#surface-closer');
  await closer.tap();
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[src*="/tile/17/"]'), null, { polling: 50 });
  await checkGrid(17, 1);
  assert.match(await p.locator('#surface-status').textContent(), /5 块使用较低清晰度/);
  assert.match(await p.locator('#surface-credit').textContent(), /Esri World Imagery/);
  await closer.tap();
  await checkGrid(18, 0);
  release17();
  release18();
  await p.waitForFunction(() => !document.querySelector('#surface-status').textContent, null, { polling: 50 });
  await checkGrid(18, 6);
  assert.equal(hits.filter(path => path.includes('/tile/16/')).length, 6, 'Parents were reused without refetching');
  await closer.tap();
  const expected = await p.locator('#surface-scale').textContent();
  assert.match(expected, /z19.*0\.3/);
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[src*="/tile/19/"]'), null, { polling: 100 });
  await p.waitForFunction(() => document.getElementById('surface-status').textContent === '1 块使用较低清晰度的底图', null, { polling: 100 });
  assert.match(await p.locator('#surface-viewport .surface-fallback-tile').evaluate(tile => window.parentDraws.get(tile)[0]), /\/tile\/18\//);
  await checkGrid(19, 5);
  assert.equal(hits.length, new Set(hits).size, 'No tile URL should be fetched twice across zooms');
  await p.evaluate(() => {
    const input = document.getElementById('surface-labels');
    input.checked = true;
    input.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport .surface-reference'), null, { polling: 100 });
  assert(hits.some((path) => /World_Transportation/.test(path)));
  await p.evaluate(() => document.getElementById('surface-viewport').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  await p.waitForFunction((previous) => document.getElementById('surface-scale').textContent !== previous, expected, { polling: 100 });
  await p.evaluate(() => {
    const examples = document.getElementById('surface-examples');
    examples.value = 'amsterdam';
    examples.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="nl"]'), null, { polling: 100 });
  assert.match(await p.locator('#surface-credit').textContent(), /PDOK.*CC BY/);
  await p.evaluate(() => document.getElementById('surface-closer').click());
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="nl"][src*="3857%3A21"]'), null, { polling: 100 });
  assert.match(await p.locator('#surface-scale').textContent(), /z21.*[1-9]\d?\.\d 厘米\/像素/);
  await p.evaluate(() => {
    const examples = document.getElementById('surface-examples');
    examples.value = 'singapore';
    examples.dispatchEvent(new Event('change'));
  });
  await p.waitForFunction(() => document.querySelector('#surface-viewport img[data-imagery-source="esri"]') && !document.getElementById('surface-credit').textContent.includes('PDOK'), null, { polling: 100 });
  await p.keyboard.press('Escape');
  assert(await p.locator('#surface-dialog').isHidden());
  assert.deepEqual(errors, []);
  console.log('Street imagery opens on mobile, reaches z19, fills missing tiles with a marked fallback, loads reference overlays, pans, selects regional open aerial at z21, and returns to the global source.');
} finally { await b.close(); }
