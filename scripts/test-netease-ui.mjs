import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.click('#plugin-nav');
await page.waitForTimeout(800);
console.log('menu:', await page.evaluate(() => [...document.querySelectorAll('.plugin-item strong')].map((n) => n.textContent)));
await page.click('.plugin-item[data-panel="netease"]');
await page.waitForTimeout(1500);
console.log('dialog open:', await page.evaluate(() => document.getElementById('netease').open), '| badge:', await page.textContent('#nt-badge'));
await page.fill('#nt-query', '卡农');
await page.click('#nt-form button[type="submit"]');
await page.waitForTimeout(2500);
console.log('rows:', await page.evaluate(() => document.querySelectorAll('.nt-row').length));
console.log('status:', await page.textContent('#nt-status'));
await page.screenshot({ path: 'docs/screens/270-netease-panel.png' });
// preview first row
await page.click('.nt-row [data-nt-play]');
await page.waitForTimeout(2000);
console.log('preview:', await page.evaluate(() => {
  const a = document.getElementById('nt-audio');
  return { src: a.src.split('/api/ext')[1], paused: a.paused, time: Math.round(a.currentTime) };
}));
// download a free song
await page.fill('#nt-query', '夜的钢琴曲');
await page.click('#nt-form button[type="submit"]');
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.nt-row')];
  rows[0]?.querySelector('[data-nt-save]')?.click();
});
await page.waitForTimeout(8000);
console.log('download status:', await page.textContent('#nt-status'));
await page.screenshot({ path: 'docs/screens/271-netease-download.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
