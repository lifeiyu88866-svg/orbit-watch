/** Local production build, BASE_URL and CHROME_PATH as in solar-atlas-check. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function check(locale, mobile) {
  const zh = locale === 'zh-CN';
  const p = await browser.newPage({ locale, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block',
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.origin });
  await p.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
  await p.clock.setFixedTime(new Date('2026-12-14T09:02:00Z'));
  await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await p.goto(base.href, { waitUntil: 'domcontentloaded' });
  const at = id => p.locator('#solar-' + id);
  const go = el => mobile ? el.tap() : el.press('Enter');
  const state = s => p.locator('#solar-viewport[data-texture=' + s + ']').waitFor({ state: 'attached' });
  const copy = at('image-copy'), status = at('image-status'), manual = at('image-text');
  const fits = () => at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth);
  async function png() {
    const [file] = await Promise.all([p.waitForEvent('download'), go(at('png'))]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-charon-2026-12-14T09-02-00.000Z.png');
    return readFile(await file.path());
  }
  async function retry(id) {
    const url = '**/textures/solar/' + id + '.webp';
    let fail;
    const hold = new Promise(resolve => { fail = resolve; });
    await p.route(url, async r => { await hold; await r.abort(); }, { times: 1 });
    await Promise.all([p.waitForRequest(url), go(at(id + '-surface'))]);
    await state('loading');
    assert(await copy.isHidden());
    fail();
    await state('fallback');
    assert(await copy.isHidden() && await at('png').isDisabled());
    await go(at('retry'));
    await state('ready');
  }
  await at('bodies').locator('button').first().waitFor({ state: 'attached' });
  await go(at('open'));
  const sheets = 'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/';
  for (const [id, parent, source, title, coverage] of [
    ['io', 'jupiter', sheets + 'io_comp_color.pdf', 'Controlled Photomosaic Map of Io', zh ? '原图配色' : 'Original mosaic colors'],
    ['europa', 'jupiter', sheets + 'europa_comp.pdf', 'Europa', zh ? '平滑灰斑' : 'Flat gray polar'],
    ['ganymede', 'jupiter', sheets + 'gany_15ppi.pdf', 'Ganymede', zh ? '极区黑块' : 'Black polar'],
    ['callisto', 'jupiter', sheets + 'callisto_comp.pdf', 'Controlled Photomosaic Map of Callisto', zh ? '南极区' : 'in the south'],
    ['miranda', 'uranus', sheets + 'miranda_I-1920_300dpi.pdf', 'USGS I-1920', zh ? '地图标注' : 'map markings'],
    ['triton', 'neptune', 'https://science.nasa.gov/photojournal/map-of-triton/', 'PIA18668', zh ? '近黑像素' : 'near-black pixels'],
  ]) {
    await go(p.locator('.solar-chip[data-body=' + parent + ']'));
    assert(await copy.isHidden());
    const opener = at(id === 'europa' ? 'europa-direct' : id + '-surface');
    if (id === 'io') await retry(id);
    else { await go(opener); await state('ready'); }
    assert(await copy.isVisible(), id + ' needs a ready image credit');
    assert.equal(await copy.innerText(), zh ? '复制影像来源' : 'Copy image credit');
    assert((await copy.boundingBox()).height >= 44 && await fits());
    await go(copy);
    await status.waitFor();
    const credit = await p.evaluate(() => navigator.clipboard.readText());
    assert(credit.endsWith('\n' + source) && credit.includes(title) && credit.includes(coverage), credit);
    assert(credit.includes(zh ? '模拟时间' : 'simulated UTC') && !credit.includes('2026'));
    if (parent === 'jupiter') {
      assert(credit.includes('USGS Astrogeology / IAU Gazetteer'));
      assert(credit.includes(zh ? '未注明供图任务或相机' : 'does not identify contributing missions or cameras'));
      assert.doesNotMatch(credit, /Voyager|Galileo|旅行者|伽利略|19\d\d|20\d\d/);
    } else {
      assert(credit.includes(zh ? '旅行者 2 号窄角相机' : 'Voyager 2 narrow-angle camera'));
      assert(credit.includes(id === 'miranda' ? '1986' : '1989') && credit.includes('NASA/JPL'));
    }
    // Finish the preceding moon's write after this copy has already succeeded.
    if (id !== 'io') await p.evaluate(() => window.rejectOldCredit());
    assert.equal(await status.innerText(), zh ? '影像来源已复制' : 'Image credit copied');
    assert(await manual.isHidden());
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new DOMException('Blocked', 'NotAllowedError'); },
    } }));
    await go(copy);
    await manual.waitFor();
    assert.equal(await manual.inputValue(), credit);
    assert.match(await status.innerText(), zh ? /手动复制/ : /manually/);
    assert(await fits() && await manual.evaluate(e => e.readOnly && e.scrollWidth <= e.clientWidth
      && document.activeElement === e && e.selectionEnd === e.value.length && !e.selectionStart));
    await p.evaluate(() => {
      navigator.clipboard.writeText = () => new Promise((_, reject) => { window.rejectOldCredit = reject; });
    });
    await go(copy);
    assert(await manual.isHidden() && !await status.textContent());
    await p.evaluate(() => { delete navigator.clipboard; });
    await go(at('jupiter-back'));
    assert(await opener.evaluate(e => e === document.activeElement));
    assert(await copy.isHidden() && await manual.isHidden() && !await status.textContent());
  }
  await go(at('close'));
  await go(at('open'));
  await p.evaluate(() => window.rejectOldCredit());
  assert(await copy.isHidden() && await manual.isHidden() && !await status.textContent());
  await go(p.locator('.solar-chip[data-body=pluto]'));
  await go(at('charon-title'));
  assert(await copy.isHidden());
  await retry('charon');
  assert(await copy.isVisible(), 'Ready Charon needs a copyable image credit');
  assert.equal(await copy.innerText(), zh ? '复制影像来源' : 'Copy image credit');
  assert((await copy.boundingBox()).height >= 44 && await fits());
  assert(!await at('transparent').isChecked());
  const before = await png();
  if (mobile) await copy.tap();
  else {
    await at('jupiter-back').press('Tab');
    assert(await copy.evaluate(e => document.activeElement === e));
    await p.keyboard.press('Enter');
  }
  await status.waitFor();
  const text = await p.evaluate(() => navigator.clipboard.readText());
  assert.equal(await status.innerText(), zh ? '影像来源已复制' : 'Image credit copied');
  assert.match(text, zh ? /卡戎.*2015 年 7 月.*观测.*2017 年.*发布/s : /Charon.*July 2015.*released in 2017/s);
  for (const part of ['New Horizons', 'LORRI/MVIC', 'PIA21860', 'NASA/JHUAPL/SwRI',
    'https://science.nasa.gov/photojournal/charons-surface-in-detail/']) assert(text.includes(part));
  assert.match(text, zh ? /蓝灰色.*无可用影像.*模拟时间/s : /Blue-gray.*no usable imagery.*simulated UTC/s);
  assert(!text.includes('2026') && !text.includes(base.origin));
  assert(before.equals(await png()));
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: {
    writeText: async () => { throw new DOMException('Blocked', 'NotAllowedError'); },
  } }));
  await go(copy);
  await manual.waitFor();
  assert.match(await status.innerText(), zh ? /手动复制/ : /manually/);
  assert.equal(await manual.inputValue(), text);
  assert(await manual.evaluate(e => e.readOnly && document.activeElement === e
    && e.selectionStart === 0 && e.selectionEnd === e.value.length));
  assert(await fits());
  assert(await manual.evaluate(e => e.scrollWidth <= e.clientWidth));
  await go(at('jupiter-back'));
  assert(await at('charon-surface').evaluate(e => e === document.activeElement));
  assert(await copy.isHidden() && await manual.isHidden() && !await status.textContent());
  await go(at('inspect'));
  await state('ready');
  assert(await copy.isHidden() && await at('pluto-credit').isVisible());
  await p.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : get.call(this, type, ...args);
    };
  });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await at('bodies').locator('button').first().waitFor({ state: 'attached' });
  await go(at('open'));
  await go(p.locator('.solar-chip[data-body=jupiter]'));
  assert.match(await at('caption').innerText(), /WebGL/);
  assert(await copy.isHidden() && await manual.isHidden() && await at('io-surface').isHidden());
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), locale, mobile ? 'touch' : 'keyboard', text);
  await p.close();
}

try {
  for (const locale of ['en-US', 'zh-CN']) {
    await check(locale, false);
    await check(locale, true);
  }
} finally { await browser.close(); }
