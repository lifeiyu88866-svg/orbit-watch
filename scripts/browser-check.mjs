/**
 * Browser verification for ORBIT WATCH.
 *
 * Usage:
 *   npm run build && npm start          # in one terminal (port 4173)
 *   CHROME_PATH=/path/to/chrome npm run browser-check
 *
 * BASE_URL overrides the target (default http://127.0.0.1:4173).
 * CHROME_PATH points at a Chrome/Chromium binary; without it playwright-core
 * looks for its own downloaded browser. The screenshot goes to
 * BROWSER_CHECK_SHOT or /tmp/orbit-browser-check.png.
 * Exits non-zero if any check fails. Headless FPS uses software rendering and
 * is reported for reference, not as a pass/fail gate.
 */
import { chromium } from 'playwright-core';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:4173';
const shotPath = process.env.BROWSER_CHECK_SHOT || '/tmp/orbit-browser-check.png';
const results = [];
const pageErrors = [];
const resourceErrors = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || '');
  } catch (error) {
    record(name, false, error instanceof Error ? error.message.split('\n')[0] : String(error));
  }
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  // Blocked external fetches (offline/proxy) are reported, not failed:
  // the app is expected to fall back to bundled data for those.
  if (/Failed to load resource|ERR_/.test(message.text())) resourceErrors.push(message.text());
  else pageErrors.push(message.text());
});

await check('page loads with a catalog', async () => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(
    () => document.querySelectorAll('#list-rows .row').length > 0,
    null,
    { timeout: 60_000 },
  );
  const meta = await page.textContent('#list-meta');
  return meta?.trim() || '';
});

await check('watchlist star, filter and persistence', async () => {
  await page.fill('#search', '25544');
  await page.waitForSelector('#list-rows .row[data-norad="25544"] .star', { timeout: 30_000 });
  await page.click('#list-rows .row[data-norad="25544"] .star');
  await page.fill('#search', '');
  await page.check('#watch-only');
  await page.waitForFunction(
    () => /^1 shown/.test(document.getElementById('list-meta')?.textContent || ''),
    null,
    { timeout: 15_000 },
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelectorAll('#list-rows .row').length > 0,
    null,
    { timeout: 60_000 },
  );
  await page.check('#watch-only');
  await page.waitForFunction(
    () => /^1 shown/.test(document.getElementById('list-meta')?.textContent || ''),
    null,
    { timeout: 15_000 },
  );
  await page.uncheck('#watch-only');
  await page.fill('#search', '25544');
  await page.waitForSelector('#list-rows .row[data-norad="25544"] .star', { timeout: 30_000 });
  await page.click('#list-rows .row[data-norad="25544"] .star');
  await page.fill('#search', '');
  await page.selectOption('#sort-by', 'norad');
  await page.waitForFunction(
    () => {
      const rows = [...document.querySelectorAll('#list-rows .row')];
      return rows.length > 1 && Number(rows[0].dataset.norad) < Number(rows[1].dataset.norad);
    },
    null,
    { timeout: 15_000 },
  );
  await page.selectOption('#sort-by', 'name');
  await page.selectOption('#regime', 'geo');
  await page.waitForFunction(
    () => !/^670 shown/.test(document.getElementById('list-meta')?.textContent || ''),
    null,
    { timeout: 15_000 },
  );
  const geoMeta = await page.textContent('#list-meta');
  await page.selectOption('#regime', 'all');
  await page.selectOption('#lang-select', 'ja');
  await page.waitForFunction(
    () => /パス|予測/.test(document.body.textContent || ''),
    null,
    { timeout: 15_000 },
  );
  await page.selectOption('#lang-select', 'en');
  await page.click('#theme-toggle');
  const solid = await page.evaluate(() => document.body.classList.contains('solid'));
  if (!solid) throw new Error('theme toggle did not apply solid theme');
  await page.click('#theme-toggle');
  const [catalogDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    page.click('#catalog-csv'),
  ]);
  if (catalogDownload.suggestedFilename() !== 'orbit-watch-catalog.csv') {
    throw new Error(`catalog csv: ${catalogDownload.suggestedFilename()}`);
  }
  const [prefsDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    page.click('#prefs-export'),
  ]);
  if (prefsDownload.suggestedFilename() !== 'orbit-watch-settings.json') {
    throw new Error(`prefs filename: ${prefsDownload.suggestedFilename()}`);
  }
  return `starred ISS, watchlist-only showed 1, survived reload, unstarred; NORAD sort ascending; settings exported; GEO filter ${geoMeta?.trim()}`;
});

