import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.evaluate(() => document.querySelector('a[data-nav="terminal"]').click());
await page.waitForTimeout(4000);
console.log('url after click:', page.url());
console.log('title:', await page.title());
console.log('has terminal stage:', await page.evaluate(() => Boolean(document.getElementById('stage'))));
console.log('shows list 404:', await page.evaluate(() => document.body.innerText.includes('没有这个页面')));
await page.screenshot({ path: 'docs/screens/137-nav-click-terminal.png' });

// deep link
await page.goto('http://127.0.0.1:8787/rhinelab/anything/deep', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
console.log('deep title:', await page.title(), '| 404 page:', await page.evaluate(() => document.body.innerText.includes('没有这个页面')));

// phone-sized viewport gate
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(800);
await mobile.evaluate(() => document.querySelector('a[data-nav="terminal"]').click());
await mobile.waitForTimeout(3500);
console.log('mobile url:', mobile.url(), '| gate:', await mobile.evaluate(() => document.body.classList.contains('v3-mobile')));
await mobile.screenshot({ path: 'docs/screens/138-mobile-nav-terminal.png' });

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
