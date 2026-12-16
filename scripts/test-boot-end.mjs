import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/rhinelab/', { waitUntil: 'networkidle' });
for (const t of [5, 15, 25, 34, 38]) {
  await page.waitForTimeout(t === 5 ? 5000 : (t === 15 ? 10000 : (t === 25 ? 10000 : (t === 34 ? 9000 : 4000))));
  console.log(`t~${t}s mode:`, await page.getAttribute('#stage', 'data-mode'), '| boot:', await page.getAttribute('#stage', 'data-boot'));
}
await page.screenshot({ path: 'docs/screens/147-boot-end-detail.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
