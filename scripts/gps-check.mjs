// Production UI, bundled cities and forecast worker. Only synthetic location and geocoder replies.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'] });
try {
  for (const mobile of [false, true]) for (const zh of [false, true]) {
    const p = await browser.newPage({ locale: zh ? 'zh-CN' : 'en-US', serviceWorkers: 'block',
      viewport: mobile ? { width: 320, height: 740 } : { width: 1280, height: 900 },
      isMobile: mobile, hasTouch: mobile });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', r => {
      const u = new URL(r.request().url());
      return u.origin === origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
    });
    await p.addInitScript(() => {
      window.fixes = [];
      Object.defineProperty(navigator, 'geolocation', { value: {
        getCurrentPosition(ok, fail) { fixes.push({ ok, fail }); },
      } });
      const fetch = window.fetch;
      window.fetch = (url, ...args) => String(url).startsWith('/api/nominatim/')
        ? new Promise(resolve => { window.reply = rows => resolve(Response.json(rows)); })
        : fetch(url, ...args);
      const send = Worker.prototype.postMessage;
      window.jobs = [];
      Worker.prototype.postMessage = function (...args) {
        if (args[0]?.type === 'forecast') jobs.push(args[0].options.observer);
        return send.apply(this, args);
      };
    });
    await p.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
    await p.goto(origin);
    await p.waitForFunction(() => document.querySelector('.row') && !document.querySelector('#list-meta').textContent.includes('CelesTrak'));
    const activate = id => mobile ? p.tap(id) : p.click(id);
    const state = () => p.evaluate(() => ({
      fields: ['lat', 'lon', 'h'].map(id => document.getElementById('coord-' + id).value),
      prefs: localStorage.getItem('orbit-watch-prefs'), count: jobs.length, last: jobs.at(-1),
      text: ['resolved', 'pass-meta', 'pass-list', 'coord-error'].map(id => document.getElementById(id).textContent),
      locks: ['pass-ics', 'pass-remind'].map(id => document.getElementById(id).disabled),
    }));
    const note = () => p.textContent('#city-note');
    async function unchanged(action) {
      const before = await state(), status = await note();
      await action();
      assert.deepEqual(await state(), before);
      assert.equal(await note(), status);
    }
    async function gps() {
      const i = await p.evaluate(() => fixes.length);
      if (mobile || i % 2 === 0) await activate('#geo-go');
      else {
        await p.press('#coord-go', 'Tab');
        assert(await p.locator('#geo-go:focus').count());
        await p.keyboard.press('Enter');
      }
      assert.equal(await p.evaluate(() => fixes.length), i + 1);
      assert.match(await note(), zh ? /定位中/ : /Locating/);
      return i;
    }
    const finish = (i, coords) => p.evaluate(([i, values]) => {
      const { ok, fail } = fixes[i];
      if (!values) return fail({ code: 2 });
      const [latitude, longitude, altitude] = values;
      ok({ coords: { latitude, longitude, altitude } });
    }, [i, coords]);
    let count = 0;
    async function ready(lat, lon, heightM, label) {
      await p.waitForFunction(n => jobs.length >= n, ++count);
      await p.waitForSelector('#pass-ics:enabled');
      const s = await state();
      assert.equal(s.count, count);
      assert.deepEqual(s.last, { latDeg: lat, lonDeg: lon, heightKm: heightM / 1000 });
      assert.equal(await note(), '');
      if (label) return assert(s.text[0].includes(label));
      assert(s.fields.every(value => value !== ''));
      assert.deepEqual(s.fields.map(Number), [lat, lon, heightM]);
      assert.deepEqual(JSON.parse(s.prefs).coords, { lat, lon, heightM });
      assert(s.text[0].includes(lat.toFixed(4)) && s.text[0].includes(lon.toFixed(4)));
      assert.equal(s.text[3], '');
    }
    async function manual(lat) {
      await p.fill('#coord-lat', lat);
      await p.fill('#coord-lon', '116.4');
      await p.fill('#coord-h', '1500');
      await activate('#coord-go');
    }
    async function search() {
      await p.fill('#city-input', 'SyntheticFixture42');
      await activate('#city-go');
      assert(await p.evaluate(() => typeof reply === 'function'));
    }
    const results = n => p.evaluate(async n => {
      reply(Array.from({ length: n }, (_, i) => ({ display_name: 'Fixture' + i, osm_id: i + 1,
        lat: '1.3456', lon: '103.8765' })));
      delete window.reply;
      await new Promise(requestAnimationFrame);
    }, n);

    await manual('39.9');
    await ready(39.9, 116.4, 1500);
    for (const h of [null, -24, 0, 75, Infinity, -0.5, NaN]) {
      await finish(await gps(), [1.25001, 103.75, h]);
      await ready(1.25, 103.75, Number.isFinite(h) ? h : 0);
    }
    const late = await gps(), stale = await gps();
    await finish(await gps(), [3.75, 103.75, -24]);
    await ready(3.75, 103.75, -24);
    await unchanged(() => finish(late, [4.5, 101, null]));
    await unchanged(() => finish(stale));

    const old = await gps();
    for (const bad of [null, [90.00001, 0], [0, -180.00001], [NaN, 0], [0, Infinity]]) {
      const before = await state();
      await finish(await gps(), bad);
      assert.match(await note(), zh ? /定位不可用/ : /Location unavailable/);
      assert.deepEqual(await state(), before);
    }
    await unchanged(() => finish(old, [5, 6, 123]));
    let i = await gps();
    await manual('');
    assert(await p.isVisible('#coord-error'));
    await finish(i, [0, 0, null]);
    await ready(0, 0, 0);
    i = await gps();
    await manual('39.9');
    await ready(39.9, 116.4, 1500);
    await unchanged(() => finish(i));
    i = await gps();
    await manual('39.8');
    await ready(39.8, 116.4, 1500);
    await unchanged(() => finish(i, [7, 8, null]));
    i = await gps();
    await activate('[data-city="北京"]');
    await ready(39.9075, 116.39723, 49, 'Beijing');
    await unchanged(() => finish(i, [1, 2, 3]));

    i = await gps();
    await search();
    await results(2);
    await activate('#city-suggest button.active');
    await ready(1.3456, 103.8765, 0, 'Fixture0');
    await unchanged(() => finish(i, [2, 3, 4]));
    // An empty search is not a choice. A newer GPS request invalidates older searches.
    i = await gps();
    const previous = await state();
    await search();
    await results(0);
    assert.deepEqual(await state(), previous);
    await finish(i, [8, 9, 42]);
    await ready(8, 9, 42);
    await search();
    i = await gps();
    await unchanged(() => results(1));
    // A later search can still resolve after that GPS callback.
    await search();
    await finish(i, [5, 6, 7]);
    await ready(5, 6, 7);
    await results(1);
    await ready(1.3456, 103.8765, 0, 'Fixture0');
    assert.deepEqual(errors, []);
    console.log('PASS GPS', browser.version(), p.viewportSize().width, zh ? 'zh' : 'en', count, 'forecasts');
    await p.close();
  }
} finally { await browser.close(); }
