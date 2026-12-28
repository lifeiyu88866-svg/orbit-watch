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
  async function upload(text, name = 'settings.json') {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), activate('#prefs-import')]);
    await chooser.setFiles(text === null ? [] : { name, mimeType: 'application/json', buffer: Buffer.from(text) });
  }
  async function download() {
    const [file] = await Promise.all([p.waitForEvent('download'), activate('#prefs-export')]);
    return readFile(await file.path(), 'utf8');
  }
  const saved = () => p.evaluate(() => localStorage.getItem('orbit-watch-prefs'));
  // Hold only named fixture files. Release from a real read task so Chromium
  // reports any unhandled rejection just as it would for an ordinary file.
  await p.addInitScript(() => {
    window.reads = new Map();
    window.readErrors = [];
    window.addEventListener('unhandledrejection', e => window.readErrors.push(String(e.reason)));
    const read = File.prototype.text;
    File.prototype.text = function () {
      if (!this.name.startsWith('held-')) return read.call(this);
      return new Promise((resolve, reject) => {
        window.reads.set(this.name, async fail => {
          const text = await read.call(this);
          if (fail) reject(new Error('synthetic read failure'));
          else resolve(text);
        });
      });
    };
  });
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

  const older = JSON.stringify({ ...legacy, watchlist: [25994] });
  const finish = (name, fail = false) => p.evaluate(([file, reject]) => window.reads.get(file)(reject), [name, fail]);
  const message = () => p.innerText('#list-meta');
  async function retained(note) {
    await unchanged();
    assert.equal(await message(), note);
    assert.deepEqual(await p.evaluate(() => window.readErrors), []);
    await p.reload();
    await ready();
    await unchanged();
  }
  // A successful newer import wins over both a late success and a late error.
  for (const fail of [false, true]) {
    await upload(JSON.stringify(legacy));
    await p.waitForSelector('body:not(.solid)');
    await upload(older, 'held-a.json');
    await upload(exported);
    await p.waitForSelector('body.solid');
    await unchanged();
    const note = await message();
    await finish('held-a.json', fail);
    await retained(note);
  }
  // A newer selection supersedes A even if B cannot be parsed or read.
  for (const unreadable of [false, true]) {
    await upload(older, 'held-a.json');
    if (unreadable) {
      await upload(exported, 'held-b.json');
      await finish('held-b.json', true);
    } else {
      await upload(JSON.stringify({ app, version: 2 }));
    }
    await p.waitForFunction(() => /导入失败|Import failed/.test(document.querySelector('#list-meta').textContent));
    const note = await message();
    assert.match(note, unreadable ? (zh ? /无法读取设置文件/ : /could not read the settings file/i) : badVersion);
    await unchanged();
    await finish('held-a.json');
    await retained(note);
  }
  await upload(JSON.stringify(legacy), 'held-a.json');
  await upload(null); // Empty chooser, no replacement file.
  await finish('held-a.json');
  assert.deepEqual(JSON.parse(await download()), { ...legacy, version: 1 });
  assert.deepEqual(errors, []);
  await p.close();
  console.log('PASS preferences', browser.version(), { mobile, zh });
}

try {
  for (const mobile of [false, true]) for (const zh of [false, true]) await check(mobile, zh);
} finally { await browser.close(); }
