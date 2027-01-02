// Run against npm start. Use only the bundled catalog, including for the delayed name lookup.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const { satellites } = JSON.parse(await readFile(new URL('../public/data/fallback-omm.json', import.meta.url)));
const hst = satellites.find(s => s.omm.OBJECT_NAME === 'HST').omm;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function run(width, height, mode) {
  const touch = mode === 'touch', delayed = mode === 'delayed';
  const p = await browser.newPage({ viewport: { width, height }, locale: mode === 'keyboard' ? 'en-US' : 'zh-CN',
    hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
  let releaseCatalog, releaseSearch;
  const catalog = new Promise(resolve => { releaseCatalog = resolve; });
  const remote = new Promise(resolve => { releaseSearch = resolve; });
  await p.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (delayed && u.hostname === 'celestrak.org' && u.searchParams.get('NAME') === 'HST') {
      await remote;
      return route.fulfill({ json: [hst] });
    }
    if (u.origin !== origin || u.pathname.startsWith('/api/')) return route.abort();
    if (delayed && u.pathname === '/data/fallback-omm.json') await catalog;
    return route.continue();
  });
  const search = p.locator('#search'), row = p.locator('#list-rows .row');
  const selected = id => p.waitForFunction(n => document.querySelector('#sat-id').textContent.includes('NORAD ' + n),
    id, { polling: 100, timeout: 60000 });
  const check = async () => {
    const info = await row.evaluate(el => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const r = el.getBoundingClientRect(), list = box('#list-scroll'), star = box('.row .star');
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { height: list.height, target: hit?.className, clickable: hit?.closest('.row') === el,
        fits: r.top >= list.top && r.bottom <= list.bottom && list.bottom <= box('.load-row').top &&
          star.top >= r.top && star.bottom <= r.bottom && box('#groups').height >= box('#groups label').height };
    });
    console.log(width, mode, info);
    assert(info.clickable && info.fits);
  };

  await p.goto(origin, { waitUntil: 'domcontentloaded' });
  if (delayed) {
    await search.fill('HST');
    assert.equal(await row.count(), 0);
    releaseCatalog();
  }
  await selected(25544);
  await p.waitForFunction(() => !document.querySelector('#list-meta').textContent.includes('CelesTrak'));
  if (!delayed) await search.fill('25994');
  if (touch) await row.scrollIntoViewIfNeeded();
  await check();
  if (delayed) {
    await p.locator('#search-remote').click();
    await p.locator('#load-note:not(:empty)').waitFor();
    assert(await p.locator('#load-note').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    await check();
  }
  if (touch) await row.tap();
  else if (mode === 'keyboard') {
    await p.locator('#prefs-import').press('Tab');
    assert(await row.evaluate(el => el === document.activeElement));
    await p.keyboard.press('Enter');
  } else await row.click();
  await selected(delayed ? 20580 : 25994);
  if (delayed) {
    releaseSearch();
    await p.locator('#load-note:empty').waitFor({ state: 'attached' });
    await check();
    assert.equal(await row.getAttribute('data-norad'), '20580');
    await row.locator('.star').click();
    assert.equal(await row.locator('.star').textContent(), '★');
  }
  await p.close();
}

try {
  await run(1140, 740, 'mouse');
  await run(1140, 740, 'delayed');
  await run(1280, 900, 'keyboard');
  await run(320, 740, 'touch');
  console.log('PASS', browser.version());
} finally { await browser.close(); }