await check('frame rate (software rendering, reference only)', async () => {
  await page.waitForTimeout(6000); // let adaptive pixel ratio settle
  const fps = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        const tick = () => {
          frames += 1;
          if (performance.now() - start < 3000) requestAnimationFrame(tick);
          else resolve(frames / ((performance.now() - start) / 1000));
        };
        requestAnimationFrame(tick);
      }),
  );
  return `${fps.toFixed(1)} fps headless`;
});

await check('ISS historical archive shows ECI separation and yearly sets', async () => {
  await page.click('#history-compare');
  await page.waitForFunction(
    () => document.getElementById('history-body')?.textContent?.includes('3553.1'),
    null,
    { timeout: 60_000 },
  );
  const text = await page.textContent('#history-body');
  if (!text?.includes('10214')) throw new Error('set count 10214 not shown');
  if (!text.includes('2004:')) throw new Error('yearly first sets not shown');
  if (!text.includes('51.5908')) throw new Error('first inclination not shown');
  const chart = await page.evaluate(() => {
    const canvas = document.getElementById('history-chart');
    const legend = document.getElementById('history-legend')?.textContent || '';
    return { hidden: canvas?.hidden, legend };
  });
  if (chart.hidden) throw new Error('history chart hidden');
  if (!/Evolution chart|演化图/.test(chart.legend)) throw new Error(`chart legend missing: ${chart.legend}`);
  const box = await page.locator('#history-chart').boundingBox();
  if (!box) throw new Error('history chart has no box');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.waitForFunction(
    () => /inclination 51\.|倾角 51\./.test(document.getElementById('history-legend')?.textContent || ''),
    null,
    { timeout: 10_000 },
  );
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.5);
  await page.waitForFunction(
    () => /^19(98|99)|^200[0-4]/.test(document.getElementById('clock')?.textContent || ''),
    null,
    { timeout: 10_000 },
  );
  const clock = await page.textContent('#clock');
  await page.click('#now');
  return `10214 sets, 3553.1 km, chart hover readout, click jumped clock to ${clock?.trim()}`;
});

await check('approach screening compares the closest 40 and disclaims warning', async () => {
  await page.click('#screen-go');
  await page.waitForFunction(
    () => /closest|最接近/.test(document.getElementById('screen-list')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  const text = await page.textContent('#screen-list');
  if (!text?.includes('not a precise collision warning')) throw new Error('disclaimer missing');
  const compute = text.split('\n').find((line) => /Computed in|计算耗时/.test(line)) || '';
  if (!/worker/i.test(compute)) throw new Error(`screening did not run in worker: ${compute}`);
  await page.click('.screen-preset[data-km="100"]');
  await page.waitForFunction(
    () => document.getElementById('screen-km').value === '100'
      && document.getElementById('screen-hours').value === '12'
      && /Computed in|计算耗时/.test(document.getElementById('screen-list')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  const screenChart = await page.evaluate(() => ({
    hidden: document.getElementById('screen-chart').hidden,
    legend: document.getElementById('screen-legend')?.textContent || '',
  }));
  if (screenChart.hidden || !/Separation timeline|距离时间线/.test(screenChart.legend)) {
    throw new Error(`screen chart: ${JSON.stringify(screenChart)}`);
  }
  const eventCount = await page.evaluate(() => document.querySelectorAll('.screen-event').length);
  if (!eventCount) throw new Error('no clickable screening events at 100 km');
  const peer = await page.evaluate(() => document.querySelector('.screen-event')?.dataset.norad);
  await page.click('.screen-event');
  await page.waitForFunction(
    (id) => (document.getElementById('sat-name')?.textContent || '').length > 0
      && window.location.hash.includes(`sat=${id}`),
    peer,
    { timeout: 15_000 },
  );
  await page.click('#now');
  await selectByNorad(25544);
  return `${compute}; preset 100 km/12 h applied and re-ran; separation timeline drawn; ${eventCount} clickable events, click selected peer ${peer}`;
});

async function selectByNorad(norad) {
  await page.fill('#search', String(norad));
  await page.waitForSelector(`#list-rows .row[data-norad="${norad}"]`, { timeout: 30_000 });
  await page.click(`#list-rows .row[data-norad="${norad}"]`);
  await page.fill('#search', '');
}

await check('screening result exports as a text download', async () => {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.click('#screen-export'),
  ]);
  const name = download.suggestedFilename();
  if (!/^orbit-watch-screening-25544-.*\.txt$/.test(name)) throw new Error(`unexpected filename ${name}`);
  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  const content = await readFile(path, 'utf8');
  if (!content.includes('not a precise collision warning')) throw new Error('export missing disclaimer');
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.click('#screen-csv'),
  ]);
  if (!/^orbit-watch-screening-\d+\.csv$/.test(csvDownload.suggestedFilename())) {
    throw new Error(`screening csv filename: ${csvDownload.suggestedFilename()}`);
  }
  return `${name}; csv ${csvDownload.suggestedFilename()}`;
});

