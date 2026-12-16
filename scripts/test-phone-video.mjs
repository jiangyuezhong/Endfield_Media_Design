import { chromium } from 'playwright-core';
const BASE = 'http://127.0.0.1:8790';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// 1) Phone-sized list page + video playback against the on-device server
const page = await browser.newPage({ viewport: { width: 420, height: 860 }, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => errors.push('list: ' + String(e)));
await page.goto(BASE + '/folder/MDgg6KeG6aKR', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
console.log('video cards:', await page.locator('.video-card').count());
console.log('duration badge:', await page.textContent('.video-duration'));
console.log('poster removed (fallback):', await page.evaluate(() => !document.querySelector('.video-shot img')));
await page.screenshot({ path: 'docs/screens/160-phone-video-grid.png' });
await page.click('.video-card');
await page.waitForTimeout(2000);
console.log('dialog open:', await page.evaluate(() => document.getElementById('videoplayer').open));
const playState = await page.evaluate(() => {
  const v = document.getElementById('video-el');
  return { readyState: v.readyState, paused: v.paused, duration: v.duration, error: v.error && v.error.code };
});
console.log('video element:', JSON.stringify(playState));
await page.screenshot({ path: 'docs/screens/161-phone-video-player.png' });

// 2) Terminal in landscape against the phone server
const term = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
term.on('pageerror', (e) => errors.push('term: ' + String(e)));
await term.goto(BASE + '/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(6000);
console.log('term mode:', await term.getAttribute('#stage', 'data-mode'), '| gate:', await term.evaluate(() => document.body.classList.contains('v3-mobile')));
const idx = await term.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'video') return i; i++; }
  }
  return -1;
});
console.log('term video index:', idx);
if (idx >= 0) {
  await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
  await term.waitForTimeout(3500);
  await term.screenshot({ path: 'docs/screens/162-phone-term-video-detail.png' });
  const opened = await term.evaluate(() => {
    const btn = document.querySelector('[data-action="play-video"]');
    if (!btn) return 'no button';
    btn.click();
    return 'clicked';
  });
  await term.waitForTimeout(2500);
  console.log('term play:', opened, '| overlay open:', await term.evaluate(() => !document.getElementById('video-stage').hidden));
  const st = await term.evaluate(() => {
    const v = document.getElementById('video-el');
    return { readyState: v.readyState, paused: v.paused, error: v.error && v.error.code };
  });
  console.log('term video:', JSON.stringify(st));
  await term.screenshot({ path: 'docs/screens/163-phone-term-video-playing.png' });
}
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
