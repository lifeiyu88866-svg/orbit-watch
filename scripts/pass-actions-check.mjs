// Run against npm start. Hold real Worker messages and substitute synthetic passes, never a live calendar or notification.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const start = Date.parse('2026-12-13T09:00:00Z');
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US', serviceWorkers: 'block' });
  const errors = [], downloads = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('download', d => downloads.push(d.suggestedFilename()));
  await p.clock.install({ time: new Date(start - 60000) });
  await p.clock.pauseAt(new Date(start));
  await p.addInitScript(() => {
    window.prompts = [];
    window.notices = [];
    window.Notification = class {
      static requestPermission() { return new Promise(resolve => prompts.push(resolve)); }
      constructor(title) { notices.push(title); }
    };
  });
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.pathname.includes('/screening.worker-')) return r.fulfill({ contentType: 'text/javascript',
      body: 'self.jobs = []; onmessage = e => { if (e.data.type === "forecast") jobs.push(e.data) }' });
    if (u.hostname === 'celestrak.org' && u.searchParams.get('CATNR') === '25994') return r.fulfill({ json: [] });
    return u.origin === origin && !u.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  const worker = p.waitForEvent('worker', w => w.url().includes('screening.worker-'));
  await p.goto(origin, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelector('.row') && !document.querySelector('#list-meta').textContent.includes('CelesTrak'), null, { polling: 100 });
  const click = s => p.locator(s).click();
  const locked = async () => {
    assert(await p.isDisabled('#pass-ics') && await p.isDisabled('#pass-remind'));
    assert.equal(await p.locator('#pass-list .pass').count(), 0);
    assert.equal(await p.textContent('#pass-countdown'), '');
  };
  const next = async (first = false) => {
    if (!first) await locked(); // before the 60 ms debounce
    await p.clock.fastForward(100);
    const job = await (await worker).evaluate(() => new Promise((resolve, reject) => {
      let tries = 0;
      const timer = setInterval(() => {
        if (jobs.length || ++tries > 200) {
          clearInterval(timer);
          jobs.length ? resolve(jobs.shift()) : reject(Error('Missing forecast'));
        }
      }, 10);
    }));
    if (!first) await locked();
    return job;
  };
  const reply = async (job, minute) => {
    const { id, type, options: o } = job, t = start + minute * 60000;
    const pass = { kind: 'pass', riseMs: t, culminationMs: t + 150000, setMs: t + 300000, durationSec: 300,
      riseExact: true, setExact: true, maxElevationDeg: 48, azimuthDeg: 112, minGroundKm: 300,
      inProgress: false, visibleLikely: true, sunlit: true, observerSunElDeg: -18 };
    const forecast = { ok: !!minute, reason: minute ? 'ok' : 'propagation-failed', passes: minute ? [pass] : [],
      mode: o.mode, windowHours: o.windowHours, referenceMs: o.startMs, sampled: 400, stepSec: 20 };
    await (await worker).evaluate(data => postMessage(data), { id, type, ok: true, forecast });
  };
  const calendar = async (id, summary, stamp) => {
    const wait = p.waitForEvent('download');
    await click('#pass-ics');
    const file = await wait, data = await readFile(await file.path(), 'utf8');
    assert.equal(file.suggestedFilename(), 'orbit-watch-passes-' + id + '.ics');
    assert(data.includes('SUMMARY:' + summary + '\r\n') && data.includes('DTSTART:20261213T' + stamp + 'Z\r\n'), data);
  };
  await click('[data-city="北京"]');
  const iss = await next(true);
  assert.equal(iss.item.noradId, 25544);
  await reply(iss, 4);
  await calendar(25544, 'ISS (ZARYA) pass over Beijing · CN', '090400');
  await click('#pass-remind');
  await p.fill('#search', '20580');
  await click('[data-norad="20580"]');
  if (await p.isEnabled('#pass-ics')) {
    const [file] = await Promise.all([p.waitForEvent('download'), click('#pass-ics')]);
    assert.fail('Downloaded during target change: ' + await readFile(await file.path(), 'utf8'));
  }
  const hst = await next();
  assert.equal(hst.item.noradId, 20580);
  // Also exercise the handlers directly while disabled, without changing the DOM.
  for (const id of ['#pass-ics', '#pass-remind']) await p.dispatchEvent(id, 'click');
  assert.equal(await p.evaluate(() => prompts.length), 1);
  await reply(hst, 40);
  await calendar(20580, 'HST pass over Beijing · CN', '094000');
  await p.evaluate(() => prompts.shift()('granted'));
  await p.clock.fastForward(100);
  assert.deepEqual(await p.evaluate(() => notices), []);
  assert.equal(downloads.length, 2);

  await click('[data-city="上海"]');
  const site = await next();
  assert.equal(site.options.observerLabel, 'Shanghai · CN');
  await p.fill('#min-el', '22'); // invalidate while still editing
  const sky = await next();
  assert.equal(sky.options.minElevationDeg, 22);
  await reply(sky, 12);
  await p.locator('.pass').first().waitFor();
  await reply(site, 8); // late success must not replace the newer prediction
  await calendar(20580, 'HST pass over Shanghai · CN', '091200');
  await click('#pass-remind');
  await p.evaluate(() => prompts.shift()('granted'));
  assert.match(await p.textContent('#pass-meta'), /09:12:00 UTC/);
  await click('#mode-region');
  const region = await next();
  assert.equal(region.options.mode, 'region');
  await reply(region, 0);
  await p.waitForFunction(() => document.querySelector('#pass-meta').textContent.includes('SGP4'), null, { polling: 50 });
  await locked();
  await p.fill('#radius', '450');
  const radius = await next();
  assert.equal(radius.options.radiusKm, 450);
  await p.selectOption('#window', '12');
  const latest = await next();
  assert.equal(latest.options.windowHours, 12);
  await reply(radius, 10);
  await locked();
  await reply(latest, 7);
  await calendar(20580, 'HST pass over Shanghai · CN', '090700');
  await click('#pass-remind');
  await p.clock.fastForward(90000);
  await p.evaluate(() => prompts.shift()('granted'));
  assert.match(await p.textContent('#pass-meta'), /09:07:00 UTC/);
  await p.clock.fastForward(31000);
  assert.deepEqual(await p.evaluate(() => notices), ['ORBIT WATCH · HST']);
  // Permission for the same forecast arrives after rise. The old 09:12 timer must also be gone.
  await click('#pass-remind');
  await p.clock.fastForward(300000);
  await p.evaluate(() => prompts.shift()('granted'));
  await p.clock.fastForward(100);
  assert.match(await p.textContent('#pass-meta'), /No future pass/);
  assert.deepEqual(await p.evaluate(() => notices), ['ORBIT WATCH · HST']);
  await p.locator('#scrub').press('ArrowRight');
  assert((await next()).options.startMs > start);
  await p.goto(origin + '/#sat=25544');
  assert.equal((await next()).item.noradId, 25544);
  await p.fill('#search', '25994');
  await click('#search-remote');
  await p.waitForFunction(() => document.querySelector('#load-note').textContent.includes('returned no satellites'), null, { polling: 50 });
  const terra = await next();
  assert.equal(terra.item.noradId, 25994);
  // A current worker error still allows the existing main-thread calculation on bundled elements.
  await (await worker).evaluate(id => postMessage({ id, type: 'forecast', ok: false }), terra.id);
  await p.locator('#pass-ics:enabled').waitFor();
  assert.match(await p.textContent('#pass-meta'), /TERRA/);
  assert.deepEqual(errors, []);
  console.log('PASS pass actions', browser.version(), downloads);
} finally { await browser.close(); }
