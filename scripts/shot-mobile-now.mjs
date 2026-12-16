import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
console.log('header boxes:', await page.evaluate(() => {
  const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), y: Math.round(r.y), h: Math.round(r.height) }; };
  return { head: pick('.site-head'), brand: pick('.brand'), util: pick('.head-util'), chip: pick('#plugin-mobile'), lang: pick('.lang-picker'), theme: pick('.theme-btn'), bodyFont: getComputedStyle(document.body).fontFamily.slice(0, 60) };
}));
await page.screenshot({ path: 'docs/screens/261-mobile-home-now.png' });
await page.screenshot({ path: 'docs/screens/262-mobile-head-now.png', clip: { x: 0, y: 0, width: 420, height: 90 } });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
