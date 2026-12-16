import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.screenshot({ path: 'docs/screens/260-nav-full.png', clip: { x: 0, y: 0, width: 1440, height: 90 } });
console.log(await page.evaluate(() => {
  const nav = document.querySelector('.main-nav').getBoundingClientRect();
  const b = document.getElementById('plugin-nav').getBoundingClientRect();
  const a = document.querySelector('.main-nav a').getBoundingClientRect();
  return { navRight: Math.round(nav.right), plugin: { x: Math.round(b.x), w: Math.round(b.width), h: Math.round(b.height) }, link: { x: Math.round(a.x), w: Math.round(a.width), h: Math.round(a.height) } };
}));
await browser.close();
