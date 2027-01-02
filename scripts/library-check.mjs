// Run against npm start. All catalog entries and SATCAT responses are synthetic.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173/').origin;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl'] });
const ids = [990000001, 990000002, 990000003, 990000004];
const satellites = ids.map(id => ({ group: 'science', omm: {
  NORAD_CAT_ID: id, OBJECT_NAME: 'DEMO ' + id, OBJECT_ID: 'CLASSROOM',
  EPOCH: '2020-01-01T00:00:00.000000', INCLINATION: 12.5, ELEMENT_SET_NO: 17,
} }));
const fixtures = [
  { NORAD_CAT_ID: String(ids[0]), OWNER: 'DEMO', PERIOD: '60.5', APOGEE: 12, PERIGEE: '0', RCS: 0 },
  { NORAD_CAT_ID: ids[1], OWNER: 'DEMO', PERIOD: null, APOGEE: '   ', PERIGEE: false, RCS: [] },
  { NORAD_CAT_ID: ids[0], OWNER: 'UNRELATED', RCS: 42 },
  { NORAD_CAT_ID: [ids[3]], OWNER: 'INVALID', RCS: 13 },
];

async function check(mobile, zh) {
  const p = await browser.newPage({ serviceWorkers: 'block', locale: zh ? 'zh-CN' : 'en-US',
    viewport: mobile ? { width: 320, height: 740 } : { width: 1280, height: 900 },
    hasTouch: mobile, isMobile: mobile });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.context().route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === origin && u.pathname === '/data/fallback-omm.json') return route.fulfill({ json: { satellites } });
    if (u.origin === 'https://celestrak.org' && u.pathname === '/satcat/records.php') {
      const i = ids.indexOf(Number(u.searchParams.get('CATNR')));
      if (i >= 0) return route.fulfill({ json: [fixtures[i]], headers: { 'Access-Control-Allow-Origin': origin } });
    }
    return u.origin === origin && !u.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await p.goto(origin + '/#sat=' + ids[0], { waitUntil: 'domcontentloaded' });
  for (const [i, id] of ids.entries()) {
    if (i) {
      const row = p.locator('#list-rows [data-norad="' + id + '"]');
      if (mobile) await row.tap();
      else await row.press('Enter');
    }
    await p.waitForFunction(n => document.querySelector('#library-body dd')?.textContent === 'DEMO ' + n
      && document.querySelector('#library-status').textContent.includes('CelesTrak'), id);
    const body = p.locator('#library-body');
    await body.scrollIntoViewIfNeeded();
    assert(await body.isVisible());
    const data = await body.locator('dt').evaluateAll(terms =>
      Object.fromEntries(terms.map(dt => [dt.textContent, dt.nextElementSibling.textContent])));
    const status = await p.innerText('#library-status');
    const unknown = zh ? '未知' : 'Unknown';
    assert.equal(data.NORAD_CAT_ID, String(id));
    assert.equal(data.OBJECT_ID, 'CLASSROOM');
    assert.equal(data.INCLINATION, '12.5000°');
    assert.equal(data.ELEMENT_SET_NO, '17');
    assert.equal(data.OWNER, i < 2 ? 'DEMO' : unknown);
    assert.match(status, i < 2 ? /live/ : /unavailable.*no matching record/);
    assert.deepEqual([data.SATCAT_PERIOD, data.APOGEE, data.PERIGEE, data.RCS],
      i === 0 ? ['60.50 min', '12 km', '0 km', '0.0000 m²'] : Array(4).fill(unknown));
  }
  assert.deepEqual(errors, []);
  console.log('PASS library', browser.version(), { mobile, zh });
  await p.close();
}

try {
  for (const mobile of [false, true]) for (const zh of [false, true]) await check(mobile, zh);
} finally { await browser.close(); }
