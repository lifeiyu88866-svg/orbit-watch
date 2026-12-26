// Run against the production build. Use bundled cities/ISS elements and the real forecast worker.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'] });
try {
  for (const mobile of [false, true]) for (const zh of [false, true]) {
    const page = await browser.newPage({ locale: zh ? 'zh-CN' : 'en-US', serviceWorkers: 'block',
      viewport: mobile ? { width: 320, height: 740 } : { width: 1280, height: 900 },
      isMobile: mobile, hasTouch: mobile });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', r => {
      const u = new URL(r.request().url());
      return u.origin === origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
    });
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      window.sites = [];
      Worker.prototype.postMessage = function (...args) {
        if (args[0]?.type === 'forecast') sites.push(args[0].options.observer);
        return send.apply(this, args);
      };
    });
    await page.clock.setFixedTime(new Date('2026-12-13T09:00:00Z'));
    await page.goto(origin);
    await page.waitForFunction(() => document.querySelector('.row') && !document.querySelector('#list-meta').textContent.includes('CelesTrak'));
    const activate = id => mobile ? page.tap(id) : page.click(id);
    const form = async (lat, lon, height = '') => {
      await page.fill('#coord-lat', lat);
      await page.fill('#coord-lon', lon);
      await page.fill('#coord-h', height);
    };
    const state = () => page.evaluate(() => ({
      resolved: document.querySelector('#resolved').textContent,
      prefs: localStorage.getItem('orbit-watch-prefs'),
      jobs: sites.length, site: sites.at(-1),
      meta: document.querySelector('#pass-meta').textContent,
      passes: document.querySelector('#pass-list').textContent,
      disabled: ['pass-ics', 'pass-remind'].map(id => document.getElementById(id).disabled),
    }));
    const download = async () => {
      const [file] = await Promise.all([page.waitForEvent('download'), activate('#pass-ics')]);
      return readFile(await file.path(), 'utf8');
    };
    await page.fill('#city-input', 'Beijing');
    await activate('#city-go');
    await page.waitForSelector('#pass-list .pass');
    let confirmed = await state();
    const city = await download();
    assert(city.includes('Beijing · CN') && city.includes('UID:'));

    async function submit(keyboard) {
      if (mobile || !keyboard) return activate('#coord-go');
      await page.press('#coord-h', 'Tab');
      assert(await page.locator('#coord-go:focus').count());
      await page.keyboard.press('Enter');
    }
    async function reject(lat, lon, bad, key) {
      await form(lat, lon, '73');
      if (key) {
        await page.press('#coord-lat', key);
        assert.equal(await page.inputValue('#coord-lat'), '');
        assert.equal(await page.$eval('#coord-lat', f => f.validity.badInput), key === '-');
      }
      await submit(bad === 'lon');
      assert.deepEqual(await state(), confirmed);
      const error = page.locator('#coord-error[role=alert]');
      assert(await error.isVisible());
      const box = await error.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
      assert(await page.locator('#coord-' + (bad === 'both' ? 'lat' : bad) + ':focus').count());
      for (const [id, label] of [['lat', zh ? '纬度' : 'Latitude'], ['lon', zh ? '经度' : 'Longitude']]) {
        const input = page.locator('#coord-' + id);
        assert.equal(await input.getAttribute('aria-label'), label);
        const invalid = bad === 'both' || bad === id;
        assert.equal(await input.getAttribute('aria-invalid') === 'true', invalid);
        if (invalid) {
          assert.equal(await input.getAttribute('aria-describedby'), 'coord-error');
          assert((await error.textContent()).toLowerCase().includes(label.toLowerCase()));
        }
      }
    }
    async function accept(lat, lon, height) {
      await form(lat, lon, height);
      await submit(true);
      await page.waitForFunction(n => sites.length > n, confirmed.jobs);
      await page.waitForSelector('#pass-ics:enabled');
      confirmed = await state();
      assert.deepEqual(JSON.parse(confirmed.prefs).coords, { lat: +lat || 0, lon: +lon || 0, heightM: +height });
      assert.deepEqual(confirmed.site, { latDeg: +lat || 0, lonDeg: +lon || 0, heightKm: +height / 1000 });
      assert.equal(await page.textContent('#coord-error'), '');
      assert.equal(await page.locator('.coord-row [aria-invalid=true]').count(), 0);
    }
    await reject('', '116.4', 'lat');
    await reject('39.9', '', 'lon');
    await reject('', '', 'both');
    await reject('', '116.4', 'lat', 'Space');
    await reject('', '116.4', 'lat', '-');
    assert.equal(await download(), city);
    await accept('39.90123', '116.4', '-10');
    const custom = await download();
    assert(custom.includes(zh ? '自定义观测地点' : 'Custom observing site') && !custom.includes('39.901'));
    await reject('90.0001', '1', 'lat');
    await reject('-90.0001', '1', 'lat');
    await reject('0', '180.0001', 'lon');
    await reject('0', '-180.0001', 'lon');
    await reject('', '', 'both');
    assert.equal(await download(), custom);
    await accept('-0', '0', '');
    await accept('0', '-0', '0');
    await accept('-90', '180', '-5');
    await accept('90', '-180', '25');
    assert.equal(confirmed.jobs, 6); // One city and five accepted manual entries.
    assert.deepEqual(errors, []);
    console.log('PASS', browser.version(), page.viewportSize().width, zh ? 'zh' : 'en', 'forecasts', confirmed.jobs);
    await page.close();
  }
} finally { await browser.close(); }
