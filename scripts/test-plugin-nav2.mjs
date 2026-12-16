import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.request.post('http://127.0.0.1:8787/api/auth/login', { data: { username: 'qa-temp', password: 'qa-temp-123' } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
const styles = await page.evaluate(() => {
  const a = document.querySelector('.main-nav a');
  const b = document.getElementById('plugin-nav');
  const smallA = a.querySelector('small');
  const smallB = b.querySelector('small');
  const pick = (el) => { const s = getComputedStyle(el); return [s.fontSize, s.fontWeight, s.padding, s.lineHeight, s.letterSpacing].join(' | '); };
  return { link: pick(a), plugin: pick(b), smallLink: pick(smallA), smallPlugin: pick(smallB) };
});
console.log('nav styles:', JSON.stringify(styles, null, 1));
await page.screenshot({ path: 'docs/screens/257-nav-plugin-type.png', clip: { x: 380, y: 0, width: 620, height: 80 } });

const mobile = await context.newPage();
await mobile.setViewportSize({ width: 420, height: 860 });
await mobile.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(700);
console.log('mobile entry visible:', await mobile.isVisible('#plugin-mobile'));
await mobile.click('#plugin-mobile');
await mobile.waitForTimeout(900);
console.log('sheet:', await mobile.evaluate(() => {
  const m = document.getElementById('plugin-menu');
  return { hidden: m.hidden, cls: m.className, items: [...m.querySelectorAll('.plugin-item strong')].map((n) => n.textContent) };
}));
await mobile.screenshot({ path: 'docs/screens/258-mobile-plugin-sheet.png' });
await mobile.click('.plugin-item');
await mobile.waitForTimeout(1200);
console.log('dialog open on mobile:', await mobile.evaluate(() => document.getElementById('sdwebui').open));
await mobile.screenshot({ path: 'docs/screens/259-mobile-plugin-dialog.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
