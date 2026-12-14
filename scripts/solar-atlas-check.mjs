/** Production smoke tests, using the shipped textures and two fresh browser contexts. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import { chromium } from 'playwright-core';

const startUrl = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/').href;
const origin = new URL(startUrl).origin;
const viewer = '#solar-viewport';
const bodies = ['sun','mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});

async function fresh(viewport, mobile = false) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: (process.env.SOLAR_DETAIL_DIR || process.env.SOLAR_TERRAIN_DIR || process.env.SOLAR_SUN_DIR) ? 1.65 : 1, locale: 'zh-CN', serviceWorkers: 'block', hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  const requests = new Set();
  const errors = [];
  page.on('response', (response) => { if (response.ok()) requests.add(new URL(response.url()).pathname); });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (/THREE\.WebGLProgram|VALIDATE_STATUS|GL_INVALID|WebGL: INVALID/.test(message.text())) errors.push(message.text());
  });
  await page.route('**/*', (r) => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  // Pause the main globe's animation in headless software rendering; the
  // atlas still draws natively in response to input and texture loading.
  await page.addInitScript(() => { let n=0; window.requestAnimationFrame=()=>++n; window.cancelAnimationFrame=()=>{}; });
  await page.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await page.goto(startUrl, { waitUntil:'domcontentloaded', timeout: 30_000 });
  await page.waitForFunction(() => document.querySelectorAll('#solar-bodies button').length === 9, null, { polling:120, timeout: 25_000 });
  return { context, page, requests, errors };
}

async function activate(page, selector) { await page.locator(selector).evaluate((element) => element.click()); }
async function tap(page, selector) {
  const target=page.locator(selector);
  await target.evaluate((element) => element.scrollIntoView({block:'center',inline:'center'}));
  const box=await target.boundingBox();
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
}

async function ready(page) {
  await page.waitForFunction(() => document.querySelector('#solar-viewport').dataset.texture === 'ready', null, { polling:120, timeout: 25_000 });
}
async function observationReady(page) {
  await page.waitForFunction(() => document.querySelector('#solar-observation').dataset.state === 'ready', null, { polling:120, timeout: 20_000 });
}
async function seeked(page, at) {
  await page.waitForFunction((time) => {
    const v = document.querySelector('#solar-observation video');
    return v && !v.seeking && Math.abs(v.currentTime - time) < .02;
  }, at, {polling:125, timeout:20_000});
}
async function imageOf(page, locator, scale = 1) {
  const clip = await page.locator(locator).boundingBox();
  if (!clip) throw Error(`No clip for ${locator}`);
  const cdp = await page.context().newCDPSession(page);
  const {data} = await cdp.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale},captureBeyondViewport:true});
  await cdp.detach();
  return Buffer.from(data, 'base64');
}

