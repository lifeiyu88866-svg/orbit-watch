// Run against npm start with CHROME_PATH and optional BASE_URL.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'] });
const app = 'orbit-watch';
const original = { watchlist: [25544, 20580], pinned: [20580], visibleOnly: true,
  theme: 'solid', coords: { lat: 12.25, lon: -45.5, heightM: 72 } };
const legacy = { app, watchlist: [20580], pinned: [25544], visibleOnly: false,
  theme: 'glass', coords: { lat: -34.125, lon: 78.25, heightM: 3 } };

async function check(mobile, zh) {
  const p = await browser.newPage({ locale: zh ? 'zh-CN' : 'en-US', serviceWorkers: 'block',
    viewport: mobile ? { width: 320, height: 740 } : { width: 1280, height: 900 },
    isMobile: mobile, hasTouch: mobile });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  const ready = () => p.waitForFunction(() => document.querySelector('.row')
    && !document.querySelector('#list-meta').textContent.includes('CelesTrak'));
  const activate = id => mobile ? p.tap(id) : p.press(id, 'Enter');
  async function upload(text) {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), activate('#prefs-import')]);
    await chooser.setFiles({ name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  }
  async function download() {
    const [file] = await Promise.all([p.waitForEvent('download'), activate('#prefs-export')]);
    return readFile(await file.path(), 'utf8');
  }
  const saved = () => p.evaluate(() => localStorage.getItem('orbit-watch-prefs'));
  await p.goto(origin);
  await ready();
  await upload(JSON.stringify({ app, version: 1, ...original }));
  await p.waitForSelector('body.solid');
  const storage = await saved(), exported = await download();
  assert.deepEqual(JSON.parse(storage), original);
  assert.deepEqual(JSON.parse(exported), { app, version: 1, ...original });
  async function unchanged() {
    assert.equal(await saved(), storage);
    assert(await p.isChecked('#visible-only'));
    assert(await p.locator('body.solid').count());
    assert.equal(await download(), exported);
  }
  const badVersion = zh ? /版本/ : /version/i;
  const badFile = zh ? /不是 ORBIT WATCH/ : /not an ORBIT WATCH/;
  for (const [text, message] of [
    [JSON.stringify({ app, version: 2 }), badVersion],
    ...[null, '1', {}].map(version => [JSON.stringify({ ...legacy, version }), badVersion]),
    [JSON.stringify({ app: 'other', version: 2 }), badFile], ['{', badFile],
  ]) {
    await upload(text);
    await p.waitForFunction(() => !document.body.classList.contains('solid')
      || /导入失败|Import failed/.test(document.querySelector('#list-meta').textContent));
    assert.match(await p.innerText('#list-meta'), message);
    await unchanged();
    await p.reload();
    await ready();
    await unchanged();
  }
  await upload(JSON.stringify(legacy));
  await p.waitForSelector('body:not(.solid)');
  assert.deepEqual(JSON.parse(await download()), { ...legacy, version: 1 });
  await upload(exported);
  await p.waitForSelector('body.solid');
  await unchanged();
  assert.deepEqual(errors, []);
  await p.close();
  console.log('PASS preferences', browser.version(), { mobile, zh });
}

try {
  for (const mobile of [false, true]) for (const zh of [false, true]) await check(mobile, zh);
} finally { await browser.close(); }
