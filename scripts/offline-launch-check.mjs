// Run after npm run build. Do not warm the worker with a second online visit.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

const files = new Set((await readdir('dist', { recursive: true })).map(f => f.replaceAll('\\', '/')));
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
let failure;
const server = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (failure === 'offline') return req.socket.destroy();
  if (failure === name) return res.writeHead(503).end('Maintenance');
  if (!files.has(name)) return res.writeHead(404).end();
  // Isolate Cache Storage from Chromium's HTTP cache.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', mime[extname(name)] || 'application/octet-stream');
  try { res.end(await readFile('dist/' + name)); } catch { res.writeHead(404).end(); }
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const errors = [];
  for (const width of [320, 390]) {
    const zh = width === 320;
    const p = await browser.newPage({ viewport: { width, height: 740 }, hasTouch: true, isMobile: true,
      locale: zh ? 'zh-CN' : 'en-US' });
    p.on('pageerror', e => errors.push(String(e)));
    await p.context().route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
    const rows = p.locator('#list-rows .row').first();
    await p.goto(url + '#sat=25994');
    await rows.waitFor();
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    const paths = await p.evaluate(async () => {
      const name = (await caches.keys()).find(k => k.startsWith('orbit-watch-'));
      return (await (await caches.open(name)).keys()).map(r => new URL(r.url).pathname);
    });
    assert(paths.includes('/data/cities.json') && paths.includes('/data/fallback-omm.json'));
    assert(!paths.some(x => /^\/(api|textures\/solar)\//.test(x)));
    for (failure of ['offline', 'index.html', 'offline']) {
      await p.context().setOffline(failure === 'offline');
      const navigation = await p.reload();
      assert(navigation.fromServiceWorker() && navigation.ok());
      await rows.waitFor();
      await p.waitForFunction(() => document.querySelector('#sat-name').textContent.includes('TERRA'));
      assert(await p.locator('#solar-open').isVisible());
    }
    await p.close();
    failure = undefined;
    console.log('PASS first-visit offline / HTTP 503 / offline', width);
  }

  const p = await browser.newPage({ locale: 'en-US', serviceWorkers: 'block' });
  await p.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage denied', 'SecurityError'); },
  }));
  failure = 'data/fallback-omm.json';
  await p.goto(url);
  await p.getByText('NO ELEMENTS', { exact: true }).first().waitFor();
  assert.equal(await p.locator('.fatal').count(), 0);
  failure = undefined;
  await p.locator('#refresh').press('Enter');
  await p.locator('#list-rows .row').first().waitFor();
  await p.locator('#solar-open').press('Enter');
  await p.locator('#solar-dialog[open]').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS storage denied, snapshot outage, recovery and atlas', browser.version());
} finally {
  await browser.close();
  server.close();
}
