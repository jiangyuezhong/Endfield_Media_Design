import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
await page.setViewportSize({ width: 420, height: 860 });
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.click('#plugin-mobile');
await page.waitForTimeout(800);
console.log(await page.evaluate(() => {
  const m = document.getElementById('plugin-menu');
  const r = m.getBoundingClientRect();
  const s = getComputedStyle(m);
  const item = m.querySelector('.plugin-item');
  const ir = item?.getBoundingClientRect();
  return { hidden: m.hidden, rect: { x: r.x, y: r.y, w: r.width, h: r.height }, pos: s.position, display: s.display, bottom: s.bottom, top: s.top, z: s.zIndex, item: ir && { x: ir.x, y: ir.y, w: ir.width, h: ir.height } };
}));
const styles = await page.evaluate(() => {
  const a = document.querySelector('.main-nav a');
  const b = document.getElementById('plugin-nav');
  return { link: getComputedStyle(a).font, plugin: getComputedStyle(b).font };
});
console.log('desktop font:', styles);
await browser.close();
