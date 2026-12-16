import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 200)));
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(2500);
const out = await page.evaluate(() => {
  const res = [];
  for (let i = 0; i < 24; i++) {
    try { window.rhine.select(i); res.push(i + ':ok'); } catch (e) { res.push(i + ':' + String(e).slice(0, 60)); }
  }
  return res;
});
console.log(out.join(' | '));
await browser.close();