try {
  const d = await fresh({width:1400,height:900});
  const p=d.page;
  await activate(p, '#solar-open');
  assert.equal(await p.locator('#solar-dialog').isVisible(), true);
  assert.equal(await p.locator('#solar-bodies button').count(), 9);
  assert.match(await p.locator('#solar-caption').textContent(), /径向距离压缩/);
  assert(![...d.requests].some((path) => path.startsWith('/textures/solar/')), 'No planet texture should load for the orbit view');
  if(process.env.SOLAR_OVERVIEW_SHOT) await writeFile(process.env.SOLAR_OVERVIEW_SHOT,await imageOf(p,'#solar-dialog'));

  await p.locator('#solar-scale').selectOption('distance');
  assert.match(await p.locator('#solar-caption').textContent(), /以 AU 线性显示/);

  const before=await p.locator('#solar-time').textContent();
  await activate(p, '#solar-month-forward');
  assert.notEqual(await p.locator('#solar-time').textContent(),before);
  assert.match(await p.locator('#solar-time').textContent(), /2027-01-13/);
  await activate(p, '#solar-now');
  assert.equal(await p.locator('#solar-time').textContent(),before);

  await activate(p, '#solar-inspect');
  for (const id of bodies) {
    await activate(p, `#solar-bodies [data-body="${id}"]`);
    await ready(p);
    const path = `/textures/solar/${id}.webp`;
    assert(d.requests.has(path), path);
    if (process.env.SOLAR_DETAIL_DIR) {
      await mkdir(process.env.SOLAR_DETAIL_DIR, {recursive:true});
      await writeFile(process.env.SOLAR_DETAIL_DIR + '/' + id + '.png', await imageOf(p, viewer, 1.65));
    }
    assert.match(await p.locator('#solar-diameter').textContent(), /[0-9].*km/);
    const loadedTitle = await p.locator('#solar-selected').textContent();
    assert.equal(await p.locator(`#solar-bodies [data-body="${id}"]`).textContent(), loadedTitle);
    if (id === 'sun') {
      assert(await p.locator('#solar-spectrum').isVisible());
      assert(![...d.requests].some(x => x.startsWith('/textures/solar/sdo-')), 'No archive image is loaded by merely opening the 3D model');
      if (process.env.SOLAR_SUN_DIR) {
        await mkdir(process.env.SOLAR_SUN_DIR, {recursive:true});
        await writeFile(process.env.SOLAR_SUN_DIR + '/sun-model.png', await imageOf(p, viewer, 1.6));
      }
      for (const [mode,file] of [['hmi','sdo-hmi-1600'],['304','sdo-aia-304'],['171','sdo-aia-171']]) {
        await activate(p, '#solar-spectrum [data-sun-mode="' + mode + '"]');
        await observationReady(p);
        assert(d.requests.has('/textures/solar/' + file + '.webp'), file);
        assert.equal(await p.locator(viewer).getAttribute('data-sun-view'), 'archive');
        assert.match(await p.locator('#solar-observation-date').textContent(), /2024-05-10/);
        assert.match(await p.locator('#solar-caption').textContent(), /模拟日期不会改变/);
        if (process.env.SOLAR_SUN_DIR) await writeFile(process.env.SOLAR_SUN_DIR + '/sun-' + mode + '.png', await imageOf(p, viewer, 1.6));
      }
      const photoImage = await imageOf(p, viewer);
      await activate(p, '#solar-zoom-in');
      assert(!photoImage.equals(await imageOf(p, viewer)), 'Archive zoom must change the rendered image');
      await activate(p, '#solar-reset-view');
      assert.equal(await p.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), 'matrix(1, 0, 0, 1, 0, 0)');
      assert(![...d.requests].some(x => x.endsWith('.mp4')), 'Still modes must not transfer video');
      await activate(p, '#solar-replay-toggle');
      await observationReady(p);
      assert(d.requests.has('/textures/solar/sdo-flare-171.mp4'));
      await p.locator('#solar-seek').evaluate(node => {
        node.value = '90'; node.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await seeked(p, 6);
      assert.equal(await p.locator('#solar-replay-time').textContent(), '06:59:33 TAI');
      await activate(p, '#solar-spectrum [data-sun-mode="304"]');
      await observationReady(p);
      assert(d.requests.has('/textures/solar/sdo-flare-304.mp4'));
      await seeked(p, 6);
      assert.equal(await p.locator('#solar-replay-time').textContent(), '06:59:29 TAI');
      const beforeReplay = await imageOf(p, viewer);
      await activate(p, '#solar-play');
      await p.waitForFunction(() => document.querySelector('#solar-observation video').currentTime > 6.35, null, {polling:125, timeout:10_000});
      await activate(p, '#solar-play');
      assert(await p.locator('#solar-observation video').evaluate(node => node.paused));
      assert(!beforeReplay.equals(await imageOf(p, viewer)), 'Decoded replay frames must change during playback');
      await activate(p, '#solar-replay-focus');
      await seeked(p, 6);
      assert.match(await p.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), /2\.25/);
      if (process.env.SOLAR_SUN_DIR) await writeFile(process.env.SOLAR_SUN_DIR + '/sun-replay.png', await imageOf(p, '#solar-dialog', 1.35));
      await activate(p, '#solar-replay-toggle');
      await observationReady(p);
      assert.equal(await p.locator('#solar-observation video').count(), 0);
      await activate(p, '#solar-spectrum [data-sun-mode="model"]');
      assert.equal(await p.locator(viewer).getAttribute('data-sun-view'), 'model');
      assert(await p.locator(viewer + ' canvas').isVisible());
    }
    if (id === 'mercury' || id === 'mars') {
      assert(d.requests.has('/textures/solar/' + id + '-elevation.webp'));
      assert(d.requests.has('/textures/solar/' + id + '-slopes.webp'));
      assert.equal(await p.locator(viewer).getAttribute('data-terrain'), 'ready');
      const beforeFocus = await imageOf(p, viewer);
      await activate(p, '#solar-landmarks > button:first-child');
      const focused = await imageOf(p, viewer);
      assert(!beforeFocus.equals(focused), 'Landmark must move the real globe camera');
      assert.equal(await p.locator('#solar-terrain').inputValue(), '4');
      await p.locator('#solar-terrain').selectOption('0');
      assert(!focused.equals(await imageOf(p, viewer)), 'Relief must affect the rendered pixels');
      if (process.env.SOLAR_TERRAIN_DIR) {
        await mkdir(process.env.SOLAR_TERRAIN_DIR, {recursive:true});
        await writeFile(process.env.SOLAR_TERRAIN_DIR + '/' + id + '-flat.png', await imageOf(p, viewer, 1.5));
      }
      await p.locator('#solar-terrain').selectOption('1');
      assert.equal(await p.locator('#solar-terrain').inputValue(), '1');
      await p.locator('#solar-terrain').selectOption('4');
      if (process.env.SOLAR_TERRAIN_DIR) await writeFile(process.env.SOLAR_TERRAIN_DIR + '/' + id + '-terrain.png', await imageOf(p, viewer, 1.5));
    }
  }
  assert(d.requests.has('/textures/solar/saturn-rings.webp'));
  await activate(p, '#solar-bodies [data-body="saturn"]');
  await ready(p);
  const initialImage = await imageOf(p, viewer);
  if (process.env.SOLAR_SATURN_SHOT) await writeFile(process.env.SOLAR_SATURN_SHOT,await imageOf(p,'#solar-dialog'));
  const rect = await p.locator(viewer).boundingBox();
  const x=rect.x+rect.width*.47, y=rect.y+rect.height*.54;
  await p.mouse.move(x,y); await p.mouse.down(); await p.mouse.move(x+125,y+60,{steps:10}); await p.mouse.up();
  const afterImage = await imageOf(p, viewer);
  assert(!initialImage.equals(afterImage), 'Dragging the Saturn model must change the rendered view');
  await activate(p, '#solar-bodies [data-body="earth"]');
  await ready(p);
  for (const asset of ['/textures/solar/earth-clouds.webp', '/textures/earth-night-preview.webp',
    '/textures/earth-normal.jpg', '/textures/earth-roughness.jpg']) assert(d.requests.has(asset), asset);
  const earthBefore = await imageOf(p, viewer);
  await p.locator('#solar-phase').evaluate((input) => {
    input.value = '112'; input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await p.locator('#solar-phase-value').textContent(), '112°');
  const earthPhase = await imageOf(p, viewer);
  assert(!earthBefore.equals(earthPhase), 'Changing phase must change actual WebGL pixels');
  if (process.env.SOLAR_DETAIL_DIR) await writeFile(process.env.SOLAR_DETAIL_DIR + '/earth-terminator.png', await imageOf(p, viewer, 1.65));
  await activate(p, '#solar-zoom-in');
  assert(!earthPhase.equals(await imageOf(p, viewer)), 'Zoom button must change actual WebGL pixels');
  await activate(p, '#solar-earth-moon');
  assert(await p.locator('#solar-dialog').isHidden());
  assert.equal(await p.locator('#stage').getAttribute('data-lunar-view'), 'pair');
  assert.deepEqual(d.errors, []);
  await d.context.close();
  console.log('PASS desktop: solar archives and real replay, scrubbing, preserved band timing, play/pause, same-scene zoom; nine bodies, Earth and terrain');

  const m = await fresh({width:390,height:844},true);
  const q=m.page;
  await tap(q, '#solar-open');
  assert.equal(await q.locator('#solar-viewport').getAttribute('data-view'),'orbit');
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2),true);
  await tap(q, '#solar-bodies [data-body="mars"]');
  await tap(q, '#solar-inspect');
  await ready(q);
  assert.match(await q.locator('#solar-selected').textContent(), /火星/);
  assert.match(await q.locator('#solar-mode-note').textContent(), /单独缩放/);
  const nearRect=await q.locator(viewer).boundingBox();
  assert(nearRect.width < 390);
  assert(await q.locator('#solar-phase').isVisible());
  await q.locator('#solar-terrain').selectOption('1');
  assert.equal(await q.locator('#solar-terrain').inputValue(), '1');
  await tap(q, '#solar-landmarks > button:first-child');
  await tap(q, '#solar-zoom-in');
  await tap(q, '#solar-day-forward');
  assert.match(await q.locator('#solar-time').textContent(), /2026-12-15/);
  await tap(q, '#solar-close');
  assert(await q.locator('#solar-dialog').isHidden());
  await tap(q, '#solar-open');
  await ready(q);
  assert.match(await q.locator('#solar-selected').textContent(), /火星/);
  await tap(q, '#solar-bodies [data-body="sun"]');
  await ready(q);
  await tap(q, '#solar-spectrum [data-sun-mode="304"]');
  await observationReady(q);
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2), true);
  await tap(q, '#solar-zoom-in');
  assert.match(await q.locator('#solar-observation-image').evaluate(node => getComputedStyle(node).transform), /1\.25/);
  await tap(q, '#solar-replay-toggle');
  await observationReady(q);
  assert(await q.locator('#solar-observation video').evaluate(node => node.playsInline));
  await tap(q, '#solar-replay-focus');
  await seeked(q, 6);
  assert.equal(await q.locator('#solar-replay-time').textContent(), '06:59:29 TAI');
  assert.equal(await q.locator('#solar-dialog').evaluate((node) => node.scrollWidth <= node.clientWidth + 2), true);
  await tap(q, '#solar-spectrum [data-sun-mode="model"]');
  assert(await q.locator(viewer + ' canvas').isVisible());
  assert.deepEqual(m.errors, []);
  await m.context.close();
  console.log('PASS mobile fresh context: inline Sun replay, touch landmark and flare seek, no horizontal overflow, date step and close/reopen');
} finally { await browser.close(); }