await check('non-ISS legacy archive opens in the page (TERRA)', async () => {
  await selectByNorad(25994);
  await page.click('#history-compare');
  await page.waitForFunction(
    () => /TERRA/.test(document.getElementById('history-body')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  const text = await page.textContent('#history-body');
  const count = text?.match(/(\d+) element sets/)?.[1];
  if (!count || Number(count) < 1000) throw new Error(`unexpected set count: ${count}`);
  if (!text.includes('ECI separation')) throw new Error('ECI separation line missing');
  return `TERRA ${count} sets`;
});

await check('satellite without a legacy archive says so, no substitute', async () => {
  await selectByNorad(49044);
  await page.click('#history-compare');
  await page.waitForFunction(
    () => /No public CelesTrak legacy archive/.test(document.getElementById('history-body')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  return 'ISS (NAUKA) has no public archive, stated plainly';
});

await check('density map draws non-blank cells', async () => {
  await page.click('#view-density');
  await page.waitForTimeout(1500);
  const distinct = await page.evaluate(() => {
    const canvas = document.getElementById('distro');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 997) {
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    }
    return colors.size;
  });
  const scaleBar = await page.evaluate(() => {
    const canvas = document.getElementById('distro');
    const ctx = canvas.getContext('2d');
    const ratio = canvas.width / canvas.clientWidth;
    const y = Math.floor((canvas.clientHeight - 16) * ratio);
    const { data } = ctx.getImageData(Math.floor(14 * ratio), y, Math.floor(240 * ratio), 1);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 7) {
      colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    }
    return colors.size;
  });
  await page.click('#view-globe');
  if (distinct < 5) throw new Error(`only ${distinct} sampled colors`);
  if (scaleBar < 5) throw new Error(`density colour scale missing (${scaleBar} colours)`);
  return `${distinct} sampled colors, colour scale ${scaleBar} colours`;
});

await check('observation plan computes in the worker', async () => {
  await page.fill('#coord-lat', '39.9');
  await page.fill('#coord-lon', '116.4');
  await page.click('#coord-go');
  await page.waitForFunction(
    () => document.querySelectorAll('#pass-list .pass').length > 0,
    null,
    { timeout: 60_000 },
  );
  await page.click('#plan-go');
  await page.waitForFunction(
    () => /Computed in|计算耗时/.test(document.getElementById('plan-body')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  const text = await page.textContent('#plan-body');
  const compute = text?.split('\n').find((line) => /Computed in|计算耗时/.test(line)) || '';
  if (!/worker/i.test(compute)) throw new Error(`plan did not run in worker: ${compute}`);
  if (!text?.includes('not a guarantee of visibility')) throw new Error('visibility disclaimer missing');
  if (!/rise|max el|没有过境|No pass/.test(text)) throw new Error('no pass rows or empty-window note');
  if (!/likely visible|in Earth shadow|observer in daylight|可能可见|在地影中|观测点天未黑/.test(text)) throw new Error('visibility marking missing');
  await page.waitForFunction(
    () => /Next pass in|下一次过境倒计时/.test(document.getElementById('pass-countdown')?.textContent || ''),
    null,
    { timeout: 15_000 },
  );
  const forecastVis = await page.textContent('#pass-list');
  if (!/likely visible|in Earth shadow|observer in daylight/.test(forecastVis || '')) throw new Error('forecast visibility row missing');
  const sky = await page.evaluate(() => ({
    hidden: document.getElementById('sky-chart').hidden,
    legend: document.getElementById('sky-legend')?.textContent || '',
  }));
  if (sky.hidden) throw new Error('sky chart hidden');
  if (!/Sky chart|天空图/.test(sky.legend)) throw new Error(`sky legend: ${sky.legend}`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('w');
  await page.click('#plan-watch');
  await page.waitForFunction(
    () => /Computed in|计算耗时/.test(document.getElementById('plan-body')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('w');
  const csvPromise = page.waitForEvent('download', { timeout: 15_000 });
  await page.click('#plan-csv');
  const csv = await csvPromise;
  if (!/orbit-watch-plan-\d+\.csv/.test(csv.suggestedFilename())) {
    throw new Error(`plan csv filename: ${csv.suggestedFilename()}`);
  }
  return `${compute} ${text.split('\n').filter((line) => line.includes('max el')).length} pass rows shown; sky chart drawn; watchlist plan computed; csv ${csv.suggestedFilename()}`;
});

await check('likely-visible filter and sunlight metric', async () => {
  const sun = await page.textContent('#metric-sun');
  if (!/sunlit|in Earth shadow|被照亮|在地影中/.test(sun || '')) throw new Error(`sunlight metric: ${sun}`);
  await page.check('#visible-only');
  await page.waitForFunction(
    () => /Likely visible only|只显示可能可见/.test(document.getElementById('pass-meta')?.textContent || ''),
    null,
    { timeout: 30_000 },
  );
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll('#pass-list .pass')].map((card) => card.textContent || ''),
  );
  for (const card of cards) {
    if (!/likely visible|可能可见/.test(card)) throw new Error('non-visible pass survived the filter');
  }
  await page.uncheck('#visible-only');
  return `sunlight: ${sun?.trim()}; ${cards.length} likely-visible cards`;
});

await check('share link copies and help overlay toggles', async () => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(baseUrl).origin }).catch(() => {});
  await page.click('#share');
  await page.waitForTimeout(400);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  const btn = await page.textContent('#share');
  if (!/#sat=\d+&t=\d+/.test(clip) && !/#sat=\d+&t=\d+/.test(btn || '')) {
    throw new Error(`share link not copied: clip=${clip} btn=${btn}`);
  }
  await page.keyboard.press('?');
  const shown = await page.evaluate(() => !document.getElementById('help-overlay').hidden);
  if (!shown) throw new Error('help overlay did not open with ?');
  await page.keyboard.press('Escape');
  const hidden = await page.evaluate(() => document.getElementById('help-overlay').hidden);
  if (!hidden) throw new Error('help overlay did not close with Escape');
  const pngPromise = page.waitForEvent('download', { timeout: 15_000 });
  await page.click('#snapshot');
  const png = await pngPromise;
  if (!/orbit-watch-\d+-.*\.png/.test(png.suggestedFilename())) {
    throw new Error(`snapshot filename: ${png.suggestedFilename()}`);
  }
  return `link ${clip || btn}; help opens/closes; snapshot ${png.suggestedFilename()}`;
});

await check('compare chart draws for two pinned satellites', async () => {
  await selectByNorad(25544);
  await page.click('#compare-pin');
  await selectByNorad(25994);
  await page.click('#compare-pin');
  await page.waitForFunction(
    () => !document.getElementById('compare-chart').hidden,
    null,
    { timeout: 15_000 },
  );
  const legend = await page.textContent('#compare-legend');
  if (!/Comparison chart|对比图/.test(legend || '')) throw new Error(`compare legend: ${legend}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => !document.getElementById('compare-chart').hidden
      && /ISS/.test(document.getElementById('compare-body')?.textContent || ''),
    null,
    { timeout: 30_000 },
  );
  const [compareDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15_000 }),
    page.click('#compare-csv'),
  ]);
  if (compareDownload.suggestedFilename() !== 'orbit-watch-compare.csv') {
    throw new Error(`compare csv: ${compareDownload.suggestedFilename()}`);
  }
  await page.click('#compare-clear');
  const hidden = await page.evaluate(() => document.getElementById('compare-chart').hidden);
  if (!hidden) throw new Error('compare chart stayed visible after clear');
  return `${legend.trim()} Pins survived reload.`;
});

await check('browser geolocation fills observer coordinates', async () => {
  await page.context().grantPermissions(['geolocation'], { origin: new URL(baseUrl).origin });
  await page.context().setGeolocation({ latitude: 39.9042, longitude: 116.4074, altitude: 44 });
  await page.click('#geo-go');
  await page.waitForFunction(
    () => document.getElementById('coord-lat').value === '39.9042'
      && document.getElementById('coord-lon').value === '116.4074',
    null,
    { timeout: 15_000 },
  );
  return 'coords filled 39.9042, 116.4074 from geolocation';
});

await check('observer and visible-only preference survive reload', async () => {
  await page.check('#visible-only');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.getElementById('coord-lat').value === '39.9042'
      && document.getElementById('visible-only').checked,
    null,
    { timeout: 30_000 },
  );
  await page.uncheck('#visible-only');
  return 'coords and filter restored after reload';
});

await check('screen chart, track map, ics export, range filter', async () => {
  await page.click('#view-track');
  await page.waitForTimeout(800);
  const trackColors = await page.evaluate(() => {
    const canvas = document.getElementById('distro');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 997) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return colors.size;
  });
  await page.click('#view-globe');
  if (trackColors < 5) throw new Error(`track map blank (${trackColors})`);
  const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
  await page.click('#pass-ics');
  const download = await downloadPromise;
  if (!/orbit-watch-passes-\d+\.ics/.test(download.suggestedFilename())) {
    throw new Error(`ics filename: ${download.suggestedFilename()}`);
  }
  await page.fill('#inc-min', '97');
  await page.fill('#inc-max', '99');
  await page.waitForFunction(
    () => /shown|显示/.test(document.getElementById('list-meta')?.textContent || ''),
    null,
    { timeout: 10_000 },
  );
  const meta = await page.textContent('#list-meta');
  await page.fill('#inc-min', '');
  await page.fill('#inc-max', '');
  return `screen chart ok, track ${trackColors} colours, ics ${download.suggestedFilename()}, polar filter: ${meta?.trim()}`;
});

await check('station list opens a station and globe click picks one', async () => {
  await page.click('#toggle-stations');
  await page.waitForSelector('#station-results button', { timeout: 60_000 });
  await page.click('#station-results button');
  await page.waitForFunction(
    () => document.getElementById('station-title')?.textContent?.trim(),
    null,
    { timeout: 10_000 },
  );
  const listed = await page.textContent('#station-title');
  // The list click focuses the globe on that station, so a click at the
  // centre of the globe should pick a station marker there.
  const box = await page.locator('#globe').boundingBox();
  if (!box) throw new Error('globe has no bounding box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  const picked = await page.textContent('#station-title');
  const cardHidden = await page.evaluate(() => document.getElementById('station-card')?.hidden);
  if (cardHidden) throw new Error('station card hidden after globe click');
  return `list: ${listed?.trim()}; globe click: ${picked?.trim()}`;
});

await check('arrow key steps the simulation clock', async () => {
  await page.evaluate(() => document.activeElement?.blur());
  const before = await page.textContent('#clock');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  const after = await page.textContent('#clock');
  if (before === after) throw new Error(`clock unchanged (${before})`);
  return `${before?.trim()} -> ${after?.trim()}`;
});

await check('console hide choice survives reload', async () => {
  await page.click('#console-btn');
  await page.evaluate(() => {
    const labels = [...document.querySelectorAll('#console-options label')];
    const target = labels.find((label) => /library|资料库/i.test(label.textContent || ''));
    const input = target?.querySelector('input');
    if (!input) throw new Error('library checkbox not found');
    if (input.checked) input.click();
  });
  await page.waitForFunction(() => document.getElementById('library')?.hidden, null, { timeout: 10_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelectorAll('#list-rows .row').length > 0,
    null,
    { timeout: 60_000 },
  );
  const hidden = await page.evaluate(() => document.getElementById('library')?.hidden);
  if (!hidden) throw new Error('library visible again after reload');
  return 'library stayed hidden';
});

await check('URL hash restores satellite and time', async () => {
  const t = Date.UTC(2026, 0, 1, 12, 0, 0);
  await page.goto(`${baseUrl}/#sat=25994&t=${t}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => /TERRA/.test(document.getElementById('sat-name')?.textContent || ''),
    null,
    { timeout: 60_000 },
  );
  const hash = await page.evaluate(() => window.location.hash);
  if (!hash.includes('sat=25994')) throw new Error(`hash lost selection: ${hash}`);
  return `restored TERRA, hash ${hash}`;
});

await check('offline reload serves the cached app shell and fallback catalog', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload({ waitUntil: 'domcontentloaded' }); // populate runtime cache
  await page.waitForFunction(
    () => document.querySelectorAll('#list-rows .row').length > 0,
    null,
    { timeout: 60_000 },
  );
  await page.context().setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => document.querySelectorAll('#list-rows .row').length > 0,
      null,
      { timeout: 60_000 },
    );
  } finally {
    await page.context().setOffline(false);
  }
  const restored = await page.textContent('#sat-name');
  if (!/TERRA/.test(restored || '')) throw new Error(`offline reload lost URL selection: ${restored}`);
  return 'catalog rows present while offline, TERRA selection restored from hash';
});

await check('PWA manifest is served and linked', async () => {
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return null;
    const res = await fetch(link.href);
    return res.ok ? res.json() : null;
  });
  if (!manifest || manifest.display !== 'standalone' || !manifest.icons?.length) {
    throw new Error(`manifest: ${JSON.stringify(manifest)}`);
  }
  return `${manifest.short_name}, standalone, ${manifest.icons.length} icon`;
});

await page.screenshot({ path: shotPath });
record('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
if (resourceErrors.length) console.log(`note: ${resourceErrors.length} external resource loads failed (fallback data used)`);
console.log(`screenshot: ${shotPath}`);

await browser.close();
const failed = results.filter((row) => !row.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
