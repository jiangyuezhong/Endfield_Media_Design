import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.click('#plugin-mobile');
await page.waitForTimeout(600);
console.log(await page.evaluate(() => {
  const m = document.getElementById('plugin-menu');
  const t = document.querySelector('.ef-tabbar');
  const mr = m.getBoundingClientRect();
  const tr = t.getBoundingClientRect();
  const s = getComputedStyle(m);
  return { menu: { y: Math.round(mr.y), h: Math.round(mr.height), bottom: Math.round(mr.bottom) }, tabbar: { y: Math.round(tr.y) }, bg: s.backgroundColor, border: s.borderTopWidth + ' ' + s.borderTopColor, z: s.zIndex };
}));
await page.screenshot({ path: 'docs/screens/265-mobile-sheet-check.png', clip: { x: 0, y: 620, width: 420, height: 240 } });
await browser.close();
