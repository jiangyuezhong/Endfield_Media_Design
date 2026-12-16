import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3000);
const idx = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'video') return i; i++; }
  }
  return -1;
});
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await page.waitForTimeout(3000);
console.log('tabs:', await page.evaluate(() => [...document.querySelectorAll('[data-tab]')].map(b => b.textContent.trim()).join(' | ')));
await page.screenshot({ path: 'docs/screens/164-terminal-video-detail-simple.png' });
await page.click('[data-action="play-video"]');
await page.waitForTimeout(900);
console.log('overlay:', await page.evaluate(() => ({ hidden: document.getElementById('video-stage').hidden, open: document.getElementById('video-stage').classList.contains('open') })));
console.log('footer present:', await page.evaluate(() => Boolean(document.querySelector('.video-foot'))));
await page.screenshot({ path: 'docs/screens/165-terminal-video-playing-simple.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
console.log('closed:', await page.evaluate(() => document.getElementById('video-stage').hidden));
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
