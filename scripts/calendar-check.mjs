// Production UI, synthetic passes and two bundled public cities. Read downloads without importing them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const cities = JSON.parse(await readFile('public/data/cities.json', 'utf8')).cities
  .filter(row => ['Singapore', 'Beijing'].includes(row[1]));
const longName = '新加坡🌏观测站'.repeat(9);
const worker = () => {
  self.onmessage = ({ data: { type, id, options } }) => {
    if (type !== 'forecast') return;
    const { startMs, mode, windowHours } = options;
    const passes = [-1, 0, 1].map(i => {
      const t = Date.parse('2026-12-26T10:00Z') + i * 5400000;
      return { kind: 'pass', riseMs: t, culminationMs: t + 240000, setMs: t + 480000, durationSec: 480,
        riseExact: true, setExact: true, inProgress: false, maxElevationDeg: 62 + i, azimuthDeg: 123,
        minGroundKm: 300, visibleLikely: i >= 0, sunlit: true, observerSunElDeg: i >= 0 ? -12 : 10 };
    }).filter(pass => pass.riseMs >= startMs);
    postMessage({ type, id, ok: true, forecast: { ok: true, reason: 'ok', mode, windowHours,
      referenceMs: startMs, passes, sampled: 400, stepSec: 20 } });
  };
};

const mobile = process.env.MOBILE === '1';
const address = 'PrivateFixture-42 合成门牌';
const privateText = /1\.2345|103\.7654|1\.4567|103\.9876|PrivateFixture|合成门牌|1\.3456|103\.8765/;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'] });
try {
  let previous, previousSites;
  for (const zh of [false, true]) {
    const page = await browser.newPage({ locale: zh ? 'zh-CN' : 'en-US', timezoneId: 'America/Los_Angeles',
      viewport: mobile ? { width: 320, height: 740 } : { width: 1280, height: 900 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    const activate = node => mobile ? node.tap() : node.click();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'geolocation', { value: {
        getCurrentPosition: done => setTimeout(() => done({
          coords: { latitude: 1.2345, longitude: 103.7654, altitude: 17 },
        }), 0),
      } });
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-26T08:00Z'));
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === origin && u.pathname === '/api/nominatim/search') {
        return route.fulfill({ json: [{ osm_id: 42, lat: '1.3456', lon: '103.8765', display_name: address }] });
      }
      if (u.origin !== origin || u.pathname.startsWith('/api/')) return route.abort();
      if (u.pathname.includes('/screening.worker-')) return route.fulfill({
        contentType: 'text/javascript', body: '(' + worker + ')()' });
      if (u.pathname === '/data/cities.json') {
        const rows = structuredClone(cities);
        if (zh) rows.find(row => row[1] === 'Singapore')[1] = longName;
        return route.fulfill({ json: { cities: rows } });
      }
      return route.continue();
    });
    await page.goto(origin);
    assert.equal(await page.inputValue('#lang-select'), zh ? 'zh' : 'en');
    await page.waitForFunction(() => document.querySelector('.row') && !document.querySelector('#list-meta').textContent.includes('CelesTrak'));
    const sizes = [];
    async function download(button, count, city) {
      const [file] = await Promise.all([page.waitForEvent('download'), activate(button)]);
      const data = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(await file.path()));
      assert(data.endsWith('END:VCALENDAR\r\n') && !/VALARM|\r(?!\n)|(?<!\r)\n/.test(data));
      sizes.push(...data.split('\r\n').map(line => Buffer.byteLength(line)));
      const unfolded = data.replaceAll('\r\n ', '');
      assert.doesNotMatch(unfolded + file.suggestedFilename(), privateText);
      const events = unfolded.split('BEGIN:VEVENT\r\n').slice(1);
      assert.equal(events.length, count);
      const pass = events.find(e => e.includes('DTSTART:20261226T100000Z\r\n'));
      assert(pass?.includes('DTEND:20261226T100800Z\r\n') && pass.includes('DTSTAMP:20261226T080000Z\r\n'));
      assert(pass.includes('SUMMARY:ISS (ZARYA) pass over ' + city + '\r\n'));
      return pass.match(/^UID:(.+)$/m)[1];
    }
    const label = (zh ? longName : 'Singapore') + ' · SG';
    const bulk = page.locator('#pass-ics');
    await activate(page.locator('[data-city="新加坡"]'));
    const batch = await download(bulk, 3, label);
    await activate(page.locator('#visible-only'));
    const filtered = await download(bulk, 2, label);
    await activate(page.locator('#tonight-current'));
    const buttons = page.locator('.tonight-pass').getByRole('button', { name: /下载日历|Download calendar/ });
    const single = await download(buttons.first(), 1, label);
    await page.selectOption('#tonight-order', 'highest');
    const sorted = await download(buttons.nth(1), 1, label);
    await page.selectOption('#tonight-order', 'earliest');
    await page.keyboard.press('Escape');
    await activate(page.locator('[data-city="北京"]'));
    const other = await download(bulk, 2, 'Beijing · CN');
    console.log(browser.version(), zh ? 'zh' : 'en', { batch, filtered, single, sorted, other, max: Math.max(...sizes) });
    assert.equal(batch, filtered);
    assert.equal(batch, single);
    assert.equal(batch, sorted);
    if (previous) assert.equal(previous, batch);
    previous = batch;
    assert.notEqual(batch, other);

    const neutral = zh ? '自定义观测地点' : 'Custom observing site';
    const sites = [];
    async function custom(detail) {
      await page.locator('#resolved').filter({ hasText: detail }).waitFor();
      const uid = await download(bulk, 2, neutral);
      await activate(page.locator('#tonight-current'));
      assert((await page.textContent('#tonight-place')).includes(detail));
      assert.equal(await download(buttons.first(), 1, neutral), uid);
      await activate(page.locator('#tonight-close'));
      assert((await page.textContent('#resolved')).includes(detail));
      sites.push(uid);
    }
    await activate(page.locator('#geo-go'));
    await custom('1.2345, 103.7654');
    await page.fill('#coord-lat', '1.4567');
    await page.fill('#coord-lon', '103.9876');
    await activate(page.locator('#coord-go'));
    await custom('1.4567, 103.9876');
    await page.fill('#city-input', 'SyntheticFixture42');
    await activate(page.locator('#city-go'));
    await custom(address);
    assert.equal(new Set([...sites, batch, other]).size, 5);
    if (previousSites) assert.deepEqual(sites, previousSites);
    previousSites = sites;
    await activate(page.locator('[data-city="新加坡"]'));
    assert.equal(await download(bulk, 2, label), batch);
    console.log('Custom sites', mobile ? 'touch' : 'desktop', sites);
    assert(Math.max(...sizes) <= 75);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
