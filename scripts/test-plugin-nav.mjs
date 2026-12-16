import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const login = await context.request.post('http://127.0.0.1:8787/api/auth/login', {
  data: { username: 'qa-temp', password: 'qa-temp-123' },
});
console.log('login:', (await login.json()).ok);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
console.log('nav plugins:', await page.textContent('#plugin-nav'));
await page.click('#plugin-nav');
await page.waitForTimeout(900);
console.log('menu:', await page.evaluate(() => [...document.querySelectorAll('.plugin-item strong')].map((n) => n.textContent).join(',')));
await page.screenshot({ path: 'docs/screens/253-plugin-menu.png' });
await page.click('.plugin-item');
await page.waitForTimeout(1500);
console.log('dialog open:', await page.evaluate(() => document.getElementById('sdwebui').open));
console.log('badge:', await page.textContent('#sd-badge'));
await page.screenshot({ path: 'docs/screens/254-plugin-dialog.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
