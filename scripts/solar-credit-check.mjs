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
  const copy = at('charon-copy'), status = at('charon-status'), manual = at('charon-text');
  const fits = () => at('dialog').evaluate(d => d.scrollWidth <= d.clientWidth);
  async function png() {
    const [file] = await Promise.all([p.waitForEvent('download'), go(at('png'))]);
    assert.equal(file.suggestedFilename(), 'orbit-watch-charon-2026-12-14T09-02-00.000Z.png');
    return readFile(await file.path());
  }
  await at('bodies').locator('button').first().waitFor({ state: 'attached' });
  await go(at('open'));
  await go(p.locator('.solar-chip[data-body=pluto]'));
  await go(at('charon-title'));
  assert(await copy.isHidden());
  const url = '**/textures/solar/charon.webp';
  let fail;
  const hold = new Promise(resolve => { fail = resolve; });
  await p.route(url, async r => { await hold; await r.abort(); }, { times: 1 });
  await Promise.all([p.waitForRequest(url), go(at('charon-surface'))]);
  await state('loading');
  assert(await copy.isHidden());
  fail();
  await state('fallback');
  assert(await copy.isHidden() && await at('png').isDisabled());
  await go(at('retry'));
  await state('ready');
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
